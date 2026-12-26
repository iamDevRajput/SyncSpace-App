const express = require('express')
const { requireAuth } = require('../middleware/authMiddleware')
const { requireFeatureFlag } = require('../services/platformSettingsService')
const { getProjectHealth, createProjectHealthSnapshot } = require('../controllers/projectHealthController')

const router = express.Router()

router.use(requireAuth, requireFeatureFlag('projectHealthEnabled'))

router.get('/:workspaceId', getProjectHealth)
router.post('/:workspaceId/snapshot', createProjectHealthSnapshot)

module.exports = router
