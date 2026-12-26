const express = require('express')
const { requireAuth } = require('../middleware/authMiddleware')
const { requireFeatureFlag } = require('../services/platformSettingsService')
const { getBriefing, markRead } = require('../controllers/briefingController')

const router = express.Router()

router.use(requireAuth, requireFeatureFlag('briefingsEnabled'))

router.get('/:workspaceId', getBriefing)
router.post('/:workspaceId/read', markRead)

module.exports = router
