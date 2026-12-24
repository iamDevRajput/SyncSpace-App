import API from './axios'

// Workspaces
export const getDomains = () => API.get('/workspaces/domains')
export const listWorkspaces = () => API.get('/workspaces')
export const createWorkspace = (payload) => API.post('/workspaces', payload)
export const getWorkspace = (workspaceId) => API.get(`/workspaces/${workspaceId}`)
export const updateWorkspace = (workspaceId, payload) => API.put(`/workspaces/${workspaceId}`, payload)
export const joinWorkspace = (inviteCode) => API.post('/workspaces/join', { inviteCode })
export const getWorkspaceDashboard = (workspaceId) => API.get(`/workspaces/${workspaceId}/dashboard`)

// Tasks & Accountability
export const listTasks = (workspaceId, params = {}) =>
    API.get(`/intelligence/${workspaceId}/tasks`, { params })
export const createTask = (workspaceId, payload) =>
    API.post(`/intelligence/${workspaceId}/tasks`, payload)
export const updateTask = (workspaceId, taskId, payload) =>
    API.patch(`/intelligence/${workspaceId}/tasks/${taskId}`, payload)

// Decisions
export const listDecisions = (workspaceId, params = {}) =>
    API.get(`/intelligence/${workspaceId}/decisions`, { params })
export const createDecision = (workspaceId, payload) =>
    API.post(`/intelligence/${workspaceId}/decisions`, payload)
export const updateDecision = (workspaceId, decisionId, payload) =>
    API.patch(`/intelligence/${workspaceId}/decisions/${decisionId}`, payload)

// Blockers, Risks & Conflicts
export const listInsights = (workspaceId, params = {}) =>
    API.get(`/intelligence/${workspaceId}/insights`, { params })
export const updateInsight = (workspaceId, insightId, payload) =>
    API.patch(`/intelligence/${workspaceId}/insights/${insightId}`, payload)

// Workspace AI & Knowledge RAG
export const extractWorkspaceIntelligence = (workspaceId, payload = {}) =>
    API.post(`/ai/workspace/${workspaceId}/extract`, payload)
export const searchWorkspaceKnowledge = (workspaceId, q) =>
    API.get(`/ai/workspace/${workspaceId}/search`, { params: { q } })
export const askWorkspaceAssistant = (workspaceId, payload) =>
    API.post(`/ai/workspace/${workspaceId}/ask`, payload)
export const getWorkspaceConversation = (workspaceId) =>
    API.get(`/ai/workspace/${workspaceId}/conversation`)
export const getWorkspaceJobs = (workspaceId) =>
    API.get(`/ai/workspace/${workspaceId}/jobs`)
