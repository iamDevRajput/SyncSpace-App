const express = require('express')
const { requireAuth } = require('../middleware/authMiddleware')
const { getProjectHealth, createProjectHealthSnapshot } = require('../controllers/projectHealthController')

const router = express.Router()

router.use(requireAuth)

router.get('/:workspaceId', getProjectHealth)
router.post('/:workspaceId/snapshot', createProjectHealthSnapshot)

module.exports = router
