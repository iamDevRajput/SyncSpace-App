const { loadAuthorizedWorkspace } = require('../utils/workspaceAccess')
const { sendSuccess, sendError } = require('../utils/apiResponse')
const briefingService = require('../services/briefingService')

const getBriefing = async (req, res) => {
    try {
        const access = await loadAuthorizedWorkspace(req.params.workspaceId, req.user.id)
        if (access.error) {
            return sendError(res, access.error, access.status, 'WORKSPACE_ACCESS_DENIED')
        }

        const briefing = await briefingService.getWorkspaceBriefing(req.params.workspaceId, req.user.id, {
            filter: req.query.filter || 'all',
            limit: req.query.limit || 40
        })

        return sendSuccess(res, briefing, 'Workspace briefing generated')
    } catch (err) {
        console.error('Get briefing error:', err.message)
        return sendError(res, 'Failed to generate workspace briefing', 500, 'BRIEFING_FAILED')
    }
}

const markRead = async (req, res) => {
    try {
        const access = await loadAuthorizedWorkspace(req.params.workspaceId, req.user.id)
        if (access.error) {
            return sendError(res, access.error, access.status, 'WORKSPACE_ACCESS_DENIED')
        }

        const result = await briefingService.markBriefingRead(req.params.workspaceId, req.user.id, {
            activityIds: Array.isArray(req.body?.activityIds) ? req.body.activityIds : [],
            markAll: Boolean(req.body?.markAll)
        })

        return sendSuccess(res, result, 'Briefing read state updated')
    } catch (err) {
        console.error('Mark briefing read error:', err.message)
        return sendError(res, 'Failed to update briefing read state', 500, 'BRIEFING_READ_FAILED')
    }
}

module.exports = {
    getBriefing,
    markRead
}
