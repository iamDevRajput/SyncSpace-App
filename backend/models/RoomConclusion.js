const mongoose = require('mongoose')

const roomConclusionSchema = new mongoose.Schema({
    roomId: {
        type: String,
        required: true,
        trim: true,
        uppercase: true,
        index: true
    },
    note: {
        type: mongoose.Schema.Types.ObjectId,
        ref: 'Note',
        required: true,
        index: true
    },
    workspace: {
        type: mongoose.Schema.Types.ObjectId,
        ref: 'Workspace',
        default: null,
        index: true
    },
    conversation: {
        type: mongoose.Schema.Types.ObjectId,
        ref: 'Conversation',
        required: true,
        index: true
    },
    scope: {
        type: String,
        enum: ['room', 'workspace', 'selected'],
        default: 'room'
    },
    generatedBy: {
        type: mongoose.Schema.Types.ObjectId,
        ref: 'User',
        required: true
    },
    status: {
        type: String,
        enum: ['draft', 'approved', 'dismissed'],
        default: 'draft',
        index: true
    },
    approvedBy: {
        type: mongoose.Schema.Types.ObjectId,
        ref: 'User',
        default: null
    },
    approvedAt: {
        type: Date,
        default: null
    },
    conclusion: {
        type: mongoose.Schema.Types.Mixed,
        required: true
    },
    citations: {
        type: [mongoose.Schema.Types.Mixed],
        default: []
    },
    retrievalMeta: {
        type: mongoose.Schema.Types.Mixed,
        default: {}
    }
}, { timestamps: true })

roomConclusionSchema.index({ roomId: 1, status: 1, createdAt: -1 })

module.exports = mongoose.model('RoomConclusion', roomConclusionSchema)
