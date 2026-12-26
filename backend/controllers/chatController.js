const { sendSuccess, sendError } = require('../utils/apiResponse')
const chatService = require('../services/chatService')
const roomConclusionService = require('../ai/services/roomConclusionService')
const Notification = require('../models/Notification')

const getInbox = async (req, res) => {
    try {
        const items = await chatService.listInbox(req.user.id, { filter: req.query.filter || 'all' })
        return sendSuccess(res, items, 'Inbox retrieved')
    } catch (err) {
        return sendError(res, err.message || 'Failed to load inbox', err.status || 500, 'INBOX_FAILED')
    }
}

const sendRequest = async (req, res) => {
    try {
        const result = await chatService.sendMessageRequest({
            fromUserId: req.user.id,
            toUserIdOrUsername: req.body?.to,
            initialMessage: req.body?.message
        })
        return sendSuccess(res, result, 'Message request processed', 201)
    } catch (err) {
        return sendError(res, err.message || 'Failed to send request', err.status || 400, 'REQUEST_FAILED')
    }
}

const getRequests = async (req, res) => {
    try {
        const data = await chatService.listMessageRequests(req.user.id)
        return sendSuccess(res, data, 'Message requests retrieved')
    } catch (err) {
        return sendError(res, err.message || 'Failed to load requests', 500, 'REQUESTS_LIST_FAILED')
    }
}

const respondRequest = async (req, res) => {
    try {
        const result = await chatService.respondToMessageRequest({
            requestId: req.params.requestId,
            userId: req.user.id,
            action: req.body?.action
        })
        if (!result) return sendError(res, 'Message request not found', 404, 'REQUEST_NOT_FOUND')
        return sendSuccess(res, result, 'Request updated')
    } catch (err) {
        return sendError(res, err.message || 'Failed to respond to request', err.status || 400, 'REQUEST_RESPOND_FAILED')
    }
}

const getWorkspaceChannels = async (req, res) => {
    try {
        const channels = await chatService.listWorkspaceChannels(req.params.workspaceId, req.user.id)
        return sendSuccess(res, channels, 'Workspace channels retrieved')
    } catch (err) {
        return sendError(res, err.message || 'Failed to load channels', err.status || 500, 'CHANNELS_FAILED')
    }
}

const postWorkspaceChannel = async (req, res) => {
    try {
        const channel = await chatService.createWorkspaceChannel(req.params.workspaceId, req.user.id, req.body || {})
        return sendSuccess(res, channel, 'Channel created', 201)
    } catch (err) {
        return sendError(res, err.message || 'Failed to create channel', err.status || 400, 'CHANNEL_CREATE_FAILED')
    }
}

const getMeetingChat = async (req, res) => {
    try {
        const data = await chatService.getOrCreateMeetingChat(req.params.meetingId, req.user.id)
        return sendSuccess(res, data, 'Meeting chat retrieved')
    } catch (err) {
        return sendError(res, err.message || 'Failed to load meeting chat', err.status || 500, 'MEETING_CHAT_FAILED')
    }
}

const getMessages = async (req, res) => {
    try {
        const data = await chatService.getMessages(req.params.conversationId, req.user.id, {
            cursor: req.query.cursor || null,
            limit: req.query.limit || 30,
            search: req.query.search || ''
        })
        return sendSuccess(res, data, 'Messages retrieved')
    } catch (err) {
        return sendError(res, err.message || 'Failed to load messages', err.status || 500, 'MESSAGES_FAILED')
    }
}

const postMessage = async (req, res) => {
    try {
        const result = await chatService.sendMessage({
            conversationId: req.params.conversationId,
            senderId: req.user.id,
            content: req.body?.content,
            messageType: req.body?.messageType || 'text',
            replyTo: req.body?.replyTo || null,
            forwardedFrom: req.body?.forwardedFrom || null,
            attachments: req.body?.attachments || [],
            idempotencyKey: req.body?.idempotencyKey,
            voiceTranscript: req.body?.voiceTranscript || '',
            voiceDurationSec: req.body?.voiceDurationSec || 0,
            io: req.app.get('io')
        })
        return sendSuccess(res, result, 'Message sent', result.deduplicated ? 200 : 201)
    } catch (err) {
        return sendError(res, err.message || 'Failed to send message', err.status || 400, 'MESSAGE_SEND_FAILED')
    }
}

