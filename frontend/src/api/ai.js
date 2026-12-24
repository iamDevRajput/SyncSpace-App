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
