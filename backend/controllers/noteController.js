const Note = require('../models/Note')
const { normalizeRoomId, hasNoteAccess } = require('../utils/noteAccess')

const createNote = async (req, res) => {
    try {
        const userId = req.user?.id
        const title = typeof req.body.title === 'string' ? req.body.title.trim() : ''
        const content = typeof req.body.content === 'string' ? req.body.content : ''

        if (!title) {
            return res.status(400).json({ message: 'Title is required' })
        }

        const roomId = Math.random().toString(36).substring(2, 8).toUpperCase()

        const note = await Note.create({
            title,
            content,
            owner: userId || null,
            collaborators: [],
            roomId
        })
        return res.status(201).json({ note })
    } catch (error) {
        console.error('Create Note Error', error)
        return res.status(500).json({ message: 'Unable to create note' })
    }
}

const getAllNotes = async (req, res) => {
    try {
        const userId = req.user?.id
        if (!userId) {
            return res.status(200).json([])
        }

        const notes = await Note.find({
            $or: [{ owner: userId }, { collaborators: userId }]
        }).sort({ updatedAt: -1 })

        return res.status(200).json(notes)
    } catch (error) {
        console.error('Get Notes Error', error)
        return res.status(500).json({ message: 'Unable to fetch notes' })
    }
}

const getNoteById = async (req, res) => {
    try {
        const userId = req.user?.id
        const roomId = normalizeRoomId(req.params.roomId)

        const note = await Note.findOne({ roomId })
        if (!note) {
            return res.status(404).json({ message: 'Note not found or deleted' })
        }

        if (!hasNoteAccess(note, userId).allowed) {
            return res.status(403).json({ message: 'Access denied. Join this room first.' })
        }

        return res.status(200).json(note)
    } catch (error) {
        console.error('Get NoteById error', error)
        return res.status(500).json({ message: 'Unable to fetch note' })
    }
}

const updateNote = async (req, res) => {
    try {
        const userId = req.user?.id
        const roomId = normalizeRoomId(req.params.roomId)

        const note = await Note.findOne({ roomId })
        if (!note) {
            return res.status(404).json({ message: 'Note not found' })
        }

        if (!hasNoteAccess(note, userId).allowed) {
            return res.status(403).json({ message: 'Access denied, Invalid Credentials' })
        }

        if (typeof req.body.title === 'string' && req.body.title.trim()) {
            note.title = req.body.title.trim()
        }
        if (typeof req.body.content === 'string') {
            note.content = req.body.content
        }

        await note.save()
        return res.status(200).json(note)
    } catch (error) {
        console.error('Update Note Error', error)
        return res.status(500).json({ message: 'Unable to update note' })
    }
}

const deleteNote = async (req, res) => {
    try {
        const userId = req.user?.id
        const roomId = normalizeRoomId(req.params.roomId)

        const note = await Note.findOne({ roomId })
        if (!note) {
            return res.status(404).json({ message: 'Note not found' })
        }

        if (!hasNoteAccess(note, userId).isOwner) {
            return res.status(403).json({ message: 'Only owner can delete this note' })
        }

        await note.deleteOne({ roomId })
        return res.status(200).json({ message: 'Note deleted successfully' })
    } catch (error) {
        console.error('Delete Note Error', error)
        return res.status(500).json({ message: 'Unable to delete note' })
    }
}

const joinRoom = async (req, res) => {
    try {
        const userId = req.user?.id
        const roomId = normalizeRoomId(req.body.roomId)

        if (!userId) {
            return res.status(401).json({ message: 'Please login to join room' })
        }

        if (!roomId) {
            return res.status(400).json({ message: 'Room code is required' })
        }

        const note = await Note.findOne({ roomId })
        if (!note) {
            return res.status(404).json({ message: 'Room not found - check your room ID' })
        }

        if (hasNoteAccess(note, userId).allowed) {
            return res.status(200).json({ message: 'Already in room', roomId: note.roomId })
        }

        note.collaborators.push(userId)
        await note.save()

        return res.status(200).json({ message: 'Joined successfully', roomId: note.roomId })
    } catch (error) {
        console.error('Join Room Error', error)
        return res.status(500).json({ message: 'Unable to join room' })
    }
}

module.exports = { createNote, updateNote, getAllNotes, getNoteById, deleteNote, joinRoom }
