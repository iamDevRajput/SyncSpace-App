const mongoose = require('mongoose')

const notificationSchema = new mongoose.Schema({
    user: {
        type: mongoose.Schema.Types.ObjectId,
        ref: 'User',
        required: true
    },
    type: {
        type: String,
        enum: ['message', 'mention', 'reply', 'message_request', 'workspace_announcement', 'meeting', 'community'],
        required: true
    },
    title: {
        type: String,
        required: true,
        maxlength: 180
    },
    body: {
        type: String,
        default: '',
        maxlength: 400
    },
    link: {
        type: String,
        default: ''
    },
    isRead: {
        type: Boolean,
        default: false
    },
    metadata: {
        type: mongoose.Schema.Types.Mixed,
        default: {}
    }
}, { timestamps: true })

notificationSchema.index({ user: 1, isRead: 1, createdAt: -1 })

module.exports = mongoose.model('Notification', notificationSchema)
