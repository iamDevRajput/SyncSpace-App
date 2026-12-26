const express = require('express')
const { requireAuth } = require('../middleware/authMiddleware')
const {
    getMyProfile,
    updateMyProfile,
    changeMyPassword,
    revokeOtherSessions
} = require('../controllers/profileController')

const router = express.Router()

router.use(requireAuth)

router.get('/me', getMyProfile)
router.put('/me', updateMyProfile)
router.post('/change-password', changeMyPassword)
router.post('/revoke-other-sessions', revokeOtherSessions)

module.exports = router
