const Workspace = require('../models/Workspace')
const { hasWorkspaceAccess } = require('./workspaceAccess')

const normalizeRoomId = (roomId) =>
    typeof roomId === 'string' ? roomId.trim().toUpperCase() : ''

const hasNoteAccess = (note, userId) => {
    const uid = userId?.toString()
    const isOwner = Boolean(uid && note.owner?.toString() === uid)
    const isCollaborator = Boolean(
        uid && (note.collaborators || []).some((id) => id.toString() === uid)
    )
    return { isOwner, isCollaborator, allowed: isOwner || isCollaborator }
}

const hasNoteOrWorkspaceAccess = async (note, userId) => {
    const base = hasNoteAccess(note, userId)
    if (base.allowed) return { ...base, viaWorkspace: false }

    if (note.workspace && userId) {
        const ws = await Workspace.findById(note.workspace).select('owner members archived')
        if (ws && !ws.archived && hasWorkspaceAccess(ws, userId)) {
            return { ...base, allowed: true, viaWorkspace: true }
        }
    }
    return { ...base, viaWorkspace: false }
}

module.exports = { normalizeRoomId, hasNoteAccess, hasNoteOrWorkspaceAccess }
