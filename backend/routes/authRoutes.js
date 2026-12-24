const express = require('express')
const { register, login, me } = require('../controllers/authController')
const { googleAuth, googleCallback } = require('./auth')
const { requireAuth } = require('../middleware/authMiddleware')

const router = express.Router()

router.post('/register', register)
router.post('/login', login)
router.get('/me', requireAuth, me)

// Google OAuth
router.get('/google', googleAuth)
router.get('/google/callback', googleCallback)

module.exports = router
