const express = require('express')
const { rateLimit } = require('express-rate-limit')
const { requireAuth } = require('../middleware/authMiddleware')
const { requireFeatureFlag } = require('../services/platformSettingsService')
const { createSimulation, getSimulations, convertSimulation } = require('../controllers/simulationController')

const simulationLimiter = rateLimit({
    windowMs: 15 * 60 * 1000,
    max: 40,
    standardHeaders: true,
    legacyHeaders: false,
    message: { success: false, message: 'Too many simulation requests. Please try again later.', code: 'RATE_LIMITED' }
})

const router = express.Router()

router.use(requireAuth, requireFeatureFlag('simulationsEnabled'))

router.get('/:workspaceId', getSimulations)
router.post('/:workspaceId', simulationLimiter, createSimulation)
router.post('/:workspaceId/:simulationId/convert', convertSimulation)

module.exports = router
