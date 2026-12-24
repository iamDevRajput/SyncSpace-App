const Note = require('../models/Note')
const { normalizeRoomId, hasNoteAccess } = require('../utils/noteAccess')
const { ASSIST_MODE_INSTRUCTIONS } = require('./promptTemplates')
const aiService = require('./aiService')

const MAX_CONTENT_CHARS = 25000
const MAX_QUESTION_CHARS = 1000
const MAX_HISTORY_TURNS = 10
const MAX_HISTORY_MSG_CHARS = 2000

const authorizeNoteForAi = async (req, res) => {
    const roomId = normalizeRoomId(req.body.roomId)
    if (!roomId) {
        res.status(400).json({ message: 'roomId is required' })
        return null
    }

    const note = await Note.findOne({ roomId }).select('title content owner collaborators roomId')
    if (!note) {
        res.status(404).json({ message: 'Note not found' })
        return null
    }

    if (!hasNoteAccess(note, req.user?.id).allowed) {
        res.status(403).json({ message: 'Access denied for this note' })
        return null
    }

    return note
}

const resolveContent = (reqBodyValue, fallbackValue) => {
    const text = typeof reqBodyValue === 'string' ? reqBodyValue : (fallbackValue || '')
    if (text.length > MAX_CONTENT_CHARS) {
        return { error: `Note content exceeds the ${MAX_CONTENT_CHARS} character AI limit` }
    }
    return { text }
}

const status = (req, res) => {
    return res.status(200).json(aiService.getAiStatus())
}

const summarize = async (req, res) => {
    try {
        const note = await authorizeNoteForAi(req, res)
        if (!note) return

        const { text: content, error } = resolveContent(req.body.content, note.content)
        if (error) return res.status(400).json({ message: error })

        if (!content.trim()) {
            return res.status(400).json({ message: 'Write some content in the note before summarizing' })
        }

        const title = typeof req.body.title === 'string' && req.body.title.trim()
            ? req.body.title.trim().slice(0, 200)
            : note.title

        const result = await aiService.summarizeNote({ title, content })
        return res.status(200).json(result)
    } catch (error) {
        console.error('AI summarize error', error)
        return res.status(500).json({ message: 'Unable to summarize note' })
    }
}

const assist = async (req, res) => {
    try {
        const note = await authorizeNoteForAi(req, res)
        if (!note) return

        const mode = typeof req.body.mode === 'string' ? req.body.mode.trim() : 'polish'
        if (!ASSIST_MODE_INSTRUCTIONS[mode]) {
            return res.status(400).json({ message: 'Invalid writing assist mode' })
        }

        const rawText = typeof req.body.text === 'string' ? req.body.text : req.body.content
        const { text, error } = resolveContent(rawText, note.content)
        if (error) return res.status(400).json({ message: error })

        if (!text.trim()) {
            return res.status(400).json({ message: 'Provide text in the note to rewrite or polish' })
        }

        const result = await aiService.assistWriting({ mode, text })
        return res.status(200).json(result)
    } catch (error) {
        console.error('AI assist error', error)
        return res.status(500).json({ message: 'Unable to process writing assist' })
    }
}

const titles = async (req, res) => {
    try {
        const note = await authorizeNoteForAi(req, res)
        if (!note) return

        const { text: content, error } = resolveContent(req.body.content, note.content)
        if (error) return res.status(400).json({ message: error })

        if (!content.trim()) {
            return res.status(400).json({ message: 'Write some content first to generate title suggestions' })
        }

        const currentTitle = typeof req.body.title === 'string' ? req.body.title.trim().slice(0, 200) : note.title
        const result = await aiService.suggestTitles({ content, currentTitle })
        return res.status(200).json(result)
    } catch (error) {
        console.error('AI title suggestion error', error)
        return res.status(500).json({ message: 'Unable to generate title suggestions' })
    }
}

const chat = async (req, res) => {
    try {
        const note = await authorizeNoteForAi(req, res)
        if (!note) return

        const question = typeof req.body.question === 'string' ? req.body.question.trim() : ''
        if (!question) {
            return res.status(400).json({ message: 'Question is required' })
        }
        if (question.length > MAX_QUESTION_CHARS) {
            return res.status(400).json({ message: `Question exceeds ${MAX_QUESTION_CHARS} characters` })
        }

        const { text: noteContent, error } = resolveContent(req.body.content, note.content)
        if (error) return res.status(400).json({ message: error })

        const noteTitle = typeof req.body.title === 'string' && req.body.title.trim()
            ? req.body.title.trim().slice(0, 200)
            : note.title

        const history = Array.isArray(req.body.history)
            ? req.body.history
                .slice(-MAX_HISTORY_TURNS)
                .filter((turn) => turn && typeof turn.content === 'string')
                .map((turn) => ({
                    role: turn.role === 'assistant' ? 'assistant' : 'user',
                    content: turn.content.slice(0, MAX_HISTORY_MSG_CHARS)
                }))
            : []

        const result = await aiService.chatWithNote({ noteTitle, noteContent, history, question })
        return res.status(200).json(result)
    } catch (error) {
        console.error('AI chat error', error)
        return res.status(500).json({ message: 'Unable to answer question' })
    }
}

module.exports = { status, summarize, assist, titles, chat }
