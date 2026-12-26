const crypto = require('crypto')
const pdfParse = require('pdf-parse')
const Meeting = require('../models/Meeting')
const Note = require('../models/Note')
const ActionItem = require('../models/ActionItem')
const Decision = require('../models/Decision')
const WorkspaceInsight = require('../models/WorkspaceInsight')
const { isAiConfigured, callGemini, extractJson } = require('../ai/aiService')
const { indexNoteForKnowledge } = require('../ai/services/retrievalService')
const { runTrackedJob } = require('./jobRunner')
const { recordWorkspaceActivity } = require('./activityService')
const { syncWorkspaceMemoryGraph } = require('./memoryGraphService')
const { emitWorkspaceEvent } = require('../socket/socketHandler')

const MAX_TRANSCRIPT_CHARS = 100000

const generateRoomCode = () => crypto.randomBytes(3).toString('hex').toUpperCase()

const hasPdfSignature = (buffer) => {
    if (!Buffer.isBuffer(buffer) || buffer.length < 5) return false
    return buffer.subarray(0, 5).toString('ascii') === '%PDF-'
}

const isLikelyPlainText = (buffer) => {
    if (!Buffer.isBuffer(buffer)) return false
    // Reject files containing NUL bytes (binary executables, archives, spoofed images)
    return !buffer.includes(0)
}

const extractTextFromUpload = async ({ file, pastedText }) => {
    if (!file) {
        const text = String(pastedText || '').trim().slice(0, MAX_TRANSCRIPT_CHARS)
        return { text, sourceType: 'paste', fileName: '' }
    }

    const ext = (file.originalname.split('.').pop() || '').toLowerCase()
    if (ext === 'pdf' || file.mimetype === 'application/pdf') {
        if (!hasPdfSignature(file.buffer)) {
            throw new Error('Invalid PDF signature. File must be a valid PDF document.')
        }
        const parsed = await pdfParse(file.buffer)
        return {
            text: String(parsed?.text || '').trim().slice(0, MAX_TRANSCRIPT_CHARS),
            sourceType: 'pdf',
            fileName: file.originalname
        }
    }

    if (['txt', 'md', 'markdown'].includes(ext) && (file.mimetype.startsWith('text/') || file.mimetype === 'application/octet-stream')) {
        if (!isLikelyPlainText(file.buffer)) {
            throw new Error('Invalid text file content. Binary data is not allowed.')
        }
        return {
            text: file.buffer.toString('utf8').trim().slice(0, MAX_TRANSCRIPT_CHARS),
            sourceType: ext === 'md' || ext === 'markdown' ? 'md' : 'txt',
            fileName: file.originalname
        }
    }

    if (['mp3', 'wav', 'm4a', 'ogg', 'webm'].includes(ext) || file.mimetype.startsWith('audio/')) {
        const fallbackNote = String(pastedText || '').trim().slice(0, MAX_TRANSCRIPT_CHARS)
        if (!fallbackNote) {
            throw new Error('Raw audio transcription is not enabled without a companion transcript. Paste the transcript alongside the audio upload.')
        }
        return {
            text: fallbackNote,
            sourceType: 'audio',
            fileName: file.originalname
        }
    }

    throw new Error('Unsupported meeting file type. Allowed: .txt, .md, .pdf, or audio with companion transcript.')
}

