const ActionItem = require('../models/ActionItem')
const Decision = require('../models/Decision')
const WorkspaceInsight = require('../models/WorkspaceInsight')
const Note = require('../models/Note')
const { loadAuthorizedWorkspace, isValidObjectId, hasWorkspaceAccess } = require('../utils/workspaceAccess')
const { normalizeRoomId } = require('../utils/noteAccess')
const { recordWorkspaceActivity } = require('../services/activityService')
const { syncWorkspaceMemoryGraph } = require('../services/memoryGraphService')
const { emitWorkspaceEvent } = require('../socket/socketHandler')

// ── MODULE 1: Tasks & Accountability ───────────────────────────────────

const listTasks = async (req, res) => {
    try {
        const result = await loadAuthorizedWorkspace(req.params.workspaceId, req.user.id)
        if (result.error) return res.status(result.status).json({ message: result.error })

        const filter = { workspace: result.workspace._id }
        if (req.query.status && ['pending', 'in_progress', 'completed', 'blocked'].includes(req.query.status)) {
            filter.status = req.query.status
        }
        if (req.query.approvalStatus && ['pending_review', 'approved', 'rejected'].includes(req.query.approvalStatus)) {
            filter.approvalStatus = req.query.approvalStatus
        }
        if (req.query.unassigned === 'true') {
            filter.assignedTo = null
            filter.assignedNameMentioned = ''
        }

        const page = Math.max(1, parseInt(req.query.page, 10) || 1)
        const limit = Math.min(100, Math.max(1, parseInt(req.query.limit, 10) || 50))

        const [tasks, total] = await Promise.all([
            ActionItem.find(filter)
                .populate('assignedTo', 'name email')
                .populate('sourceNote', 'title roomId')
                .sort({ approvalStatus: 1, dueDate: 1, createdAt: -1 })
                .skip((page - 1) * limit)
                .limit(limit),
            ActionItem.countDocuments(filter)
        ])

        return res.status(200).json({ tasks, total, page, limit })
    } catch (error) {
        console.error('List Tasks Error', error)
        return res.status(500).json({ message: 'Unable to fetch tasks' })
    }
}

const createTask = async (req, res) => {
    try {
        const result = await loadAuthorizedWorkspace(req.params.workspaceId, req.user.id)
        if (result.error) return res.status(result.status).json({ message: result.error })

        const title = typeof req.body.title === 'string' ? req.body.title.trim() : ''
        if (!title) return res.status(400).json({ message: 'Task title is required' })

        const roomId = normalizeRoomId(req.body.sourceRoomId)
        let sourceNote = null
        if (roomId) {
            sourceNote = await Note.findOne({ roomId, workspace: result.workspace._id }).select('_id roomId')
        }
        if (!sourceNote) {
            sourceNote = await Note.findOne({ workspace: result.workspace._id, archived: false }).select('_id roomId')
        }
        if (!sourceNote) {
            return res.status(400).json({ message: 'Create a note in this workspace before adding tasks' })
        }

        const parsedDate = req.body.dueDate ? new Date(req.body.dueDate) : null
        const dueDate = parsedDate && !Number.isNaN(parsedDate.getTime()) ? parsedDate : null

        let assignedTo = null
        if (req.body.assignedTo) {
            if (!isValidObjectId(req.body.assignedTo) || !hasWorkspaceAccess(result.workspace, req.body.assignedTo)) {
                return res.status(400).json({ message: 'Assignee must be a member of this workspace' })
            }
            assignedTo = req.body.assignedTo
        }

        const task = await ActionItem.create({
            workspace: result.workspace._id,
            sourceNote: sourceNote._id,
            sourceRoomId: sourceNote.roomId,
            title: title.slice(0, 200),
            description: typeof req.body.description === 'string' ? req.body.description.trim().slice(0, 1000) : '',
            supportingText: typeof req.body.supportingText === 'string' ? req.body.supportingText.trim().slice(0, 1000) : '',
            assignedNameMentioned: typeof req.body.assignedNameMentioned === 'string' ? req.body.assignedNameMentioned.trim().slice(0, 100) : '',
            assignedTo,
            dueDateText: typeof req.body.dueDateText === 'string' ? req.body.dueDateText.trim().slice(0, 100) : '',
            dueDate,
            priority: ['low', 'medium', 'high', 'unspecified'].includes(req.body.priority) ? req.body.priority : 'unspecified',
            status: 'pending',
            approvalStatus: 'approved',
            sourceType: 'manual',
            createdBy: req.user.id,
            history: [{ action: 'created', by: req.user.id, note: 'Created manually' }]
        })

        Promise.all([
            recordWorkspaceActivity({
                workspaceId: result.workspace._id,
                actorId: req.user.id,
                eventType: assignedTo ? 'task_assigned' : 'task_created',
                entityType: 'ActionItem',
                entityId: task._id,
                sourceNoteId: sourceNote._id,
                sourceRoomId: sourceNote.roomId,
                title: `Task created: ${task.title}`,
                summary: task.description,
                targetUsers: assignedTo ? [assignedTo] : []
            }),
            syncWorkspaceMemoryGraph(result.workspace._id)
        ]).catch(() => {})
        emitWorkspaceEvent(req.app.get('io'), result.workspace._id, 'intelligence:updated', { type: 'task' })

        return res.status(201).json({ task })
    } catch (error) {
        console.error('Create Task Error', error)
        return res.status(500).json({ message: 'Unable to create task' })
    }
}

