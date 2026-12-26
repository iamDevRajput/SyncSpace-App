const mongoose = require('mongoose')

const projectHealthSnapshotSchema = new mongoose.Schema({
    workspace: {
        type: mongoose.Schema.Types.ObjectId,
        ref: 'Workspace',
        required: true
    },
    score: {
        type: Number,
        required: true,
        min: 0,
        max: 100
    },
    statusLabel: {
        type: String,
        enum: ['healthy', 'watch', 'at_risk', 'critical'],
        required: true
    },
    breakdown: {
        taskExecution: { type: Number, default: 0 },
        blockerControl: { type: Number, default: 0 },
        decisionClarity: { type: Number, default: 0 },
        ownershipCoverage: { type: Number, default: 0 }
    },
    metrics: {
        totalTasks: { type: Number, default: 0 },
        completedTasks: { type: Number, default: 0 },
        pendingTasks: { type: Number, default: 0 },
        overdueTasks: { type: Number, default: 0 },
        unassignedTasks: { type: Number, default: 0 },
        activeBlockers: { type: Number, default: 0 },
        unresolvedRisks: { type: Number, default: 0 },
        pendingDecisionApprovals: { type: Number, default: 0 },
        decisionConflicts: { type: Number, default: 0 },
        upcomingDeadlines: { type: Number, default: 0 }
    },
    recommendations: { type: [String], default: [] },
    aiAssessment: { type: String, default: '' },
    assessmentMode: { type: String, enum: ['gemini', 'deterministic'], default: 'deterministic' }
}, { timestamps: true })

projectHealthSnapshotSchema.index({ workspace: 1, createdAt: -1 })

module.exports = mongoose.model('ProjectHealthSnapshot', projectHealthSnapshotSchema)
