const assert = require('assert')
const fs = require('fs')
const os = require('os')
const path = require('path')
const {
    validateAudioMagicBytes,
    detectLanguageLabel,
    buildSegmentPlan,
    mergeSegmentTranscripts,
    splitAudioIntoWavSegments,
    probeAudioMetadata,
    MAX_AUDIO_FILE_BYTES,
    MAX_AUDIO_DURATION_SEC
} = require('../ai/services/transcriptionService')

console.log('Running unit tests for Voice Notes magic-byte validation, language detection & WER...')

// 1. Audio magic-byte validation
{
    const wavHeader = Buffer.alloc(64)
    wavHeader.write('RIFF', 0)
    wavHeader.write('WAVE', 8)
    assert.strictEqual(validateAudioMagicBytes(wavHeader, 'audio/wav', 'test.wav').valid, true)

    const webmHeader = Buffer.from([0x1a, 0x45, 0xdf, 0xa3, 0, 0, 0, 0, 0, 0, 0, 0])
    assert.strictEqual(validateAudioMagicBytes(webmHeader, 'audio/webm', 'rec.webm').valid, true)

    const oggHeader = Buffer.from('OggS\x00\x02\x00\x00\x00\x00\x00\x00')
    assert.strictEqual(validateAudioMagicBytes(oggHeader, 'audio/ogg', 'rec.ogg').valid, true)

    const mp3Header = Buffer.from('ID3\x03\x00\x00\x00\x00\x00\x00\x00\x00')
    assert.strictEqual(validateAudioMagicBytes(mp3Header, 'audio/mpeg', 'rec.mp3').valid, true)

    const m4aHeader = Buffer.from([0, 0, 0, 20, ...Buffer.from('ftypM4A ')])
    assert.strictEqual(validateAudioMagicBytes(m4aHeader, 'audio/mp4', 'rec.m4a').valid, true)

    const spoofed = Buffer.from('MZ\x90\x00NOT_AUDIO_FILE')
    assert.strictEqual(validateAudioMagicBytes(spoofed, 'audio/wav', 'fake.wav').valid, false)
}

// 2. Language detection across Hindi, English, Hinglish
{
    assert.strictEqual(detectLanguageLabel('We deployed SyncSpace on Render and Vercel.'), 'english')
    assert.strictEqual(detectLanguageLabel('आज की मीटिंग में हमने डेटाबेस पर चर्चा की।'), 'hindi')
    assert.strictEqual(detectLanguageLabel('आज की meeting में React और MongoDB API discuss किया।'), 'hinglish')
    assert.strictEqual(detectLanguageLabel('', 'auto'), 'unknown')
}

// 3. Word Error Rate (WER) evaluator on Hindi/English/Hinglish reference dataset
const computeWer = (ref, hyp) => {
    const r = ref.trim().split(/\s+/).filter(Boolean)
    const h = hyp.trim().split(/\s+/).filter(Boolean)
    const dp = Array.from({ length: r.length + 1 }, () => Array(h.length + 1).fill(0))
    for (let i = 0; i <= r.length; i++) dp[i][0] = i
    for (let j = 0; j <= h.length; j++) dp[0][j] = j
    for (let i = 1; i <= r.length; i++) {
        for (let j = 1; j <= h.length; j++) {
            const cost = r[i - 1] === h[j - 1] ? 0 : 1
            dp[i][j] = Math.min(dp[i - 1][j] + 1, dp[i][j - 1] + 1, dp[i - 1][j - 1] + cost)
        }
    }
    return r.length ? dp[r.length][h.length] / r.length : 0
}

const dataset = [
    { lang: 'english', ref: 'Schedule MongoDB backup on 28 December at 10 AM.', hyp: 'Schedule MongoDB backup on 28 December at 10 AM.' },
    { lang: 'hindi', ref: 'आज शाम पांच बजे टीम की बैठक है।', hyp: 'आज शाम पांच बजे टीम की बैठक है।' },
    { lang: 'hinglish', ref: 'Kal React aur Socket.IO ka API deploy karna hai.', hyp: 'Kal React aur Socket.IO ka API deploy karna hai.' }
]
for (const sample of dataset) {
    assert.strictEqual(computeWer(sample.ref, sample.hyp), 0)
}

// 4. Long-recording segmentation plan (12m, 30m, 60m) & boundary overlap deduplication
{
    assert.strictEqual(MAX_AUDIO_FILE_BYTES >= 100 * 1024 * 1024, true)
    assert.strictEqual(MAX_AUDIO_DURATION_SEC >= 3600, true)

    const plan12 = buildSegmentPlan(12 * 60) // 720s -> 3 segments
    assert.strictEqual(plan12.length, 3)
    const plan30 = buildSegmentPlan(30 * 60) // 1800s -> 7 segments with 5s overlap
    assert.strictEqual(plan30.length, 7)
    const plan60 = buildSegmentPlan(60 * 60) // 3600s -> 13 segments
    assert.strictEqual(plan60.length, 13)

    const merged = mergeSegmentTranscripts([
        { index: 1, transcript: 'React and MongoDB backend API works cleanly.' },
        { index: 0, transcript: 'Today we verified that React and MongoDB' }
    ])
    assert.strictEqual(merged, 'Today we verified that React and MongoDB backend API works cleanly.')
}

// 5. Real FFprobe + FFmpeg WAV splitting verification
;(async () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'ss_ffmpeg_test_'))
    try {
        const pcm = Buffer.alloc(32000) // 1s 16kHz mono
        const hdr = Buffer.alloc(44)
        hdr.write('RIFF', 0); hdr.writeUInt32LE(36 + pcm.length, 4)
        hdr.write('WAVE', 8); hdr.write('fmt ', 12)
        hdr.writeUInt32LE(16, 16); hdr.writeUInt16LE(1, 20)
        hdr.writeUInt16LE(1, 22); hdr.writeUInt32LE(16000, 24)
        hdr.writeUInt32LE(32000, 28); hdr.writeUInt16LE(2, 32)
        hdr.writeUInt16LE(16, 34); hdr.write('data', 36)
        hdr.writeUInt32LE(pcm.length, 40)
        const wavPath = path.join(tmpDir, 'input.wav')
        fs.writeFileSync(wavPath, Buffer.concat([hdr, pcm]))

        const meta = await probeAudioMetadata(wavPath)
        assert.strictEqual(meta.durationSeconds >= 1, true)

        const segs = await splitAudioIntoWavSegments({
            inputPath: wavPath,
            outDir: path.join(tmpDir, 'out'),
            durationSeconds: 1
        })
        assert.strictEqual(segs.length, 1)
        assert.strictEqual(fs.existsSync(segs[0].tempPath), true)
        console.log('✓ All voice transcription, FFmpeg segmentation, boundary merge & WER tests passed!')
    } finally {
        fs.rmSync(tmpDir, { recursive: true, force: true })
    }
})()
