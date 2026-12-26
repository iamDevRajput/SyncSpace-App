const mongoose = require('mongoose')

const conversationMemberSchema = new mongoose.Schema({
    conversation: {
        type: mongoose.Schema.Types.ObjectId,
        ref: 'Conversation',
        required: true
    },
    user: {
        type: mongoose.Schema.Types.ObjectId,
        ref: 'User',
        required: true
    },
    role: {
        type: String,
        enum: ['owner', 'admin', 'moderator', 'member'],
        default: 'member'
    },
    muted: {
        type: Boolean,
        default: false
    },
    archived: {
        type: Boolean,
        default: false
    },
    unreadCount: {
        type: Number,
        default: 0,
        min: 0
    },
    lastReadAt: {
        type: Date,
        default: Date.now
    },
    lastReadMessageId: {
        type: mongoose.Schema.Types.ObjectId,
        ref: 'Message',
        default: null
    }
}, { timestamps: true })

conversationMemberSchema.index({ conversation: 1, user: 1 }, { unique: true })
conversationMemberSchema.index({ user: 1, archived: 1, updatedAt: -1 })

module.exports = mongoose.model('ConversationMember', conversationMemberSchema)
