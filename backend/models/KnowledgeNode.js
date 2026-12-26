const mongoose = require('mongoose')

const knowledgeNodeSchema = new mongoose.Schema({
    workspace: {
        type: mongoose.Schema.Types.ObjectId,
        ref: 'Workspace',
        required: true
    },
    nodeKey: {
        type: String,
        required: true,
        trim: true
    },
    entityType: {
        type: String,
        enum: ['Workspace', 'Note', 'Decision', 'Task', 'TeamMember', 'Blocker', 'Risk', 'Meeting', 'Project', 'KnowledgeChunk'],
        required: true
    },
    entityId: {
        type: mongoose.Schema.Types.ObjectId,
        default: null
    },
    label: {
        type: String,
        required: true,
        trim: true,
        maxlength: 220
    },
    summary: {
        type: String,
        default: '',
        maxlength: 1000
    },
    status: {
        type: String,
        default: 'active'
    },
    sourceNote: {
        type: mongoose.Schema.Types.ObjectId,
        ref: 'Note',
        default: null
    },
    sourceRoomId: {
        type: String,
        default: ''
    },
    ownerMember: {
        type: mongoose.Schema.Types.ObjectId,
        ref: 'User',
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
    isOrphan: {
        type: Boolean,
        default: false
    },
    isOutdated: {
        type: Boolean,
        default: false
    },
    entityCreatedAt: {
        type: Date,
        default: Date.now
    },
    metadata: {
        type: mongoose.Schema.Types.Mixed,
        default: {}
    }
}, { timestamps: true })

knowledgeNodeSchema.index({ workspace: 1, nodeKey: 1 }, { unique: true })
knowledgeNodeSchema.index({ workspace: 1, entityType: 1, status: 1 })

module.exports = mongoose.model('KnowledgeNode', knowledgeNodeSchema)
