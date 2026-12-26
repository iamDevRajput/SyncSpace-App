const mongoose = require('mongoose')

const platformSettingSchema = new mongoose.Schema({
    key: {
        type: String,
        default: 'global',
        unique: true,
        immutable: true
    },
    featureFlags: {
        registrationsEnabled: { type: Boolean, default: true },
        meetingUploadsEnabled: { type: Boolean, default: true },
        simulationsEnabled: { type: Boolean, default: true },
        memoryGraphEnabled: { type: Boolean, default: true },
        briefingsEnabled: { type: Boolean, default: true },
        projectHealthEnabled: { type: Boolean, default: true }
    },
    usageLimits: {
        perUserAiDailyLimit: { type: Number, default: 0, min: 0 },
        perWorkspaceAiDailyLimit: { type: Number, default: 0, min: 0 }
    },
    maintenanceMode: {
        enabled: { type: Boolean, default: false },
        message: {
            type: String,
            default: 'SyncSpace is undergoing scheduled maintenance. Please check back shortly.',
            maxlength: 400
        }
    },
    updatedBy: {
        type: mongoose.Schema.Types.ObjectId,
        ref: 'User',
        default: null
    }
}, { timestamps: true })

module.exports = mongoose.model('PlatformSetting', platformSettingSchema)
