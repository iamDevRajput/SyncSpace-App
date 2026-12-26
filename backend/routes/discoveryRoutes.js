const express = require('express')
const { rateLimit } = require('express-rate-limit')
const { requireAuth } = require('../middleware/authMiddleware')
const discoveryController = require('../controllers/discoveryController')

const searchLimiter = rateLimit({
    windowMs: 60 * 1000,
    max: 45,
    standardHeaders: true,
    legacyHeaders: false,
    message: { success: false, message: 'Too many search requests. Slow down.', code: 'RATE_LIMITED' }
})

const reportLimiter = rateLimit({
    windowMs: 15 * 60 * 1000,
    max: 20,
    standardHeaders: true,
    legacyHeaders: false,
    message: { success: false, message: 'Too many report submissions. Please try again later.', code: 'RATE_LIMITED' }
})

const router = express.Router()

router.use(requireAuth)

router.get('/username/check', discoveryController.checkUsername)
router.get('/username/suggest', discoveryController.suggestUsername)
router.put('/username', discoveryController.updateUsername)
router.put('/privacy', discoveryController.updatePrivacy)
router.get('/search', searchLimiter, discoveryController.searchUsers)
router.get('/public/:username', discoveryController.getPublicUserProfile)
router.post('/:userId/block', discoveryController.block)
router.delete('/:userId/block', discoveryController.unblock)
router.post('/report', reportLimiter, discoveryController.report)

module.exports = router
