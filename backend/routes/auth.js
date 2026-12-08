const passport = require('passport')
const jwt = require('jsonwebtoken')

const CLIENT_URL = (process.env.CLIENT_URL || 'http://localhost:5173').replace(/\/$/, '')
const isGoogleConfigured = () =>
  Boolean(process.env.GOOGLE_CLIENT_ID && process.env.GOOGLE_CLIENT_SECRET)

// 🔹 Step 1: Google login start
const googleAuth = (req, res, next) => {
  if (!isGoogleConfigured()) {
    return res.redirect(`${CLIENT_URL}/?error=google_oauth_not_configured`)
  }
  return passport.authenticate('google', {
    scope: ['profile', 'email']
  })(req, res, next)
}

// 🔹 Step 2: Google callback handler
const googleCallback = [
  (req, res, next) => {
    if (!isGoogleConfigured()) {
      return res.redirect(`${CLIENT_URL}/?error=google_oauth_not_configured`)
    }
    return passport.authenticate('google', { session: false })(req, res, next)
  },
  (req, res) => {
    try {
      if (!req.user) {
        return res.redirect(`${CLIENT_URL}/?error=auth_failed`)
      }

      const token = jwt.sign(
        { id: req.user._id },
        process.env.JWT_SECRET,
        { expiresIn: '7d' }
      )

      res.redirect(`${CLIENT_URL}/oauth-success?token=${token}`)
    } catch (err) {
      console.log("OAuth Error:", err)
      res.redirect(`${CLIENT_URL}/?error=server_error`)
    }
  }
]

module.exports = {
  googleAuth,
  googleCallback
}