const express = require('express')
const { rateLimit } = require('express-rate-limit')
const { requireAuth, requireSuperAdmin } = require('../middleware/authMiddleware')
const adminController = require('../controllers/adminController')

const adminLimiter = rateLimit({
    windowMs: 15 * 60 * 1000,
    max: 300,
    standardHeaders: true,
    legacyHeaders: false,
    message: { success: false, message: 'Too many admin requests.', code: 'RATE_LIMITED' }
})

const router = express.Router()

router.use(adminLimiter, requireAuth, requireSuperAdmin)

router.get('/overview', adminController.getOverview)
router.get('/users', adminController.getUsers)
router.get('/users/:userId', adminController.getUserById)
router.patch('/users/:userId', adminController.patchUserProfile)
router.patch('/users/:userId/status', adminController.patchUserStatus)
router.post('/users/:userId/revoke-sessions', adminController.postRevokeSessions)

router.get('/workspaces', adminController.getWorkspaces)
router.get('/workspaces/:workspaceId', adminController.getWorkspaceById)
router.patch('/workspaces/:workspaceId/archive', adminController.archiveWorkspace)
router.patch('/workspaces/:workspaceId/restore', adminController.restoreWorkspace)

router.get('/analytics/ai', adminController.getAiAnalytics)
router.get('/analytics/users', adminController.getUsers)
router.get('/activity', adminController.getActivity)
router.get('/jobs', adminController.getJobs)
router.post('/jobs/:jobId/retry', adminController.postRetryJob)
router.get('/audit-logs', adminController.getAuditLogs)
router.get('/settings', adminController.getSettings)
router.patch('/settings', adminController.patchSettings)
router.get('/system/health', adminController.getSystemHealth)

module.exports = router
