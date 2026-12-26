const { sendSuccess, sendError } = require('../utils/apiResponse')
const adminService = require('../services/adminService')

const getOverview = async (req, res) => {
    try {
        const data = await adminService.getOverview({
            range: req.query.range || '30d',
            startDate: req.query.startDate || null
        })
        return sendSuccess(res, data, 'Platform overview retrieved')
    } catch (err) {
        console.error('Admin overview error:', err.message)
        return sendError(res, 'Failed to load overview', 500, 'ADMIN_OVERVIEW_FAILED')
    }
}

const getUsers = async (req, res) => {
    try {
        const data = await adminService.listUsers({
            search: req.query.search || '',
            filter: req.query.filter || 'all',
            page: req.query.page || 1,
            limit: req.query.limit || 20
        })
        return sendSuccess(res, data, 'Users retrieved')
    } catch (err) {
        console.error('Admin list users error:', err.message)
        return sendError(res, 'Failed to load users', 500, 'ADMIN_USERS_FAILED')
    }
}

const getUserById = async (req, res) => {
    try {
        const data = await adminService.getUserDetails(req.params.userId)
        if (!data) return sendError(res, 'User not found', 404, 'USER_NOT_FOUND')
        return sendSuccess(res, data, 'User details retrieved')
    } catch (err) {
        console.error('Admin user detail error:', err.message)
        return sendError(res, 'Failed to load user details', 500, 'ADMIN_USER_DETAIL_FAILED')
    }
}

const patchUserStatus = async (req, res) => {
    try {
        const status = req.body?.accountStatus
        if (!['active', 'suspended'].includes(status)) {
            return sendError(res, 'accountStatus must be active or suspended', 400, 'INVALID_STATUS')
        }
        const result = await adminService.updateUserStatus({
            targetUserId: req.params.userId,
            accountStatus: status,
            actor: req.user,
            ipAddress: req.ip || ''
        })
        if (result.error) return sendError(res, result.error, result.status, 'USER_STATUS_FAILED')
        return sendSuccess(res, result.user, `User ${status}`)
    } catch (err) {
        console.error('Admin update user status error:', err.message)
        return sendError(res, 'Failed to update user status', 500, 'ADMIN_USER_STATUS_FAILED')
    }
}

const postRevokeSessions = async (req, res) => {
    try {
        const result = await adminService.revokeUserSessions({
            targetUserId: req.params.userId,
            actor: req.user,
            ipAddress: req.ip || ''
        })
        if (result.error) return sendError(res, result.error, result.status, 'REVOKE_FAILED')
        return sendSuccess(res, result, 'User sessions revoked')
    } catch (err) {
        console.error('Admin revoke sessions error:', err.message)
        return sendError(res, 'Failed to revoke sessions', 500, 'ADMIN_REVOKE_FAILED')
    }
}

const patchUserProfile = async (req, res) => {
    try {
        const result = await adminService.updateUserProfile({
            targetUserId: req.params.userId,
            name: req.body?.name,
            actor: req.user,
            ipAddress: req.ip || ''
        })
        if (result.error) return sendError(res, result.error, result.status, 'USER_UPDATE_FAILED')
        return sendSuccess(res, result.user, 'User updated')
    } catch (err) {
        console.error('Admin update user error:', err.message)
        return sendError(res, 'Failed to update user', 500, 'ADMIN_USER_UPDATE_FAILED')
    }
}

const getWorkspaces = async (req, res) => {
    try {
        const data = await adminService.listWorkspaces({
            search: req.query.search || '',
            status: req.query.status || 'all',
            page: req.query.page || 1,
            limit: req.query.limit || 20
        })
        return sendSuccess(res, data, 'Workspaces retrieved')
    } catch (err) {
        console.error('Admin list workspaces error:', err.message)
        return sendError(res, 'Failed to load workspaces', 500, 'ADMIN_WORKSPACES_FAILED')
    }
}

const getWorkspaceById = async (req, res) => {
    try {
        const data = await adminService.getWorkspaceDetails(req.params.workspaceId)
        if (!data) return sendError(res, 'Workspace not found', 404, 'WORKSPACE_NOT_FOUND')
        return sendSuccess(res, data, 'Workspace details retrieved')
    } catch (err) {
        console.error('Admin workspace detail error:', err.message)
        return sendError(res, 'Failed to load workspace details', 500, 'ADMIN_WORKSPACE_DETAIL_FAILED')
    }
}

const archiveWorkspace = async (req, res) => {
    try {
        const result = await adminService.setWorkspaceArchived({
            workspaceId: req.params.workspaceId,
            archived: true,
            actor: req.user,
            ipAddress: req.ip || ''
        })
        if (result.error) return sendError(res, result.error, result.status, 'ARCHIVE_FAILED')
        return sendSuccess(res, result.workspace, 'Workspace archived')
    } catch (err) {
        console.error('Admin archive workspace error:', err.message)
        return sendError(res, 'Failed to archive workspace', 500, 'ADMIN_ARCHIVE_FAILED')
    }
}

