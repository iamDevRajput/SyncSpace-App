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
    },
    displayName: {
        type: String,
        trim: true,
        maxlength: 80,
        default: ''
    },
    bio: {
        type: String,
        trim: true,
        maxlength: 500,
        default: ''
    },
    designation: {
        type: String,
        trim: true,
        maxlength: 100,
        default: ''
    },
    avatarUrl: {
        type: String,
        default: ''
    },
    location: {
        type: String,
        trim: true,
        maxlength: 80,
        default: ''
    },
    username: {
        type: String,
        trim: true,
        lowercase: true,
        sparse: true,
        unique: true,
        minlength: 3,
        maxlength: 30
    },
    profileVisibility: {
        type: String,
        enum: ['public', 'members_only', 'private'],
        default: 'public'
    },
    showInSearch: {
        type: Boolean,
        default: true
    },
    showLastSeen: {
        type: Boolean,
        default: true
    },
    blockedUsers: [{
        type: mongoose.Schema.Types.ObjectId,
        ref: 'User'
    }]
}, { timestamps: true })

module.exports = mongoose.model('User', userSchema)