const patchMessage = async (req, res) => {
    try {
        const msg = await chatService.editMessage({
            messageId: req.params.messageId,
            userId: req.user.id,
            content: req.body?.content,
            io: req.app.get('io')
        })
        if (!msg) return sendError(res, 'Message not found', 404, 'MESSAGE_NOT_FOUND')
        return sendSuccess(res, msg, 'Message updated')
    } catch (err) {
        return sendError(res, err.message || 'Failed to edit message', err.status || 400, 'MESSAGE_EDIT_FAILED')
    }
}

const removeMessage = async (req, res) => {
    try {
        const msg = await chatService.deleteMessage({
            messageId: req.params.messageId,
            userId: req.user.id,
            io: req.app.get('io')
        })
        if (!msg) return sendError(res, 'Message not found', 404, 'MESSAGE_NOT_FOUND')
        return sendSuccess(res, msg, 'Message deleted')
    } catch (err) {
        return sendError(res, err.message || 'Failed to delete message', err.status || 400, 'MESSAGE_DELETE_FAILED')
    }
}

const reactToMessage = async (req, res) => {
    try {
        const msg = await chatService.toggleReaction({
            messageId: req.params.messageId,
            userId: req.user.id,
            emoji: req.body?.emoji,
            io: req.app.get('io')
        })
        if (!msg) return sendError(res, 'Message not found', 404, 'MESSAGE_NOT_FOUND')
        return sendSuccess(res, msg, 'Reaction updated')
    } catch (err) {
        return sendError(res, err.message || 'Failed to react', err.status || 400, 'REACTION_FAILED')
    }
}

const markRead = async (req, res) => {
    try {
        const result = await chatService.markConversationRead({
            conversationId: req.params.conversationId,
            userId: req.user.id,
            lastReadMessageId: req.body?.lastReadMessageId || null,
            io: req.app.get('io')
        })
        return sendSuccess(res, result, 'Conversation marked read')
    } catch (err) {
        return sendError(res, err.message || 'Failed to mark read', err.status || 400, 'MARK_READ_FAILED')
    }
}

const uploadAttachment = async (req, res) => {
    try {
        if (!req.file) return sendError(res, 'File is required', 400, 'FILE_REQUIRED')
        const att = await chatService.uploadChatAttachment({
            file: req.file,
            conversationId: req.params.conversationId,
            userId: req.user.id,
            isVoiceMessage: req.body?.isVoiceMessage === 'true',
            durationSeconds: req.body?.durationSeconds || 0
        })
        return sendSuccess(res, att, 'Attachment uploaded', 201)
    } catch (err) {
        return sendError(res, err.message || 'Upload failed', err.status || 400, 'UPLOAD_FAILED')
    }
}

const downloadAttachment = async (req, res) => {
    try {
        const result = await chatService.getAuthorizedAttachment(req.params.attachmentId, req.user.id)
        if (result.error) return sendError(res, result.error, result.status, 'ATTACHMENT_ACCESS_DENIED')
        return res.download(result.attachment.storagePath, result.attachment.originalName)
    } catch (err) {
        return sendError(res, err.message || 'Download failed', 500, 'DOWNLOAD_FAILED')
    }
}

const transcribeVoice = async (req, res) => {
    try {
        const result = await chatService.transcribeVoiceAttachment(req.params.attachmentId, req.user.id)
        return sendSuccess(res, result, 'Voice message transcribed')
    } catch (err) {
        return sendError(res, err.message || 'Transcription failed', err.status || 500, 'VOICE_TRANSCRIBE_FAILED')
    }
}

