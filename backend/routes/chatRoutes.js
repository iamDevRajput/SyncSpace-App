const express = require('express')
const fs = require('fs')
const os = require('os')
const path = require('path')
const crypto = require('crypto')
const multer = require('multer')
const { rateLimit } = require('express-rate-limit')
const { requireAuth } = require('../middleware/authMiddleware')
const chatController = require('../controllers/chatController')

const tmpDir = path.join(os.tmpdir(), 'syncspace-chat-uploads')
fs.mkdirSync(tmpDir, { recursive: true })

const chatUpload = multer({
    storage: multer.diskStorage({
        destination: (_req, _file, cb) => cb(null, tmpDir),
        filename: (_req, file, cb) => {
            const safeExt = path.extname(file.originalname || '').slice(0, 10).replace(/[^a-zA-Z0-9.]/g, '')
            cb(null, `${Date.now()}_${crypto.randomBytes(4).toString('hex')}${safeExt}`)
        }
    }),
    limits: { fileSize: 25 * 1024 * 1024 }
})

const chatLimiter = rateLimit({
    windowMs: 60 * 1000,
    max: 90,
    standardHeaders: true,
    legacyHeaders: false,
    message: { success: false, message: 'Too many messaging requests.', code: 'RATE_LIMITED' }
})

const router = express.Router()
router.use(requireAuth, chatLimiter)

// Inbox & Requests
router.get('/inbox', chatController.getInbox)
router.get('/requests', chatController.getRequests)
router.post('/requests', chatController.sendRequest)
router.post('/requests/:requestId/respond', chatController.respondRequest)

// Notifications
router.get('/notifications', chatController.getNotifications)
router.post('/notifications/read', chatController.markNotificationsRead)

// Room-Centric Group Discussion, Participants, Private Member DM & RAG Conclusions
router.get('/rooms/:roomId/discussion', chatController.getRoomDiscussion)
router.get('/rooms/:roomId/participants', chatController.getRoomParticipants)
router.post('/rooms/:roomId/dm/:targetUserId', chatController.startRoomMemberDm)
router.post('/rooms/:roomId/ai/conclusion', chatController.generateRoomConclusion)
router.post('/rooms/:roomId/ai/conclusions/:conclusionId/approve', chatController.approveRoomConclusion)
router.post('/rooms/:roomId/ai/conclusions/:conclusionId/tasks', chatController.createTaskFromRoomConclusion)
router.post('/rooms/:roomId/ai/conclusions/:conclusionId/decisions', chatController.saveDecisionFromRoomConclusion)

// Workspace & Meeting Channels
router.get('/workspaces/:workspaceId/channels', chatController.getWorkspaceChannels)
router.post('/workspaces/:workspaceId/channels', chatController.postWorkspaceChannel)
router.get('/meetings/:meetingId', chatController.getMeetingChat)

// Messages & Attachments
router.get('/conversations/:conversationId/messages', chatController.getMessages)
router.get('/conversations/:conversationId/messages/search', chatController.searchMessages)
router.post('/conversations/:conversationId/messages', chatController.postMessage)
router.post('/conversations/:conversationId/messages/:messageId/pin', chatController.togglePinMessage)
router.post('/conversations/:conversationId/read', chatController.markRead)
router.post('/conversations/:conversationId/attachments', chatUpload.single('file'), chatController.uploadAttachment)
router.get('/attachments/:attachmentId/download', chatController.downloadAttachment)
router.post('/attachments/:attachmentId/transcribe', chatController.transcribeVoice)

router.patch('/messages/:messageId', chatController.patchMessage)
router.delete('/messages/:messageId', chatController.removeMessage)
router.post('/messages/:messageId/react', chatController.reactToMessage)

// Explicit User-Triggered AI Conversation Intelligence
router.post('/conversations/:conversationId/ai/summarize', chatController.summarizeAi)
router.post('/conversations/:conversationId/ai/tasks', chatController.suggestTasksAi)
router.post('/conversations/:conversationId/ai/tasks/approve', chatController.approveTaskAi)
router.post('/conversations/:conversationId/ai/save-note', chatController.saveAsNoteAi)

module.exports = router
