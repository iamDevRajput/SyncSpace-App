const express = require('express')
const multer = require('multer')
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
    getWorkspaceUsage,
    transcribeAudio,
    formatTranscriptEndpoint,
    voiceChatEndpoint
} = require('./aiController')

const audioUpload = multer({
    storage: multer.memoryStorage(),
    limits: { fileSize: 20 * 1024 * 1024 }
})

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
router.post('/transcribe', audioUpload.single('audio'), transcribeAudio)
router.post('/format-transcript', formatTranscriptEndpoint)
router.post('/voice-chat', voiceChatEndpoint)

// Workspace-scoped Team Intelligence & RAG routes
router.post('/workspace/:workspaceId/extract', extractWorkspace)
router.get('/workspace/:workspaceId/search', searchWorkspace)
router.post('/workspace/:workspaceId/ask', askWorkspace)
router.get('/workspace/:workspaceId/conversation', getWorkspaceConversation)
router.get('/workspace/:workspaceId/jobs', getWorkspaceJobs)
router.get('/workspace/:workspaceId/usage', getWorkspaceUsage)

module.exports = router
