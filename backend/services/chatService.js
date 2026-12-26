const crypto = require('crypto')
const fsp = require('fs/promises')
const os = require('os')
const path = require('path')
const mongoose = require('mongoose')
const Conversation = require('../models/Conversation')
const ConversationMember = require('../models/ConversationMember')
const Message = require('../models/Message')
const MessageRequest = require('../models/MessageRequest')
const ChatAttachment = require('../models/ChatAttachment')
const Notification = require('../models/Notification')
const User = require('../models/User')
const Workspace = require('../models/Workspace')
const Meeting = require('../models/Meeting')
const Community = require('../models/Community')
const CommunityMember = require('../models/CommunityMember')
const ActionItem = require('../models/ActionItem')
const Note = require('../models/Note')
const { loadAuthorizedWorkspace, getWorkspaceRole } = require('../utils/workspaceAccess')
const { normalizeRoomId, hasNoteOrWorkspaceAccess } = require('../utils/noteAccess')
const { isAiConfigured, callGemini, extractJson } = require('../ai/aiService')
const { transcribeAudioBuffer } = require('../ai/services/transcriptionService')

const CHAT_MEDIA_DIR = process.env.CHAT_UPLOAD_DIR || path.join(os.tmpdir(), 'syncspace-chat-media')
const MAX_CHAT_FILE_BYTES = 25 * 1024 * 1024
const SAFE_FILENAME_RE = /[^a-zA-Z0-9._-]/g

const makeDmKey = (id1, id2) => [String(id1), String(id2)].sort().join('_')

const validateChatAttachmentMagic = (buffer, mimeType = '', originalName = '') => {
    if (!Buffer.isBuffer(buffer) || buffer.length === 0) return { valid: false, reason: 'Empty file' }
    if (buffer.length > MAX_CHAT_FILE_BYTES) return { valid: false, reason: 'File exceeds 25MB limit' }

    const head = buffer.subarray(0, 12)
    const ascii = head.toString('ascii')
    const ext = (originalName.split('.').pop() || '').toLowerCase()

    const isPng = head[0] === 0x89 && ascii.slice(1, 4) === 'PNG'
    const isJpeg = head[0] === 0xff && head[1] === 0xd8 && head[2] === 0xff
    const isGif = ascii.startsWith('GIF8')
    const isWebp = ascii.startsWith('RIFF') && ascii.slice(8, 12) === 'WEBP'
    const isPdf = ascii.startsWith('%PDF-')
    const isZipOrDocx = head[0] === 0x50 && head[1] === 0x4b
    const isWav = ascii.startsWith('RIFF') && ascii.slice(8, 12) === 'WAVE'
    const isWebm = head[0] === 0x1a && head[1] === 0x45 && head[2] === 0xdf && head[3] === 0xa3
    const isOgg = ascii.startsWith('OggS')
    const isMp4 = ascii.slice(4, 8) === 'ftyp'
    const isMp3 = ascii.startsWith('ID3') || (head[0] === 0xff && (head[1] & 0xe0) === 0xe0)
    const isPlainText = ['txt', 'md', 'csv', 'json'].includes(ext) && !buffer.includes(0)

    if (isPng || isJpeg || isGif || isWebp || isPdf || isZipOrDocx || isWav || isWebm || isOgg || isMp4 || isMp3 || isPlainText) {
        return { valid: true, mimeType: mimeType || 'application/octet-stream' }
    }
    return { valid: false, reason: 'Unsupported or invalid file signature' }
}

const authorizeConversation = async (conversationId, userId) => {
    if (!mongoose.Types.ObjectId.isValid(conversationId)) {
        return { error: 'Invalid conversation ID', status: 400 }
    }
    const conv = await Conversation.findById(conversationId).lean()
    if (!conv) return { error: 'Conversation not found', status: 404 }

    if (conv.type === 'dm' || conv.type === 'group') {
        const membership = await ConversationMember.findOne({ conversation: conv._id, user: userId }).lean()
        if (!membership) return { error: 'Access denied for this conversation', status: 403 }

        if (conv.type === 'dm') {
            const members = await ConversationMember.find({ conversation: conv._id }).select('user').lean()
            const otherId = members.find((m) => String(m.user) !== String(userId))?.user
            if (otherId) {
                const [me, other] = await Promise.all([
                    User.findById(userId).select('blockedUsers').lean(),
                    User.findById(otherId).select('blockedUsers accountStatus').lean()
                ])
                const iBlocked = (me?.blockedUsers || []).map(String).includes(String(otherId))
                const theyBlocked = (other?.blockedUsers || []).map(String).includes(String(userId))
                if (iBlocked || theyBlocked) {
                    return { error: 'Messaging is blocked between these accounts', status: 403 }
                }
            }
        }
        return { conversation: conv, role: membership.role, membership }
    }

    if (conv.type === 'room_group') {
        const note = await Note.findOne({ roomId: conv.roomId, archived: { $ne: true } })
            .select('owner collaborators workspace roomId title')
        const access = note ? await hasNoteOrWorkspaceAccess(note, userId) : { allowed: false }
        if (!note || !access.allowed) {
            return { error: 'Access denied for this room discussion', status: 403 }
        }
        return {
            conversation: conv,
            note,
            role: access.isOwner ? 'owner' : 'member',
            workspaceId: note.workspace || null
        }
    }

    if (conv.type === 'workspace_channel') {
        const access = await loadAuthorizedWorkspace(conv.workspace, userId)
        if (access.error) return { error: access.error, status: access.status }
        return { conversation: conv, role: access.role, workspace: access.workspace }
    }

    if (conv.type === 'meeting_chat') {
        const meeting = await Meeting.findById(conv.meeting).select('workspace').lean()
        if (!meeting) return { error: 'Meeting not found', status: 404 }
        const access = await loadAuthorizedWorkspace(meeting.workspace, userId)
        if (access.error) return { error: access.error, status: access.status }
        return { conversation: conv, role: access.role, workspace: access.workspace, meeting }
    }

    if (conv.type === 'community_channel') {
        const community = await Community.findById(conv.community).lean()
        if (!community) return { error: 'Community not found', status: 404 }
        const cm = await CommunityMember.findOne({ community: community._id, user: userId }).lean()
        if (cm?.status === 'banned') return { error: 'You are banned from this community', status: 403 }
        if (community.visibility === 'private' && (!cm || cm.status !== 'active')) {
            return { error: 'Join approval required for this private community', status: 403 }
        }
        return { conversation: conv, role: cm?.role || 'guest', community, communityMember: cm }
    }

    return { error: 'Unsupported conversation type', status: 400 }
}

