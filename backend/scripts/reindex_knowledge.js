require('dotenv').config()
const mongoose = require('mongoose')
const Note = require('../models/Note')
const KnowledgeChunk = require('../models/KnowledgeChunk')
const { getActiveEmbeddingConfig, isEmbeddingConfigured, generateEmbedding } = require('../ai/services/embeddingService')
const { hashContent, chunkText } = require('../ai/services/retrievalService')
const { tokenizeText } = require('../ai/services/embeddingService')

const args = process.argv.slice(2)
const isDryRun = args.includes('--dry-run')
const isForce = args.includes('--force')
const wsArg = args.find((a) => a.startsWith('--workspace='))
const workspaceFilter = wsArg ? wsArg.split('=')[1] : null

async function runMigration() {
    if (!process.env.MONGO_URI) {
        console.error('MONGO_URI is required')
        process.exit(1)
    }

    await mongoose.connect(process.env.MONGO_URI)
    const active = getActiveEmbeddingConfig()
    console.log(`Re-index config: model=${active.model}, dimensions=${active.dimensions}, geminiConfigured=${isEmbeddingConfigured()}, dryRun=${isDryRun}, force=${isForce}`)

    const query = { workspace: workspaceFilter || { $ne: null }, archived: { $ne: true } }
    const notes = await Note.find(query).select('_id title content roomId workspace lastIndexedHash')
    console.log(`Found ${notes.length} workspace notes to inspect`)

    let updatedChunks = 0
    let skippedNotes = 0
    let failedChunks = 0

    for (const note of notes) {
        const contentHash = hashContent(note.title, note.content)
        const existingChunks = await KnowledgeChunk.find({ sourceNote: note._id })
        const needsReembed =
            isForce ||
            existingChunks.length === 0 ||
            existingChunks.some(
                (c) =>
                    c.contentHash !== contentHash ||
                    (isEmbeddingConfigured() &&
                        (c.embeddingModel !== active.model || c.embeddingDimensions !== active.dimensions))
            )

        if (!needsReembed) {
            skippedNotes++
            continue
        }

        const pieces = chunkText(note.content)
        if (isDryRun) {
            console.log(`[DRY-RUN] Would re-embed note "${note.title}" (${note.roomId}): ${pieces.length} chunks`)
            continue
        }

        // Safe per-chunk replacement: keep old embedding until new embedding succeeds!
        for (let i = 0; i < pieces.length; i++) {
            const textForEmbed = `${note.title || 'Untitled'}\n${pieces[i]}`
            const existing = existingChunks.find((c) => c.chunkIndex === i)

            if (!isEmbeddingConfigured()) {
                await KnowledgeChunk.findOneAndUpdate(
                    { workspace: note.workspace, sourceNote: note._id, chunkIndex: i },
                    {
                        $set: {
                            sourceRoomId: note.roomId,
                            noteTitle: note.title || 'Untitled',
                            text: pieces[i],
                            contentHash,
                            tokens: tokenizeText(textForEmbed)
                        }
                    },
                    { upsert: true }
                )
                updatedChunks++
                continue
            }

            const result = await generateEmbedding(textForEmbed)
            if (result.embedding.length !== active.dimensions) {
                console.warn(`Skipped replacing chunk ${note.roomId}#${i}: embedding failed or dimension mismatch (got ${result.embedding.length})`)
                failedChunks++
                if (existing) continue
                continue
            }

            await KnowledgeChunk.findOneAndUpdate(
                { workspace: note.workspace, sourceNote: note._id, chunkIndex: i },
                {
                    $set: {
                        sourceRoomId: note.roomId,
                        noteTitle: note.title || 'Untitled',
                        text: pieces[i],
                        contentHash,
                        embedding: result.embedding,
                        embeddingModel: result.model,
                        embeddingDimensions: result.dimensions,
                        tokens: tokenizeText(textForEmbed)
                    }
                },
                { upsert: true }
            )
            updatedChunks++
        }

        // Only prune trailing stale chunks if no chunk failed replacement
        if (failedChunks === 0) {
            await KnowledgeChunk.deleteMany({ sourceNote: note._id, chunkIndex: { $gte: pieces.length } })
            await Note.updateOne({ _id: note._id }, { $set: { lastIndexedHash: contentHash } })
        }
    }

    console.log(`Migration summary: updatedChunks=${updatedChunks}, skippedNotes=${skippedNotes}, failedChunks=${failedChunks}`)
    await mongoose.connection.close()
}

runMigration().catch(async (err) => {
    console.error('Migration failed:', err.message)
    await mongoose.connection.close().catch(() => {})
    process.exit(1)
})
