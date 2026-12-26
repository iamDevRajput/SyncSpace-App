const jwt = require('jsonwebtoken')
const Note = require('../models/Note')
const User = require('../models/User')
const { normalizeRoomId, hasNoteOrWorkspaceAccess } = require('../utils/noteAccess')
const { loadAuthorizedWorkspace } = require('../utils/workspaceAccess')
const { createPresenceTracker } = require('./presenceTracker')
const { authorizeConversation } = require('../services/chatService')

const workspaceChannel = (workspaceId) => `workspace:${String(workspaceId)}`

const emitWorkspaceEvent = (io, workspaceId, event, payload = {}) => {
    if (!io || !workspaceId || !event) return
    io.to(workspaceChannel(workspaceId)).emit(event, {
        workspaceId: String(workspaceId),
        timestamp: new Date().toISOString(),
        ...payload
    })
}

const extractSocketToken = (socket) => {
    const authToken = socket.handshake.auth?.token
    if (typeof authToken === 'string' && authToken.trim()) {
        return authToken.replace(/^Bearer\s+/i, '').trim()
    }
    const header = socket.handshake.headers?.authorization
    if (typeof header === 'string' && header.startsWith('Bearer ')) {
        return header.slice(7).trim()
    }
    return ''
}

const socketHandler = (io) => {
    const presence = createPresenceTracker()

    const emitRoomUsers = (roomId) => {
        io.to(roomId).emit('room-users', presence.getRoomUserCount(roomId))
        io.to(roomId).emit('room-online-users', {
            roomId,
            userIds: presence.getRoomUserIds(roomId)
        })
    }
    io.use(async (socket, next) => {
        try {
            const token = extractSocketToken(socket)
            if (!token) {
                return next(new Error('Authentication required'))
            }

            const decoded = jwt.verify(token, process.env.JWT_SECRET)
            const user = await User.findById(decoded.id).select('name email accountStatus tokenVersion platformRole')
            if (!user) {
                return next(new Error('Authentication failed'))
            }
            if (user.accountStatus === 'suspended') {
                return next(new Error('Account suspended'))
            }
            if ((decoded.tokenVersion ?? 0) !== (user.tokenVersion ?? 0)) {
                return next(new Error('Session revoked'))
            }

            socket.user = {
                id: user._id.toString(),
                name: user.name,
                email: user.email,
                platformRole: user.platformRole || 'user'
            }
            socket.data.authorizedRooms = new Set()
            return next()
        } catch {
            return next(new Error('Invalid or expired token'))
        }
    })

    io.on('connection', (socket) => {
        socket.on('join-room', async (rawRoomId) => {
            try {
                const roomId = normalizeRoomId(rawRoomId)
                if (!roomId) return

                const note = await Note.findOne({ roomId }).select('owner collaborators workspace roomId')
                const access = note ? await hasNoteOrWorkspaceAccess(note, socket.user.id) : { allowed: false }
                if (!note || !access.allowed) {
                    socket.emit('room-error', { message: 'Access denied for this room' })
                    return
                }

                socket.data.authorizedRooms.add(roomId)
                socket.join(roomId)
                presence.addPresence(roomId, socket.user.id, socket.id)
                emitRoomUsers(roomId)
            } catch {
                socket.emit('room-error', { message: 'Unable to join room' })
            }
        })

        socket.on('leave-room', (rawRoomId) => {
            const roomId = normalizeRoomId(rawRoomId)
            if (!roomId || !socket.data.authorizedRooms.has(roomId)) return

            socket.data.authorizedRooms.delete(roomId)
            socket.leave(roomId)
            presence.removePresence(roomId, socket.user.id, socket.id)
            emitRoomUsers(roomId)
        })

        socket.on('note-change', ({ roomId: rawRoomId, content, title } = {}) => {
            const roomId = normalizeRoomId(rawRoomId)
            if (!roomId || !socket.data.authorizedRooms.has(roomId)) return

            socket.to(roomId).emit('note-change', { content, title })
        })

        socket.on('user-typing', ({ roomId: rawRoomId } = {}) => {
            const roomId = normalizeRoomId(rawRoomId)
            if (!roomId || !socket.data.authorizedRooms.has(roomId)) return

            socket.to(roomId).emit('user-typing', {
                userId: socket.user.id,
                userName: socket.user.name
            })
        })

        socket.on('join-workspace', async (workspaceId) => {
            try {
                if (!workspaceId) return
                const access = await loadAuthorizedWorkspace(String(workspaceId), socket.user.id)
                if (access.error) {
                    socket.emit('workspace-error', { message: access.error })
                    return
                }
                const channel = workspaceChannel(workspaceId)
                socket.data.authorizedRooms.add(channel)
                socket.join(channel)
                socket.emit('workspace-joined', { workspaceId: String(workspaceId) })
            } catch {
                socket.emit('workspace-error', { message: 'Unable to join workspace channel' })
            }
        })

        socket.on('leave-workspace', (workspaceId) => {
            if (!workspaceId) return
            const channel = workspaceChannel(workspaceId)
            if (!socket.data.authorizedRooms.has(channel)) return
            socket.data.authorizedRooms.delete(channel)
            socket.leave(channel)
        })

        socket.on('conversation:join', async (conversationId) => {
            try {
                if (!conversationId) return
                const auth = await authorizeConversation(String(conversationId), socket.user.id)
                if (auth.error) {
                    socket.emit('conversation:error', { conversationId: String(conversationId), message: auth.error })
                    return
                }
                const channel = `chat:${String(conversationId)}`
                socket.data.authorizedRooms.add(channel)
                socket.join(channel)
                socket.emit('conversation:joined', { conversationId: String(conversationId) })
            } catch {
                socket.emit('conversation:error', { message: 'Unable to join conversation' })
            }
        })

        socket.on('conversation:leave', (conversationId) => {
            if (!conversationId) return
            const channel = `chat:${String(conversationId)}`
            if (!socket.data.authorizedRooms.has(channel)) return
            socket.data.authorizedRooms.delete(channel)
            socket.leave(channel)
        })

        socket.on('typing:start', ({ conversationId } = {}) => {
            if (!conversationId) return
            const channel = `chat:${String(conversationId)}`
            if (!socket.data.authorizedRooms.has(channel)) return
            socket.to(channel).emit('typing:start', {
                conversationId: String(conversationId),
                userId: socket.user.id,
                userName: socket.user.name
            })
        })

        socket.on('typing:stop', ({ conversationId } = {}) => {
            if (!conversationId) return
            const channel = `chat:${String(conversationId)}`
            if (!socket.data.authorizedRooms.has(channel)) return
            socket.to(channel).emit('typing:stop', {
                conversationId: String(conversationId),
                userId: socket.user.id
            })
        })

        socket.on('disconnecting', () => {
            const affected = presence.removeSocketFromAllRooms(socket.user.id, socket.id)
            for (const { roomId, count } of affected) {
                io.to(roomId).emit('room-users', count)
                io.to(roomId).emit('room-online-users', {
                    roomId,
                    userIds: presence.getRoomUserIds(roomId)
                })
            }
        })
    })
}

module.exports = socketHandler
module.exports.emitWorkspaceEvent = emitWorkspaceEvent
