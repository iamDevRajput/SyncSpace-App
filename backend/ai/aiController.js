const fsp = require('fs/promises')
const Note = require('../models/Note')
const AIConversation = require('../models/AIConversation')
const AIJob = require('../models/AIJob')
const AIUsage = require('../models/AIUsage')
const { normalizeRoomId, hasNoteOrWorkspaceAccess } = require('../utils/noteAccess')
const { loadAuthorizedWorkspace } = require('../utils/workspaceAccess')
const { ASSIST_MODE_INSTRUCTIONS } = require('./promptTemplates')
const aiService = require('./aiService')
const { extractIntelligenceFromNote } = require('./services/extractionService')
const { searchWorkspaceKnowledge } = require('./services/retrievalService')
const { askWorkspaceAssistant } = require('./services/workspaceAssistantService')
const transcriptionService = require('./services/transcriptionService')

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

    const access = await hasNoteOrWorkspaceAccess(note, req.user?.id)
    if (!access.allowed) {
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

const extractWorkspace = async (req, res) => {
    try {
        const wsResult = await loadAuthorizedWorkspace(req.params.workspaceId, req.user.id)
        if (wsResult.error) return res.status(wsResult.status).json({ message: wsResult.error })

        const { workspace } = wsResult
        const force = Boolean(req.body.force)
        const roomId = normalizeRoomId(req.body.roomId)

        const notes = roomId
            ? await Note.find({ workspace: workspace._id, roomId, archived: false })
            : await Note.find({ workspace: workspace._id, archived: false }).sort({ updatedAt: -1 }).limit(15)

        if (notes.length === 0) {
            return res.status(200).json({
                message: 'No notes found in this workspace to analyze',
                results: [],
                totals: { tasksCreated: 0, decisionsCreated: 0, insightsCreated: 0, chunksIndexed: 0 }
            })
        }

        const results = []
        const totals = { tasksCreated: 0, decisionsCreated: 0, insightsCreated: 0, chunksIndexed: 0 }

        for (const note of notes) {
            const outcome = await extractIntelligenceFromNote({
                workspace,
                note,
                triggeredBy: req.user.id,
                force
            })
            results.push({
                roomId: note.roomId,
                title: note.title,
                skipped: outcome.skipped,
                mode: outcome.mode,
                summary: outcome.summary
            })
            if (!outcome.skipped) {
                totals.tasksCreated += outcome.summary.tasksCreated || 0
                totals.decisionsCreated += outcome.summary.decisionsCreated || 0
                totals.insightsCreated += outcome.summary.insightsCreated || 0
                totals.chunksIndexed += outcome.summary.chunksIndexed || 0
            }
        }

        return res.status(200).json({
            results,
            totals,
            mode: results.some((r) => r.mode === 'gemini') ? 'gemini' : 'fallback'
        })
    } catch (error) {
        console.error('AI workspace extract error', error)
        return res.status(500).json({ message: 'Unable to run workspace extraction' })
    }
}

const searchWorkspace = async (req, res) => {
    try {
        const wsResult = await loadAuthorizedWorkspace(req.params.workspaceId, req.user.id)
        if (wsResult.error) return res.status(wsResult.status).json({ message: wsResult.error })

        const query = typeof req.query.q === 'string' ? req.query.q.trim() : ''
        if (!query) return res.status(200).json({ results: [] })

        const results = await searchWorkspaceKnowledge({
            workspaceId: wsResult.workspace._id,
            query: query.slice(0, 300),
            limit: Math.min(20, Math.max(1, parseInt(req.query.limit, 10) || 10))
        })

        return res.status(200).json({ results })
    } catch (error) {
        console.error('AI workspace search error', error)
        return res.status(500).json({ message: 'Unable to search workspace knowledge' })
    }
}

const askWorkspace = async (req, res) => {
    try {
        const wsResult = await loadAuthorizedWorkspace(req.params.workspaceId, req.user.id)
        if (wsResult.error) return res.status(wsResult.status).json({ message: wsResult.error })

        const question = typeof req.body.question === 'string' ? req.body.question.trim() : ''
        if (!question) return res.status(400).json({ message: 'Question is required' })
        if (question.length > MAX_QUESTION_CHARS) {
            return res.status(400).json({ message: `Question exceeds ${MAX_QUESTION_CHARS} characters` })
        }

        const history = Array.isArray(req.body.history)
            ? req.body.history
                .slice(-MAX_HISTORY_TURNS)
                .filter((turn) => turn && typeof turn.content === 'string')
                .map((turn) => ({
                    role: turn.role === 'assistant' ? 'assistant' : 'user',
                    content: turn.content.slice(0, MAX_HISTORY_MSG_CHARS)
                }))
            : []

        const result = await askWorkspaceAssistant({
            workspace: wsResult.workspace,
            userId: req.user.id,
            question,
            history
        })

        return res.status(200).json(result)
    } catch (error) {
        console.error('AI workspace ask error', error)
        return res.status(500).json({ message: 'Unable to answer workspace question' })
    }
}

const getWorkspaceConversation = async (req, res) => {
    try {
        const wsResult = await loadAuthorizedWorkspace(req.params.workspaceId, req.user.id)
        if (wsResult.error) return res.status(wsResult.status).json({ message: wsResult.error })

        const convo = await AIConversation.findOne({
            workspace: wsResult.workspace._id,
            user: req.user.id,
            scope: 'workspace'
        })
        return res.status(200).json({ messages: convo ? convo.messages : [] })
    } catch (error) {
        console.error('AI conversation fetch error', error)
        return res.status(500).json({ message: 'Unable to load conversation' })
    }
}

const getWorkspaceJobs = async (req, res) => {
    try {
        const wsResult = await loadAuthorizedWorkspace(req.params.workspaceId, req.user.id)
        if (wsResult.error) return res.status(wsResult.status).json({ message: wsResult.error })

        const jobs = await AIJob.find({ workspace: wsResult.workspace._id })
            .populate('sourceNote', 'title roomId')
            .sort({ createdAt: -1 })
            .limit(20)
        return res.status(200).json({ jobs })
    } catch (error) {
        console.error('AI jobs fetch error', error)
        return res.status(500).json({ message: 'Unable to load AI jobs' })
    }
}

const getWorkspaceUsage = async (req, res) => {
    try {
        const wsResult = await loadAuthorizedWorkspace(req.params.workspaceId, req.user.id)
        if (wsResult.error) return res.status(wsResult.status).json({ message: wsResult.error })

        const [summary] = await AIUsage.aggregate([
            { $match: { workspace: wsResult.workspace._id } },
            {
                $group: {
                    _id: null,
                    totalCalls: { $sum: 1 },
                    failedCalls: {
                        $sum: { $cond: [{ $eq: ['$status', 'error'] }, 1, 0] }
                    },
                    totalPromptTokens: { $sum: '$promptTokens' },
                    totalCandidateTokens: { $sum: '$candidateTokens' },
                    totalTokens: { $sum: '$totalTokens' },
                    avgDurationMs: { $avg: '$durationMs' }
                }
            }
        ])

        const byModel = await AIUsage.aggregate([
            { $match: { workspace: wsResult.workspace._id } },
            {
                $group: {
                    _id: { model: '$returnedModel', operation: '$operation' },
                    calls: { $sum: 1 },
                    errors: { $sum: { $cond: [{ $eq: ['$status', 'error'] }, 1, 0] } },
                    tokens: { $sum: '$totalTokens' },
                    avgDurationMs: { $avg: '$durationMs' }
                }
            },
            { $sort: { calls: -1 } }
        ])

        const recent = await AIUsage.find({ workspace: wsResult.workspace._id })
            .sort({ createdAt: -1 })
            .limit(20)
            .select('operation requestedModel returnedModel mode totalTokens durationMs status createdAt')

        return res.status(200).json({
            summary: summary || {
                totalCalls: 0,
                failedCalls: 0,
                totalPromptTokens: 0,
                totalCandidateTokens: 0,
                totalTokens: 0,
                avgDurationMs: 0
            },
            byModel,
            recent
        })
    } catch (error) {
        console.error('AI usage fetch error', error)
        return res.status(500).json({ message: 'Unable to load AI usage' })
    }
}

const transcribeAudio = async (req, res) => {
    const filePath = req.file?.path
    try {
        if (!filePath) {
            return res.status(400).json({ message: 'Audio file is required' })
        }

        if (req.body?.roomId) {
            const note = await authorizeNoteForAi(req, res)
            if (!note) return
        }

        const buffer = await fsp.readFile(filePath)
        const result = await transcriptionService.transcribeAudioBuffer({
            buffer,
            mimeType: req.file.mimetype,
            originalName: req.file.originalname,
            language: req.body?.language || 'auto',
            durationSeconds: req.body?.durationSeconds || 0,
            userId: req.user?.id,
            workspaceId: req.body?.workspaceId || null,
            skipCache: req.body?.skipCache === 'true'
        })

        return res.status(200).json({ success: true, data: result })
    } catch (error) {
        const statusCode = error.status || 500
        return res.status(statusCode).json({
            success: false,
            message: error.message || 'Unable to transcribe audio'
        })
    } finally {
        if (filePath) await fsp.unlink(filePath).catch(() => {})
    }
}

const createTranscriptionJob = async (req, res) => {
    const filePath = req.file?.path
    try {
        if (!filePath) {
            return res.status(400).json({ success: false, message: 'Audio file is required' })
        }

        if (req.body?.roomId) {
            const note = await authorizeNoteForAi(req, res)
            if (!note) {
                await fsp.unlink(filePath).catch(() => {})
                return
            }
        }

        const result = await transcriptionService.startLongTranscriptionJob({
            filePath,
            mimeType: req.file.mimetype,
            originalName: req.file.originalname,
            language: req.body?.language || 'auto',
            clientDurationSec: req.body?.durationSeconds || 0,
            userId: req.user.id,
            workspaceId: req.body?.workspaceId || null,
            roomId: req.body?.roomId || ''
        })

        return res.status(result.deduplicated ? 200 : 202).json({
            success: true,
            data: result
        })
    } catch (error) {
        if (filePath) await fsp.unlink(filePath).catch(() => {})
        return res.status(error.status || 500).json({
            success: false,
            message: error.message || 'Unable to start transcription job'
        })
    }
}

const getTranscriptionJobStatus = async (req, res) => {
    try {
        const job = await transcriptionService.getTranscriptionJob(req.params.jobId, req.user.id)
        if (!job) return res.status(404).json({ success: false, message: 'Transcription job not found' })
        return res.status(200).json({ success: true, data: job })
    } catch (error) {
        return res.status(500).json({ success: false, message: error.message || 'Unable to fetch job status' })
    }
}

const retryTranscriptionJob = async (req, res) => {
    try {
        const job = await transcriptionService.retryFailedTranscriptionSegments(req.params.jobId, req.user.id)
        if (!job) return res.status(404).json({ success: false, message: 'Transcription job not found' })
        return res.status(200).json({ success: true, data: job })
    } catch (error) {
        return res.status(error.status || 500).json({ success: false, message: error.message || 'Unable to retry job' })
    }
}

const cancelTranscriptionJobEndpoint = async (req, res) => {
    try {
        const job = await transcriptionService.cancelTranscriptionJob(req.params.jobId, req.user.id)
        if (!job) return res.status(404).json({ success: false, message: 'Transcription job not found' })
        return res.status(200).json({ success: true, data: job })
    } catch (error) {
        return res.status(500).json({ success: false, message: error.message || 'Unable to cancel job' })
    }
}

const formatTranscriptEndpoint = async (req, res) => {
    try {
        if (req.body?.roomId) {
            const note = await authorizeNoteForAi(req, res)
            if (!note) return
        }

        const result = await transcriptionService.formatTranscript({
            transcript: req.body?.transcript,
            style: req.body?.style || 'bullets',
            userId: req.user?.id,
            workspaceId: req.body?.workspaceId || null
        })

        return res.status(200).json({ success: true, data: result })
    } catch (error) {
        return res.status(error.status || 500).json({
            success: false,
            message: error.message || 'Unable to format transcript'
        })
    }
}

const voiceChatEndpoint = async (req, res) => {
    try {
        let note = null
        if (req.body?.roomId) {
            note = await authorizeNoteForAi(req, res)
            if (!note) return
        }

        const result = await transcriptionService.voiceChat({
            message: req.body?.message,
            noteTitle: note?.title || req.body?.title || '',
            noteContent: req.body?.includeNoteContext === false ? '' : (req.body?.content ?? note?.content ?? ''),
            transcript: req.body?.transcript || '',
            history: req.body?.history || [],
            userId: req.user?.id,
            workspaceId: req.body?.workspaceId || null
        })

        return res.status(200).json({ success: true, data: result })
    } catch (error) {
        return res.status(error.status || 500).json({
            success: false,
            message: error.message || 'Unable to process voice chat request'
        })
    }
}

module.exports = {
    status,
    summarize,
    assist,
    titles,
    chat,
    extractWorkspace,
    searchWorkspace,
    askWorkspace,
    getWorkspaceConversation,
    getWorkspaceJobs,
    getWorkspaceUsage,
    transcribeAudio,
    createTranscriptionJob,
    getTranscriptionJobStatus,
    retryTranscriptionJob,
    cancelTranscriptionJobEndpoint,
    formatTranscriptEndpoint,
    voiceChatEndpoint
}
