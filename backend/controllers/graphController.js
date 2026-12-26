const { loadAuthorizedWorkspace } = require('../utils/workspaceAccess')
const { sendSuccess, sendError } = require('../utils/apiResponse')
const memoryGraphService = require('../services/memoryGraphService')
const { emitWorkspaceEvent } = require('../socket/socketHandler')

const getGraph = async (req, res) => {
    try {
        const access = await loadAuthorizedWorkspace(req.params.workspaceId, req.user.id)
        if (access.error) {
            return sendError(res, access.error, access.status, 'WORKSPACE_ACCESS_DENIED')
        }

        const graph = await memoryGraphService.getWorkspaceMemoryGraph(req.params.workspaceId, {
            entityType: req.query.entityType,
            memberId: req.query.memberId,
            status: req.query.status,
            search: req.query.search,
            startDate: req.query.startDate,
            endDate: req.query.endDate
        })

        return sendSuccess(res, graph, 'Memory graph retrieved')
    } catch (err) {
        console.error('Get memory graph error:', err.message)
        return sendError(res, 'Failed to load workspace memory graph', 500, 'GRAPH_LOAD_FAILED')
    }
}

const rebuildGraph = async (req, res) => {
    try {
        const access = await loadAuthorizedWorkspace(req.params.workspaceId, req.user.id)
        if (access.error) {
            return sendError(res, access.error, access.status, 'WORKSPACE_ACCESS_DENIED')
        }

        const summary = await memoryGraphService.syncWorkspaceMemoryGraph(req.params.workspaceId)
        const graph = await memoryGraphService.getWorkspaceMemoryGraph(req.params.workspaceId)

        emitWorkspaceEvent(req.app.get('io'), req.params.workspaceId, 'graph:updated', summary)
        return sendSuccess(res, { ...graph, syncSummary: summary }, 'Memory graph synchronized')
    } catch (err) {
        console.error('Rebuild memory graph error:', err.message)
        return sendError(res, 'Failed to rebuild workspace memory graph', 500, 'GRAPH_SYNC_FAILED')
    }
}

const inspectNode = async (req, res) => {
    try {
        const access = await loadAuthorizedWorkspace(req.params.workspaceId, req.user.id)
        if (access.error) {
            return sendError(res, access.error, access.status, 'WORKSPACE_ACCESS_DENIED')
        }

        const nodeKey = decodeURIComponent(req.params.nodeKey || '')
        const details = await memoryGraphService.getNodeDetails(req.params.workspaceId, nodeKey)
        if (!details) {
            return sendError(res, 'Graph node not found', 404, 'NODE_NOT_FOUND')
        }

        return sendSuccess(res, details, 'Node details retrieved')
    } catch (err) {
        console.error('Inspect node error:', err.message)
        return sendError(res, 'Failed to inspect graph node', 500, 'NODE_INSPECT_FAILED')
    }
}

module.exports = {
    getGraph,
    rebuildGraph,
    inspectNode
}
