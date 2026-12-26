const { loadAuthorizedWorkspace } = require('../utils/workspaceAccess')
const { sendSuccess, sendError } = require('../utils/apiResponse')
const projectHealthService = require('../services/projectHealthService')
const { emitWorkspaceEvent } = require('../socket/socketHandler')

const getProjectHealth = async (req, res) => {
    try {
        const access = await loadAuthorizedWorkspace(req.params.workspaceId, req.user.id)
        if (access.error) {
            return sendError(res, access.error, access.status, 'WORKSPACE_ACCESS_DENIED')
        }

        const saveSnapshot = req.query.snapshot === 'true'
        const health = await projectHealthService.computeProjectHealth({
            workspaceId: req.params.workspaceId,
            userId: req.user.id,
            saveSnapshot
        })

        return sendSuccess(res, health, 'Project health computed')
    } catch (err) {
        console.error('Project health error:', err.message)
        return sendError(res, 'Failed to compute project health', 500, 'PROJECT_HEALTH_FAILED')
    }
}

const createProjectHealthSnapshot = async (req, res) => {
    try {
        const access = await loadAuthorizedWorkspace(req.params.workspaceId, req.user.id)
        if (access.error) {
            return sendError(res, access.error, access.status, 'WORKSPACE_ACCESS_DENIED')
        }

        const health = await projectHealthService.computeProjectHealth({
            workspaceId: req.params.workspaceId,
            userId: req.user.id,
            saveSnapshot: true
        })

        emitWorkspaceEvent(req.app.get('io'), req.params.workspaceId, 'project-health:updated', {
            score: health.score,
            statusLabel: health.statusLabel
        })

        return sendSuccess(res, health, 'Project health snapshot saved', 201)
    } catch (err) {
        console.error('Project health snapshot error:', err.message)
        return sendError(res, 'Failed to save project health snapshot', 500, 'PROJECT_HEALTH_SNAPSHOT_FAILED')
    }
}

module.exports = {
    getProjectHealth,
    createProjectHealthSnapshot
}
