const User = require('../models/User')
const { sendSuccess, sendError } = require('../utils/apiResponse')
const discoveryService = require('../services/userDiscoveryService')

const checkUsername = async (req, res) => {
    try {
        const result = await discoveryService.checkUsernameAvailability(req.query.username, req.user.id)
        return sendSuccess(res, result, 'Username availability checked')
    } catch (err) {
        return sendError(res, err.message || 'Check failed', err.status || 500, 'USERNAME_CHECK_FAILED')
    }
}

const suggestUsername = async (req, res) => {
    try {
        const user = await User.findById(req.user.id).select('name email username').lean()
        if (!user) return sendError(res, 'User not found', 404, 'USER_NOT_FOUND')
        const suggestion = user.username || await discoveryService.suggestUsernameForUser(user)
        return sendSuccess(res, { suggestion }, 'Username suggestion generated')
    } catch (err) {
        return sendError(res, err.message || 'Suggestion failed', 500, 'USERNAME_SUGGEST_FAILED')
    }
}

const updateUsername = async (req, res) => {
    try {
        const user = await discoveryService.setMyUsername(req.user.id, req.body?.username)
        return sendSuccess(res, { user }, 'Username updated')
    } catch (err) {
        return sendError(res, err.message || 'Unable to set username', err.status || 400, 'USERNAME_UPDATE_FAILED')
    }
}

const updatePrivacy = async (req, res) => {
    try {
        const settings = await discoveryService.updatePrivacySettings(req.user.id, req.body || {})
        return sendSuccess(res, settings, 'Privacy settings updated')
    } catch (err) {
        return sendError(res, err.message || 'Unable to update privacy', 400, 'PRIVACY_UPDATE_FAILED')
    }
}

const searchUsers = async (req, res) => {
    try {
        const items = await discoveryService.searchPublicUsers(req.query.q, req.user.id)
        return sendSuccess(res, items, 'Users found')
    } catch (err) {
        return sendError(res, err.message || 'Search failed', 500, 'USER_SEARCH_FAILED')
    }
}

const getPublicUserProfile = async (req, res) => {
    try {
        const profile = await discoveryService.getPublicProfile(req.params.username)
        if (!profile) return sendError(res, 'User not found', 404, 'USER_NOT_FOUND')
        return sendSuccess(res, profile, 'Public profile retrieved')
    } catch (err) {
        return sendError(res, err.message || 'Failed to load profile', 500, 'PUBLIC_PROFILE_FAILED')
    }
}

const block = async (req, res) => {
    try {
        const result = await discoveryService.blockUser(req.user.id, req.params.userId)
        return sendSuccess(res, result, 'User blocked')
    } catch (err) {
        return sendError(res, err.message || 'Unable to block user', err.status || 400, 'BLOCK_FAILED')
    }
}

const unblock = async (req, res) => {
    try {
        const result = await discoveryService.unblockUser(req.user.id, req.params.userId)
        return sendSuccess(res, result, 'User unblocked')
    } catch (err) {
        return sendError(res, err.message || 'Unable to unblock user', 400, 'UNBLOCK_FAILED')
    }
}

const report = async (req, res) => {
    try {
        const reportDoc = await discoveryService.reportTarget({
            reporterId: req.user.id,
            targetType: req.body?.targetType || 'User',
            targetId: req.body?.targetId,
            reason: req.body?.reason,
            details: req.body?.details
        })
        return sendSuccess(res, { reportId: reportDoc._id }, 'Report submitted', 201)
    } catch (err) {
        return sendError(res, err.message || 'Unable to submit report', err.status || 400, err.code || 'REPORT_FAILED')
    }
}

module.exports = {
    checkUsername,
    suggestUsername,
    updateUsername,
    updatePrivacy,
    searchUsers,
    getPublicUserProfile,
    block,
    unblock,
    report
}
