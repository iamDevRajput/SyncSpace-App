const Note = require('../models/Note')
const Workspace = require('../models/Workspace')
const { normalizeRoomId, hasNoteAccess, hasNoteOrWorkspaceAccess } = require('../utils/noteAccess')
const { isValidObjectId, hasWorkspaceAccess } = require('../utils/workspaceAccess')
const { recordWorkspaceActivity } = require('../services/activityService')
const { syncWorkspaceMemoryGraph } = require('../services/memoryGraphService')

const createNote = async (req, res) => {
    try {
        const userId = req.user?.id
        const title = typeof req.body.title === 'string' ? req.body.title.trim() : ''
        const content = typeof req.body.content === 'string' ? req.body.content : ''
        const rawWorkspaceId = req.body.workspaceId || req.body.workspace || null

        if (!title) {
            return res.status(400).json({ message: 'Title is required' })
        }

        let workspaceId = null
        if (rawWorkspaceId) {
            if (!userId) {
                return res.status(401).json({ message: 'Sign in required to create workspace notes' })
            }
            if (!isValidObjectId(rawWorkspaceId)) {
                return res.status(400).json({ message: 'Invalid workspace ID' })
            }
            const workspace = await Workspace.findOne({ _id: rawWorkspaceId, archived: false })
                .select('owner members')
            if (!workspace || !hasWorkspaceAccess(workspace, userId)) {
                return res.status(403).json({ message: 'Access denied for this workspace' })
            }
            workspaceId = workspace._id
        }

        const roomId = Math.random().toString(36).substring(2, 8).toUpperCase()

        const note = await Note.create({
            title,
            content,
            owner: userId || null,
            collaborators: [],
            roomId,
            workspace: workspaceId
        })
        if (workspaceId) {
            Promise.all([
                recordWorkspaceActivity({
                    workspaceId,
                    actorId: userId,
                    eventType: 'note_created',
                    entityType: 'Note',
                    entityId: note._id,
                    sourceNoteId: note._id,
                    sourceRoomId: note.roomId,
                    title: `Note created: ${note.title}`,
                    summary: content.slice(0, 180)
                }),
                syncWorkspaceMemoryGraph(workspaceId)
            ]).catch(() => {})
        }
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

        const query = { archived: { $ne: true } }
        if (req.query.workspaceId) {
            if (req.query.workspaceId === 'personal') {
                query.workspace = null
                query.$or = [{ owner: userId }, { collaborators: userId }]
            } else {
                if (!isValidObjectId(req.query.workspaceId)) {
                    return res.status(400).json({ message: 'Invalid workspace ID' })
                }
                const workspace = await Workspace.findOne({ _id: req.query.workspaceId, archived: false })
                    .select('owner members')
                if (!workspace || !hasWorkspaceAccess(workspace, userId)) {
                    return res.status(403).json({ message: 'Access denied for this workspace' })
                }
                query.workspace = workspace._id
            }
        } else {
            const memberWorkspaces = await Workspace.find({
                archived: false,
                $or: [{ owner: userId }, { 'members.user': userId }]
            }).select('_id')
            const wsIds = memberWorkspaces.map((w) => w._id)
            query.$or = [
                { owner: userId },
                { collaborators: userId },
                ...(wsIds.length > 0 ? [{ workspace: { $in: wsIds } }] : [])
            ]
        }

        const notes = await Note.find(query).sort({ updatedAt: -1 })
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

        const access = await hasNoteOrWorkspaceAccess(note, userId)
        if (!access.allowed) {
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

        const access = await hasNoteOrWorkspaceAccess(note, userId)
        if (!access.allowed) {
            return res.status(403).json({ message: 'Access denied, Invalid Credentials' })
        }

        if (typeof req.body.title === 'string' && req.body.title.trim()) {
            note.title = req.body.title.trim()
        }
        if (typeof req.body.content === 'string') {
            note.content = req.body.content
        }
        if (req.body.workspaceId && isValidObjectId(req.body.workspaceId)) {
            const ws = await Workspace.findOne({ _id: req.body.workspaceId, archived: false })
                .select('owner members')
            if (ws && hasWorkspaceAccess(ws, userId) && access.isOwner) {
                note.workspace = ws._id
            }
        }

        await note.save()
        if (note.workspace) {
            recordWorkspaceActivity({
                workspaceId: note.workspace,
                actorId: userId,
                eventType: 'note_updated',
                entityType: 'Note',
                entityId: note._id,
                sourceNoteId: note._id,
                sourceRoomId: note.roomId,
                title: `Note updated: ${note.title}`,
                summary: (note.content || '').slice(0, 180),
                dedupeWindowMs: 15 * 60 * 1000
            }).catch(() => {})
        }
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

        const access = await hasNoteOrWorkspaceAccess(note, userId)
        if (access.allowed) {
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
