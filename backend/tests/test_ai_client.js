const assert = require('assert')
const aiService = require('../ai/aiService')
const { cosineSimilarity, tokenizeText, lexicalSimilarity } = require('../ai/services/embeddingService')

async function testExtractJson() {
    assert.deepStrictEqual(aiService.extractJson('```json\n{"ok":true}\n```'), { ok: true })
    assert.throws(() => aiService.extractJson(''))
    assert.throws(() => aiService.extractJson('{invalid json'))
    console.log('✓ JSON extraction & malformed JSON handling passed')
}

async function testGeminiErrorHandling() {
    const origFetch = global.fetch
    const origKey = process.env.GEMINI_API_KEY

    try {
        // 1. Missing key
        delete process.env.GEMINI_API_KEY
        await assert.rejects(() => aiService.callGemini('hello'), (err) => err.code === 'AI_NOT_CONFIGURED')

        // 2. Invalid/expired key (401) — must NOT retry repeatedly
        process.env.GEMINI_API_KEY = 'fake-test-key'
        let calls = 0
        global.fetch = async () => {
            calls++
            return { ok: false, status: 401, json: async () => ({ error: { message: 'API key invalid' } }) }
        }
        await assert.rejects(
            () => aiService.callGemini('hello', { maxRetries: 2 }),
            (err) => err.code === 'AI_AUTH_ERROR'
        )
        assert.strictEqual(calls, 1, '401 must fail fast without retrying')

        // 3. Rate-limit (429) — retries then succeeds
        calls = 0
        global.fetch = async () => {
            calls++
            if (calls === 1) {
                return { ok: false, status: 429, json: async () => ({ error: { message: 'Quota exceeded' } }) }
            }
            return {
                ok: true,
                status: 200,
                json: async () => ({ candidates: [{ content: { parts: [{ text: '{"summary":"ok"}' }] } }] })
            }
        }
        const okText = await aiService.callGemini('hello', { jsonMode: true, maxRetries: 2 })
        assert.strictEqual(calls, 2)
        assert.deepStrictEqual(aiService.extractJson(okText), { summary: 'ok' })

        // 4. Empty candidate response
        global.fetch = async () => ({
            ok: true,
            status: 200,
            json: async () => ({ candidates: [] })
        })
        await assert.rejects(
            () => aiService.callGemini('hello', { maxRetries: 0 }),
            (err) => err.code === 'AI_BAD_RESPONSE'
        )

        console.log('✓ Gemini missing key, 401 fail-fast, 429 retry, and empty-response tests passed')
    } finally {
        global.fetch = origFetch
        if (origKey === undefined) delete process.env.GEMINI_API_KEY
        else process.env.GEMINI_API_KEY = origKey
    }
}

function testVectorMath() {
    assert.strictEqual(cosineSimilarity([1, 0], [1, 0]), 1)
    assert.strictEqual(cosineSimilarity([1, 0], [0, 1]), 0)
    assert.strictEqual(cosineSimilarity([], []), 0)
    const q = tokenizeText('MongoDB database architecture')
    const d = tokenizeText('Decided to use MongoDB for database architecture')
    assert.ok(lexicalSimilarity(q, d, 'Decided to use MongoDB for database architecture') > 0.5)
    console.log('✓ Embedding cosine similarity & lexical scoring math passed')
}

async function main() {
    await testExtractJson()
    await testGeminiErrorHandling()
    testVectorMath()
    console.log('ALL AI CLIENT UNIT TESTS PASSED')
}

main().catch((err) => {
    console.error(err)
    process.exit(1)
})
