const mongoose = require('mongoose')

const aiJobSchema = new mongoose.Schema({
    workspace: {
        type: mongoose.Schema.Types.ObjectId,
        ref: 'Workspace',
        default: null,
        index: true
    },
    sourceNote: {
        type: mongoose.Schema.Types.ObjectId,
        ref: 'Note',
        default: null,
        index: true
    },
    jobType: {
        type: String,
        enum: ['extract_all', 'index_knowledge', 'detect_conflicts'],
        required: true
    },
    contentHash: {
        type: String,
        default: '',
        index: true
    },
    status: {
        type: String,
        enum: ['queued', 'running', 'completed', 'failed', 'skipped'],
        default: 'queued'
    },
    mode: {
        type: String,
        enum: ['gemini', 'fallback'],
        default: 'fallback'
    },
    summary: {
        tasksCreated: { type: Number, default: 0 },
        decisionsCreated: { type: Number, default: 0 },
        insightsCreated: { type: Number, default: 0 },
        chunksIndexed: { type: Number, default: 0 }
    },
    error: {
        type: String,
        default: ''
    },
    triggeredBy: {
        type: mongoose.Schema.Types.ObjectId,
        ref: 'User',
        default: null
    }
}, { timestamps: true })

aiJobSchema.index({ workspace: 1, createdAt: -1 })

module.exports = mongoose.model('AIJob', aiJobSchema)
