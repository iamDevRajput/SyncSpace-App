const mongoose = require('mongoose')
const Workspace = require('../models/Workspace')

const normalizeInviteCode = (code) =>
    typeof code === 'string' ? code.trim().toUpperCase() : ''

const generateInviteCode = () =>
    Math.random().toString(36).substring(2, 10).toUpperCase()

const isValidObjectId = (id) => Boolean(id && mongoose.Types.ObjectId.isValid(id))

const getWorkspaceRole = (workspace, userId) => {
    const uid = userId?.toString()
    if (!uid || !workspace) return null
    if (workspace.owner?.toString() === uid) return 'owner'
    const member = (workspace.members || []).find(
        (m) => (m.user?._id || m.user)?.toString() === uid
    )
    return member ? member.role : null
}

const hasWorkspaceAccess = (workspace, userId) => Boolean(getWorkspaceRole(workspace, userId))

const canManageWorkspace = (workspace, userId) => {
    const role = getWorkspaceRole(workspace, userId)
    return role === 'owner' || role === 'admin'
}

const loadAuthorizedWorkspace = async (workspaceId, userId) => {
    if (!isValidObjectId(workspaceId)) {
        return { error: 'Invalid workspace ID', status: 400 }
    }
    const workspace = await Workspace.findOne({ _id: workspaceId, archived: false })
        .populate('members.user', 'name email')
        .populate('owner', 'name email')

    if (!workspace) {
        return { error: 'Workspace not found', status: 404 }
    }
    const role = getWorkspaceRole(workspace, userId)
    if (!role) {
        return { error: 'Access denied for this workspace', status: 403 }
    }
    return { workspace, role }
}

module.exports = {
    normalizeInviteCode,
    generateInviteCode,
    isValidObjectId,
    getWorkspaceRole,
    hasWorkspaceAccess,
    canManageWorkspace,
    loadAuthorizedWorkspace
}
