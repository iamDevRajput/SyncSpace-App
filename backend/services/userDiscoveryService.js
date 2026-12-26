const mongoose = require('mongoose')
const User = require('../models/User')
const Message = require('../models/Message')
const Community = require('../models/Community')
const UserReport = require('../models/UserReport')

const REPORT_TARGET_MAP = {
    user: 'User',
    message: 'Message',
    community: 'Community'
}

const RESERVED_USERNAMES = new Set([
    'admin', 'super_admin', 'superadmin', 'syncspace', 'support',
    'system', 'root', 'api', 'inbox', 'communities', 'settings', 'help'
])

const USERNAME_RE = /^[a-z0-9_]{3,30}$/

const normalizeUsername = (raw) => String(raw || '').trim().replace(/^@+/, '').toLowerCase()

const validateUsernameFormat = (username) => {
    if (!USERNAME_RE.test(username)) {
        return 'Username must be 3–30 characters using lowercase letters, numbers, or underscores.'
    }
    if (RESERVED_USERNAMES.has(username)) {
        return 'This username is reserved.'
    }
    return null
}

const suggestUsernameForUser = async (user) => {
    const base = String(user?.name || user?.email?.split('@')[0] || 'user')
        .toLowerCase()
        .replace(/[^a-z0-9_]/g, '_')
        .replace(/_+/g, '_')
        .replace(/^_+|_+$/g, '')
        .slice(0, 20) || 'syncuser'

    const candidates = [base, `${base}_1`, `${base}_${String(user._id).slice(-4)}`]
    for (const c of candidates) {
        if (validateUsernameFormat(c)) continue
        const taken = await User.exists({ username: c })
        if (!taken) return c
    }
    return `user_${String(user._id).slice(-8)}`
}

const checkUsernameAvailability = async (rawUsername, currentUserId = null) => {
    const username = normalizeUsername(rawUsername)
    const err = validateUsernameFormat(username)
    if (err) return { available: false, username, reason: err }

    const existing = await User.findOne({ username }).select('_id').lean()
    if (existing && String(existing._id) !== String(currentUserId || '')) {
        return { available: false, username, reason: 'Username is already taken.' }
    }
    return { available: true, username }
}

const setMyUsername = async (userId, rawUsername) => {
    const check = await checkUsernameAvailability(rawUsername, userId)
    if (!check.available) {
        const err = new Error(check.reason)
        err.status = 400
        throw err
    }

    const user = await User.findByIdAndUpdate(
        userId,
        { $set: { username: check.username } },
        { new: true }
    ).select('name displayName username bio designation avatarUrl profileVisibility showInSearch showLastSeen')

    return user
}

const updatePrivacySettings = async (userId, { profileVisibility, showInSearch, showLastSeen }) => {
    const update = {}
    if (['public', 'members_only', 'private'].includes(profileVisibility)) {
        update.profileVisibility = profileVisibility
    }
    if (typeof showInSearch === 'boolean') update.showInSearch = showInSearch
    if (typeof showLastSeen === 'boolean') update.showLastSeen = showLastSeen

    return User.findByIdAndUpdate(userId, { $set: update }, { new: true })
        .select('username profileVisibility showInSearch showLastSeen')
        .lean()
}