const updateTask = async (req, res) => {
    try {
        const result = await loadAuthorizedWorkspace(req.params.workspaceId, req.user.id)
        if (result.error) return res.status(result.status).json({ message: result.error })

        if (!isValidObjectId(req.params.taskId)) {
            return res.status(400).json({ message: 'Invalid task ID' })
        }

        const task = await ActionItem.findOne({ _id: req.params.taskId, workspace: result.workspace._id })
        if (!task) return res.status(404).json({ message: 'Task not found' })

        const changes = []
        if (typeof req.body.title === 'string' && req.body.title.trim()) {
            task.title = req.body.title.trim().slice(0, 200)
            changes.push('title')
        }
        if (typeof req.body.description === 'string') {
            task.description = req.body.description.trim().slice(0, 1000)
        }
        if (['pending', 'in_progress', 'completed', 'blocked'].includes(req.body.status)) {
            task.status = req.body.status
            changes.push(`status:${req.body.status}`)
        }
        if (['pending_review', 'approved', 'rejected'].includes(req.body.approvalStatus)) {
            task.approvalStatus = req.body.approvalStatus
            changes.push(`approval:${req.body.approvalStatus}`)
        }
        if (['low', 'medium', 'high', 'unspecified'].includes(req.body.priority)) {
            task.priority = req.body.priority
        }
        if (req.body.assignedTo === null) {
            task.assignedTo = null
            changes.push('unassigned')
        } else if (req.body.assignedTo !== undefined) {
            if (!isValidObjectId(req.body.assignedTo) || !hasWorkspaceAccess(result.workspace, req.body.assignedTo)) {
                return res.status(400).json({ message: 'Assignee must be a member of this workspace' })
            }
            task.assignedTo = req.body.assignedTo
            changes.push('assigned')
        }
        if (typeof req.body.assignedNameMentioned === 'string') {
            task.assignedNameMentioned = req.body.assignedNameMentioned.trim().slice(0, 100)
        }
        if (req.body.dueDate === null) {
            task.dueDate = null
        } else if (req.body.dueDate) {
            const parsed = new Date(req.body.dueDate)
            if (!Number.isNaN(parsed.getTime())) task.dueDate = parsed
        }

        if (changes.length > 0) {
            task.history.push({ action: 'updated', by: req.user.id, note: changes.join(', ') })
        }

        await task.save()

        if (changes.length > 0) {
            const eventType = task.status === 'completed'
                ? 'task_completed'
                : task.assignedTo
                    ? 'task_assigned'
                    : 'task_created'
            Promise.all([
                recordWorkspaceActivity({
                    workspaceId: result.workspace._id,
                    actorId: req.user.id,
                    eventType,
                    entityType: 'ActionItem',
                    entityId: task._id,
                    sourceNoteId: task.sourceNote,
                    sourceRoomId: task.sourceRoomId,
                    title: task.status === 'completed' ? `Task completed: ${task.title}` : `Task updated: ${task.title}`,
                    summary: changes.join(', '),
                    targetUsers: task.assignedTo ? [task.assignedTo] : []
                }),
                syncWorkspaceMemoryGraph(result.workspace._id)
            ]).catch(() => {})
            emitWorkspaceEvent(req.app.get('io'), result.workspace._id, 'intelligence:updated', { type: 'task' })
        }

        return res.status(200).json({ task })
    } catch (error) {
        console.error('Update Task Error', error)
        return res.status(500).json({ message: 'Unable to update task' })
    }
}

// ── MODULE 2: Decision Intelligence ────────────────────────────────────

