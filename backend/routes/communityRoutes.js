const express = require('express')
const { requireAuth } = require('../middleware/authMiddleware')
const communityController = require('../controllers/communityController')

const router = express.Router()
router.use(requireAuth)

router.get('/', communityController.list)
router.post('/', communityController.create)
router.get('/:communityId', communityController.getOne)
router.post('/:communityId/join', communityController.join)
router.post('/:communityId/leave', communityController.leave)
router.post('/:communityId/members/:targetUserId/moderate', communityController.moderate)

module.exports = router
