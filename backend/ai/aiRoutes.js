const express = require('express')
const { rateLimit } = require('express-rate-limit')
const { requireAuth } = require('../middleware/authMiddleware')
const { status, summarize, assist, titles, chat } = require('./aiController')

const router = express.Router()

const aiRateLimiter = rateLimit({
    windowMs: 60 * 1000,
    max: 20,
    standardHeaders: true,
    legacyHeaders: false,
    message: { message: 'Too many AI requests. Please wait a minute and try again.' }
})

router.use(requireAuth)
router.use(aiRateLimiter)

router.get('/status', status)
router.post('/summarize', summarize)
router.post('/assist', assist)
router.post('/titles', titles)
router.post('/chat', chat)

module.exports = router
