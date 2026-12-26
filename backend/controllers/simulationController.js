const { loadAuthorizedWorkspace } = require('../utils/workspaceAccess')
const { sendSuccess, sendError } = require('../utils/apiResponse')
const simulationService = require('../services/simulationService')

const createSimulation = async (req, res) => {
    try {
        const access = await loadAuthorizedWorkspace(req.params.workspaceId, req.user.id)
        if (access.error) {
            return sendError(res, access.error, access.status, 'WORKSPACE_ACCESS_DENIED')
        }

        const scenarioPrompt = String(req.body?.scenarioPrompt || '').trim()
        if (!scenarioPrompt) {
            return sendError(res, 'scenarioPrompt is required', 400, 'INVALID_SCENARIO')
        }

        const simulation = await simulationService.runDecisionSimulation({
            workspaceId: req.params.workspaceId,
            userId: req.user.id,
            scenarioPrompt,
            baselineDecisionId: req.body?.baselineDecisionId || null,
            save: req.body?.save !== false
        })

        return sendSuccess(res, simulation, 'Decision impact simulation completed', 201)
    } catch (err) {
        console.error('Create simulation error:', err.message)
        return sendError(res, 'Failed to run decision impact simulation', 500, 'SIMULATION_FAILED')
    }
}

const getSimulations = async (req, res) => {
    try {
        const access = await loadAuthorizedWorkspace(req.params.workspaceId, req.user.id)
        if (access.error) {
            return sendError(res, access.error, access.status, 'WORKSPACE_ACCESS_DENIED')
        }

        const simulations = await simulationService.listSimulations(req.params.workspaceId)
        return sendSuccess(res, simulations, 'Simulations retrieved')
    } catch (err) {
        console.error('List simulations error:', err.message)
        return sendError(res, 'Failed to fetch simulations', 500, 'SIMULATION_LIST_FAILED')
    }
}

const convertSimulation = async (req, res) => {
    try {
        const access = await loadAuthorizedWorkspace(req.params.workspaceId, req.user.id)
        if (access.error) {
            return sendError(res, access.error, access.status, 'WORKSPACE_ACCESS_DENIED')
        }

        const result = await simulationService.convertSimulationToProposal({
            workspaceId: req.params.workspaceId,
            simulationId: req.params.simulationId,
            userId: req.user.id,
            decisionTitle: req.body?.decisionTitle,
            createTasks: Boolean(req.body?.createTasks)
        })

        if (!result) {
            return sendError(res, 'Simulation not found', 404, 'SIMULATION_NOT_FOUND')
        }

        return sendSuccess(res, result, 'Simulation converted to proposed decision')
    } catch (err) {
        console.error('Convert simulation error:', err.message)
        return sendError(res, err.message || 'Failed to convert simulation', 400, 'SIMULATION_CONVERT_FAILED')
    }
}

module.exports = {
    createSimulation,
    getSimulations,
    convertSimulation
}
