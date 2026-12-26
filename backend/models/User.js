const mongoose = require('mongoose')

const userSchema = new mongoose.Schema({
    name: {
        type : String,
        required: true,
        trim: true
    },
    email: {
        type: String,
        required: true,
        unique: true,
        lowercase: true
    },
    password: {
        type: String,
        required: false,
        default: null
    },
    platformRole: {
        type: String,
        enum: ['user', 'super_admin'],
        default: 'user',
        index: true
    },
    accountStatus: {
        type: String,
        enum: ['active', 'suspended'],
        default: 'active',
        index: true
    },
    lastLoginAt: {
        type: Date,
        default: null
    },
    lastSeenAt: {
        type: Date,
        default: null
    },
    tokenVersion: {
        type: Number,
        default: 0
    }
}, { timestamps: true })

module.exports = mongoose.model('User', userSchema)