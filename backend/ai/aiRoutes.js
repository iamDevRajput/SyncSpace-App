const express = require('express')
const fs = require('fs')
const os = require('os')
const path = require('path')
const crypto = require('crypto')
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
    createTranscriptionJob,
    getTranscriptionJobStatus,
    retryTranscriptionJob,
    cancelTranscriptionJobEndpoint,
    formatTranscriptEndpoint,
    voiceChatEndpoint
} = require('./aiController')

const uploadTmpDir = path.join(os.tmpdir(), 'syncspace-audio-uploads')
fs.mkdirSync(uploadTmpDir, { recursive: true })

const audioUpload = multer({
    storage: multer.diskStorage({
        destination: (_req, _file, cb) => cb(null, uploadTmpDir),
        filename: (_req, file, cb) => {
            const safeExt = path.extname(file.originalname || '').slice(0, 10).replace(/[^a-zA-Z0-9.]/g, '')
            cb(null, `${Date.now()}_${crypto.randomBytes(4).toString('hex')}${safeExt}`)
        }
    }),
    limits: { fileSize: Number(process.env.MAX_AUDIO_FILE_BYTES) || 100 * 1024 * 1024 }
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
router.post('/transcribe/jobs', audioUpload.single('audio'), createTranscriptionJob)
router.get('/transcribe/jobs/:jobId', getTranscriptionJobStatus)
router.post('/transcribe/jobs/:jobId/retry', retryTranscriptionJob)
router.post('/transcribe/jobs/:jobId/cancel', cancelTranscriptionJobEndpoint)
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
