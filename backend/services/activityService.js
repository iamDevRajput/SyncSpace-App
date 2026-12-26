const WorkspaceActivity = require('../models/WorkspaceActivity')
const UserWorkspaceActivity = require('../models/UserWorkspaceActivity')
const workspaceCache = require('../utils/workspaceCache')

const CATEGORY_MAP = {
    note_created: 'discussions',
    note_updated: 'discussions',
    task_created: 'tasks',
    task_assigned: 'tasks',
    task_completed: 'tasks',
    decision_created: 'decisions',
    decision_confirmed: 'decisions',
    decision_superseded: 'decisions',
    blocker_detected: 'blockers',
    conflict_detected: 'blockers',
    insight_resolved: 'blockers',
    meeting_processed: 'meetings',
    simulation_created: 'decisions',
    graph_synced: 'system',
    member_joined: 'system'
}

const PRIORITY_MAP = {
    conflict_detected: 95,
    blocker_detected: 90,
    decision_superseded: 88,
    task_assigned: 85,
    decision_confirmed: 82,
    meeting_processed: 80,
    decision_created: 74,
    task_created: 70,
    task_completed: 65,
    simulation_created: 60,
    insight_resolved: 55,
    note_created: 50,
    note_updated: 35,
    member_joined: 45,
    graph_synced: 20
}

/**
 * Records a meaningful workspace activity event with short-window deduplication
 * so repeated auto-saves do not flood user briefings.
 */
const recordWorkspaceActivity = async ({
    workspaceId,
    actorId = null,
    actorName = 'System',
    eventType,
    entityType,
    entityId = null,
    sourceNoteId = null,
    sourceRoomId = '',
    title,
    summary = '',
    targetUsers = [],
    dedupeWindowMs = 15 * 60 * 1000,
    metadata = {}
}) => {
    if (!workspaceId || !eventType || !entityType || !title) return null

    const dedupeKey = `${eventType}:${entityType}:${entityId ? String(entityId) : title}`
    const since = new Date(Date.now() - dedupeWindowMs)

    const existing = await WorkspaceActivity.findOne({
        workspace: workspaceId,
        dedupeKey,
        createdAt: { $gte: since }
    })

    if (existing) {
        existing.summary = summary || existing.summary
        existing.actor = actorId || existing.actor
        existing.actorName = actorName || existing.actorName
        existing.metadata = { ...existing.metadata, ...metadata }
        await existing.save()
        workspaceCache.invalidateWorkspace(workspaceId, ['briefings'])
        return existing
    }

    const activity = await WorkspaceActivity.create({
        workspace: workspaceId,
        actor: actorId,
        actorName,
        eventType,
        category: CATEGORY_MAP[eventType] || 'system',
        entityType,
        entityId,
        sourceNote: sourceNoteId,
        sourceRoomId,
        title: String(title).slice(0, 180),
        summary: String(summary || '').slice(0, 500),
        targetUsers: Array.isArray(targetUsers) ? targetUsers.filter(Boolean) : [],
        priorityScore: PRIORITY_MAP[eventType] ?? 50,
        dedupeKey,
        metadata
    })

    workspaceCache.invalidateWorkspace(workspaceId, ['briefings'])
    return activity
}

const getOrCreateUserActivityState = async (userId, workspaceId) => {
    let state = await UserWorkspaceActivity.findOne({ user: userId, workspace: workspaceId })
    if (!state) {
        state = await UserWorkspaceActivity.create({
            user: userId,
            workspace: workspaceId,
            lastVisitedAt: new Date(Date.now() - 24 * 60 * 60 * 1000)
        })
    }
    return state
}

module.exports = {
    recordWorkspaceActivity,
    getOrCreateUserActivityState
}
