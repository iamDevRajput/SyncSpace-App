const ActionItem = require('../../models/ActionItem')
const Decision = require('../../models/Decision')
const WorkspaceInsight = require('../../models/WorkspaceInsight')
const AIJob = require('../../models/AIJob')
const Note = require('../../models/Note')
const { isAiConfigured, callGemini, extractJson } = require('../aiService')
const { buildIntelligenceExtractionPrompt } = require('../prompts/extractionPrompts')
const { validateTask, validateDecision, validateInsight } = require('../validators/aiValidators')
const { indexNoteForKnowledge, hashContent } = require('./retrievalService')
const { detectConflictsForDecision } = require('./conflictDetectionService')

const splitCandidateLines = (content) =>
    (content || '')
        .split(/\r?\n/)
        .map((l) => l.trim())
        .filter((l) => l.length >= 6)

const extractExplicitAssignee = (line) => {
    // Only capture unambiguous explicit assignments like "Owner: Rahul", "@Priya", "Rahul will..."
    const ownerMatch = line.match(/\b(?:owner|assignee|assigned to|responsible)\s*:\s*([A-Z][a-z]+(?:\s+[A-Z][a-z]+)?)\b/)
    if (ownerMatch) return ownerMatch[1]
    const mentionMatch = line.match(/@([A-Za-z][A-Za-z0-9_]{1,24})/)
    if (mentionMatch) return mentionMatch[1]
    const willMatch = line.match(/\b([A-Z][a-z]{2,15})\s+(?:will|to|shall)\s+(?:complete|finish|build|fix|submit|prepare|handle|deploy|review|send|update|write)\b/)
    if (willMatch && !['We', 'They', 'Team', 'This', 'That', 'Please', 'Must'].includes(willMatch[1])) {
        return willMatch[1]
    }
    return ''
}

const extractExplicitDueDate = (line) => {
    const iso = line.match(/\b(\d{4}-\d{2}-\d{2})\b/)
    if (iso) return iso[1]
    const byPhrase = line.match(/\b(?:by|due|deadline[:\s]+|before)\s+([A-Z]?[a-z]+\s+\d{1,2}(?:,?\s*\d{4})?|Monday|Tuesday|Wednesday|Thursday|Friday|Saturday|Sunday|tomorrow|next\s+\w+)/i)
    if (byPhrase) return byPhrase[1].trim()
    return ''
}

const extractFallbackIntelligence = ({ content, enabledModules }) => {
    const lines = splitCandidateLines(content)
    const tasks = []
    const decisions = []
    const insights = []

    const TASK_RE = /^[-*•]?\s*\[\s?\]|\b(todo|action item|task:|owner:|assignee:|assigned to:|need to|needs to|must|follow up|submit|prepare|deliver|fix|implement|complete|deploy|review|will send|will build|will finish)\b/i
    const COMPLETED_RE = /^(done|completed|finished|already\s+(merged|sent|done|completed|finished))\b|\balready\s+(merged|sent|completed|finished)\b/i
    const DECISION_RE = /\b(decided|agreed|approved|we will use|selected|chose|chosen|confirmed|proposed|propose|migrate to|switch to|rejected|instead of|architecture:|decision:)\b/i
    const BLOCKER_RE = /\b(blocked|blocker|stuck|waiting on|waiting for|cannot proceed|can't proceed|quota exceeded|missing\s+\w+\s+(secret|approval|key|access|credential)|is delayed|are delayed)\b/i
    const RISK_RE = /\b(risk:|risk\b|concern|delay near|limitation:|overdue|deadline risk|bottleneck|dependency|depends on)\b/i

    for (const rawLine of lines) {
        const cleanLine = rawLine.replace(/^[-*•\d.)]+\s*(\[\s?\]\s*)?/, '').trim()
        if (cleanLine.length < 6) continue

        if (enabledModules.conflicts && (BLOCKER_RE.test(rawLine) || RISK_RE.test(rawLine))) {
            const isBlocker = BLOCKER_RE.test(rawLine)
            insights.push(validateInsight({
                type: isBlocker ? 'blocker' : (/depend/i.test(rawLine) ? 'dependency' : 'risk'),
                severity: isBlocker ? 'high' : 'medium',
                title: cleanLine.split(/[.!?]/)[0].slice(0, 120),
                description: cleanLine,
                supportingEvidence: rawLine,
                confidence: isBlocker ? 0.68 : 0.56
            }))
        }

        if (enabledModules.decisions && DECISION_RE.test(rawLine)) {
            const isConfirmed = /\b(decided|agreed|approved|confirmed|selected|chosen|chose)\b/i.test(rawLine) && !/\b(proposed|propose|maybe|considering|should we|rejected)\b/i.test(rawLine)
            const reasonMatch = rawLine.match(/\b(?:because|since|due to|so that)\s+(.+)/i)
            const altMatch = rawLine.match(/\b(?:instead of|over|rejected)\s+([^.;,]+)/i)
            decisions.push(validateDecision({
                title: cleanLine.split(/[.!?]/)[0].slice(0, 120),
                description: cleanLine,
                reasoning: reasonMatch ? reasonMatch[1].trim() : '',
                alternativesConsidered: altMatch ? [altMatch[1].trim()] : [],
                rejectedAlternatives: altMatch && /instead of|rejected/i.test(rawLine) ? [altMatch[1].trim()] : [],
                supportingEvidence: rawLine,
                status: isConfirmed ? 'confirmed' : 'proposed',
                confidence: isConfirmed ? 0.66 : 0.54
            }))
        }

        if (enabledModules.tasks && TASK_RE.test(rawLine) && !COMPLETED_RE.test(cleanLine) && !/\b(decided|agreed|approved)\b/i.test(rawLine)) {
            const priority = /\b(urgent|asap|critical|p0|high priority)\b/i.test(rawLine)
                ? 'high'
                : /\b(medium|soon)\b/i.test(rawLine)
                    ? 'medium'
                    : /\b(low priority|later|optional)\b/i.test(rawLine)
                        ? 'low'
                        : 'unspecified'

            tasks.push(validateTask({
                title: cleanLine.split(/[.!?]/)[0].slice(0, 120),
                description: cleanLine,
                supportingText: rawLine,
                assignedNameMentioned: extractExplicitAssignee(rawLine),
                dueDateText: extractExplicitDueDate(rawLine),
                priority,
                confidence: 0.62
            }))
        }
    }

    return {
        tasks: tasks.filter(Boolean).slice(0, 15),
        decisions: decisions.filter(Boolean).slice(0, 10),
        insights: insights.filter(Boolean).slice(0, 12)
    }
}

