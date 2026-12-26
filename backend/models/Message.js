const mongoose = require('mongoose')

const reactionSchema = new mongoose.Schema({
    emoji: { type: String, required: true, maxlength: 16 },
    users: [{ type: mongoose.Schema.Types.ObjectId, ref: 'User' }]
}, { _id: false })

const messageSchema = new mongoose.Schema({
    conversation: {
        type: mongoose.Schema.Types.ObjectId,
        ref: 'Conversation',
        required: true,
        index: true
    },
    sender: {
        type: mongoose.Schema.Types.ObjectId,
        ref: 'User',
        required: true
    },
    messageType: {
        type: String,
        enum: ['text', 'voice', 'file', 'system'],
        default: 'text'
    },
    content: {
        type: String,
        trim: true,
        maxlength: 8000,
        default: ''
    },
    attachments: [{
        type: mongoose.Schema.Types.ObjectId,
        ref: 'ChatAttachment'
    }],
    replyTo: {
        type: mongoose.Schema.Types.ObjectId,
        ref: 'Message',
        default: null
    },
    forwardedFrom: {
        type: mongoose.Schema.Types.ObjectId,
        ref: 'Message',
        default: null
    },
    mentions: [{
        type: mongoose.Schema.Types.ObjectId,
        ref: 'User'
    }],
    reactions: {
        type: [reactionSchema],
        default: []
    },
    idempotencyKey: {
        type: String,
        default: undefined
    },
    voiceTranscript: {
        type: String,
        default: ''
    },
    voiceDurationSec: {
        type: Number,
        default: 0
    },
    editedAt: {
        type: Date,
        default: null
    },
    deletedAt: {
        type: Date,
        default: null
    }
}, { timestamps: true })

messageSchema.index({ conversation: 1, createdAt: -1 })
messageSchema.index(
    { conversation: 1, idempotencyKey: 1 },
    { unique: true, partialFilterExpression: { idempotencyKey: { $type: 'string' } } }
)
messageSchema.index({ content: 'text', voiceTranscript: 'text' })

module.exports = mongoose.model('Message', messageSchema)
