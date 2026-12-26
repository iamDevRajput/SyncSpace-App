import API from './axios'

export const getCurrentUser = () => API.get('/auth/me')

export const getAdminOverview = (params = {}) => API.get('/admin/overview', { params })
export const getAdminUsers = (params = {}) => API.get('/admin/users', { params })
export const getAdminUserDetails = (userId) => API.get(`/admin/users/${userId}`)
export const updateAdminUserStatus = (userId, accountStatus) =>
    API.patch(`/admin/users/${userId}/status`, { accountStatus })
export const revokeAdminUserSessions = (userId) =>
    API.post(`/admin/users/${userId}/revoke-sessions`)
export const updateAdminUserProfile = (userId, payload) =>
    API.patch(`/admin/users/${userId}`, payload)

export const getAdminWorkspaces = (params = {}) => API.get('/admin/workspaces', { params })
export const getAdminWorkspaceDetails = (workspaceId) => API.get(`/admin/workspaces/${workspaceId}`)
export const archiveAdminWorkspace = (workspaceId) =>
    API.patch(`/admin/workspaces/${workspaceId}/archive`)
export const restoreAdminWorkspace = (workspaceId) =>
    API.patch(`/admin/workspaces/${workspaceId}/restore`)

export const getAdminAiAnalytics = (params = {}) => API.get('/admin/analytics/ai', { params })
export const getAdminActivity = (params = {}) => API.get('/admin/activity', { params })
export const getAdminJobs = (params = {}) => API.get('/admin/jobs', { params })
export const retryAdminJob = (jobId) => API.post(`/admin/jobs/${jobId}/retry`)
export const getAdminAuditLogs = (params = {}) => API.get('/admin/audit-logs', { params })
export const getAdminSettings = () => API.get('/admin/settings')
export const updateAdminSettings = (payload) => API.patch('/admin/settings', payload)
export const getAdminSystemHealth = () => API.get('/admin/system/health')
