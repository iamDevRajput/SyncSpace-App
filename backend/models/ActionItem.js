const mongoose = require('mongoose')

const historyEntrySchema = new mongoose.Schema({
    action: { type: String, required: true },
    by: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
    note: { type: String, default: '' },
    at: { type: Date, default: Date.now }
}, { _id: false })

const actionItemSchema = new mongoose.Schema({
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
        maxlength: 1000
    },
    supportingText: {
        type: String,
        default: '',
        maxlength: 1000
    },
    assignedTo: {
        type: mongoose.Schema.Types.ObjectId,
        ref: 'User',
        default: null
    },
    assignedNameMentioned: {
        type: String,
        default: '',
        trim: true,
        maxlength: 100
    },
    dueDateText: {
        type: String,
        default: '',
        trim: true,
        maxlength: 100
    },
    dueDate: {
        type: Date,
        default: null
    },
    priority: {
        type: String,
        enum: ['low', 'medium', 'high', 'unspecified'],
        default: 'unspecified'
    },
    status: {
        type: String,
        enum: ['pending', 'in_progress', 'completed', 'blocked'],
        default: 'pending',
        index: true
    },
    dependencies: {
        type: [String],
        default: []
    },
    aiConfidence: {
        type: Number,
        min: 0,
        max: 1,
        default: 0.5
    },
    approvalStatus: {
        type: String,
        enum: ['pending_review', 'approved', 'rejected'],
        default: 'pending_review',
        index: true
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
    history: {
        type: [historyEntrySchema],
        default: []
    },
    createdBy: {
        type: mongoose.Schema.Types.ObjectId,
        ref: 'User',
        default: null
    }
}, { timestamps: true })

actionItemSchema.index({ workspace: 1, approvalStatus: 1, status: 1 })
actionItemSchema.index({ workspace: 1, dueDate: 1 })

module.exports = mongoose.model('ActionItem', actionItemSchema)