const sendMessageRequest = async ({ fromUserId, toUserIdOrUsername, initialMessage }) => {
    const cleanMsg = String(initialMessage || '').trim()
    if (!cleanMsg) {
        const err = new Error('Initial message is required')
        err.status = 400
        throw err
    }

    let targetUser = null
    if (mongoose.Types.ObjectId.isValid(toUserIdOrUsername)) {
        targetUser = await User.findById(toUserIdOrUsername).select('name displayName username accountStatus blockedUsers').lean()
    } else {
        const uname = String(toUserIdOrUsername || '').trim().replace(/^@+/, '').toLowerCase()
        targetUser = await User.findOne({ username: uname }).select('name displayName username accountStatus blockedUsers').lean()
    }

    if (!targetUser || targetUser.accountStatus === 'suspended') {
        const err = new Error('Recipient not found')
        err.status = 404
        throw err
    }
    if (String(targetUser._id) === String(fromUserId)) {
        const err = new Error('Cannot message yourself')
        err.status = 400
        throw err
    }

    const me = await User.findById(fromUserId).select('name displayName blockedUsers').lean()
    const theyBlocked = (targetUser.blockedUsers || []).map(String).includes(String(fromUserId))
    const iBlocked = (me?.blockedUsers || []).map(String).includes(String(targetUser._id))
    if (theyBlocked || iBlocked) {
        const err = new Error('Unable to send message request to this user')
        err.status = 403
        throw err
    }

    // Check if DM already exists
    const dmKey = makeDmKey(fromUserId, targetUser._id)
    const existingDm = await Conversation.findOne({ dmKey }).lean()
    if (existingDm) {
        return { alreadyConnected: true, conversation: existingDm }
    }

    const existingReq = await MessageRequest.findOne({ fromUser: fromUserId, toUser: targetUser._id })
    if (existingReq) {
        if (existingReq.status === 'rejected' || existingReq.status === 'blocked') {
            const err = new Error('Message request was declined')
            err.status = 403
            throw err
        }
        if (existingReq.status === 'pending') {
            if (existingReq.messageCount >= 3) {
                const err = new Error('Request limit reached. Wait for recipient acceptance.')
                err.status = 429
                throw err
            }
            existingReq.messageCount += 1
            existingReq.initialMessage = cleanMsg
            await existingReq.save()
            return { request: existingReq, alreadyConnected: false }
        }
    }

    const request = await MessageRequest.create({
        fromUser: fromUserId,
        toUser: targetUser._id,
        status: 'pending',
        initialMessage: cleanMsg,
        messageCount: 1
    })

    await Notification.create({
        user: targetUser._id,
        type: 'message_request',
        title: `New message request from ${me?.displayName || me?.name || 'a user'}`,
        body: cleanMsg.slice(0, 140),
        link: '/inbox?tab=requests',
        metadata: { requestId: request._id }
    }).catch(() => {})

    return { request, alreadyConnected: false }
}

const listMessageRequests = async (userId) => {
    const [incoming, outgoing] = await Promise.all([
        MessageRequest.find({ toUser: userId, status: 'pending' })
            .populate('fromUser', 'name displayName username avatarUrl designation')
            .sort({ createdAt: -1 })
            .lean(),
        MessageRequest.find({ fromUser: userId })
            .populate('toUser', 'name displayName username avatarUrl designation')
            .sort({ createdAt: -1 })
            .lean()
    ])
    return { incoming, outgoing }
}

