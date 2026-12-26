const mongoose = require('mongoose')

const conversationSchema = new mongoose.Schema({
    type: {
        type: String,
        enum: ['dm', 'group', 'room_group', 'workspace_channel', 'meeting_chat', 'community_channel'],
        required: true,
        index: true
    },
    title: {
        type: String,
        trim: true,
        maxlength: 120,
        default: ''
    },
    description: {
        type: String,
        trim: true,
        maxlength: 400,
        default: ''
    },
    // Sorted "userId1_userId2" for 1:1 DMs to guarantee uniqueness
    dmKey: {
        type: String,
        sparse: true,
        unique: true
    },
    workspace: {
        type: mongoose.Schema.Types.ObjectId,
        ref: 'Workspace',
        default: null,
        index: true
    },
    roomId: {
        type: String,
        trim: true,
        uppercase: true,
        default: undefined
    },
    note: {
        type: mongoose.Schema.Types.ObjectId,
        ref: 'Note',
        default: null,
        index: true
    },
    meeting: {
        type: mongoose.Schema.Types.ObjectId,
        ref: 'Meeting',
        default: null,
        index: true
    },
    community: {
        type: mongoose.Schema.Types.ObjectId,
        ref: 'Community',
        default: null,
        index: true
    },
    channelSlug: {
        type: String,
        trim: true,
        lowercase: true,
        default: ''
    },
    isAnnouncementOnly: {
        type: Boolean,
        default: false
    },
    createdBy: {
        type: mongoose.Schema.Types.ObjectId,
        ref: 'User',
        default: null
    },
    pinnedMessages: [{
        type: mongoose.Schema.Types.ObjectId,
        ref: 'Message'
    }],
    lastMessageAt: {
        type: Date,
        default: Date.now,
        index: true
    },
    lastMessagePreview: {
        type: String,
        default: ''
    },
    lastMessageSenderName: {
        type: String,
        default: ''
    }
}, { timestamps: true })

conversationSchema.index({ workspace: 1, channelSlug: 1 })
conversationSchema.index({ community: 1, channelSlug: 1 })
conversationSchema.index(
    { roomId: 1, type: 1 },
    { unique: true, partialFilterExpression: { type: 'room_group', roomId: { $type: 'string' } } }
)

module.exports = mongoose.model('Conversation', conversationSchema)
