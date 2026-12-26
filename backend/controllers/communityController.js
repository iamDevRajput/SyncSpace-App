const { sendSuccess, sendError } = require('../utils/apiResponse')
const communityService = require('../services/communityService')

const list = async (req, res) => {
    try {
        const items = await communityService.listCommunities({
            search: req.query.search || '',
            category: req.query.category || 'all',
            userId: req.user.id
        })
        return sendSuccess(res, items, 'Communities retrieved')
    } catch {
        return sendError(res, 'Failed to load communities', 500, 'COMMUNITIES_FAILED')
    }
}

const create = async (req, res) => {
    try {
        const data = await communityService.createCommunity({
            ...(req.body || {}),
            userId: req.user.id
        })
        return sendSuccess(res, data, 'Community created', 201)
    } catch (err) {
        return sendError(res, err.message || 'Failed to create community', err.status || 400, 'COMMUNITY_CREATE_FAILED')
    }
}

const getOne = async (req, res) => {
    try {
        const data = await communityService.getCommunityDetails(req.params.communityId, req.user.id)
        if (!data) return sendError(res, 'Community not found', 404, 'COMMUNITY_NOT_FOUND')
        return sendSuccess(res, data, 'Community details retrieved')
    } catch (err) {
        return sendError(res, err.message || 'Failed to load community', err.status || 500, 'COMMUNITY_DETAIL_FAILED')
    }
}

const join = async (req, res) => {
    try {
        const data = await communityService.joinCommunity(req.params.communityId, req.user.id)
        if (!data) return sendError(res, 'Community not found', 404, 'COMMUNITY_NOT_FOUND')
        return sendSuccess(res, data, data.joined ? 'Joined community' : 'Join request submitted')
    } catch (err) {
        return sendError(res, err.message || 'Failed to join community', err.status || 400, 'COMMUNITY_JOIN_FAILED')
    }
}

const leave = async (req, res) => {
    try {
        const data = await communityService.leaveCommunity(req.params.communityId, req.user.id)
        return sendSuccess(res, data, 'Left community')
    } catch (err) {
        return sendError(res, err.message || 'Failed to leave community', err.status || 400, 'COMMUNITY_LEAVE_FAILED')
    }
}

const moderate = async (req, res) => {
    try {
        const member = await communityService.moderateMember({
            communityId: req.params.communityId,
            actorId: req.user.id,
            targetUserId: req.params.targetUserId,
            action: req.body?.action
        })
        if (!member) return sendError(res, 'Member not found', 404, 'MEMBER_NOT_FOUND')
        return sendSuccess(res, member, 'Moderation action applied')
    } catch (err) {
        return sendError(res, err.message || 'Moderation failed', err.status || 400, 'MODERATE_FAILED')
    }
}

module.exports = { list, create, getOne, join, leave, moderate }