const respondToMessageRequest = async ({ requestId, userId, action }) => {
    const reqDoc = await MessageRequest.findOne({ _id: requestId, toUser: userId })
    if (!reqDoc) return null

    if (action === 'reject') {
        reqDoc.status = 'rejected'
        await reqDoc.save()
        return { request: reqDoc }
    }

    if (action === 'block') {
        reqDoc.status = 'blocked'
        await reqDoc.save()
        await User.updateOne({ _id: userId }, { $addToSet: { blockedUsers: reqDoc.fromUser } })
        return { request: reqDoc }
    }

    if (action === 'accept') {
        const dmKey = makeDmKey(reqDoc.fromUser, reqDoc.toUser)
        let conv = await Conversation.findOne({ dmKey })
        if (!conv) {
            conv = await Conversation.create({
                type: 'dm',
                dmKey,
                createdBy: reqDoc.fromUser,
                lastMessageAt: new Date(),
                lastMessagePreview: reqDoc.initialMessage.slice(0, 140)
            })
        }

        await ConversationMember.bulkWrite([
            {
                updateOne: {
                    filter: { conversation: conv._id, user: reqDoc.fromUser },
                    update: { $setOnInsert: { conversation: conv._id, user: reqDoc.fromUser, role: 'member' } },
                    upsert: true
                }
            },
            {
                updateOne: {
                    filter: { conversation: conv._id, user: reqDoc.toUser },
                    update: { $setOnInsert: { conversation: conv._id, user: reqDoc.toUser, role: 'member', unreadCount: 1 } },
                    upsert: true
                }
            }
        ])

        await Message.create({
            conversation: conv._id,
            sender: reqDoc.fromUser,
            messageType: 'text',
            content: reqDoc.initialMessage,
            idempotencyKey: `req_${reqDoc._id}`
        }).catch(() => {})

        reqDoc.status = 'accepted'
        reqDoc.conversation = conv._id
        await reqDoc.save()
        return { request: reqDoc, conversation: conv }
    }

    const err = new Error('Invalid action')
    err.status = 400
    throw err
}

const ensureDefaultWorkspaceChannels = async (workspaceId, ownerId = null) => {
    const existing = await Conversation.find({ workspace: workspaceId, type: 'workspace_channel' }).lean()
    if (existing.length > 0) return existing

    const defaults = [
        { workspace: workspaceId, type: 'workspace_channel', title: 'General', channelSlug: 'general', description: 'Team discussion', createdBy: ownerId },
        { workspace: workspaceId, type: 'workspace_channel', title: 'Announcements', channelSlug: 'announcements', description: 'Important updates from owners & admins', isAnnouncementOnly: true, createdBy: ownerId }
    ]
    return Conversation.insertMany(defaults)
}

const listWorkspaceChannels = async (workspaceId, userId) => {
    const access = await loadAuthorizedWorkspace(workspaceId, userId)
    if (access.error) {
        const err = new Error(access.error)
        err.status = access.status
        throw err
    }

    await ensureDefaultWorkspaceChannels(workspaceId, access.workspace.owner)
    return Conversation.find({ workspace: workspaceId, type: 'workspace_channel' })
        .sort({ createdAt: 1 })
        .lean()
}

const createWorkspaceChannel = async (workspaceId, userId, { title, description = '', isAnnouncementOnly = false }) => {
    const access = await loadAuthorizedWorkspace(workspaceId, userId)
    if (access.error) {
        const err = new Error(access.error)
        err.status = access.status
        throw err
    }
    if (!['owner', 'admin'].includes(access.role)) {
        const err = new Error('Only workspace owners or admins can create channels')
        err.status = 403
        throw err
    }

    const cleanTitle = String(title || '').trim()
    if (!cleanTitle) {
        const err = new Error('Channel title is required')
        err.status = 400
        throw err
    }

    const slug = cleanTitle.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 40) || 'channel'
    return Conversation.create({
        type: 'workspace_channel',
        workspace: workspaceId,
        title: cleanTitle.slice(0, 80),
        description: String(description || '').slice(0, 300),
        channelSlug: `${slug}-${Date.now().toString(36).slice(-3)}`,
        isAnnouncementOnly: Boolean(isAnnouncementOnly),
        createdBy: userId
    })
}

const getOrCreateMeetingChat = async (meetingId, userId) => {
    const meeting = await Meeting.findById(meetingId).lean()
    if (!meeting) {
        const err = new Error('Meeting not found')
        err.status = 404
        throw err
    }
    const access = await loadAuthorizedWorkspace(meeting.workspace, userId)
    if (access.error) {
        const err = new Error(access.error)
        err.status = access.status
        throw err
    }

    let conv = await Conversation.findOne({ meeting: meeting._id, type: 'meeting_chat' }).lean()
    if (!conv) {
        conv = await Conversation.create({
            type: 'meeting_chat',
            meeting: meeting._id,
            workspace: meeting.workspace,
            title: `Meeting: ${meeting.title}`,
            createdBy: userId
        })
    }
    return { conversation: conv, meeting }
}

