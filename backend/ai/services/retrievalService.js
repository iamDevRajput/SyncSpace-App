const crypto = require('crypto')
const KnowledgeChunk = require('../../models/KnowledgeChunk')
const Note = require('../../models/Note')
const Decision = require('../../models/Decision')
const ActionItem = require('../../models/ActionItem')
const WorkspaceInsight = require('../../models/WorkspaceInsight')
const {
    tokenizeText,
    cosineSimilarity,
    lexicalSimilarity,
    generateEmbedding,
    isEmbeddingConfigured,
    getActiveEmbeddingConfig
} = require('./embeddingService')
const { recordAiUsage } = require('./usageLogger')

const CHUNK_MAX_CHARS = 900
const CHUNK_OVERLAP_CHARS = 120

const hashContent = (title, content) =>
    crypto
        .createHash('sha256')
        .update(`${title || ''}\n---\n${content || ''}`)
        .digest('hex')

const chunkText = (text) => {
    const cleaned = (text || '').trim()
    if (!cleaned) return []
    if (cleaned.length <= CHUNK_MAX_CHARS) return [cleaned]

    const chunks = []
    let start = 0
    while (start < cleaned.length) {
        let end = Math.min(cleaned.length, start + CHUNK_MAX_CHARS)
        if (end < cleaned.length) {
            const breakIdx = cleaned.lastIndexOf('\n', end)
            const spaceIdx = cleaned.lastIndexOf(' ', end)
            if (breakIdx > start + 300) end = breakIdx
            else if (spaceIdx > start + 300) end = spaceIdx
        }
        const piece = cleaned.slice(start, end).trim()
        if (piece) chunks.push(piece)
        if (end >= cleaned.length) break
        start = Math.max(start + 1, end - CHUNK_OVERLAP_CHARS)
    }
    return chunks.slice(0, 40)
}

const indexNoteForKnowledge = async (note, { force = false } = {}) => {
    if (!note || !note.workspace) return { skipped: true, chunksIndexed: 0 }

    const contentHash = hashContent(note.title, note.content)
    if (!force && note.lastIndexedHash === contentHash) {
        const existingCount = await KnowledgeChunk.countDocuments({ sourceNote: note._id })
        if (existingCount > 0) {
            return { skipped: true, chunksIndexed: existingCount, contentHash }
        }
    }

    const pieces = chunkText(note.content)
    await KnowledgeChunk.deleteMany({ sourceNote: note._id })

    if (pieces.length === 0) {
        await Note.updateOne({ _id: note._id }, { $set: { lastIndexedHash: contentHash } })
        return { skipped: false, chunksIndexed: 0, contentHash }
    }

    const docs = []
    for (let i = 0; i < pieces.length; i++) {
        const chunkBody = pieces[i]
        const textForEmbed = `${note.title || 'Untitled'}\n${chunkBody}`
        const { embedding, model, dimensions } = isEmbeddingConfigured()
            ? await generateEmbedding(textForEmbed)
            : { embedding: [], model: '', dimensions: 0 }

        docs.push({
            workspace: note.workspace,
            sourceNote: note._id,
            sourceRoomId: note.roomId,
            noteTitle: note.title || 'Untitled',
            chunkIndex: i,
            text: chunkBody,
            contentHash,
            embedding,
            embeddingModel: model,
            embeddingDimensions: dimensions,
            tokens: tokenizeText(textForEmbed)
        })
    }

    await KnowledgeChunk.insertMany(docs)
    await Note.updateOne({ _id: note._id }, { $set: { lastIndexedHash: contentHash } })

    return { skipped: false, chunksIndexed: docs.length, contentHash }
}

