const crypto = require('crypto')

const DEFAULT_EMBEDDING_MODEL = 'gemini-embedding-2'
const DEFAULT_EMBEDDING_DIMENSIONS = 768
const MAX_CACHE_ENTRIES = 200

const embeddingCache = new Map()

const STOP_WORDS = new Set([
    'the', 'and', 'for', 'that', 'this', 'with', 'are', 'was', 'were', 'have', 'has',
    'had', 'not', 'but', 'from', 'they', 'will', 'would', 'about', 'what', 'which',
    'when', 'where', 'who', 'how', 'can', 'could', 'should', 'into', 'our', 'your',
    'been', 'being', 'more', 'some', 'such', 'only', 'than', 'then', 'them', 'also',
    'all', 'any', 'use', 'used', 'using', 'its', 'via', 'per', 'there', 'here'
])

const isEmbeddingConfigured = () => Boolean(process.env.GEMINI_API_KEY?.trim())

const getActiveEmbeddingConfig = () => {
    const model = process.env.GEMINI_EMBEDDING_MODEL?.trim() || DEFAULT_EMBEDDING_MODEL
    const rawDim = parseInt(process.env.GEMINI_EMBEDDING_DIMENSIONS, 10)
    const dimensions = Number.isFinite(rawDim) && rawDim >= 128 && rawDim <= 3072
        ? rawDim
        : DEFAULT_EMBEDDING_DIMENSIONS
    return { model, dimensions }
}

const tokenizeText = (text) => {
    if (!text || typeof text !== 'string') return []
    const words = text
        .toLowerCase()
        .replace(/[^a-z0-9\s]/g, ' ')
        .split(/\s+/)
        .filter((w) => w.length > 2 && !STOP_WORDS.has(w))
    return [...new Set(words)].slice(0, 120)
}

const cosineSimilarity = (vecA, vecB) => {
    if (!Array.isArray(vecA) || !Array.isArray(vecB) || vecA.length === 0 || vecA.length !== vecB.length) {
        return 0
    }
    let dot = 0
    let normA = 0
    let normB = 0
    for (let i = 0; i < vecA.length; i++) {
        dot += vecA[i] * vecB[i]
        normA += vecA[i] * vecA[i]
        normB += vecB[i] * vecB[i]
    }
    if (normA === 0 || normB === 0) return 0
    return dot / (Math.sqrt(normA) * Math.sqrt(normB))
}

const lexicalSimilarity = (queryTokens, docTokens, rawText = '') => {
    if (!queryTokens.length || !docTokens.length) return 0
    const docSet = new Set(docTokens)
    let hits = 0
    for (const token of queryTokens) {
        if (docSet.has(token)) {
            hits += 1
        } else if (rawText.toLowerCase().includes(token)) {
            hits += 0.5
        }
    }
    return hits / Math.sqrt(queryTokens.length * Math.max(1, docTokens.length * 0.25))
}

const hashForCache = (model, dimensions, text) =>
    crypto.createHash('sha256').update(`${model}:${dimensions}:${text}`).digest('hex')

const generateEmbedding = async (text) => {
    const apiKey = process.env.GEMINI_API_KEY?.trim()
    if (!apiKey || !text?.trim()) {
        return { embedding: [], model: '', dimensions: 0, cached: false }
    }

    const truncated = text.slice(0, 6000)
    const { model, dimensions } = getActiveEmbeddingConfig()
    const cacheKey = hashForCache(model, dimensions, truncated)

    if (embeddingCache.has(cacheKey)) {
        const hit = embeddingCache.get(cacheKey)
        return {
            embedding: hit.embedding,
            model: hit.model,
            dimensions: hit.embedding.length,
            cached: true
        }
    }

    const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:embedContent?key=${encodeURIComponent(apiKey)}`

    const controller = new AbortController()
    const timeout = setTimeout(() => controller.abort(), 15000)
    try {
        const res = await fetch(endpoint, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            signal: controller.signal,
            body: JSON.stringify({
                model: `models/${model}`,
                outputDimensionality: dimensions,
                content: { parts: [{ text: truncated }] }
            })
        })
        if (!res.ok) return { embedding: [], model: '', dimensions: 0, cached: false }
        const data = await res.json().catch(() => ({}))
        const values = data?.embedding?.values
        if (!Array.isArray(values) || values.length === 0) {
            return { embedding: [], model: '', dimensions: 0, cached: false }
        }

        if (embeddingCache.size >= MAX_CACHE_ENTRIES) {
            const oldestKey = embeddingCache.keys().next().value
            embeddingCache.delete(oldestKey)
        }
        embeddingCache.set(cacheKey, { embedding: values, model })

        return { embedding: values, model, dimensions: values.length, cached: false }
    } catch {
        return { embedding: [], model: '', dimensions: 0, cached: false }
    } finally {
        clearTimeout(timeout)
    }
}

module.exports = {
    DEFAULT_EMBEDDING_MODEL,
    DEFAULT_EMBEDDING_DIMENSIONS,
    isEmbeddingConfigured,
    getActiveEmbeddingConfig,
    tokenizeText,
    cosineSimilarity,
    lexicalSimilarity,
    generateEmbedding
}
