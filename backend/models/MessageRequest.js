const mongoose = require('mongoose')

const messageRequestSchema = new mongoose.Schema({
    fromUser: {
        type: mongoose.Schema.Types.ObjectId,
        ref: 'User',
        required: true
    },
    toUser: {
        type: mongoose.Schema.Types.ObjectId,
        ref: 'User',
        required: true
    },
    status: {
        type: String,
        enum: ['pending', 'accepted', 'rejected', 'blocked'],
        default: 'pending',
        index: true
    },
    initialMessage: {
        type: String,
        trim: true,
        maxlength: 1000,
        required: true
    },
    messageCount: {
        type: Number,
        default: 1
    },
    conversation: {
        type: mongoose.Schema.Types.ObjectId,
        ref: 'Conversation',
        default: null
    }
}, { timestamps: true })

messageRequestSchema.index({ fromUser: 1, toUser: 1 }, { unique: true })
messageRequestSchema.index({ toUser: 1, status: 1, createdAt: -1 })

module.exports = mongoose.model('MessageRequest', messageRequestSchema)
