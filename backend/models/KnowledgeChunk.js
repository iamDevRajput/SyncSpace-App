const mongoose = require('mongoose')

const knowledgeChunkSchema = new mongoose.Schema({
    workspace: {
        type: mongoose.Schema.Types.ObjectId,
        ref: 'Workspace',
        default: null,
        index: true
    },
    sourceNote: {
        type: mongoose.Schema.Types.ObjectId,
        ref: 'Note',
        required: true,
        index: true
    },
    sourceRoomId: {
        type: String,
        required: true,
        uppercase: true,
        trim: true
    },
    noteTitle: {
        type: String,
        default: 'Untitled'
    },
    chunkIndex: {
        type: Number,
        required: true
    },
    text: {
        type: String,
        required: true
    },
    contentHash: {
        type: String,
        required: true,
        index: true
    },
    embedding: {
        type: [Number],
        default: []
    },
    embeddingModel: {
        type: String,
        default: ''
    },
    embeddingDimensions: {
        type: Number,
        default: 0
    },
    tokens: {
        type: [String],
        default: []
    }
}, { timestamps: true })

knowledgeChunkSchema.index({ workspace: 1, sourceNote: 1, chunkIndex: 1 }, { unique: true })
knowledgeChunkSchema.index({ workspace: 1, tokens: 1 })

module.exports = mongoose.model('KnowledgeChunk', knowledgeChunkSchema)