const extractIntelligenceFromNote = async ({ workspace, note, triggeredBy, force = false }) => {
    const enabledModules = workspace?.enabledModules || {
        tasks: true,
        decisions: true,
        conflicts: true,
        knowledge: true
    }

    const contentHash = hashContent(note.title, note.content)
    const mode = isAiConfigured() ? 'gemini' : 'fallback'

    // Idempotency & concurrency guard: skip if same content already completed or running
    const runningJob = await AIJob.findOne({
        sourceNote: note._id,
        workspace: workspace._id,
        jobType: 'extract_all',
        contentHash,
        status: 'running'
    })
    if (runningJob) {
        return {
            job: runningJob,
            skipped: true,
            mode: runningJob.mode,
            summary: runningJob.summary
        }
    }

    if (!force) {
        const existingJob = await AIJob.findOne({
            sourceNote: note._id,
            workspace: workspace._id,
            jobType: 'extract_all',
            contentHash,
            status: 'completed'
        })
        if (existingJob) {
            return {
                job: existingJob,
                skipped: true,
                mode: existingJob.mode,
                summary: existingJob.summary
            }
        }
    }

    const job = await AIJob.create({
        workspace: workspace._id,
        sourceNote: note._id,
        jobType: 'extract_all',
        contentHash,
        status: 'running',
        mode,
        triggeredBy
    })

    try {
        // 1. Index knowledge chunks when knowledge module enabled
        let chunksIndexed = 0
        if (enabledModules.knowledge) {
            const idxResult = await indexNoteForKnowledge(note, { force })
            chunksIndexed = idxResult.chunksIndexed
        }

        // 2. Extract structured tasks, decisions & insights
        let extracted = { tasks: [], decisions: [], insights: [] }
        let actualMode = mode

        if (note.content?.trim()) {
            if (isAiConfigured()) {
                try {
                    const prompt = buildIntelligenceExtractionPrompt({
                        workspace,
                        noteTitle: note.title,
                        noteContent: note.content.slice(0, 20000),
                        enabledModules
                    })
                    const raw = await callGemini(prompt, {
                        jsonMode: true,
                        meta: { operation: 'extract', workspaceId: workspace._id, userId: triggeredBy }
                    })
                    const parsed = extractJson(raw)
                    extracted = {
                        tasks: enabledModules.tasks && Array.isArray(parsed.tasks)
                            ? parsed.tasks.map(validateTask).filter(Boolean)
                            : [],
                        decisions: enabledModules.decisions && Array.isArray(parsed.decisions)
                            ? parsed.decisions.map(validateDecision).filter(Boolean)
                            : [],
                        insights: enabledModules.conflicts && Array.isArray(parsed.insights)
                            ? parsed.insights.map(validateInsight).filter(Boolean)
                            : []
                    }
                } catch (err) {
                    console.warn('Gemini extraction fallback:', err.message)
                    actualMode = 'fallback'
                    extracted = extractFallbackIntelligence({ content: note.content, enabledModules })
                }
            } else {
                extracted = extractFallbackIntelligence({ content: note.content, enabledModules })
            }
        }

        const sourceType = actualMode === 'gemini' ? 'ai_extracted' : 'fallback_extracted'

        // 3. Persist idempotently (avoid duplicates using workspace + sourceNote + fingerprint)
        let tasksCreated = 0
        for (const t of extracted.tasks) {
            const exists = await ActionItem.exists({
                workspace: workspace._id,
                sourceNote: note._id,
                fingerprint: t.fingerprint
            })
            if (exists) continue
            await ActionItem.create({
                ...t,
                workspace: workspace._id,
                sourceNote: note._id,
                sourceRoomId: note.roomId,
                status: 'pending',
                approvalStatus: 'pending_review',
                sourceType,
                createdBy: triggeredBy,
                history: [{ action: 'extracted', by: triggeredBy, note: `Extracted via ${actualMode}` }]
            })
            tasksCreated += 1
        }

        let decisionsCreated = 0
        let insightsCreated = 0

        for (const d of extracted.decisions) {
            const exists = await Decision.exists({
                workspace: workspace._id,
                sourceNote: note._id,
                fingerprint: d.fingerprint
            })
            let decisionDoc = exists
                ? await Decision.findOne({ workspace: workspace._id, sourceNote: note._id, fingerprint: d.fingerprint })
                : null

            if (!decisionDoc) {
                decisionDoc = await Decision.create({
                    ...d,
                    workspace: workspace._id,
                    sourceNote: note._id,
                    sourceRoomId: note.roomId,
                    approvalStatus: 'pending_review',
                    sourceType,
                    createdBy: triggeredBy
                })
                decisionsCreated += 1
            }

            // 4. Compare against historical decisions for potential conflicts
            if (enabledModules.conflicts && decisionDoc) {
                const conflicts = await detectConflictsForDecision({
                    workspaceId: workspace._id,
                    sourceNote: note,
                    newDecision: decisionDoc
                })
                for (const c of conflicts) {
                    const conflictExists = await WorkspaceInsight.exists({
                        workspace: workspace._id,
                        sourceNote: note._id,
                        relatedDecision: c.historicalDecision._id,
                        type: 'conflict'
                    })
                    if (conflictExists) continue
                    await WorkspaceInsight.create({
                        workspace: workspace._id,
                        sourceNote: note._id,
                        sourceRoomId: note.roomId,
                        type: 'conflict',
                        severity: c.severity,
                        title: c.title,
                        description: c.description,
                        supportingEvidence: c.supportingEvidence,
                        relatedDecision: c.historicalDecision._id,
                        relatedNote: c.historicalDecision.sourceNote,
                        relatedRoomId: c.historicalDecision.sourceRoomId,
                        status: 'open',
                        approvalStatus: 'pending_review',
                        aiConfidence: c.aiConfidence,
                        sourceType: c.sourceType,
                        fingerprint: c.fingerprint
                    })
                    insightsCreated += 1
                }
            }
        }

        for (const ins of extracted.insights) {
            const exists = await WorkspaceInsight.exists({
                workspace: workspace._id,
                sourceNote: note._id,
                fingerprint: ins.fingerprint
            })
            if (exists) continue
            await WorkspaceInsight.create({
                ...ins,
                workspace: workspace._id,
                sourceNote: note._id,
                sourceRoomId: note.roomId,
                status: 'open',
                approvalStatus: 'pending_review',
                sourceType
            })
            insightsCreated += 1
        }

        await Note.updateOne({ _id: note._id }, { $set: { lastExtractedAt: new Date() } })

        job.status = 'completed'
        job.mode = actualMode
        job.summary = { tasksCreated, decisionsCreated, insightsCreated, chunksIndexed }
        await job.save()

        return { job, skipped: false, mode: actualMode, summary: job.summary }
    } catch (error) {
        job.status = 'failed'
        job.error = error.message
        await job.save()
        throw error
    }
}

module.exports = {
    extractFallbackIntelligence,
    extractIntelligenceFromNote
}