const listDecisions = async (req, res) => {
    try {
        const result = await loadAuthorizedWorkspace(req.params.workspaceId, req.user.id)
        if (result.error) return res.status(result.status).json({ message: result.error })

        const filter = { workspace: result.workspace._id }
        if (req.query.status && ['proposed', 'confirmed', 'rejected', 'superseded', 'under_review'].includes(req.query.status)) {
            filter.status = req.query.status
        }
        if (req.query.approvalStatus && ['pending_review', 'approved', 'rejected'].includes(req.query.approvalStatus)) {
            filter.approvalStatus = req.query.approvalStatus
        }
        if (typeof req.query.q === 'string' && req.query.q.trim()) {
            const regex = new RegExp(req.query.q.trim().replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i')
            filter.$or = [{ title: regex }, { description: regex }, { reasoning: regex }, { supportingEvidence: regex }]
        }

        const decisions = await Decision.find(filter)
            .populate('sourceNote', 'title roomId')
            .sort({ decisionDate: -1, createdAt: -1 })
            .limit(100)

        return res.status(200).json({ decisions })
    } catch (error) {
        console.error('List Decisions Error', error)
        return res.status(500).json({ message: 'Unable to fetch decisions' })
    }
}

const createDecision = async (req, res) => {
    try {
        const result = await loadAuthorizedWorkspace(req.params.workspaceId, req.user.id)
        if (result.error) return res.status(result.status).json({ message: result.error })

        const title = typeof req.body.title === 'string' ? req.body.title.trim() : ''
        if (!title) return res.status(400).json({ message: 'Decision title is required' })

        const roomId = normalizeRoomId(req.body.sourceRoomId)
        let sourceNote = null
        if (roomId) {
            sourceNote = await Note.findOne({ roomId, workspace: result.workspace._id }).select('_id roomId')
        }
        if (!sourceNote) {
            sourceNote = await Note.findOne({ workspace: result.workspace._id, archived: false }).select('_id roomId')
        }
        if (!sourceNote) {
            return res.status(400).json({ message: 'Create a note in this workspace before logging decisions' })
        }

        const decision = await Decision.create({
            workspace: result.workspace._id,
            sourceNote: sourceNote._id,
            sourceRoomId: sourceNote.roomId,
            title: title.slice(0, 200),
            description: typeof req.body.description === 'string' ? req.body.description.trim().slice(0, 2000) : '',
            reasoning: typeof req.body.reasoning === 'string' ? req.body.reasoning.trim().slice(0, 1500) : '',
            alternativesConsidered: Array.isArray(req.body.alternativesConsidered) ? req.body.alternativesConsidered.map(String).slice(0, 10) : [],
            rejectedAlternatives: Array.isArray(req.body.rejectedAlternatives) ? req.body.rejectedAlternatives.map(String).slice(0, 10) : [],
            supportingEvidence: typeof req.body.supportingEvidence === 'string' ? req.body.supportingEvidence.trim().slice(0, 1000) : '',
            peopleInvolved: Array.isArray(req.body.peopleInvolved) ? req.body.peopleInvolved.map(String).slice(0, 15) : [],
            status: ['proposed', 'confirmed', 'rejected', 'superseded', 'under_review'].includes(req.body.status) ? req.body.status : 'proposed',
            approvalStatus: 'approved',
            sourceType: 'manual',
            createdBy: req.user.id
        })

        Promise.all([
            recordWorkspaceActivity({
                workspaceId: result.workspace._id,
                actorId: req.user.id,
                eventType: decision.status === 'confirmed' ? 'decision_confirmed' : 'decision_created',
                entityType: 'Decision',
                entityId: decision._id,
                sourceNoteId: sourceNote._id,
                sourceRoomId: sourceNote.roomId,
                title: `Decision logged: ${decision.title}`,
                summary: decision.reasoning || decision.description
            }),
            syncWorkspaceMemoryGraph(result.workspace._id)
        ]).catch(() => {})
        emitWorkspaceEvent(req.app.get('io'), result.workspace._id, 'intelligence:updated', { type: 'decision' })

        return res.status(201).json({ decision })
    } catch (error) {
        console.error('Create Decision Error', error)
        return res.status(500).json({ message: 'Unable to create decision' })
    }
}

const updateDecision = async (req, res) => {
    try {
        const result = await loadAuthorizedWorkspace(req.params.workspaceId, req.user.id)
        if (result.error) return res.status(result.status).json({ message: result.error })

        if (!isValidObjectId(req.params.decisionId)) {
            return res.status(400).json({ message: 'Invalid decision ID' })
        }

        const decision = await Decision.findOne({ _id: req.params.decisionId, workspace: result.workspace._id })
        if (!decision) return res.status(404).json({ message: 'Decision not found' })

        if (['proposed', 'confirmed', 'rejected', 'superseded', 'under_review'].includes(req.body.status)) {
            decision.status = req.body.status
        }
        if (['pending_review', 'approved', 'rejected'].includes(req.body.approvalStatus)) {
            decision.approvalStatus = req.body.approvalStatus
            if (req.body.approvalStatus === 'rejected') {
                decision.status = 'rejected'
            }
        }
        if (typeof req.body.reasoning === 'string') {
            decision.reasoning = req.body.reasoning.trim().slice(0, 1500)
        }
        if (req.body.supersededBy !== undefined && req.body.supersededBy !== null) {
            if (!isValidObjectId(req.body.supersededBy)) {
                return res.status(400).json({ message: 'Invalid supersededBy decision ID' })
            }
            const target = await Decision.findOne({ _id: req.body.supersededBy, workspace: result.workspace._id }).select('_id')
            if (!target) {
                return res.status(404).json({ message: 'Superseding decision not found in this workspace' })
            }
            decision.supersededBy = target._id
            decision.status = 'superseded'
        }

        await decision.save()

        Promise.all([
            recordWorkspaceActivity({
                workspaceId: result.workspace._id,
                actorId: req.user.id,
                eventType: decision.status === 'superseded'
                    ? 'decision_superseded'
                    : decision.status === 'confirmed'
                        ? 'decision_confirmed'
                        : 'decision_created',
                entityType: 'Decision',
                entityId: decision._id,
                sourceNoteId: decision.sourceNote,
                sourceRoomId: decision.sourceRoomId,
                title: `Decision ${decision.status}: ${decision.title}`,
                summary: decision.reasoning || decision.description
            }),
            syncWorkspaceMemoryGraph(result.workspace._id)
        ]).catch(() => {})
        emitWorkspaceEvent(req.app.get('io'), result.workspace._id, 'intelligence:updated', { type: 'decision' })

        return res.status(200).json({ decision })
    } catch (error) {
        console.error('Update Decision Error', error)
        return res.status(500).json({ message: 'Unable to update decision' })
    }
}

// ── MODULE 3: Blockers, Risks & Conflicts ──────────────────────────────

const listInsights = async (req, res) => {
    try {
        const result = await loadAuthorizedWorkspace(req.params.workspaceId, req.user.id)
        if (result.error) return res.status(result.status).json({ message: result.error })

        const filter = { workspace: result.workspace._id }
        if (req.query.type && ['blocker', 'risk', 'conflict', 'dependency', 'duplicate'].includes(req.query.type)) {
            filter.type = req.query.type
        }
        if (req.query.status && ['open', 'acknowledged', 'resolved', 'dismissed'].includes(req.query.status)) {
            filter.status = req.query.status
        }

        const insights = await WorkspaceInsight.find(filter)
            .populate('sourceNote', 'title roomId')
            .populate('relatedDecision', 'title status sourceRoomId supportingEvidence')
            .populate('relatedNote', 'title roomId')
            .sort({ severity: 1, createdAt: -1 })
            .limit(100)

        return res.status(200).json({ insights })
    } catch (error) {
        console.error('List Insights Error', error)
        return res.status(500).json({ message: 'Unable to fetch insights' })
    }
}

const updateInsight = async (req, res) => {
    try {
        const result = await loadAuthorizedWorkspace(req.params.workspaceId, req.user.id)
        if (result.error) return res.status(result.status).json({ message: result.error })

        if (!isValidObjectId(req.params.insightId)) {
            return res.status(400).json({ message: 'Invalid insight ID' })
        }

        const insight = await WorkspaceInsight.findOne({ _id: req.params.insightId, workspace: result.workspace._id })
        if (!insight) return res.status(404).json({ message: 'Insight not found' })

        if (['open', 'acknowledged', 'resolved', 'dismissed'].includes(req.body.status)) {
            insight.status = req.body.status
        }
        if (['pending_review', 'confirmed', 'dismissed'].includes(req.body.approvalStatus)) {
            insight.approvalStatus = req.body.approvalStatus
            if (req.body.approvalStatus === 'dismissed') {
                insight.status = 'dismissed'
            }
        }

        await insight.save()

        Promise.all([
            recordWorkspaceActivity({
                workspaceId: result.workspace._id,
                actorId: req.user.id,
                eventType: insight.status === 'resolved' || insight.status === 'dismissed'
                    ? 'insight_resolved'
                    : insight.type === 'conflict'
                        ? 'conflict_detected'
                        : 'blocker_detected',
                entityType: 'WorkspaceInsight',
                entityId: insight._id,
                sourceNoteId: insight.sourceNote,
                sourceRoomId: insight.sourceRoomId,
                title: `${insight.type} ${insight.status}: ${insight.title}`,
                summary: insight.description
            }),
            syncWorkspaceMemoryGraph(result.workspace._id)
        ]).catch(() => {})
        emitWorkspaceEvent(req.app.get('io'), result.workspace._id, 'intelligence:updated', { type: 'insight' })

        return res.status(200).json({ insight })
    } catch (error) {
        console.error('Update Insight Error', error)
        return res.status(500).json({ message: 'Unable to update insight' })
    }
}

module.exports = {
    listTasks,
    createTask,
    updateTask,
    listDecisions,
    createDecision,
    updateDecision,
    listInsights,
    updateInsight
}