const summarizeAi = async (req, res) => {
    try {
        const result = await chatService.summarizeConversationAi({
            conversationId: req.params.conversationId,
            userId: req.user.id,
            messageIds: req.body?.messageIds || []
        })
        return sendSuccess(res, result, 'Conversation summarized')
    } catch (err) {
        return sendError(res, err.message || 'AI summarize failed', err.status || 500, 'AI_SUMMARIZE_FAILED')
    }
}

const suggestTasksAi = async (req, res) => {
    try {
        const result = await chatService.extractTasksFromConversation({
            conversationId: req.params.conversationId,
            userId: req.user.id,
            messageIds: req.body?.messageIds || []
        })
        return sendSuccess(res, result, 'Task suggestions extracted')
    } catch (err) {
        return sendError(res, err.message || 'Task extraction failed', err.status || 500, 'AI_TASKS_FAILED')
    }
}

const approveTaskAi = async (req, res) => {
    try {
        const result = await chatService.approveConversationTask({
            conversationId: req.params.conversationId,
            userId: req.user.id,
            title: req.body?.title,
            assignedToUserId: req.body?.assignedToUserId || null,
            dueDateText: req.body?.dueDateText || '',
            sourceMessageId: req.body?.sourceMessageId || null
        })
        return sendSuccess(res, result, 'Task created from message', 201)
    } catch (err) {
        return sendError(res, err.message || 'Task creation failed', err.status || 400, 'TASK_APPROVE_FAILED')
    }
}

const saveAsNoteAi = async (req, res) => {
    try {
        const result = await chatService.saveConversationAsNote({
            conversationId: req.params.conversationId,
            userId: req.user.id,
            messageIds: req.body?.messageIds || [],
            title: req.body?.title || ''
        })
        return sendSuccess(res, result, 'Note created from conversation', 201)
    } catch (err) {
        return sendError(res, err.message || 'Note creation failed', err.status || 400, 'NOTE_SAVE_FAILED')
    }
}

const getNotifications = async (req, res) => {
    try {
        const items = await Notification.find({ user: req.user.id }).sort({ createdAt: -1 }).limit(30).lean()
        const unreadCount = await Notification.countDocuments({ user: req.user.id, isRead: false })
        return sendSuccess(res, { items, unreadCount }, 'Notifications retrieved')
    } catch {
        return sendError(res, 'Failed to load notifications', 500, 'NOTIFICATIONS_FAILED')
    }
}

const markNotificationsRead = async (req, res) => {
    try {
        await Notification.updateMany({ user: req.user.id, isRead: false }, { $set: { isRead: true } })
        return sendSuccess(res, { read: true }, 'Notifications marked read')
    } catch {
        return sendError(res, 'Failed to update notifications', 500, 'NOTIFICATIONS_READ_FAILED')
    }
}

const getRoomDiscussion = async (req, res) => {
    try {
        const result = await chatService.getOrCreateRoomConversation(req.params.roomId, req.user.id)
        return sendSuccess(res, { conversation: result.conversation, note: result.note }, 'Room discussion ready')
    } catch (err) {
        return sendError(res, err.message || 'Unable to load room discussion', err.status || 400, 'ROOM_DISCUSSION_FAILED')
    }
}

const getRoomParticipants = async (req, res) => {
    try {
        const participants = await chatService.getRoomParticipants(req.params.roomId, req.user.id)
        return sendSuccess(res, participants, 'Room participants retrieved')
    } catch (err) {
        return sendError(res, err.message || 'Unable to load room participants', err.status || 400, 'ROOM_PARTICIPANTS_FAILED')
    }
}

const startRoomMemberDm = async (req, res) => {
    try {
        const result = await chatService.startOrGetRoomMemberDm({
            roomId: req.params.roomId,
            fromUserId: req.user.id,
            targetUserId: req.params.targetUserId
        })
        return sendSuccess(res, result, 'Private chat ready')
    } catch (err) {
        return sendError(res, err.message || 'Unable to start private chat', err.status || 400, 'ROOM_DM_FAILED')
    }
}

