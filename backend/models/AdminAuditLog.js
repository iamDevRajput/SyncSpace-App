const mongoose = require('mongoose')

const adminAuditLogSchema = new mongoose.Schema({
    actor: {
        type: mongoose.Schema.Types.ObjectId,
        ref: 'User',
        required: true
    },
    actorEmail: {
        type: String,
        default: ''
    },
    action: {
        type: String,
        required: true,
        trim: true,
        maxlength: 100
    },
    targetType: {
        type: String,
        enum: ['User', 'Workspace', 'AIJob', 'PlatformSetting', 'System'],
        default: 'System'
    },
    targetId: {
        type: String,
        default: ''
    },
    ipAddress: {
        type: String,
        default: ''
    },
    metadata: {
        type: mongoose.Schema.Types.Mixed,
        default: {}
    }
}, { timestamps: true })

adminAuditLogSchema.index({ createdAt: -1 })
adminAuditLogSchema.index({ action: 1, createdAt: -1 })
adminAuditLogSchema.index({ targetId: 1, createdAt: -1 })

module.exports = mongoose.model('AdminAuditLog', adminAuditLogSchema)
