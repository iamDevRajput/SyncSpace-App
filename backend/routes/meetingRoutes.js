const express = require('express')
const multer = require('multer')
const { rateLimit } = require('express-rate-limit')
const { requireAuth } = require('../middleware/authMiddleware')
const { requireFeatureFlag } = require('../services/platformSettingsService')
const { uploadOrCreateMeeting, getMeetings, reviewMeeting } = require('../controllers/meetingController')

const meetingLimiter = rateLimit({
    windowMs: 15 * 60 * 1000,
    max: 40,
    standardHeaders: true,
    legacyHeaders: false,
    message: { success: false, message: 'Too many meeting processing requests. Please try again later.', code: 'RATE_LIMITED' }
})

const upload = multer({
    storage: multer.memoryStorage(),
    limits: { fileSize: 10 * 1024 * 1024 }
})

const router = express.Router()

router.use(requireAuth)

router.get('/:workspaceId', getMeetings)
router.post('/:workspaceId', requireFeatureFlag('meetingUploadsEnabled'), meetingLimiter, upload.single('file'), uploadOrCreateMeeting)
router.post('/:workspaceId/:meetingId/review', reviewMeeting)

module.exports = router
