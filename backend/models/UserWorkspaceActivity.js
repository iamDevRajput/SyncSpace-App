const mongoose = require('mongoose')

const userWorkspaceActivitySchema = new mongoose.Schema({
    user: {
        type: mongoose.Schema.Types.ObjectId,
        ref: 'User',
        required: true
    },
    workspace: {
        type: mongoose.Schema.Types.ObjectId,
        ref: 'Workspace',
        required: true
    },
    lastVisitedAt: {
        type: Date,
        default: () => new Date(Date.now() - 24 * 60 * 60 * 1000)
    },
    lastBriefingViewedAt: {
        type: Date,
        default: null
    },
    readActivityIds: [{
        type: mongoose.Schema.Types.ObjectId,
        ref: 'WorkspaceActivity'
    }]
}, { timestamps: true })

userWorkspaceActivitySchema.index({ user: 1, workspace: 1 }, { unique: true })

module.exports = mongoose.model('UserWorkspaceActivity', userWorkspaceActivitySchema)
