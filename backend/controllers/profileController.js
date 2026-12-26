const bcrypt = require('bcryptjs')
const jwt = require('jsonwebtoken')
const User = require('../models/User')
const Workspace = require('../models/Workspace')
const { sendSuccess, sendError } = require('../utils/apiResponse')
const { getWorkspaceRole } = require('../utils/workspaceAccess')

const ALLOWED_AVATAR_RE = /^(https?:\/\/|data:image\/(png|jpeg|jpg|webp|gif);base64,)/i
const MAX_AVATAR_CHARS = 350000

const computeProfileCompletion = (user) => {
    const checks = [
        Boolean(user.name?.trim()),
        Boolean(user.displayName?.trim()),
        Boolean(user.bio?.trim()),
        Boolean(user.designation?.trim()),
        Boolean(user.avatarUrl?.trim()),
        Boolean(user.location?.trim())
    ]
    const done = checks.filter(Boolean).length
    return Math.round((done / checks.length) * 100)
}

const formatSafeProfile = (user) => ({
    id: user._id.toString(),
    name: user.name,
    displayName: user.displayName || '',
    email: user.email,
    bio: user.bio || '',
    designation: user.designation || '',
    avatarUrl: user.avatarUrl || '',
    location: user.location || '',
    platformRole: user.platformRole || 'user',
    accountStatus: user.accountStatus || 'active',
    hasPassword: Boolean(user.password),
    lastLoginAt: user.lastLoginAt || null,
    lastSeenAt: user.lastSeenAt || null,
    createdAt: user.createdAt || null,
    profileCompletion: computeProfileCompletion(user)
})

const getMyProfile = async (req, res) => {
    try {
        const user = await User.findById(req.user.id).lean()
        if (!user) return sendError(res, 'User not found', 404, 'USER_NOT_FOUND')

        const workspaces = await Workspace.find({
            archived: { $ne: true },
            $or: [{ owner: user._id }, { 'members.user': user._id }]
        })
            .select('name primaryMode owner members createdAt')
            .sort({ updatedAt: -1 })
            .lean()

        const memberships = workspaces.map((ws) => ({
            _id: ws._id,
            name: ws.name,
            primaryMode: ws.primaryMode,
            role: getWorkspaceRole(ws, user._id),
            memberCount: 1 + (ws.members?.length || 0),
            createdAt: ws.createdAt
        }))

        return sendSuccess(res, {
            profile: formatSafeProfile(user),
            workspaces: memberships
        }, 'Profile retrieved')
    } catch (err) {
        console.error('Get profile error:', err.message)
        return sendError(res, 'Failed to load profile', 500, 'PROFILE_LOAD_FAILED')
    }
}

const updateMyProfile = async (req, res) => {
    try {
        const user = await User.findById(req.user.id)
        if (!user) return sendError(res, 'User not found', 404, 'USER_NOT_FOUND')

        // Explicitly block protected fields from client tampering
        const forbiddenKeys = ['platformRole', 'accountStatus', 'tokenVersion', 'email', 'password']
        for (const key of forbiddenKeys) {
            if (Object.prototype.hasOwnProperty.call(req.body || {}, key)) {
                return sendError(res, `Field "${key}" cannot be modified via profile update`, 403, 'PROTECTED_FIELD')
            }
        }

        if (typeof req.body?.name === 'string') {
            const trimmed = req.body.name.trim()
            if (!trimmed) return sendError(res, 'Full name cannot be empty', 400, 'INVALID_NAME')
            user.name = trimmed.slice(0, 120)
        }
        if (typeof req.body?.displayName === 'string') {
            user.displayName = req.body.displayName.trim().slice(0, 80)
        }
        if (typeof req.body?.bio === 'string') {
            user.bio = req.body.bio.trim().slice(0, 500)
        }
        if (typeof req.body?.designation === 'string') {
            user.designation = req.body.designation.trim().slice(0, 100)
        }
        if (typeof req.body?.location === 'string') {
            user.location = req.body.location.trim().slice(0, 80)
        }
        if (typeof req.body?.avatarUrl === 'string') {
            const av = req.body.avatarUrl.trim()
            if (av && (!ALLOWED_AVATAR_RE.test(av) || av.length > MAX_AVATAR_CHARS)) {
                return sendError(res, 'Invalid avatar image format or size (max ~250KB)', 400, 'INVALID_AVATAR')
            }
            user.avatarUrl = av
        }

        await user.save()
        return sendSuccess(res, { profile: formatSafeProfile(user) }, 'Profile updated')
    } catch (err) {
        console.error('Update profile error:', err.message)
        return sendError(res, 'Failed to update profile', 500, 'PROFILE_UPDATE_FAILED')
    }
}

const changeMyPassword = async (req, res) => {
    try {
        const user = await User.findById(req.user.id)
        if (!user) return sendError(res, 'User not found', 404, 'USER_NOT_FOUND')

        const currentPassword = typeof req.body?.currentPassword === 'string' ? req.body.currentPassword : ''
        const newPassword = typeof req.body?.newPassword === 'string' ? req.body.newPassword : ''

        if (newPassword.length < 6) {
            return sendError(res, 'New password must be at least 6 characters', 400, 'WEAK_PASSWORD')
        }

        if (user.password) {
            if (!currentPassword) {
                return sendError(res, 'Current password is required', 400, 'CURRENT_PASSWORD_REQUIRED')
            }
            const ok = await bcrypt.compare(currentPassword, user.password)
            if (!ok) {
                return sendError(res, 'Current password is incorrect', 400, 'INVALID_PASSWORD')
            }
        }

        user.password = await bcrypt.hash(newPassword, 10)
        user.tokenVersion = (user.tokenVersion || 0) + 1
        await user.save()

        const token = jwt.sign(
            { id: user._id, tokenVersion: user.tokenVersion },
            process.env.JWT_SECRET,
            { expiresIn: '7d' }
        )

        return sendSuccess(res, { token }, 'Password updated and other sessions signed out')
    } catch (err) {
        console.error('Change password error:', err.message)
        return sendError(res, 'Failed to change password', 500, 'PASSWORD_CHANGE_FAILED')
    }
}

const revokeOtherSessions = async (req, res) => {
    try {
        const user = await User.findById(req.user.id)
        if (!user) return sendError(res, 'User not found', 404, 'USER_NOT_FOUND')

        user.tokenVersion = (user.tokenVersion || 0) + 1
        await user.save()

        const token = jwt.sign(
            { id: user._id, tokenVersion: user.tokenVersion },
            process.env.JWT_SECRET,
            { expiresIn: '7d' }
        )

        return sendSuccess(res, { token }, 'All other active sessions have been signed out')
    } catch (err) {
        console.error('Revoke other sessions error:', err.message)
        return sendError(res, 'Failed to revoke sessions', 500, 'SESSION_REVOKE_FAILED')
    }
}

module.exports = {
    getMyProfile,
    updateMyProfile,
    changeMyPassword,
    revokeOtherSessions
}
