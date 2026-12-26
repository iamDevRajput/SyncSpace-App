const express = require('express')
const { requireAuth } = require('../middleware/authMiddleware')
const { requireFeatureFlag } = require('../services/platformSettingsService')
const { getGraph, rebuildGraph, inspectNode } = require('../controllers/graphController')

const router = express.Router()

router.use(requireAuth, requireFeatureFlag('memoryGraphEnabled'))

router.get('/:workspaceId', getGraph)
router.post('/:workspaceId/sync', rebuildGraph)
router.get('/:workspaceId/nodes/:nodeKey', inspectNode)

module.exports = router