const listInbox = async (userId, { filter = 'all' } = {}) => {
    const [dmMemberships, workspaces, communityMemberships] = await Promise.all([
        ConversationMember.find({ user: userId })
            .populate({
                path: 'conversation',
                match: { type: { $in: ['dm', 'group'] } }
            })
            .lean(),
        Workspace.find({
            archived: { $ne: true },
            $or: [{ owner: userId }, { 'members.user': userId }]
        }).select('_id name').lean(),
        CommunityMember.find({ user: userId, status: 'active' }).select('community').lean()
    ])

    const wsIds = workspaces.map((w) => w._id)
    const commIds = communityMemberships.map((c) => c.community)

    const [wsChannels, meetingChats, commChannels, memberStates] = await Promise.all([
        wsIds.length > 0 ? Conversation.find({ workspace: { $in: wsIds }, type: 'workspace_channel' }).populate('workspace', 'name').lean() : [],
        wsIds.length > 0 ? Conversation.find({ workspace: { $in: wsIds }, type: 'meeting_chat' }).populate('meeting', 'title').lean() : [],
        commIds.length > 0 ? Conversation.find({ community: { $in: commIds }, type: 'community_channel' }).populate('community', 'name').lean() : [],
        ConversationMember.find({ user: userId }).lean()
    ])

    const stateMap = new Map(memberStates.map((m) => [String(m.conversation), m]))

    // Populate other DM participant display info (never email)
    const dmConvIds = dmMemberships.map((m) => m.conversation?._id).filter(Boolean)
    const otherMembers = dmConvIds.length > 0
        ? await ConversationMember.find({ conversation: { $in: dmConvIds }, user: { $ne: userId } })
            .populate('user', 'name displayName username avatarUrl lastSeenAt showLastSeen')
            .lean()
        : []
    const otherMap = new Map(otherMembers.map((m) => [String(m.conversation), m.user]))

    const combined = []
    for (const dm of dmMemberships) {
        if (!dm.conversation) continue
        const other = otherMap.get(String(dm.conversation._id))
        combined.push({
            ...dm.conversation,
            title: dm.conversation.type === 'dm' ? (other?.displayName || other?.name || 'Direct Message') : dm.conversation.title,
            peer: other ? {
                id: other._id,
                name: other.displayName || other.name,
                username: other.username || '',
                avatarUrl: other.avatarUrl || '',
                lastSeenAt: other.showLastSeen !== false ? other.lastSeenAt : null
            } : null,
            unreadCount: dm.unreadCount || 0,
            muted: Boolean(dm.muted),
            archived: Boolean(dm.archived)
        })
    }

    for (const c of [...wsChannels, ...meetingChats, ...commChannels]) {
        const st = stateMap.get(String(c._id))
        combined.push({
            ...c,
            unreadCount: st?.unreadCount || 0,
            muted: Boolean(st?.muted),
            archived: Boolean(st?.archived)
        })
    }

    const filtered = combined.filter((c) => {
        if (filter === 'personal') return c.type === 'dm'
        if (filter === 'groups') return c.type === 'group'
        if (filter === 'workspaces') return c.type === 'workspace_channel'
        if (filter === 'meetings') return c.type === 'meeting_chat'
        if (filter === 'communities') return c.type === 'community_channel'
        if (filter === 'unread') return (c.unreadCount || 0) > 0
        return !c.archived
    })

    return filtered.sort((a, b) => new Date(b.lastMessageAt || b.createdAt) - new Date(a.lastMessageAt || a.createdAt))
}

const getMessages = async (conversationId, userId, { cursor = null, limit = 30, search = '' } = {}) => {
    const auth = await authorizeConversation(conversationId, userId)
    if (auth.error) {
        const err = new Error(auth.error)
        err.status = auth.status
        throw err
    }

    const query = { conversation: conversationId }
    if (cursor && mongoose.Types.ObjectId.isValid(cursor)) {
        query._id = { $lt: new mongoose.Types.ObjectId(cursor) }
    }
    if (search && search.trim()) {
        query.content = { $regex: search.trim().replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), $options: 'i' }
    }

    const safeLimit = Math.min(Math.max(Number(limit) || 30, 1), 60)
    const items = await Message.find(query)
        .populate('sender', 'name displayName username avatarUrl')
        .populate('replyTo', 'content sender deletedAt')
        .populate('attachments', 'originalName mimeType sizeBytes isVoiceMessage durationSeconds transcript')
        .sort({ _id: -1 })
        .limit(safeLimit)
        .lean()

    const ordered = items.reverse()
    return {
        conversation: auth.conversation,
        items: ordered,
        nextCursor: items.length === safeLimit ? String(ordered[0]._id) : null
    }
}

const sendMessage = async ({
    conversationId,
    senderId,
    content = '',
    messageType = 'text',
    replyTo = null,
    forwardedFrom = null,
    attachments = [],
    idempotencyKey = undefined,
    voiceTranscript = '',
    voiceDurationSec = 0,
    io = null
}) => {
    const auth = await authorizeConversation(conversationId, senderId)
    if (auth.error) {
        const err = new Error(auth.error)
        err.status = auth.status
        throw err
    }

    if (auth.conversation.isAnnouncementOnly && !['owner', 'admin', 'moderator'].includes(auth.role)) {
        const err = new Error('Only owners, admins, or moderators can post in announcement channels')
        err.status = 403
        throw err
    }
    if (auth.communityMember?.status === 'muted') {
        const err = new Error('You are muted in this community')
        err.status = 403
        throw err
    }

    const cleanContent = String(content || '').trim()
    if (!cleanContent && (!attachments || attachments.length === 0)) {
        const err = new Error('Message content or attachment is required')
        err.status = 400
        throw err
    }

    if (idempotencyKey) {
        const dup = await Message.findOne({ conversation: conversationId, idempotencyKey })
            .populate('sender', 'name displayName username avatarUrl')
            .lean()
        if (dup) return { message: dup, deduplicated: true }
    }

    const msg = await Message.create({
        conversation: conversationId,
        sender: senderId,
        messageType,
        content: cleanContent,
        attachments,
        replyTo: replyTo || null,
        forwardedFrom: forwardedFrom || null,
        idempotencyKey: idempotencyKey || undefined,
        voiceTranscript,
        voiceDurationSec
    })

    const populated = await Message.findById(msg._id)
        .populate('sender', 'name displayName username avatarUrl')
        .populate('replyTo', 'content sender deletedAt')
        .populate('attachments', 'originalName mimeType sizeBytes isVoiceMessage durationSeconds transcript')
        .lean()

    const senderName = populated?.sender?.displayName || populated?.sender?.name || 'Member'
    const preview = cleanContent || (messageType === 'voice' ? '🎙 Voice message' : '📎 Attachment')

    await Promise.all([
        Conversation.updateOne(
            { _id: conversationId },
            { $set: { lastMessageAt: msg.createdAt, lastMessagePreview: preview.slice(0, 140), lastMessageSenderName: senderName } }
        ),
        ConversationMember.updateMany(
            { conversation: conversationId, user: { $ne: senderId } },
            { $inc: { unreadCount: 1 } }
        )
    ])

    if (io) {
        io.to(`chat:${String(conversationId)}`).emit('message:new', {
            conversationId: String(conversationId),
            message: populated
        })
    }

    return { message: populated, deduplicated: false }
}