const togglePinMessage = async (req, res) => {
    try {
        const io = req.app.get('io')
        const result = await chatService.togglePinMessage({
            conversationId: req.params.conversationId,
            messageId: req.params.messageId,
            userId: req.user.id,
            io
        })
        return sendSuccess(res, result, result.pinned ? 'Message pinned' : 'Message unpinned')
    } catch (err) {
        return sendError(res, err.message || 'Unable to toggle pin', err.status || 400, 'PIN_FAILED')
    }
}

const searchMessages = async (req, res) => {
    try {
        const items = await chatService.searchConversationMessages({
            conversationId: req.params.conversationId,
            userId: req.user.id,
            q: req.query.q || '',
            limit: req.query.limit
        })
        return sendSuccess(res, items, 'Search results')
    } catch (err) {
        return sendError(res, err.message || 'Search failed', err.status || 400, 'SEARCH_FAILED')
    }
}

const generateRoomConclusion = async (req, res) => {
    try {
        const result = await roomConclusionService.generateRoomConclusion({
            roomId: req.params.roomId,
            conversationId: req.body?.conversationId || null,
            userId: req.user.id,
            scope: req.body?.scope || 'room',
            selectedMessageIds: req.body?.selectedMessageIds || []
        })
        return sendSuccess(res, result, 'AI conclusion generated', 201)
    } catch (err) {
        return sendError(res, err.message || 'AI conclusion failed', err.status || 400, err.code || 'ROOM_AI_CONCLUSION_FAILED')
    }
}

const approveRoomConclusion = async (req, res) => {
    try {
        const doc = await roomConclusionService.approveConclusion({
            roomId: req.params.roomId,
            conclusionId: req.params.conclusionId,
            userId: req.user.id
        })
        return sendSuccess(res, doc, 'Conclusion approved')
    } catch (err) {
        return sendError(res, err.message || 'Unable to approve conclusion', err.status || 400, 'APPROVE_CONCLUSION_FAILED')
    }
}

const createTaskFromRoomConclusion = async (req, res) => {
    try {
        const result = await roomConclusionService.createTaskFromConclusion({
            roomId: req.params.roomId,
            conclusionId: req.params.conclusionId,
            userId: req.user.id,
            title: req.body?.title,
            assigneeId: req.body?.assigneeId || null,
            dueDateText: req.body?.dueDateText || '',
            sourceMessageId: req.body?.sourceMessageId || null
        })
        return sendSuccess(res, result, result.deduplicated ? 'Existing task matched' : 'Task created', result.deduplicated ? 200 : 201)
    } catch (err) {
        return sendError(res, err.message || 'Unable to create task', err.status || 400, 'CONCLUSION_TASK_FAILED')
    }
}

const saveDecisionFromRoomConclusion = async (req, res) => {
    try {
        const result = await roomConclusionService.saveDecisionFromConclusion({
            roomId: req.params.roomId,
            conclusionId: req.params.conclusionId,
            userId: req.user.id,
            title: req.body?.title,
            reasoning: req.body?.reasoning || '',
            supportingEvidence: req.body?.supportingEvidence || '',
            sourceMessageId: req.body?.sourceMessageId || null
        })
        return sendSuccess(res, result, result.deduplicated ? 'Existing decision matched' : 'Decision saved', result.deduplicated ? 200 : 201)
    } catch (err) {
        return sendError(res, err.message || 'Unable to save decision', err.status || 400, 'CONCLUSION_DECISION_FAILED')
    }
}

module.exports = {
    getRoomDiscussion,
    getRoomParticipants,
    startRoomMemberDm,
    togglePinMessage,
    searchMessages,
    generateRoomConclusion,
    approveRoomConclusion,
    createTaskFromRoomConclusion,
    saveDecisionFromRoomConclusion,
    getInbox,
    sendRequest,
    getRequests,
    respondRequest,
    getWorkspaceChannels,
    postWorkspaceChannel,
    getMeetingChat,
    getMessages,
    postMessage,
    patchMessage,
    removeMessage,
    reactToMessage,
    markRead,
    uploadAttachment,
    downloadAttachment,
    transcribeVoice,
    summarizeAi,
    suggestTasksAi,
    approveTaskAi,
    saveAsNoteAi,
    getNotifications,
    markNotificationsRead
}
