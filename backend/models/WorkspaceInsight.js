const mongoose = require('mongoose')

const workspaceInsightSchema = new mongoose.Schema({
    workspace: {
        type: mongoose.Schema.Types.ObjectId,
        ref: 'Workspace',
        default: null,
        index: true
    },
    sourceNote: {
        type: mongoose.Schema.Types.ObjectId,
        ref: 'Note',
        required: true,
        index: true
    },
    sourceRoomId: {
        type: String,
        required: true,
        uppercase: true,
        trim: true
    },
    type: {
        type: String,
        enum: ['blocker', 'risk', 'conflict', 'dependency', 'duplicate'],
        required: true,
        index: true
    },
    severity: {
        type: String,
        enum: ['low', 'medium', 'high'],
        default: 'medium'
    },
    title: {
        type: String,
        required: true,
        trim: true,
        maxlength: 200
    },
    description: {
        type: String,
        default: '',
        maxlength: 2000
    },
    supportingEvidence: {
        type: String,
        default: '',
        maxlength: 1000
    },
    relatedDecision: {
        type: mongoose.Schema.Types.ObjectId,
        ref: 'Decision',
        default: null
    },
    relatedNote: {
        type: mongoose.Schema.Types.ObjectId,
        ref: 'Note',
        default: null
    },
    relatedRoomId: {
        type: String,
        default: '',
        uppercase: true,
        trim: true
    },
    status: {
        type: String,
        enum: ['open', 'acknowledged', 'resolved', 'dismissed'],
        default: 'open',
        index: true
    },
    approvalStatus: {
        type: String,
        enum: ['pending_review', 'confirmed', 'dismissed'],
        default: 'pending_review'
    },
    aiConfidence: {
        type: Number,
        min: 0,
        max: 1,
        default: 0.5
    },
    sourceType: {
        type: String,
        enum: ['ai_extracted', 'fallback_extracted', 'manual'],
        default: 'manual'
    },
    fingerprint: {
        type: String,
        default: '',
        index: true
    }
}, { timestamps: true })

workspaceInsightSchema.index({ workspace: 1, type: 1, status: 1 })

module.exports = mongoose.model('WorkspaceInsight', workspaceInsightSchema)