const searchWorkspaceKnowledge = async ({ workspaceId, query, limit = 8 }) => {
    const queryTokens = tokenizeText(query)
    if (!query?.trim()) return []

    const activeEmbed = getActiveEmbeddingConfig()
    const queryVec = isEmbeddingConfigured()
        ? (await generateEmbedding(query)).embedding
        : []

    // Optional Atlas Vector Search path when explicitly configured
    const atlasIndex = process.env.ATLAS_VECTOR_INDEX?.trim()
    let vectorHits = []
    const searchStart = Date.now()
    if (atlasIndex && queryVec.length === activeEmbed.dimensions) {
        try {
            vectorHits = await KnowledgeChunk.aggregate([
                {
                    $vectorSearch: {
                        index: atlasIndex,
                        path: 'embedding',
                        queryVector: queryVec,
                        numCandidates: 40,
                        limit,
                        filter: {
                            workspace: workspaceId,
                            embeddingModel: activeEmbed.model,
                            embeddingDimensions: activeEmbed.dimensions
                        }
                    }
                },
                {
                    $project: {
                        sourceNote: 1,
                        sourceRoomId: 1,
                        noteTitle: 1,
                        text: 1,
                        score: { $meta: 'vectorSearchScore' }
                    }
                }
            ])
            recordAiUsage({
                workspace: workspaceId,
                operation: 'vector_search',
                requestedModel: activeEmbed.model,
                returnedModel: atlasIndex,
                mode: 'gemini',
                durationMs: Date.now() - searchStart,
                status: 'ok'
            })
        } catch {
            recordAiUsage({
                workspace: workspaceId,
                operation: 'vector_search',
                requestedModel: activeEmbed.model,
                returnedModel: atlasIndex,
                mode: 'fallback',
                durationMs: Date.now() - searchStart,
                status: 'error'
            })
            vectorHits = []
        }
    }

    // Standard permission-aware MongoDB query scoped strictly to workspaceId
    const [chunks, decisions, tasks, insights] = await Promise.all([
        vectorHits.length > 0
            ? Promise.resolve([])
            : KnowledgeChunk.find({ workspace: workspaceId })
                .select('sourceNote sourceRoomId noteTitle text embedding embeddingModel embeddingDimensions tokens')
                .limit(200),
        Decision.find({ workspace: workspaceId, approvalStatus: { $ne: 'rejected' } })
            .select('title description reasoning supportingEvidence status sourceRoomId decisionDate')
            .limit(80),
        ActionItem.find({ workspace: workspaceId, approvalStatus: { $ne: 'rejected' } })
            .select('title description supportingText status assignedNameMentioned dueDateText sourceRoomId')
            .limit(80),
        WorkspaceInsight.find({ workspace: workspaceId, status: { $ne: 'dismissed' } })
            .select('type severity title description supportingEvidence sourceRoomId relatedRoomId')
            .limit(80)
    ])

    const results = []

    if (vectorHits.length > 0) {
        for (const hit of vectorHits) {
            results.push({
                type: 'note',
                id: hit.sourceNote?.toString() || '',
                roomId: hit.sourceRoomId,
                title: hit.noteTitle || 'Untitled',
                snippet: hit.text.slice(0, 420),
                score: Number((hit.score || 0).toFixed(3)),
                retrievalMethod: 'atlas_vector'
            })
        }
    } else {
        for (const chunk of chunks) {
            // Never mix vectors from different embedding models or dimensions
            const modelMatches =
                queryVec.length > 0 &&
                chunk.embeddingModel === activeEmbed.model &&
                chunk.embeddingDimensions === activeEmbed.dimensions &&
                chunk.embedding?.length === queryVec.length

            const semScore = modelMatches
                ? cosineSimilarity(queryVec, chunk.embedding)
                : 0
            const lexScore = lexicalSimilarity(queryTokens, chunk.tokens || [], `${chunk.noteTitle} ${chunk.text}`)
            const score = modelMatches ? (semScore * 0.7 + lexScore * 0.3) : lexScore
            if (score >= 0.25) {
                results.push({
                    type: 'note',
                    id: chunk.sourceNote?.toString() || '',
                    roomId: chunk.sourceRoomId,
                    title: chunk.noteTitle || 'Untitled',
                    snippet: chunk.text.slice(0, 420),
                    score: Number(score.toFixed(3)),
                    retrievalMethod: modelMatches ? 'hybrid_embedding' : 'lexical'
                })
            }
        }
    }

    for (const d of decisions) {
        const text = `${d.title} ${d.description} ${d.reasoning} ${d.supportingEvidence}`
        const score = lexicalSimilarity(queryTokens, tokenizeText(text), text)
        const boost = /decision|decided|why|architecture|choose|chose|reject/i.test(query) ? 0.2 : 0
        if (score + boost >= 0.3) {
            results.push({
                type: 'decision',
                id: d._id.toString(),
                roomId: d.sourceRoomId,
                title: `[${d.status}] ${d.title}`,
                snippet: `${d.reasoning || d.description || d.supportingEvidence}`.slice(0, 420),
                score: Number((score + boost).toFixed(3)),
                retrievalMethod: 'lexical'
            })
        }
    }

    for (const t of tasks) {
        const text = `${t.title} ${t.description} ${t.supportingText} ${t.assignedNameMentioned} ${t.dueDateText}`
        const score = lexicalSimilarity(queryTokens, tokenizeText(text), text)
        const boost = /task|todo|deadline|due|assign|unassigned|pending|overdue|owner|who/i.test(query) ? 0.25 : 0
        if (score + boost >= 0.32) {
            results.push({
                type: 'task',
                id: t._id.toString(),
                roomId: t.sourceRoomId,
                title: `[${t.status}] ${t.title}`,
                snippet: `${t.assignedNameMentioned ? `Mentioned: ${t.assignedNameMentioned}. ` : ''}${t.dueDateText ? `Due: ${t.dueDateText}. ` : ''}${t.supportingText || t.description}`.slice(0, 420),
                score: Number((score + boost).toFixed(3)),
                retrievalMethod: 'lexical'
            })
        }
    }

    for (const ins of insights) {
        const text = `${ins.title} ${ins.description} ${ins.supportingEvidence}`
        const score = lexicalSimilarity(queryTokens, tokenizeText(text), text)
        const boost = /blocker|blocked|risk|conflict|contradict|issue|problem/i.test(query) ? 0.25 : 0
        if (score + boost >= 0.32) {
            results.push({
                type: 'insight',
                id: ins._id.toString(),
                roomId: ins.sourceRoomId,
                title: `[${ins.type}] ${ins.title}`,
                snippet: `${ins.description || ins.supportingEvidence}`.slice(0, 420),
                score: Number((score + boost).toFixed(3)),
                retrievalMethod: 'lexical'
            })
        }
    }

    // Deduplicate identical note+snippet pairs and rank highest first
    results.sort((a, b) => b.score - a.score)
    const seen = new Set()
    const finalItems = []
    for (const item of results) {
        const key = `${item.type}:${item.roomId}:${item.title}:${item.snippet.slice(0, 60)}`
        if (seen.has(key)) continue
        seen.add(key)
        finalItems.push(item)
        if (finalItems.length >= limit) break
    }
    return finalItems
}

module.exports = {
    hashContent,
    chunkText,
    indexNoteForKnowledge,
    searchWorkspaceKnowledge
}
