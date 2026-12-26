const WorkspaceActivity = require('../models/WorkspaceActivity')
const ActionItem = require('../models/ActionItem')
const User = require('../models/User')
const { getOrCreateUserActivityState } = require('./activityService')
const { isAiConfigured, callGemini } = require('../ai/aiService')

const getWorkspaceBriefing = async (workspaceId, userId, { filter = 'all', limit = 40 } = {}) => {
    const [state, user] = await Promise.all([
        getOrCreateUserActivityState(userId, workspaceId),
        User.findById(userId).select('name').lean()
    ])

    const since = state.lastVisitedAt || new Date(Date.now() - 24 * 60 * 60 * 1000)
    const readSet = new Set((state.readActivityIds || []).map((id) => String(id)))

    const allSinceVisit = await WorkspaceActivity.find({
        workspace: workspaceId,
        createdAt: { $gte: since }
    })
        .sort({ priorityScore: -1, createdAt: -1 })
        .limit(100)
        .lean()

    // Also count upcoming deadlines for the user/workspace
    const upcomingDeadlines = await ActionItem.countDocuments({
        workspace: workspaceId,
        status: { $in: ['pending', 'in_progress'] },
        dueDateText: { $exists: true, $ne: '' }
    })

    const counts = {
        newDiscussions: allSinceVisit.filter((a) => a.category === 'discussions' || a.category === 'meetings').length,
        decisionsUpdated: allSinceVisit.filter((a) => a.category === 'decisions').length,
        tasksAssignedToMe: allSinceVisit.filter(
            (a) => a.category === 'tasks' && (a.targetUsers || []).some((u) => String(u) === String(userId))
        ).length,
        activeBlockers: allSinceVisit.filter((a) => a.category === 'blockers').length,
        upcomingDeadlines,
        supersededDecisions: allSinceVisit.filter((a) => a.eventType === 'decision_superseded').length
    }

    const filtered = allSinceVisit.filter((item) => {
        if (filter === 'my_tasks') {
            return item.category === 'tasks' && (
                (item.targetUsers || []).some((u) => String(u) === String(userId)) ||
                String(item.actor || '') === String(userId)
            )
        }
        if (filter === 'decisions') return item.category === 'decisions'
        if (filter === 'blockers') return item.category === 'blockers'
        if (filter === 'discussions') return item.category === 'discussions' || item.category === 'meetings'
        return true
    }).slice(0, Math.min(Number(limit) || 40, 100))

    const items = filtered.map((item) => ({
        ...item,
        isRead: readSet.has(String(item._id))
    }))

    const unreadCount = allSinceVisit.filter((a) => !readSet.has(String(a._id))).length
    const firstName = (user?.name || 'there').split(' ')[0]

    let briefingSummary = ''
    let summaryMode = 'deterministic'

    if (allSinceVisit.length === 0) {
        briefingSummary = `Welcome back, ${firstName}! You are all caught up—no new workspace changes since your last visit.`
    } else {
        const deterministicLines = [
            counts.newDiscussions ? `${counts.newDiscussions} discussion update(s)` : null,
            counts.decisionsUpdated ? `${counts.decisionsUpdated} decision update(s)` : null,
            counts.tasksAssignedToMe ? `${counts.tasksAssignedToMe} task(s) assigned to you` : null,
            counts.activeBlockers ? `${counts.activeBlockers} blocker/conflict alert(s)` : null,
            counts.upcomingDeadlines ? `${counts.upcomingDeadlines} task(s) with upcoming deadlines` : null
        ].filter(Boolean)

        briefingSummary = `Welcome back, ${firstName}! Since your last visit: ${deterministicLines.join(', ') || `${allSinceVisit.length} workspace update(s)`}.`

        if (isAiConfigured() && allSinceVisit.length > 0) {
            try {
                const prompt = [
                    `Summarize this workspace activity briefing in 2 concise sentences for ${firstName}.`,
                    'Only state facts present in the events below. Do not invent names or deadlines.',
                    `Counts: ${JSON.stringify(counts)}`,
                    `Top Events: ${JSON.stringify(allSinceVisit.slice(0, 8).map((e) => ({ type: e.eventType, title: e.title, summary: e.summary })))}`
                ].join('\n')
                const aiRes = await callGemini(prompt, {
                    jsonMode: false,
                    maxRetries: 1,
                    meta: { workspaceId, userId, feature: 'briefings' }
                })
                if (aiRes?.text && aiRes.text.trim()) {
                    briefingSummary = aiRes.text.trim()
                    summaryMode = 'gemini'
                }
            } catch {
                // Keep deterministic briefing summary
            }
        }
    }

    return {
        welcomeLine: `Welcome back, ${firstName}!`,
        briefingSummary,
        summaryMode,
        lastVisitedAt: since,
        counts,
        unreadCount,
        totalSinceVisit: allSinceVisit.length,
        items
    }
}

const markBriefingRead = async (workspaceId, userId, { activityIds = [], markAll = false } = {}) => {
    const state = await getOrCreateUserActivityState(userId, workspaceId)

    if (markAll) {
        state.lastVisitedAt = new Date()
        state.lastBriefingViewedAt = new Date()
        state.readActivityIds = []
        await state.save()
        return { markedAll: true, lastVisitedAt: state.lastVisitedAt }
    }

    const existing = new Set((state.readActivityIds || []).map((id) => String(id)))
    for (const id of activityIds) {
        if (id) existing.add(String(id))
    }
    state.readActivityIds = Array.from(existing).slice(-300)
    state.lastBriefingViewedAt = new Date()
    await state.save()

    return { markedAll: false, readCount: state.readActivityIds.length }
}

module.exports = {
    getWorkspaceBriefing,
    markBriefingRead
}