const deterministicMeetingExtract = (transcriptText, title) => {
    const lines = String(transcriptText || '')
        .split(/\r?\n/)
        .map((l) => l.trim())
        .filter(Boolean)

    const participants = new Set()
    const extractedActionItems = []
    const extractedDecisions = []
    const extractedInsights = []
    const unresolvedQuestions = []
    const discussionTopics = []

    for (const line of lines) {
        const speakerMatch = line.match(/^([A-Z][a-zA-Z0-9 _.-]{1,30}):\s+(.+)$/)
        if (speakerMatch) {
            participants.add(speakerMatch[1].trim())
        }

        const lower = line.toLowerCase()

        if (/\b(decided|decision|agreed|approved|confirmed|we will use)\b/i.test(lower)) {
            extractedDecisions.push({
                title: line.slice(0, 140),
                description: line,
                reasoning: '',
                proposedStatus: /\b(confirmed|agreed|approved|decided)\b/i.test(lower) ? 'confirmed' : 'proposed',
                supportingExcerpt: line.slice(0, 260),
                reviewStatus: 'pending'
            })
        } else if (/\b(todo|action|will |need to|must |follow up|assign|deadline|by )\b/i.test(lower)) {
            const ownerMatch = line.match(/^([A-Z][a-zA-Z0-9 _.-]{1,25})\s+(?:will|to|must)\b/)
            const deadlineMatch = line.match(/\b(by\s+[A-Za-z0-9,\s-]{3,25}|tomorrow|next week|friday|monday)\b/i)
            extractedActionItems.push({
                title: line.slice(0, 140),
                description: line,
                ownerMentioned: ownerMatch ? ownerMatch[1].trim() : '',
                deadlineMentioned: deadlineMatch ? deadlineMatch[0].trim() : '',
                priority: /\b(urgent|critical|asap|p0|high)\b/i.test(lower) ? 'high' : 'medium',
                supportingExcerpt: line.slice(0, 260),
                reviewStatus: 'pending'
            })
        }

        if (/\b(blocker|blocked|waiting on|risk|delay|stuck|issue)\b/i.test(lower)) {
            extractedInsights.push({
                type: /\brisk\b/i.test(lower) ? 'risk' : 'blocker',
                severity: /\b(critical|high|urgent|major)\b/i.test(lower) ? 'high' : 'medium',
                title: line.slice(0, 140),
                description: line,
                supportingExcerpt: line.slice(0, 260),
                reviewStatus: 'pending'
            })
        }

        if (line.endsWith('?') || /\b(open question|unresolved|tbd|unclear)\b/i.test(lower)) {
            unresolvedQuestions.push(line.slice(0, 200))
        }

        if (line.startsWith('#') || /^topic:/i.test(lower)) {
            discussionTopics.push(line.replace(/^#+\s*|^topic:\s*/i, '').slice(0, 120))
        }
    }

    return {
        title: title || lines[0]?.slice(0, 80) || 'Team Meeting',
        participants: Array.from(participants),
        summary: lines.slice(0, 3).join(' ').slice(0, 400) || 'Meeting transcript captured for review.',
        discussionTopics: discussionTopics.slice(0, 8),
        unresolvedQuestions: unresolvedQuestions.slice(0, 8),
        extractedActionItems: extractedActionItems.slice(0, 15),
        extractedDecisions: extractedDecisions.slice(0, 10),
        extractedInsights: extractedInsights.slice(0, 10),
        extractionMode: 'fallback'
    }
}

const processMeeting = async ({ workspaceId, userId, title, file, pastedText, io = null }) => {
    const { text, sourceType, fileName } = await extractTextFromUpload({ file, pastedText })
    if (!text || text.length < 15) {
        throw new Error('Meeting content is too short (minimum 15 characters).')
    }

    const transcriptHash = crypto.createHash('sha256').update(text).digest('hex')
    const existingDuplicate = await Meeting.findOne({ workspace: workspaceId, transcriptHash }).lean()
    if (existingDuplicate) {
        return { meeting: existingDuplicate, deduplicated: true }
    }

    const roomId = generateRoomCode()
    const sourceNote = await Note.create({
        title: title || fileName || `Meeting (${new Date().toISOString().slice(0, 10)})`,
        content: text,
        roomId,
        owner: userId,
        workspace: workspaceId,
        collaborators: [userId]
    })

    const meeting = await Meeting.create({
        workspace: workspaceId,
        createdBy: userId,
        sourceNote: sourceNote._id,
        sourceRoomId: roomId,
        title: sourceNote.title,
        sourceType,
        originalFileName: fileName,
        transcriptText: text,
        transcriptHash,
        status: 'processing'
    })

    emitWorkspaceEvent(io, workspaceId, 'meeting:processing', { meetingId: meeting._id, title: meeting.title })

    await runTrackedJob({
        workspaceId,
        userId,
        noteId: sourceNote._id,
        jobType: 'extract_all',
        inputHash: transcriptHash,
        handler: async () => {
            let extracted = deterministicMeetingExtract(text, meeting.title)

            const existingDecisions = await Decision.find({ workspace: workspaceId, status: 'confirmed' })
                .select('title reasoning')
                .limit(15)
                .lean()

            if (isAiConfigured()) {
                try {
                    const prompt = [
                        'Extract structured meeting intelligence from this transcript.',
                        'STRICT RULES:',
                        '- Never guess an owner or deadline. Leave ownerMentioned / deadlineMentioned empty if not explicitly stated.',
                        '- Include supportingExcerpt verbatim from the transcript for every item.',
                        '- Check against existing confirmed decisions for potentialConflictWith.',
                        '- Return strict JSON with keys: title, participants (string[]), summary, discussionTopics (string[]), unresolvedQuestions (string[]), actionItems ([{title, description, ownerMentioned, deadlineMentioned, priority, supportingExcerpt}]), decisions ([{title, description, reasoning, proposedStatus, supportingExcerpt, potentialConflictWith}]), insights ([{type, severity, title, description, supportingExcerpt}]).',
                        `Existing Confirmed Decisions: ${JSON.stringify(existingDecisions)}`,
                        `Transcript:\n${text.slice(0, 18000)}`
                    ].join('\n\n')

                    const aiRes = await callGemini(prompt, {
                        jsonMode: true,
                        maxRetries: 1,
                        meta: { workspaceId, userId, noteId: sourceNote._id, feature: 'meeting_extraction' }
                    })
                    const parsed = extractJson(aiRes?.text)
                    if (parsed && typeof parsed === 'object') {
                        extracted = {
                            title: parsed.title || meeting.title,
                            participants: Array.isArray(parsed.participants) ? parsed.participants : extracted.participants,
                            summary: parsed.summary || extracted.summary,
                            discussionTopics: Array.isArray(parsed.discussionTopics) ? parsed.discussionTopics : extracted.discussionTopics,
                            unresolvedQuestions: Array.isArray(parsed.unresolvedQuestions) ? parsed.unresolvedQuestions : extracted.unresolvedQuestions,
                            extractedActionItems: Array.isArray(parsed.actionItems)
                                ? parsed.actionItems.map((a) => ({ ...a, reviewStatus: 'pending' }))
                                : extracted.extractedActionItems,
                            extractedDecisions: Array.isArray(parsed.decisions)
                                ? parsed.decisions.map((d) => ({ ...d, reviewStatus: 'pending' }))
                                : extracted.extractedDecisions,
                            extractedInsights: Array.isArray(parsed.insights)
                                ? parsed.insights.map((i) => ({ ...i, reviewStatus: 'pending' }))
                                : extracted.extractedInsights,
                            extractionMode: 'gemini'
                        }
                    }
                } catch {
                    // Fallback remains active
                }
            }

            meeting.title = extracted.title
            meeting.participants = extracted.participants
            meeting.summary = extracted.summary
            meeting.discussionTopics = extracted.discussionTopics
            meeting.unresolvedQuestions = extracted.unresolvedQuestions
            meeting.extractedActionItems = extracted.extractedActionItems
            meeting.extractedDecisions = extracted.extractedDecisions
            meeting.extractedInsights = extracted.extractedInsights
            meeting.extractionMode = extracted.extractionMode
            meeting.status = 'ready_for_review'
            await meeting.save()

            await Promise.all([
                indexNoteForKnowledge({ note: sourceNote, workspaceId }).catch(() => {}),
                syncWorkspaceMemoryGraph(workspaceId).catch(() => {}),
                recordWorkspaceActivity({
                    workspaceId,
                    actorId: userId,
                    eventType: 'meeting_processed',
                    entityType: 'Meeting',
                    entityId: meeting._id,
                    sourceNoteId: sourceNote._id,
                    sourceRoomId: roomId,
                    title: `Meeting processed: ${meeting.title}`,
                    summary: meeting.summary
                }).catch(() => {})
            ])
        }
    })

    emitWorkspaceEvent(io, workspaceId, 'meeting:completed', { meetingId: meeting._id, title: meeting.title })
    return { meeting, deduplicated: false }
}

const reviewMeetingItems = async ({ workspaceId, meetingId, userId, actionItems = [], decisions = [], insights = [], io = null }) => {
    const meeting = await Meeting.findOne({ _id: meetingId, workspace: workspaceId })
    if (!meeting) return null

    let createdCounts = { tasks: 0, decisions: 0, insights: 0 }

    for (const review of actionItems) {
        const item = meeting.extractedActionItems.id(review.itemId)
        if (!item || item.createdRecordId) continue
        if (review.title) item.title = review.title
        if (review.priority) item.priority = review.priority
        if (review.deadlineMentioned !== undefined) item.deadlineMentioned = review.deadlineMentioned
        item.reviewStatus = review.status === 'rejected' ? 'rejected' : 'approved'

        if (item.reviewStatus === 'approved') {
            const task = await ActionItem.create({
                workspace: workspaceId,
                sourceNote: meeting.sourceNote,
                sourceRoomId: meeting.sourceRoomId,
                title: item.title,
                description: item.description,
                supportingText: item.supportingExcerpt,
                assignedNameMentioned: item.ownerMentioned || '',
                dueDateText: item.deadlineMentioned || '',
                priority: item.priority || 'medium',
                status: 'pending',
                approvalStatus: 'approved',
                approvedBy: userId
            })
            item.createdRecordId = task._id
            createdCounts.tasks += 1
        }
    }

    for (const review of decisions) {
        const dec = meeting.extractedDecisions.id(review.itemId)
        if (!dec || dec.createdRecordId) continue
        if (review.title) dec.title = review.title
        dec.reviewStatus = review.status === 'rejected' ? 'rejected' : 'approved'

        if (dec.reviewStatus === 'approved') {
            const record = await Decision.create({
                workspace: workspaceId,
                sourceNote: meeting.sourceNote,
                sourceRoomId: meeting.sourceRoomId,
                title: dec.title,
                description: dec.description,
                reasoning: dec.reasoning,
                supportingEvidence: dec.supportingExcerpt,
                status: dec.proposedStatus === 'confirmed' ? 'confirmed' : 'proposed',
                approvalStatus: 'approved',
                approvedBy: userId
            })
            dec.createdRecordId = record._id
            createdCounts.decisions += 1
        }
    }

    for (const review of insights) {
        const ins = meeting.extractedInsights.id(review.itemId)
        if (!ins || ins.createdRecordId) continue
        ins.reviewStatus = review.status === 'rejected' ? 'rejected' : 'approved'

        if (ins.reviewStatus === 'approved') {
            const record = await WorkspaceInsight.create({
                workspace: workspaceId,
                sourceNote: meeting.sourceNote,
                sourceRoomId: meeting.sourceRoomId,
                type: ins.type || 'blocker',
                severity: ins.severity || 'medium',
                title: ins.title,
                description: ins.description,
                supportingEvidence: ins.supportingExcerpt,
                status: 'open'
            })
            ins.createdRecordId = record._id
            createdCounts.insights += 1
        }
    }

    meeting.status = 'reviewed'
    await meeting.save()

    await Promise.all([
        syncWorkspaceMemoryGraph(workspaceId),
        recordWorkspaceActivity({
            workspaceId,
            actorId: userId,
            eventType: 'meeting_processed',
            entityType: 'Meeting',
            entityId: meeting._id,
            sourceNoteId: meeting.sourceNote,
            sourceRoomId: meeting.sourceRoomId,
            title: `Meeting reviewed: ${meeting.title}`,
            summary: `Approved ${createdCounts.tasks} task(s), ${createdCounts.decisions} decision(s), ${createdCounts.insights} insight(s).`
        })
    ]).catch(() => {})
    emitWorkspaceEvent(io, workspaceId, 'graph:updated', { reason: 'meeting_reviewed', meetingId: meeting._id })

    return { meeting, createdCounts }
}

const listMeetings = async (workspaceId) => {
    return Meeting.find({ workspace: workspaceId })
        .populate('createdBy', 'name email')
        .sort({ createdAt: -1 })
        .limit(30)
        .lean()
}

module.exports = {
    processMeeting,
    reviewMeetingItems,
    listMeetings
}
