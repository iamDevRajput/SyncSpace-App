import API from './axios'

// 1. AI Team Memory Graph
export const getMemoryGraph = (workspaceId, params = {}) =>
    API.get(`/graph/${workspaceId}`, { params })

export const syncMemoryGraph = (workspaceId) =>
    API.post(`/graph/${workspaceId}/sync`)

export const inspectGraphNode = (workspaceId, nodeKey) =>
    API.get(`/graph/${workspaceId}/nodes/${encodeURIComponent(nodeKey)}`)

// 2. What Changed Since You Were Away? (Briefings)
export const getWorkspaceBriefing = (workspaceId, params = {}) =>
    API.get(`/briefings/${workspaceId}`, { params })

export const markBriefingRead = (workspaceId, payload) =>
    API.post(`/briefings/${workspaceId}/read`, payload)

// 3. Decision Impact Simulator
export const listDecisionSimulations = (workspaceId) =>
    API.get(`/simulations/${workspaceId}`)

export const runDecisionSimulation = (workspaceId, payload) =>
    API.post(`/simulations/${workspaceId}`, payload)

export const convertSimulationToProposal = (workspaceId, simulationId, payload) =>
    API.post(`/simulations/${workspaceId}/${simulationId}/convert`, payload)

// 4. Meeting-to-Execution Intelligence
export const listMeetings = (workspaceId) =>
    API.get(`/meetings/${workspaceId}`)

export const processMeeting = (workspaceId, formDataOrPayload) => {
    const isFormData = formDataOrPayload instanceof FormData
    return API.post(`/meetings/${workspaceId}`, formDataOrPayload, {
        headers: isFormData ? { 'Content-Type': 'multipart/form-data' } : undefined
    })
}

export const reviewMeetingItems = (workspaceId, meetingId, payload) =>
    API.post(`/meetings/${workspaceId}/${meetingId}/review`, payload)

// 5. AI Project Health Radar
export const getProjectHealth = (workspaceId, snapshot = false) =>
    API.get(`/project-health/${workspaceId}`, { params: snapshot ? { snapshot: 'true' } : {} })

export const createProjectHealthSnapshot = (workspaceId) =>
    API.post(`/project-health/${workspaceId}/snapshot`)