const editMessage = async ({ messageId, userId, content, io = null }) => {
    const msg = await Message.findById(messageId)
    if (!msg || msg.deletedAt) return null
    if (String(msg.sender) !== String(userId)) {
        const err = new Error('Only the sender can edit this message')
        err.status = 403
        throw err
    }
    msg.content = String(content || '').trim().slice(0, 8000)
    msg.editedAt = new Date()
    await msg.save()

    if (io) {
        io.to(`chat:${String(msg.conversation)}`).emit('message:edit', {
            conversationId: String(msg.conversation),
            messageId: String(msg._id),
            content: msg.content,
            editedAt: msg.editedAt
        })
    }
    return msg
}

const deleteMessage = async ({ messageId, userId, io = null }) => {
    const msg = await Message.findById(messageId)
    if (!msg) return null
    const auth = await authorizeConversation(msg.conversation, userId)
    const canModerate = ['owner', 'admin', 'moderator'].includes(auth.role)
    if (String(msg.sender) !== String(userId) && !canModerate) {
        const err = new Error('Not authorized to delete this message')
        err.status = 403
        throw err
    }
    msg.content = ''
    msg.deletedAt = new Date()
    await msg.save()

    if (io) {
        io.to(`chat:${String(msg.conversation)}`).emit('message:delete', {
            conversationId: String(msg.conversation),
            messageId: String(msg._id),
            deletedAt: msg.deletedAt
        })
    }
    return msg
}

const toggleReaction = async ({ messageId, userId, emoji, io = null }) => {
    const msg = await Message.findById(messageId)
    if (!msg || msg.deletedAt) return null
    const auth = await authorizeConversation(msg.conversation, userId)
    if (auth.error) {
        const err = new Error(auth.error)
        err.status = auth.status
        throw err
    }

    const cleanEmoji = String(emoji || '').trim().slice(0, 16)
    if (!cleanEmoji) return msg

    const existing = msg.reactions.find((r) => r.emoji === cleanEmoji)
    if (!existing) {
        msg.reactions.push({ emoji: cleanEmoji, users: [userId] })
    } else {
        const idx = existing.users.findIndex((u) => String(u) === String(userId))
        if (idx >= 0) existing.users.splice(idx, 1)
        else existing.users.push(userId)
        msg.reactions = msg.reactions.filter((r) => r.users.length > 0)
    }
    await msg.save()

    if (io) {
        io.to(`chat:${String(msg.conversation)}`).emit('message:reaction', {
            conversationId: String(msg.conversation),
            messageId: String(msg._id),
            reactions: msg.reactions
        })
    }
    return msg
}

const markConversationRead = async ({ conversationId, userId, lastReadMessageId = null, io = null }) => {
    const auth = await authorizeConversation(conversationId, userId)
    if (auth.error) {
        const err = new Error(auth.error)
        err.status = auth.status
        throw err
    }

    await ConversationMember.updateOne(
        { conversation: conversationId, user: userId },
        {
            $set: {
                unreadCount: 0,
                lastReadAt: new Date(),
                ...(lastReadMessageId ? { lastReadMessageId } : {})
            }
        },
        { upsert: true }
    )

    if (io) {
        io.to(`chat:${String(conversationId)}`).emit('message:read', {
            conversationId: String(conversationId),
            userId: String(userId),
            readAt: new Date().toISOString()
        })
    }
    return { read: true }
}

const uploadChatAttachment = async ({ file, conversationId, userId, isVoiceMessage = false, durationSeconds = 0 }) => {
    const auth = await authorizeConversation(conversationId, userId)
    if (auth.error) {
        if (file?.path) await fsp.unlink(file.path).catch(() => {})
        const err = new Error(auth.error)
        err.status = auth.status
        throw err
    }

    const buf = await fsp.readFile(file.path)
    const sig = validateChatAttachmentMagic(buf, file.mimetype, file.originalname)
    if (!sig.valid) {
        await fsp.unlink(file.path).catch(() => {})
        const err = new Error(sig.reason)
        err.status = 400
        throw err
    }

    await fsp.mkdir(CHAT_MEDIA_DIR, { recursive: true })
    const safeName = `${Date.now()}_${crypto.randomBytes(6).toString('hex')}_${file.originalname.replace(SAFE_FILENAME_RE, '_')}`
    const dest = path.join(CHAT_MEDIA_DIR, safeName)
    await fsp.rename(file.path, dest).catch(async () => {
        await fsp.copyFile(file.path, dest)
        await fsp.unlink(file.path).catch(() => {})
    })

    const sha256 = crypto.createHash('sha256').update(buf).digest('hex')
    const attachment = await ChatAttachment.create({
        owner: userId,
        conversation: conversationId,
        originalName: file.originalname.slice(0, 180),
        mimeType: sig.mimeType,
        sizeBytes: buf.length,
        storagePath: dest,
        sha256,
        isVoiceMessage: Boolean(isVoiceMessage),
        durationSeconds: Number(durationSeconds) || 0
    })

    return attachment
}

