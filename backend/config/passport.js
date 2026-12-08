const passport = require('passport')
const GoogleStrategy = require('passport-google-oauth20').Strategy
const User = require('../models/User')


if (process.env.GOOGLE_CLIENT_ID && process.env.GOOGLE_CLIENT_SECRET) {
    passport.use(new GoogleStrategy(
        {
            clientID: process.env.GOOGLE_CLIENT_ID,
            clientSecret: process.env.GOOGLE_CLIENT_SECRET,
            callbackURL: process.env.GOOGLE_CALLBACK_URL || 'http://localhost:3000/api/auth/google/callback'
        },
        async (accessToken, refreshToken, profile, done) => {
            try{
                const email = profile.emails[0].value

                let user = await User.findOne({ email })
                
                if(!user) {
                    user = await User.create({
                        name: profile.displayName,email,googleId: profile.id
                    })
                }

                done(null, user)
            }catch (error) {
                done(error, null)
            }
        }
    ))
} else {
    console.warn('Google OAuth disabled: GOOGLE_CLIENT_ID or GOOGLE_CLIENT_SECRET is not set')
}