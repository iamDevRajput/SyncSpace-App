const mongoose = require('mongoose')

const workspaceActivitySchema = new mongoose.Schema({
    workspace: {
        type: mongoose.Schema.Types.ObjectId,
        ref: 'Workspace',
        required: true
    },
    actor: {
        type: mongoose.Schema.Types.ObjectId,
        ref: 'User',
        default: null
    },
    actorName: {
        type: String,
        default: 'System'
    },
    eventType: {
        type: String,
        enum: [
            'note_created',
            'note_updated',
            'task_created',
            'task_assigned',
            'task_completed',
            'decision_created',
            'decision_confirmed',
            'decision_superseded',
            'blocker_detected',
            'conflict_detected',
            'insight_resolved',
            'meeting_processed',
            'simulation_created',
            'graph_synced',
            'member_joined'
        ],
        required: true
    },
    category: {
        type: String,
        enum: ['discussions', 'tasks', 'decisions', 'blockers', 'meetings', 'system'],
        default: 'system'
    },
    entityType: {
        type: String,
        enum: ['Note', 'ActionItem', 'Decision', 'WorkspaceInsight', 'Meeting', 'DecisionSimulation', 'Workspace', 'KnowledgeNode'],
        required: true
    },
    entityId: {
        type: mongoose.Schema.Types.ObjectId,
        default: null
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
        trim: true
    },
    summary: {
        type: String,
        default: ''
    },
    targetUsers: [{
        type: mongoose.Schema.Types.ObjectId,
        ref: 'User'
    }],
    priorityScore: {
        type: Number,
        default: 50,
        min: 0,
        max: 100
    },
    dedupeKey: {
        type: String,
        default: ''
    },
    metadata: {
        type: mongoose.Schema.Types.Mixed,
        default: {}
    }
}, { timestamps: true })

workspaceActivitySchema.index({ workspace: 1, createdAt: -1 })
workspaceActivitySchema.index({ workspace: 1, category: 1, createdAt: -1 })
workspaceActivitySchema.index({ workspace: 1, dedupeKey: 1, createdAt: -1 })

module.exports = mongoose.model('WorkspaceActivity', workspaceActivitySchema)
