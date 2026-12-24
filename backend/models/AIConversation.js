const mongoose = require('mongoose')

const citationSchema = new mongoose.Schema({
    type: {
        type: String,
        enum: ['note', 'decision', 'task', 'insight'],
        default: 'note'
    },
    id: { type: String, default: '' },
    roomId: { type: String, default: '' },
    title: { type: String, default: '' },
    snippet: { type: String, default: '' }
}, { _id: false })

const messageSchema = new mongoose.Schema({
    role: {
        type: String,
        enum: ['user', 'assistant'],
        required: true
    },
    content: {
        type: String,
        required: true
    },
    citations: {
        type: [citationSchema],
        default: []
    },
    createdAt: {
        type: Date,
        default: Date.now
    }
}, { _id: false })

const aiConversationSchema = new mongoose.Schema({
    workspace: {
        type: mongoose.Schema.Types.ObjectId,
        ref: 'Workspace',
        default: null,
        index: true
    },
    sourceNote: {
        type: mongoose.Schema.Types.ObjectId,
        ref: 'Note',
        default: null,
        index: true
    },
    user: {
        type: mongoose.Schema.Types.ObjectId,
        ref: 'User',
        required: true,
        index: true
    },
    scope: {
        type: String,
        enum: ['note', 'workspace'],
        default: 'workspace'
    },
    messages: {
        type: [messageSchema],
        default: []
    }
}, { timestamps: true })

module.exports = mongoose.model('AIConversation', aiConversationSchema)
