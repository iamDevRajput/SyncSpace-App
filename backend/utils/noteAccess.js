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

module.exports = { normalizeRoomId, hasNoteAccess }
