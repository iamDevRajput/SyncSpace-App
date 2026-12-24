const mongoose = require('mongoose')

const noteSchema = new mongoose.Schema({
    title: {
        type: String,
        required: true,
        trim: true
    },
    content: {
        type: String,
        default: ''
    },
    owner: {
        type: mongoose.Schema.Types.ObjectId,
        ref: 'User',
        required: false,
        default: null
    },
    collaborators: {
        type: [{
            type: mongoose.Schema.Types.ObjectId,
            ref: 'User'
        }],
        default: []
    },
    roomId: {
        type: String,
        required: true,
        unique: true,
        trim: true,
        uppercase: true
    },
    workspace: {
        type: mongoose.Schema.Types.ObjectId,
        ref: 'Workspace',
        default: null,
        index: true
    },
    archived: {
        type: Boolean,
        default: false
    },
    lastIndexedHash: {
        type: String,
        default: ''
    },
    lastExtractedAt: {
        type: Date,
        default: null
    }
}, { timestamps: true })

noteSchema.index({ workspace: 1, updatedAt: -1 })
noteSchema.index({ owner: 1, updatedAt: -1 })

module.exports = mongoose.model('Note', noteSchema)
