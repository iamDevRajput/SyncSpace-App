const express = require('express')
const { requireAuth } = require('../middleware/authMiddleware')
const {
    listTasks,
    createTask,
    updateTask,
    listDecisions,
    createDecision,
    updateDecision,
    listInsights,
    updateInsight
} = require('../controllers/intelligenceController')

const router = express.Router()

router.use(requireAuth)

router.get('/:workspaceId/tasks', listTasks)
router.post('/:workspaceId/tasks', createTask)
router.patch('/:workspaceId/tasks/:taskId', updateTask)

router.get('/:workspaceId/decisions', listDecisions)
router.post('/:workspaceId/decisions', createDecision)
router.patch('/:workspaceId/decisions/:decisionId', updateDecision)

router.get('/:workspaceId/insights', listInsights)
router.patch('/:workspaceId/insights/:insightId', updateInsight)

module.exports = router
