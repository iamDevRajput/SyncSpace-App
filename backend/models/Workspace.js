const mongoose = require('mongoose')

const DOMAIN_ENUM = ['software_dev', 'college_project', 'small_business', 'research']

const memberSchema = new mongoose.Schema({
    user: {
        type: mongoose.Schema.Types.ObjectId,
        ref: 'User',
        required: true
    },
    role: {
        type: String,
        enum: ['owner', 'admin', 'member'],
        default: 'member'
    },
    joinedAt: {
        type: Date,
        default: Date.now
    }
}, { _id: false })

const workspaceSchema = new mongoose.Schema({
    name: {
        type: String,
        required: true,
        trim: true,
        maxlength: 100
    },
    description: {
        type: String,
        default: '',
        trim: true,
        maxlength: 500
    },
    primaryDomain: {
        type: String,
        enum: DOMAIN_ENUM,
        default: 'software_dev'
    },
    additionalDomains: {
        type: [{
            type: String,
            enum: DOMAIN_ENUM
        }],
        default: []
    },
    enabledModules: {
        tasks: { type: Boolean, default: true },
        decisions: { type: Boolean, default: true },
        conflicts: { type: Boolean, default: true },
        knowledge: { type: Boolean, default: true }
    },
    aiConfig: {
        customTerminology: {
            type: [String],
            default: []
        },
        extractionStrictness: {
            type: String,
            enum: ['balanced', 'strict', 'exploratory'],
            default: 'balanced'
        }
    },
    owner: {
        type: mongoose.Schema.Types.ObjectId,
        ref: 'User',
        required: true,
        index: true
    },
    members: {
        type: [memberSchema],
        default: []
    },
    inviteCode: {
        type: String,
        required: true,
        unique: true,
        uppercase: true,
        trim: true
    },
    archived: {
        type: Boolean,
        default: false
    }
}, { timestamps: true })

workspaceSchema.index({ 'members.user': 1, archived: 1 })

module.exports = mongoose.model('Workspace', workspaceSchema)
module.exports.DOMAIN_ENUM = DOMAIN_ENUM
