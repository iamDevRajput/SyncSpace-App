const mongoose = require('mongoose')

const userReportSchema = new mongoose.Schema({
    reporter: {
        type: mongoose.Schema.Types.ObjectId,
        ref: 'User',
        required: true
    },
    targetType: {
        type: String,
        enum: ['User', 'Message', 'Community'],
        required: true
    },
    targetId: {
        type: String,
        required: true
    },
    reason: {
        type: String,
        required: true,
        trim: true,
        maxlength: 200
    },
    details: {
        type: String,
        trim: true,
        maxlength: 1000,
        default: ''
    },
    status: {
        type: String,
        enum: ['open', 'reviewed', 'dismissed'],
        default: 'open'
    }
}, { timestamps: true })

userReportSchema.index({ status: 1, createdAt: -1 })

module.exports = mongoose.model('UserReport', userReportSchema)
