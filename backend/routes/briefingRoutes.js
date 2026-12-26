const express = require('express')
const { requireAuth } = require('../middleware/authMiddleware')
const { getBriefing, markRead } = require('../controllers/briefingController')

const router = express.Router()

router.use(requireAuth)

router.get('/:workspaceId', getBriefing)
router.post('/:workspaceId/read', markRead)

module.exports = router