const getAuthorizedAttachment = async (attachmentId, userId) => {
    const att = await ChatAttachment.findById(attachmentId).lean()
    if (!att) return { error: 'Attachment not found', status: 404 }
    const auth = await authorizeConversation(att.conversation, userId)
    if (auth.error) return { error: auth.error, status: auth.status }
    return { attachment: att }
}

const transcribeVoiceAttachment = async (attachmentId, userId) => {
    const res = await getAuthorizedAttachment(attachmentId, userId)
    if (res.error) {
        const err = new Error(res.error)
        err.status = res.status
        throw err
    }
    const att = res.attachment
    if (att.transcript) return { transcript: att.transcript, cached: true }

    const buf = await fsp.readFile(att.storagePath)
    const out = await transcribeAudioBuffer({
        buffer: buf,
        mimeType: att.mimeType,
        originalName: att.originalName,
        durationSeconds: att.durationSeconds,
        userId
    })

    await ChatAttachment.updateOne({ _id: att._id }, { $set: { transcript: out.transcript } })
    await Message.updateMany({ attachments: att._id }, { $set: { voiceTranscript: out.transcript } })
    return out
}

// ── AI CONVERSATION INTELLIGENCE (EXPLICIT USER ACTION ONLY) ──
const summarizeConversationAi = async ({ conversationId, userId, messageIds = [] }) => {
    const auth = await authorizeConversation(conversationId, userId)
    if (auth.error) {
        const err = new Error(auth.error)
        err.status = auth.status
        throw err
    }

    const query = { conversation: conversationId, deletedAt: null }
    if (Array.isArray(messageIds) && messageIds.length > 0) {
        query._id = { $in: messageIds }
    }
    const msgs = await Message.find(query)
        .populate('sender', 'name displayName')
        .sort({ createdAt: -1 })
        .limit(50)
        .lean()
    const ordered = msgs.reverse()

    const transcript = ordered
        .map((m) => `${m.sender?.displayName || m.sender?.name || 'User'}: ${m.content || m.voiceTranscript || '[attachment]'}`)
        .join('\n')

    if (!transcript.trim()) return { summary: 'No messages to summarize.', mode: 'fallback' }

    if (!isAiConfigured()) {
        return {
            summary: ordered.slice(-5).map((m) => `• ${m.sender?.name || 'User'}: ${m.content}`).join('\n'),
            mode: 'fallback'
        }
    }

    const prompt = [
        'Summarize this conversation concisely into Key Points and Decisions (do not invent facts).',
        transcript.slice(0, 16000)
    ].join('\n\n')
    const raw = await callGemini(prompt, { jsonMode: false, meta: { userId, workspaceId: auth.conversation.workspace, operation: 'summarize' } })
    return { summary: (typeof raw === 'string' ? raw : raw?.text || '').trim(), mode: 'gemini' }
}

const extractTasksFromConversation = async ({ conversationId, userId, messageIds = [] }) => {
    const auth = await authorizeConversation(conversationId, userId)
    if (auth.error) {
        const err = new Error(auth.error)
        err.status = auth.status
        throw err
    }

    const query = { conversation: conversationId, deletedAt: null }
    if (Array.isArray(messageIds) && messageIds.length > 0) {
        query._id = { $in: messageIds }
    }
    const msgs = await Message.find(query)
        .populate('sender', 'name displayName')
        .sort({ createdAt: -1 })
        .limit(40)
        .lean()
    const ordered = msgs.reverse()

    const lines = ordered.map((m) => ({
        id: String(m._id),
        sender: m.sender?.displayName || m.sender?.name || 'User',
        text: m.content || m.voiceTranscript || ''
    })).filter((x) => x.text)

    let suggestions = []
    let mode = 'fallback'

    if (isAiConfigured() && lines.length > 0) {
        try {
            const prompt = [
                'Extract explicit actionable tasks from these chat messages. Never guess owners or deadlines.',
                'Return JSON array: [{"title":"","ownerMentioned":"","deadlineMentioned":"","sourceMessageId":"","sourceExcerpt":""}]',
                JSON.stringify(lines)
            ].join('\n\n')
            const raw = await callGemini(prompt, { jsonMode: true, meta: { userId, workspaceId: auth.conversation.workspace, operation: 'extract' } })
            const parsed = extractJson(typeof raw === 'string' ? raw : raw?.text)
            if (Array.isArray(parsed)) {
                suggestions = parsed
                mode = 'gemini'
            }
        } catch {
            // fallback below
        }
    }

    if (suggestions.length === 0) {
        suggestions = lines
            .filter((l) => /\b(will |todo|need to|must |by )\b/i.test(l.text))
            .slice(0, 8)
            .map((l) => ({
                title: l.text.slice(0, 140),
                ownerMentioned: '',
                deadlineMentioned: '',
                sourceMessageId: l.id,
                sourceExcerpt: l.text.slice(0, 200)
            }))
    }

    return { suggestions, mode }
}

