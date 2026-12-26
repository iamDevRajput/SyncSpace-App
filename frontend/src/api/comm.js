import API from './axios'

// User Identity & Discovery
export const checkUsername = (username) => API.get('/users/username/check', { params: { username } })
export const suggestUsername = () => API.get('/users/username/suggest')
export const updateUsername = (username) => API.put('/users/username', { username })
export const updatePrivacySettings = (payload) => API.put('/users/privacy', payload)
export const searchUsers = (q) => API.get('/users/search', { params: { q } })
export const blockUser = (userId) => API.post(`/users/${userId}/block`)
export const reportTarget = (payload) => API.post('/users/report', payload)

// Inbox, Requests & Channels
export const getInbox = (filter = 'all') => API.get('/chat/inbox', { params: { filter } })
export const getMessageRequests = () => API.get('/chat/requests')
export const sendMessageRequest = (to, message) => API.post('/chat/requests', { to, message })
export const respondMessageRequest = (requestId, action) =>
    API.post(`/chat/requests/${requestId}/respond`, { action })

export const getWorkspaceChannels = (workspaceId) => API.get(`/chat/workspaces/${workspaceId}/channels`)
export const createWorkspaceChannel = (workspaceId, payload) =>
    API.post(`/chat/workspaces/${workspaceId}/channels`, payload)
export const getMeetingChat = (meetingId) => API.get(`/chat/meetings/${meetingId}`)

// Messages, Reactions, Attachments & Voice
export const getMessages = (conversationId, params = {}) =>
    API.get(`/chat/conversations/${conversationId}/messages`, { params })
export const sendMessage = (conversationId, payload) =>
    API.post(`/chat/conversations/${conversationId}/messages`, payload)
export const editMessage = (messageId, content) =>
    API.patch(`/chat/messages/${messageId}`, { content })
export const deleteMessage = (messageId) =>
    API.delete(`/chat/messages/${messageId}`)
export const reactToMessage = (messageId, emoji) =>
    API.post(`/chat/messages/${messageId}/react`, { emoji })
export const markConversationRead = (conversationId, lastReadMessageId) =>
    API.post(`/chat/conversations/${conversationId}/read`, { lastReadMessageId })

export const uploadChatAttachment = (conversationId, formData) =>
    API.post(`/chat/conversations/${conversationId}/attachments`, formData, {
        headers: { 'Content-Type': 'multipart/form-data' }
    })
export const transcribeVoiceMessage = (attachmentId) =>
    API.post(`/chat/attachments/${attachmentId}/transcribe`)

// AI Conversation Intelligence (Explicitly Triggered)
export const summarizeConversation = (conversationId, messageIds = []) =>
    API.post(`/chat/conversations/${conversationId}/ai/summarize`, { messageIds })
export const suggestTasksFromChat = (conversationId, messageIds = []) =>
    API.post(`/chat/conversations/${conversationId}/ai/tasks`, { messageIds })
export const approveTaskFromChat = (conversationId, payload) =>
    API.post(`/chat/conversations/${conversationId}/ai/tasks/approve`, payload)
export const saveChatAsNote = (conversationId, payload) =>
    API.post(`/chat/conversations/${conversationId}/ai/save-note`, payload)

// Communities
export const listCommunities = (params = {}) => API.get('/communities', { params })
export const createCommunity = (payload) => API.post('/communities', payload)
export const getCommunity = (communityId) => API.get(`/communities/${communityId}`)
export const joinCommunity = (communityId) => API.post(`/communities/${communityId}/join`)
export const leaveCommunity = (communityId) => API.post(`/communities/${communityId}/leave`)

// Room-Centric Group Discussion, Participants, Private Member DM & RAG Conclusions
export const getRoomDiscussion = (roomId) => API.get(`/chat/rooms/${roomId}/discussion`)
export const getRoomParticipants = (roomId) => API.get(`/chat/rooms/${roomId}/participants`)
export const startRoomMemberDm = (roomId, targetUserId) => API.post(`/chat/rooms/${roomId}/dm/${targetUserId}`)
export const togglePinMessage = (conversationId, messageId) =>
    API.post(`/chat/conversations/${conversationId}/messages/${messageId}/pin`)
export const searchConversationMessages = (conversationId, q) =>
    API.get(`/chat/conversations/${conversationId}/messages/search`, { params: { q } })

export const generateRoomConclusion = (roomId, payload = {}) =>
    API.post(`/chat/rooms/${roomId}/ai/conclusion`, payload)
export const approveRoomConclusion = (roomId, conclusionId) =>
    API.post(`/chat/rooms/${roomId}/ai/conclusions/${conclusionId}/approve`)
export const createTaskFromRoomConclusion = (roomId, conclusionId, payload) =>
    API.post(`/chat/rooms/${roomId}/ai/conclusions/${conclusionId}/tasks`, payload)
export const saveDecisionFromRoomConclusion = (roomId, conclusionId, payload) =>
    API.post(`/chat/rooms/${roomId}/ai/conclusions/${conclusionId}/decisions`, payload)
export const moderateCommunityMember = (communityId, targetUserId, action) =>
    API.post(`/communities/${communityId}/members/${targetUserId}/moderate`, { action })
