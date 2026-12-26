const mongoose = require('mongoose')

const segmentSchema = new mongoose.Schema({
    index: { type: Number, required: true },
    startSec: { type: Number, required: true },
    endSec: { type: Number, required: true },
    status: {
        type: String,
        enum: ['pending', 'processing', 'completed', 'failed'],
        default: 'pending'
    },
    transcript: { type: String, default: '' },
    errorMessage: { type: String, default: '' },
    tempPath: { type: String, default: '' }
}, { _id: false })

const transcriptionJobSchema = new mongoose.Schema({
    user: {
        type: mongoose.Schema.Types.ObjectId,
        ref: 'User',
        required: true,
        index: true
    },
    workspace: {
        type: mongoose.Schema.Types.ObjectId,
        ref: 'Workspace',
        default: null
    },
    roomId: {
        type: String,
        default: ''
    },
    audioHash: {
        type: String,
        required: true,
        index: true
    },
    language: {
        type: String,
        default: 'auto'
    },
    durationSeconds: {
        type: Number,
        default: 0
    },
    totalSegments: {
        type: Number,
        default: 0
    },
    completedSegments: {
        type: Number,
        default: 0
    },
    failedSegments: {
        type: Number,
        default: 0
    },
    progressPct: {
        type: Number,
        default: 0,
        min: 0,
        max: 100
    },
    status: {
        type: String,
        enum: ['queued', 'segmenting', 'processing', 'completed', 'partial_failed', 'failed', 'cancelled'],
        default: 'queued'
    },
    segments: {
        type: [segmentSchema],
        default: []
    },
    mergedTranscript: {
        type: String,
        default: ''
    },
    detectedLanguage: {
        type: String,
        default: 'unknown'
    },
    wordCount: {
        type: Number,
        default: 0
    },
    isIncomplete: {
        type: Boolean,
        default: false
    },
    model: {
        type: String,
        default: 'gemini-transcribe-1'
    },
    errorMessage: {
        type: String,
        default: ''
    },
    tempDir: {
        type: String,
        default: ''
    }
}, { timestamps: true })

transcriptionJobSchema.index({ user: 1, audioHash: 1, language: 1, createdAt: -1 })

module.exports = mongoose.model('TranscriptionJob', transcriptionJobSchema)
