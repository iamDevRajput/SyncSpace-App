const mongoose = require('mongoose')

const meetingActionItemSchema = new mongoose.Schema({
    title: { type: String, required: true, trim: true, maxlength: 200 },
    description: { type: String, default: '' },
    ownerMentioned: { type: String, default: '' },
    deadlineMentioned: { type: String, default: '' },
    priority: { type: String, enum: ['low', 'medium', 'high'], default: 'medium' },
    supportingExcerpt: { type: String, default: '' },
    reviewStatus: { type: String, enum: ['pending', 'approved', 'rejected'], default: 'pending' },
    createdRecordId: { type: mongoose.Schema.Types.ObjectId, ref: 'ActionItem', default: null }
})

const meetingDecisionSchema = new mongoose.Schema({
    title: { type: String, required: true, trim: true, maxlength: 200 },
    description: { type: String, default: '' },
    reasoning: { type: String, default: '' },
    proposedStatus: { type: String, enum: ['proposed', 'confirmed'], default: 'proposed' },
    supportingExcerpt: { type: String, default: '' },
    potentialConflictWith: { type: String, default: '' },
    reviewStatus: { type: String, enum: ['pending', 'approved', 'rejected'], default: 'pending' },
    createdRecordId: { type: mongoose.Schema.Types.ObjectId, ref: 'Decision', default: null }
})

const meetingInsightSchema = new mongoose.Schema({
    type: { type: String, enum: ['blocker', 'risk', 'dependency', 'conflict'], default: 'blocker' },
    severity: { type: String, enum: ['low', 'medium', 'high'], default: 'medium' },
    title: { type: String, required: true, trim: true, maxlength: 200 },
    description: { type: String, default: '' },
    supportingExcerpt: { type: String, default: '' },
    reviewStatus: { type: String, enum: ['pending', 'approved', 'rejected'], default: 'pending' },
    createdRecordId: { type: mongoose.Schema.Types.ObjectId, ref: 'WorkspaceInsight', default: null }
})

const meetingSchema = new mongoose.Schema({
    workspace: {
        type: mongoose.Schema.Types.ObjectId,
        ref: 'Workspace',
        required: true
    },
    createdBy: {
        type: mongoose.Schema.Types.ObjectId,
        ref: 'User',
        required: true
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
    title: {
        type: String,
        required: true,
        trim: true,
        maxlength: 200
    },
    sourceType: {
        type: String,
        enum: ['paste', 'txt', 'md', 'pdf', 'audio'],
        default: 'paste'
    },
    originalFileName: {
        type: String,
        default: ''
    },
    transcriptText: {
        type: String,
        required: true
    },
    transcriptHash: {
        type: String,
        default: ''
    },
    status: {
        type: String,
        enum: ['processing', 'ready_for_review', 'reviewed', 'failed'],
        default: 'processing'
    },
    extractionMode: {
        type: String,
        enum: ['gemini', 'fallback'],
        default: 'fallback'
    },
    participants: { type: [String], default: [] },
    summary: { type: String, default: '' },
    discussionTopics: { type: [String], default: [] },
    unresolvedQuestions: { type: [String], default: [] },
    extractedActionItems: { type: [meetingActionItemSchema], default: [] },
    extractedDecisions: { type: [meetingDecisionSchema], default: [] },
    extractedInsights: { type: [meetingInsightSchema], default: [] },
    errorMessage: { type: String, default: '' }
}, { timestamps: true })

meetingSchema.index({ workspace: 1, createdAt: -1 })
meetingSchema.index({ workspace: 1, transcriptHash: 1 })

module.exports = mongoose.model('Meeting', meetingSchema)