const restoreWorkspace = async (req, res) => {
    try {
        const result = await adminService.setWorkspaceArchived({
            workspaceId: req.params.workspaceId,
            archived: false,
            actor: req.user,
            ipAddress: req.ip || ''
        })
        if (result.error) return sendError(res, result.error, result.status, 'RESTORE_FAILED')
        return sendSuccess(res, result.workspace, 'Workspace restored')
    } catch (err) {
        console.error('Admin restore workspace error:', err.message)
        return sendError(res, 'Failed to restore workspace', 500, 'ADMIN_RESTORE_FAILED')
    }
}

const getAiAnalytics = async (req, res) => {
    try {
        const data = await adminService.getAiAnalytics({
            range: req.query.range || '30d',
            userId: req.query.userId || null
        })
        return sendSuccess(res, data, 'AI analytics retrieved')
    } catch (err) {
        console.error('Admin AI analytics error:', err.message)
        return sendError(res, 'Failed to load AI analytics', 500, 'ADMIN_AI_ANALYTICS_FAILED')
    }
}

const getActivity = async (req, res) => {
    try {
        const data = await adminService.getPlatformActivity({
            page: req.query.page || 1,
            limit: req.query.limit || 30,
            category: req.query.category || 'all'
        })
        return sendSuccess(res, data, 'Platform activity retrieved')
    } catch (err) {
        console.error('Admin activity error:', err.message)
        return sendError(res, 'Failed to load activity', 500, 'ADMIN_ACTIVITY_FAILED')
    }
}

const getJobs = async (req, res) => {
    try {
        const data = await adminService.getJobs({
            status: req.query.status || 'all',
            page: req.query.page || 1,
            limit: req.query.limit || 30
        })
        return sendSuccess(res, data, 'Jobs retrieved')
    } catch (err) {
        console.error('Admin jobs error:', err.message)
        return sendError(res, 'Failed to load jobs', 500, 'ADMIN_JOBS_FAILED')
    }
}

const postRetryJob = async (req, res) => {
    try {
        const result = await adminService.retryJob({
            jobId: req.params.jobId,
            actor: req.user,
            ipAddress: req.ip || ''
        })
        if (result.error) return sendError(res, result.error, result.status, 'JOB_RETRY_FAILED')
        return sendSuccess(res, result.job, 'Job queued for retry')
    } catch (err) {
        console.error('Admin retry job error:', err.message)
        return sendError(res, 'Failed to retry job', 500, 'ADMIN_JOB_RETRY_FAILED')
    }
}

const getAuditLogs = async (req, res) => {
    try {
        const data = await adminService.getAuditLogs({
            action: req.query.action || '',
            page: req.query.page || 1,
            limit: req.query.limit || 40
        })
        return sendSuccess(res, data, 'Audit logs retrieved')
    } catch (err) {
        console.error('Admin audit logs error:', err.message)
        return sendError(res, 'Failed to load audit logs', 500, 'ADMIN_AUDIT_LOGS_FAILED')
    }
}

const getSettings = async (req, res) => {
    try {
        const data = await adminService.getPlatformSettings({ forceRefresh: true })
        return sendSuccess(res, data, 'Platform settings retrieved')
    } catch (err) {
        console.error('Admin get settings error:', err.message)
        return sendError(res, 'Failed to load settings', 500, 'ADMIN_SETTINGS_FAILED')
    }
}

const patchSettings = async (req, res) => {
    try {
        const data = await adminService.updatePlatformSettings({
            updates: req.body || {},
            actor: req.user,
            ipAddress: req.ip || ''
        })
        return sendSuccess(res, data, 'Platform settings updated')
    } catch (err) {
        console.error('Admin patch settings error:', err.message)
        return sendError(res, 'Failed to update settings', 500, 'ADMIN_SETTINGS_UPDATE_FAILED')
    }
}

const getSystemHealth = async (req, res) => {
    try {
        const data = await adminService.getSystemHealth()
        return sendSuccess(res, data, 'System health retrieved')
    } catch (err) {
        console.error('Admin system health error:', err.message)
        return sendError(res, 'Failed to load system health', 500, 'ADMIN_SYSTEM_HEALTH_FAILED')
    }
}

module.exports = {
    getOverview,
    getUsers,
    getUserById,
    patchUserStatus,
    postRevokeSessions,
    patchUserProfile,
    getWorkspaces,
    getWorkspaceById,
    archiveWorkspace,
    restoreWorkspace,
    getAiAnalytics,
    getActivity,
    getJobs,
    postRetryJob,
    getAuditLogs,
    getSettings,
    patchSettings,
    getSystemHealth
}