const approveConversationTask = async ({ conversationId, userId, title, assignedToUserId = null, dueDateText = '', sourceMessageId = null }) => {
    const auth = await authorizeConversation(conversationId, userId)
    if (auth.error) {
        const err = new Error(auth.error)
        err.status = auth.status
        throw err
    }
    const workspaceId = auth.conversation.workspace
    if (!workspaceId) {
        const err = new Error('Tasks can only be created from workspace or meeting conversations')
        err.status = 400
        throw err
    }

    const wsAccess = await loadAuthorizedWorkspace(workspaceId, userId)
    if (wsAccess.error) {
        const err = new Error(wsAccess.error)
        err.status = wsAccess.status
        throw err
    }

    if (assignedToUserId) {
        const assigneeOk = await loadAuthorizedWorkspace(workspaceId, assignedToUserId)
        if (assigneeOk.error) {
            const err = new Error('Proposed owner is not a member of this workspace')
            err.status = 400
            throw err
        }
    }

    let anchorNote = await Note.findOne({ workspace: workspaceId }).sort({ updatedAt: -1 }).lean()
    if (!anchorNote) {
        anchorNote = await Note.create({
            title: 'Workspace Chat Tasks',
            content: 'Tasks approved from workspace conversations.',
            roomId: crypto.randomBytes(3).toString('hex').toUpperCase(),
            owner: userId,
            workspace: workspaceId
        })
    }

    const task = await ActionItem.create({
        workspace: workspaceId,
        sourceNote: anchorNote._id,
        sourceRoomId: anchorNote.roomId,
        title: String(title || '').trim().slice(0, 200),
        description: sourceMessageId ? `Approved from message ${sourceMessageId}` : 'Approved from conversation',
        assignedTo: assignedToUserId || null,
        dueDateText: String(dueDateText || '').slice(0, 100),
        status: 'pending',
        approvalStatus: 'approved',
        approvedBy: userId
    })

    return { task }
}

const saveConversationAsNote = async ({ conversationId, userId, messageIds = [], title = '' }) => {
    const auth = await authorizeConversation(conversationId, userId)
    if (auth.error) {
        const err = new Error(auth.error)
        err.status = auth.status
        throw err
    }

    const query = { conversation: conversationId, deletedAt: null }
    if (Array.isArray(messageIds) && messageIds.length > 0) {
        query._id = { $in: messageIds }
    }
    const msgs = await Message.find(query).populate('sender', 'name displayName').sort({ createdAt: 1 }).limit(60).lean()
    const body = msgs.map((m) => `**${m.sender?.displayName || m.sender?.name || 'User'}**: ${m.content || m.voiceTranscript || '[attachment]'}`).join('\n\n')

    const note = await Note.create({
        title: String(title || `Notes from ${auth.conversation.title || 'Chat'}`).slice(0, 140),
        content: body || 'Saved conversation note.',
        roomId: crypto.randomBytes(3).toString('hex').toUpperCase(),
        owner: userId,
        workspace: auth.conversation.workspace || null
    })
    return { note }
}

const getOrCreateRoomConversation = async (rawRoomId, userId) => {
    const roomId = normalizeRoomId(rawRoomId)
    if (!roomId) {
        const err = new Error('Room ID is required')
        err.status = 400
        throw err
    }

    const note = await Note.findOne({ roomId, archived: { $ne: true } })
        .select('_id title roomId owner collaborators workspace')
    if (!note) {
        const err = new Error('Room not found')
        err.status = 404
        throw err
    }

    const access = await hasNoteOrWorkspaceAccess(note, userId)
    if (!access.allowed) {
        const err = new Error('Access denied for this room')
        err.status = 403
        throw err
    }

    const conv = await Conversation.findOneAndUpdate(
        { roomId, type: 'room_group' },
        {
            $setOnInsert: {
                type: 'room_group',
                roomId,
                note: note._id,
                workspace: note.workspace || null,
                title: note.title ? `${note.title} Discussion` : `Room ${roomId} Discussion`,
                createdBy: note.owner || userId
            }
        },
        { upsert: true, new: true }
    ).lean()

    await ConversationMember.findOneAndUpdate(
        { conversation: conv._id, user: userId },
        { $setOnInsert: { role: access.isOwner ? 'owner' : 'member' } },
        { upsert: true, new: true }
    )

    return { conversation: conv, note, access }
}

const getRoomParticipants = async (rawRoomId, userId) => {
    const { note } = await getOrCreateRoomConversation(rawRoomId, userId)
    const idSet = new Set()
    const roleMap = new Map()

    if (note.owner) {
        idSet.add(String(note.owner))
        roleMap.set(String(note.owner), 'owner')
    }
    for (const cId of note.collaborators || []) {
        const s = String(cId)
        idSet.add(s)
        if (!roleMap.has(s)) roleMap.set(s, 'collaborator')
    }

    if (note.workspace) {
        const ws = await Workspace.findById(note.workspace).select('owner members').lean()
        if (ws?.owner) {
            const s = String(ws.owner)
            idSet.add(s)
            if (!roleMap.has(s)) roleMap.set(s, 'workspace_owner')
        }
        for (const m of ws?.members || []) {
            if (!m?.user) continue
            const s = String(m.user)
            idSet.add(s)
            if (!roleMap.has(s)) roleMap.set(s, m.role || 'member')
        }
    }

    const users = await User.find({ _id: { $in: Array.from(idSet) }, accountStatus: { $ne: 'suspended' } })
        .select('name displayName username avatarUrl designation showLastSeen lastSeenAt')
        .lean()

    return users.map((u) => ({
        _id: u._id,
        name: u.name,
        displayName: u.displayName || u.name,
        username: u.username || '',
        avatarUrl: u.avatarUrl || '',
        designation: u.designation || '',
        role: roleMap.get(String(u._id)) || 'member',
        lastSeenAt: u.showLastSeen === false ? null : u.lastSeenAt
    }))
}

