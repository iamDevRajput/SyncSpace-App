const express = require('express')
const { rateLimit } = require('express-rate-limit')
const { requireAuth } = require('../middleware/authMiddleware')
const {
    status,
    summarize,
    assist,
    titles,
    chat,
    extractWorkspace,
    searchWorkspace,
    askWorkspace,
    getWorkspaceConversation,
    getWorkspaceJobs,
    getWorkspaceUsage
} = require('./aiController')

const router = express.Router()

const aiRateLimiter = rateLimit({
    windowMs: 60 * 1000,
    max: 30,
    standardHeaders: true,
    legacyHeaders: false,
    message: { message: 'Too many AI requests. Please wait a minute and try again.' }
})

router.use(requireAuth)
router.use(aiRateLimiter)

// Note-scoped AI routes (existing contracts preserved)
router.get('/status', status)
router.post('/summarize', summarize)
router.post('/assist', assist)
router.post('/titles', titles)
router.post('/chat', chat)

// Workspace-scoped Team Intelligence & RAG routes
router.post('/workspace/:workspaceId/extract', extractWorkspace)
router.get('/workspace/:workspaceId/search', searchWorkspace)
router.post('/workspace/:workspaceId/ask', askWorkspace)
router.get('/workspace/:workspaceId/conversation', getWorkspaceConversation)
router.get('/workspace/:workspaceId/jobs', getWorkspaceJobs)
router.get('/workspace/:workspaceId/usage', getWorkspaceUsage)

module.exports = router
