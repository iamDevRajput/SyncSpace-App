const mongoose = require('mongoose')

const knowledgeEdgeSchema = new mongoose.Schema({
    workspace: {
        type: mongoose.Schema.Types.ObjectId,
        ref: 'Workspace',
        required: true
    },
    edgeKey: {
        type: String,
        required: true,
        trim: true
    },
    sourceNodeKey: {
        type: String,
        required: true
    },
    targetNodeKey: {
        type: String,
        required: true
    },
    relationshipType: {
        type: String,
        enum: [
            'DECIDED_IN',
            'ASSIGNED_TO',
            'CREATED_FROM',
            'DEPENDS_ON',
            'BLOCKED_BY',
            'SUPERSEDES',
            'CONTRADICTS',
            'DISCUSSED_IN',
            'RELATED_TO',
            'APPROVED_BY'
        ],
        required: true
    },
    sourceNote: {
        type: mongoose.Schema.Types.ObjectId,
        ref: 'Note',
        default: null
    },
    sourceEntityType: {
        type: String,
        default: ''
    },
    sourceEntityId: {
        type: mongoose.Schema.Types.ObjectId,
        default: null
    },
    confidence: {
        type: Number,
        default: 1,
        min: 0,
        max: 1
    },
    verificationStatus: {
        type: String,
        enum: ['verified', 'inferred', 'pending_review'],
        default: 'verified'
    },
    evidence: {
        type: String,
        default: '',
        maxlength: 500
    }
}, { timestamps: true })

knowledgeEdgeSchema.index({ workspace: 1, edgeKey: 1 }, { unique: true })
knowledgeEdgeSchema.index({ workspace: 1, sourceNodeKey: 1 })
knowledgeEdgeSchema.index({ workspace: 1, targetNodeKey: 1 })

module.exports = mongoose.model('KnowledgeEdge', knowledgeEdgeSchema)
