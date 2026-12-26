import assert from 'node:assert/strict'

const BASE_URL = process.env.TEST_API_URL || 'http://127.0.0.1:3000/api'
const tag = `${Date.now()}_${Math.random().toString(36).slice(2, 6)}`

const createSilentWav = () => {
    const pcm = Buffer.alloc(16000)
    const hdr = Buffer.alloc(44)
    hdr.write('RIFF', 0)
    hdr.writeUInt32LE(36 + pcm.length, 4)
    hdr.write('WAVE', 8)
    hdr.write('fmt ', 12)
    hdr.writeUInt32LE(16, 16)
    hdr.writeUInt16LE(1, 20)
    hdr.writeUInt16LE(1, 22)
    hdr.writeUInt32LE(16000, 24)
    hdr.writeUInt32LE(32000, 28)
    hdr.writeUInt16LE(2, 32)
    hdr.writeUInt16LE(16, 34)
    hdr.write('data', 36)
    hdr.writeUInt32LE(pcm.length, 40)
    return Buffer.concat([hdr, pcm])
}

const api = async (path, { method = 'GET', token = '', body = null } = {}) => {
    const headers = {}
    if (token) headers.Authorization = `Bearer ${token}`
    if (body && !(body instanceof FormData)) {
        headers['Content-Type'] = 'application/json'
    }
    const res = await fetch(`${BASE_URL}${path}`, {
        method,
        headers,
        body: body ? (body instanceof FormData ? body : JSON.stringify(body)) : undefined
    })
    return { status: res.status, data: await res.json().catch(() => null) }
}

let tokenA = ''
let roomId = ''

try {
    console.log('1. Registering users A and B...')
    const [regA, regB] = await Promise.all([
        api('/auth/register', { method: 'POST', body: { name: 'Voice User A', email: `voice_a_${tag}@example.com`, password: 'Password123!' } }),
        api('/auth/register', { method: 'POST', body: { name: 'Voice User B', email: `voice_b_${tag}@example.com`, password: 'Password123!' } })
    ])
    tokenA = regA.data.token
    const tokenB = regB.data.token

    const noteRes = await api('/notes', { method: 'POST', token: tokenA, body: { title: 'Voice Test Note', content: 'Initial line.' } })
    roomId = noteRes.data.note.roomId

    console.log('2. Testing unauthenticated & unauthorized transcription rejection...')
    const unauth = await api('/ai/transcribe', { method: 'POST' })
    assert.equal(unauth.status, 401)

    const badForm = new FormData()
    badForm.append('roomId', roomId)
    badForm.append('audio', new Blob(['SPOOF_EXE'], { type: 'audio/wav' }), 'bad.wav')
    const unauthUser = await api('/ai/transcribe', { method: 'POST', token: tokenB, body: badForm })
    assert.equal(unauthUser.status, 403)

    console.log('3. Testing invalid audio magic-byte rejection...')
    const badRes = await api('/ai/transcribe', { method: 'POST', token: tokenA, body: badForm })
    assert.equal(badRes.status, 400)

    console.log('4. Testing valid WAV transcription & deduplication...')
    const wav = createSilentWav()
    const wavForm = new FormData()
    wavForm.append('roomId', roomId)
    wavForm.append('language', 'auto')
    wavForm.append('durationSeconds', '1')
    wavForm.append('audio', new Blob([wav], { type: 'audio/wav' }), 'sample.wav')

    const trRes = await api('/ai/transcribe', { method: 'POST', token: tokenA, body: wavForm })
    assert.equal(trRes.status, 200)
    assert.equal(trRes.data.success, true)
    assert.equal(trRes.data.data.model, 'gemini-transcribe-1')

    const wavForm2 = new FormData()
    wavForm2.append('roomId', roomId)
    wavForm2.append('language', 'auto')
    wavForm2.append('audio', new Blob([wav], { type: 'audio/wav' }), 'sample.wav')
    const trDup = await api('/ai/transcribe', { method: 'POST', token: tokenA, body: wavForm2 })
    assert.equal(trDup.status, 200)
    assert.equal(trDup.data.data.deduplicated, true)

    console.log('5. Testing /api/ai/format-transcript & /api/ai/voice-chat...')
    const fmtRes = await api('/ai/format-transcript', {
        method: 'POST',
        token: tokenA,
        body: { roomId, transcript: 'Today we decided to ship SyncSpace Voice Notes. Dev will test Hindi and Hinglish.', style: 'bullets' }
    })
    assert.equal(fmtRes.status, 200)
    assert.ok(fmtRes.data.data.formatted.length > 0)

    const chatRes = await api('/ai/voice-chat', {
        method: 'POST',
        token: tokenA,
        body: { roomId, message: 'Summarize my current note in one line.', includeNoteContext: true }
    })
    assert.equal(chatRes.status, 200)
    assert.ok(chatRes.data.data.reply.length > 0)

    console.log('6. Testing long-recording background job (/api/ai/transcribe/jobs) & deduplication...')
    const jobForm = new FormData()
    jobForm.append('roomId', roomId)
    jobForm.append('language', 'auto')
    jobForm.append('durationSeconds', '1')
    jobForm.append('audio', new Blob([wav], { type: 'audio/wav' }), 'long_sample.wav')
    const jobStart = await api('/ai/transcribe/jobs', { method: 'POST', token: tokenA, body: jobForm })
    assert.ok(jobStart.status === 202 || jobStart.status === 200)
    const jobId = jobStart.data.data.job._id
    assert.ok(jobId)

    let jobFinal = null
    for (let i = 0; i < 15; i++) {
        const poll = await api(`/ai/transcribe/jobs/${jobId}`, { token: tokenA })
        assert.equal(poll.status, 200)
        jobFinal = poll.data.data
        if (['completed', 'partial_failed', 'failed'].includes(jobFinal.status)) break
        await new Promise((r) => setTimeout(r, 800))
    }
    assert.equal(jobFinal.status, 'completed')
    assert.equal(jobFinal.progressPct, 100)

    // User B must be denied access to User A's transcription job
    const jobDenied = await api(`/ai/transcribe/jobs/${jobId}`, { token: tokenB })
    assert.equal(jobDenied.status, 404)

    console.log('✓ ALL VOICE TRANSCRIPTION, LONG-JOB & CHATBOT E2E TESTS PASSED!')
} finally {
    if (tokenA && roomId) {
        await api(`/notes/${roomId}`, { method: 'DELETE', token: tokenA }).catch(() => {})
    }
}