const searchPublicUsers = async (query, currentUserId) => {
    const q = String(query || '').trim().replace(/^@+/, '')
    if (!q || q.length < 2) return []

    const me = await User.findById(currentUserId).select('blockedUsers').lean()
    const blockedSet = new Set((me?.blockedUsers || []).map((id) => String(id)))

    const regex = new RegExp(q.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i')
    const users = await User.find({
        _id: { $ne: currentUserId },
        accountStatus: 'active',
        showInSearch: { $ne: false },
        profileVisibility: { $ne: 'private' },
        $or: [{ username: regex }, { name: regex }, { displayName: regex }]
    })
        .select('name displayName username bio designation avatarUrl lastSeenAt showLastSeen blockedUsers')
        .limit(20)
        .lean()

    // Never expose email or internal details in discovery
    return users
        .filter((u) => {
            if (blockedSet.has(String(u._id))) return false
            const theirBlocked = (u.blockedUsers || []).map(String)
            return !theirBlocked.includes(String(currentUserId))
        })
        .map((u) => ({
            id: String(u._id),
            name: u.displayName || u.name,
            username: u.username || '',
            bio: u.bio || '',
            designation: u.designation || '',
            avatarUrl: u.avatarUrl || '',
            lastSeenAt: u.showLastSeen !== false ? u.lastSeenAt : null
        }))
}

const getPublicProfile = async (rawUsername) => {
    const username = normalizeUsername(rawUsername)
    const user = await User.findOne({ username, accountStatus: 'active' })
        .select('name displayName username bio designation avatarUrl profileVisibility showLastSeen lastSeenAt')
        .lean()
    if (!user || user.profileVisibility === 'private') return null

    return {
        username: user.username,
        name: user.displayName || user.name,
        bio: user.bio || '',
        designation: user.designation || '',
        avatarUrl: user.avatarUrl || '',
        lastSeenAt: user.showLastSeen !== false ? user.lastSeenAt : null
    }
}

const blockUser = async (currentUserId, targetUserId) => {
    if (String(currentUserId) === String(targetUserId)) {
        const err = new Error('Cannot block yourself')
        err.status = 400
        throw err
    }
    await User.updateOne({ _id: currentUserId }, { $addToSet: { blockedUsers: targetUserId } })
    return { blocked: true, targetUserId }
}

const unblockUser = async (currentUserId, targetUserId) => {
    await User.updateOne({ _id: currentUserId }, { $pull: { blockedUsers: targetUserId } })
    return { blocked: false, targetUserId }
}

const reportTarget = async ({ reporterId, targetType, targetId, reason, details }) => {
    const normalizedType = REPORT_TARGET_MAP[String(targetType || 'User').trim().toLowerCase()]
    if (!normalizedType) {
        const err = new Error('Unsupported targetType. Allowed values: User, Message, Community.')
        err.status = 400
        err.code = 'INVALID_REPORT_TARGET_TYPE'
        throw err
    }

    const normalizedId = String(targetId || '').trim()
    if (!mongoose.Types.ObjectId.isValid(normalizedId)) {
        const err = new Error('Invalid targetId')
        err.status = 400
        err.code = 'INVALID_REPORT_TARGET'
        throw err
    }

    if (normalizedType === 'User' && normalizedId === String(reporterId)) {
        const err = new Error('You cannot report your own account')
        err.status = 400
        err.code = 'SELF_REPORT_NOT_ALLOWED'
        throw err
    }

    const TargetModel = normalizedType === 'User'
        ? User
        : normalizedType === 'Message'
            ? Message
            : Community
    const exists = await TargetModel.exists({ _id: normalizedId })
    if (!exists) {
        const err = new Error(`${normalizedType} target not found`)
        err.status = 404
        err.code = 'REPORT_TARGET_NOT_FOUND'
        throw err
    }

    const existingOpen = await UserReport.findOne({
        reporter: reporterId,
        targetType: normalizedType,
        targetId: normalizedId,
        status: 'open'
    }).lean()
    if (existingOpen) {
        const err = new Error('You already have an open report for this target')
        err.status = 409
        err.code = 'DUPLICATE_REPORT'
        throw err
    }

    const report = await UserReport.create({
        reporter: reporterId,
        targetType: normalizedType,
        targetId: normalizedId,
        reason: String(reason || 'Inappropriate behavior').trim().slice(0, 200) || 'Inappropriate behavior',
        details: String(details || '').trim().slice(0, 1000)
    })
    return report
}

module.exports = {
    normalizeUsername,
    validateUsernameFormat,
    suggestUsernameForUser,
    checkUsernameAvailability,
    setMyUsername,
    updatePrivacySettings,
    searchPublicUsers,
    getPublicProfile,
    blockUser,
    unblockUser,
    reportTarget
}
