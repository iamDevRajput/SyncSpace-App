const express = require('express')
const multer = require('multer')
const { requireAuth } = require('../middleware/authMiddleware')
const { uploadOrCreateMeeting, getMeetings, reviewMeeting } = require('../controllers/meetingController')

const upload = multer({
    storage: multer.memoryStorage(),
    limits: { fileSize: 10 * 1024 * 1024 }
})

const router = express.Router()

router.use(requireAuth)

router.get('/:workspaceId', getMeetings)
router.post('/:workspaceId', upload.single('file'), uploadOrCreateMeeting)
router.post('/:workspaceId/:meetingId/review', reviewMeeting)

module.exports = router
