const mongoose = require('mongoose')

const decisionSchema = new mongoose.Schema({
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
    reasoning: {
        type: String,
        default: '',
        maxlength: 1500
    },
    alternativesConsidered: {
        type: [String],
        default: []
    },
    rejectedAlternatives: {
        type: [String],
        default: []
    },
    supportingEvidence: {
        type: String,
        default: '',
        maxlength: 1000
    },
    decisionDate: {
        type: Date,
        default: Date.now
    },
    peopleInvolved: {
        type: [String],
        default: []
    },
    status: {
        type: String,
        enum: ['proposed', 'confirmed', 'rejected', 'superseded', 'under_review'],
        default: 'proposed',
        index: true
    },
    approvalStatus: {
        type: String,
        enum: ['pending_review', 'approved', 'rejected'],
        default: 'pending_review',
        index: true
    },
    aiConfidence: {
        type: Number,
        min: 0,
        max: 1,
        default: 0.5
    },
    supersededBy: {
        type: mongoose.Schema.Types.ObjectId,
        ref: 'Decision',
        default: null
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
    },
    createdBy: {
        type: mongoose.Schema.Types.ObjectId,
        ref: 'User',
        default: null
    }
}, { timestamps: true })

decisionSchema.index({ workspace: 1, status: 1, decisionDate: -1 })

module.exports = mongoose.model('Decision', decisionSchema)