const startOrGetRoomMemberDm = async ({ roomId: rawRoomId, fromUserId, targetUserId }) => {
    if (String(fromUserId) === String(targetUserId)) {
        const err = new Error('Cannot start a private chat with yourself')
        err.status = 400
        throw err
    }
    const { note } = await getOrCreateRoomConversation(rawRoomId, fromUserId)
    const targetAccess = await hasNoteOrWorkspaceAccess(note, targetUserId)
    if (!targetAccess.allowed) {
        const err = new Error('Target user is not an authorized participant of this room')
        err.status = 403
        throw err
    }

    const [me, target] = await Promise.all([
        User.findById(fromUserId).select('blockedUsers').lean(),
        User.findById(targetUserId).select('blockedUsers accountStatus name displayName username avatarUrl').lean()
    ])
    if (!target || target.accountStatus === 'suspended') {
        const err = new Error('Target user not found')
        err.status = 404
        throw err
    }
    const iBlocked = (me?.blockedUsers || []).map(String).includes(String(targetUserId))
    const theyBlocked = (target.blockedUsers || []).map(String).includes(String(fromUserId))
    if (iBlocked || theyBlocked) {
        const err = new Error('Private messaging is blocked between these accounts')
        err.status = 403
        throw err
    }

    const dmKey = makeDmKey(fromUserId, targetUserId)
    const conv = await Conversation.findOneAndUpdate(
        { dmKey },
        { $setOnInsert: { type: 'dm', dmKey, createdBy: fromUserId } },
        { upsert: true, new: true }
    ).lean()

    await Promise.all([
        ConversationMember.findOneAndUpdate(
            { conversation: conv._id, user: fromUserId },
            { $setOnInsert: { role: 'member' } },
            { upsert: true }
        ),
        ConversationMember.findOneAndUpdate(
            { conversation: conv._id, user: targetUserId },
            { $setOnInsert: { role: 'member' } },
            { upsert: true }
        )
    ])

    return {
        conversation: conv,
        peer: {
            _id: target._id,
            name: target.name,
            displayName: target.displayName || target.name,
            username: target.username || '',
            avatarUrl: target.avatarUrl || ''
        }
    }
}

const togglePinMessage = async ({ conversationId, messageId, userId, io = null }) => {
    const auth = await authorizeConversation(conversationId, userId)
    if (auth.error) {
        const err = new Error(auth.error)
        err.status = auth.status
        throw err
    }

    const msg = await Message.findOne({ _id: messageId, conversation: conversationId, deletedAt: null }).lean()
    if (!msg) {
        const err = new Error('Message not found in this conversation')
        err.status = 404
        throw err
    }

    const existing = (auth.conversation.pinnedMessages || []).map(String)
    const isPinned = existing.includes(String(messageId))
    const update = isPinned
        ? { $pull: { pinnedMessages: msg._id } }
        : { $addToSet: { pinnedMessages: msg._id } }

    const updated = await Conversation.findByIdAndUpdate(conversationId, update, { new: true })
        .select('pinnedMessages')
        .lean()

    if (io) {
        io.to(`chat:${conversationId}`).emit('conversation:pinned', {
            conversationId: String(conversationId),
            pinnedMessages: updated.pinnedMessages
        })
    }
    return { pinned: !isPinned, pinnedMessages: updated.pinnedMessages }
}

const searchConversationMessages = async ({ conversationId, userId, q = '', limit = 30 }) => {
    const auth = await authorizeConversation(conversationId, userId)
    if (auth.error) {
        const err = new Error(auth.error)
        err.status = auth.status
        throw err
    }

    const clean = String(q || '').trim()
    if (!clean) return []
    const safeRegex = new RegExp(clean.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i')

    return Message.find({
        conversation: conversationId,
        deletedAt: null,
        $or: [{ content: safeRegex }, { voiceTranscript: safeRegex }]
    })
        .populate('sender', 'name displayName username avatarUrl')
        .sort({ createdAt: -1 })
        .limit(Math.min(Math.max(Number(limit) || 30, 1), 60))
        .lean()
}

module.exports = {
    authorizeConversation,
    getOrCreateRoomConversation,
    getRoomParticipants,
    startOrGetRoomMemberDm,
    togglePinMessage,
    searchConversationMessages,
    sendMessageRequest,
    listMessageRequests,
    respondToMessageRequest,
    ensureDefaultWorkspaceChannels,
    listWorkspaceChannels,
    createWorkspaceChannel,
    getOrCreateMeetingChat,
    listInbox,
    getMessages,
    sendMessage,
    editMessage,
    deleteMessage,
    toggleReaction,
    markConversationRead,
    uploadChatAttachment,
    getAuthorizedAttachment,
    transcribeVoiceAttachment,
    summarizeConversationAi,
    extractTasksFromConversation,
    approveConversationTask,
    saveConversationAsNote
}
