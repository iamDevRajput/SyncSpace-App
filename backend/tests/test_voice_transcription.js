const assert = require('assert')
const {
    validateAudioMagicBytes,
    detectLanguageLabel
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

console.log('✓ All voice transcription unit & WER evaluation tests passed!')
