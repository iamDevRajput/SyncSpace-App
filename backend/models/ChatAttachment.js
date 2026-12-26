const mongoose = require('mongoose')

const chatAttachmentSchema = new mongoose.Schema({
    owner: {
        type: mongoose.Schema.Types.ObjectId,
        ref: 'User',
        required: true
    },
    conversation: {
        type: mongoose.Schema.Types.ObjectId,
        ref: 'Conversation',
        required: true,
        index: true
    },
    originalName: {
        type: String,
        required: true,
        maxlength: 200
    },
    mimeType: {
        type: String,
        required: true
    },
    sizeBytes: {
        type: Number,
        required: true
    },
    storagePath: {
        type: String,
        required: true
    },
    sha256: {
        type: String,
        default: ''
    },
    isVoiceMessage: {
        type: Boolean,
        default: false
    },
    durationSeconds: {
        type: Number,
        default: 0
    },
    transcript: {
        type: String,
        default: ''
    }
}, { timestamps: true })

chatAttachmentSchema.index({ conversation: 1, createdAt: -1 })

module.exports = mongoose.model('ChatAttachment', chatAttachmentSchema)
