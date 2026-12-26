const mongoose = require('mongoose')

const communitySchema = new mongoose.Schema({
    name: {
        type: String,
        required: true,
        trim: true,
        maxlength: 80
    },
    slug: {
        type: String,
        required: true,
        unique: true,
        lowercase: true,
        trim: true,
        maxlength: 80
    },
    description: {
        type: String,
        trim: true,
        maxlength: 600,
        default: ''
    },
    category: {
        type: String,
        enum: ['engineering', 'dsa_placement', 'mern', 'ai_ml', 'college', 'general'],
        default: 'general',
        index: true
    },
    visibility: {
        type: String,
        enum: ['public', 'private'],
        default: 'public',
        index: true
    },
    owner: {
        type: mongoose.Schema.Types.ObjectId,
        ref: 'User',
        required: true
    },
    memberCount: {
        type: Number,
        default: 1,
        min: 0
    },
    isArchived: {
        type: Boolean,
        default: false
    }
}, { timestamps: true })

communitySchema.index({ name: 'text', description: 'text' })

module.exports = mongoose.model('Community', communitySchema)
