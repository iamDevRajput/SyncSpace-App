const mongoose = require('mongoose')

const aiUsageSchema = new mongoose.Schema({
    workspace: {
        type: mongoose.Schema.Types.ObjectId,
        ref: 'Workspace',
        default: null,
        index: true
    },
    user: {
        type: mongoose.Schema.Types.ObjectId,
        ref: 'User',
        default: null,
        index: true
    },
    operation: {
        type: String,
        enum: [
            'summarize',
            'assist',
            'titles',
            'chat',
            'extract',
            'conflict_check',
            'embed',
            'rag_ask',
            'vector_search',
            'transcribe',
            'format_transcript',
            'voice_chat'
        ],
        required: true
    },
    requestedModel: { type: String, default: '' },
    returnedModel: { type: String, default: '' },
    mode: {
        type: String,
        enum: ['gemini', 'fallback'],
        default: 'fallback'
    },
    promptTokens: { type: Number, default: 0 },
    candidateTokens: { type: Number, default: 0 },
    totalTokens: { type: Number, default: 0 },
    durationMs: { type: Number, default: 0 },
    status: {
        type: String,
        enum: ['ok', 'fallback', 'error'],
        default: 'ok'
    }
}, { timestamps: true })

aiUsageSchema.index({ workspace: 1, createdAt: -1 })

module.exports = mongoose.model('AIUsage', aiUsageSchema)
