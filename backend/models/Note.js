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
    }
}, { timestamps: true })

module.exports = mongoose.model('Note', noteSchema)
