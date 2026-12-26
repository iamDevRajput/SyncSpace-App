const express = require('express')
require('dotenv').config()
const cors = require('cors')
const http = require('http')
const mongoose = require('mongoose')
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
const graphRouter = require('./routes/graphRoutes')
const briefingRouter = require('./routes/briefingRoutes')
const simulationRouter = require('./routes/simulationRoutes')
const meetingRouter = require('./routes/meetingRoutes')
const projectHealthRouter = require('./routes/projectHealthRoutes')
const adminRouter = require('./routes/adminRoutes')
const profileRouter = require('./routes/profileRoutes')
const discoveryRouter = require('./routes/discoveryRoutes')
const chatRouter = require('./routes/chatRoutes')
const communityRouter = require('./routes/communityRoutes')
const { isAiConfigured } = require('./ai/aiService')
const { sendError } = require('./utils/apiResponse')

// Validate required environment variables before accepting traffic
const REQUIRED_ENV = ['MONGO_URI', 'JWT_SECRET']
const missingEnv = REQUIRED_ENV.filter((key) => !process.env[key]?.trim())
if (missingEnv.length > 0) {
    console.error(`Missing required environment variables: ${missingEnv.join(', ')}`)
    process.exit(1)
}

const app = express()
const server = http.createServer(app)

// Trust the single Render reverse-proxy hop (or TRUST_PROXY_HOPS) before mounting rate limiters
// so req.ip resolves to the real client IP without trusting spoofed leftmost X-Forwarded-For headers.
const parsedTrustProxyHops = Number.parseInt(process.env.TRUST_PROXY_HOPS ?? '1', 10)
app.set('trust proxy', Number.isFinite(parsedTrustProxyHops) && parsedTrustProxyHops >= 0 ? parsedTrustProxyHops : 1)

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

// Lightweight security headers
app.use((req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff')
    res.setHeader('X-Frame-Options', 'DENY')
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin')
    next()
})

const authRateLimiter = rateLimit({
    windowMs: 15 * 60 * 1000,
    max: 100,
    standardHeaders: true,
    legacyHeaders: false,
    message: { message: 'Too many authentication attempts. Please try again later.' }
})

app.use(express.json({ limit: '500kb' }))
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
app.use('/api/graph', graphRouter)
app.use('/api/briefings', briefingRouter)
app.use('/api/simulations', simulationRouter)
app.use('/api/meetings', meetingRouter)
app.use('/api/project-health', projectHealthRouter)
app.use('/api/admin', adminRouter)
app.use('/api/profile', profileRouter)
app.use('/api/users', discoveryRouter)
app.use('/api/chat', chatRouter)
app.use('/api/communities', communityRouter)

app.set('io', io)
socketHandler(io)
connectDB()

app.get('/', (req, res) => {
    res.send('Backend server is running now')
})

app.get('/health', (req, res) => {
    const dbReady = mongoose.connection.readyState === 1
    res.status(dbReady ? 200 : 503).json({
        status: dbReady ? 'ok' : 'degraded',
        db: dbReady ? 'connected' : 'disconnected',
        aiMode: isAiConfigured() ? 'gemini' : 'fallback',
        uptimeSeconds: Math.round(process.uptime())
    })
})

// Global production-safe error handler
app.use((err, req, res, _next) => {
    if (err.type === 'entity.too.large') {
        return res.status(413).json({ message: 'Request payload too large' })
    }
    if (err instanceof SyntaxError && err.status === 400 && 'body' in err) {
        return res.status(400).json({ message: 'Invalid JSON payload' })
    }
    if (err.name === 'AppError') {
        return sendError(res, err.message, err.status || 500, err.code || 'APP_ERROR', err.details)
    }
    console.error('Unhandled server error:', err.message)
    return res.status(500).json({ message: 'Internal server error' })
})

const PORT = process.env.PORT || 3000
server.listen(PORT, () => {
    console.log(`Server running on port ${PORT}`)
})

mongoose.connection.once('open', async () => {
    try {
        const Message = require('./models/Message')
        const indexes = await Message.collection.indexes()
        const oldIdx = indexes.find((idx) => idx.name === 'conversation_1_idempotencyKey_1' && !idx.partialFilterExpression)
        if (oldIdx) {
            await Message.collection.dropIndex('conversation_1_idempotencyKey_1')
            await Message.syncIndexes()
        }
    } catch (err) {
        console.warn('Message index reconciliation skipped:', err.message)
    }
})

const gracefulShutdown = (signal) => {
    console.log(`${signal} received: closing server gracefully`)
    io.close(() => {
        server.close(() => {
            mongoose.connection.close(false).then(() => {
                process.exit(0)
            }).catch(() => process.exit(1))
        })
    })
    setTimeout(() => process.exit(1), 10000).unref()
}

process.on('SIGTERM', () => gracefulShutdown('SIGTERM'))
process.on('SIGINT', () => gracefulShutdown('SIGINT'))
