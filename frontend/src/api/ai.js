import API from './axios'

export const getAiStatus = () => API.get('/ai/status')

export const summarizeNote = ({ roomId, title, content }) =>
    API.post('/ai/summarize', { roomId, title, content })

export const assistWriting = ({ roomId, mode, content }) =>
    API.post('/ai/assist', { roomId, mode, content })

export const suggestTitles = ({ roomId, title, content }) =>
    API.post('/ai/titles', { roomId, title, content })

export const chatWithNote = ({ roomId, title, content, history, question }) =>
    API.post('/ai/chat', { roomId, title, content, history, question })

export const transcribeVoiceAudio = (formData, onUploadProgress) =>
    API.post('/ai/transcribe', formData, {
        headers: { 'Content-Type': 'multipart/form-data' },
        onUploadProgress
    })

export const formatVoiceTranscript = ({ roomId, workspaceId, transcript, style }) =>
    API.post('/ai/format-transcript', { roomId, workspaceId, transcript, style })

export const sendVoiceChat = ({ roomId, workspaceId, title, content, transcript, history, message, includeNoteContext }) =>
    API.post('/ai/voice-chat', { roomId, workspaceId, title, content, transcript, history, message, includeNoteContext })
