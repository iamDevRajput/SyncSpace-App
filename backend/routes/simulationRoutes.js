const express = require('express')
const { requireAuth } = require('../middleware/authMiddleware')
const { createSimulation, getSimulations, convertSimulation } = require('../controllers/simulationController')

const router = express.Router()

router.use(requireAuth)

router.get('/:workspaceId', getSimulations)
router.post('/:workspaceId', createSimulation)
router.post('/:workspaceId/:simulationId/convert', convertSimulation)

module.exports = router
