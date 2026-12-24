const express = require('express')
require('dotenv').config()
const cors = require('cors')
const http = require('http')
const { Server } = require('socket.io')
const { rateLimit } = require('express-rate-limit')
const passport = require('passport')
require('./config/passport')

const connectDB = require('./config/db')
const socketHandler = require('./socket/socketHandler')
const authRouter = require('./routes/authRoutes')
const noteRouter = require('./routes/noteRoutes')
const workspaceRouter = require('./routes/workspaceRoutes')
const intelligenceRouter = require('./routes/intelligenceRoutes')
const aiRouter = require('./ai/aiRoutes')

const app = express()
const server = http.createServer(app)

const allowedOrigins = [
    'http://localhost:5173',
    ...(process.env.CLIENT_URL ? [process.env.CLIENT_URL.replace(/\/$/, '')] : [])
]

const io = new Server(server, {
    cors: {
        origin: allowedOrigins,
        credentials: true
    }
})

const authRateLimiter = rateLimit({
    windowMs: 15 * 60 * 1000,
    max: 100,
    standardHeaders: true,
    legacyHeaders: false,
    message: { message: 'Too many authentication attempts. Please try again later.' }
})

app.use(express.json({ limit: '100kb' }))
app.use(cors({
    origin: allowedOrigins,
    credentials: true
}))
app.use(passport.initialize())

app.use('/api/auth', authRateLimiter, authRouter)
app.use('/api/notes', noteRouter)
app.use('/api/workspaces', workspaceRouter)
app.use('/api/intelligence', intelligenceRouter)
app.use('/api/ai', aiRouter)

socketHandler(io)
connectDB()

app.get('/', (req, res) => {
    res.send('Backend server is running now')
})

const PORT = process.env.PORT || 3000
server.listen(PORT, () => {
    console.log(`Server running on port ${PORT}`)
})
