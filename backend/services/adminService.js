const mongoose = require('mongoose')
const User = require('../models/User')
const Workspace = require('../models/Workspace')
const Note = require('../models/Note')
const ActionItem = require('../models/ActionItem')
const Decision = require('../models/Decision')
const Meeting = require('../models/Meeting')
const KnowledgeNode = require('../models/KnowledgeNode')
const AIUsage = require('../models/AIUsage')
const AIJob = require('../models/AIJob')
const WorkspaceActivity = require('../models/WorkspaceActivity')
const AdminAuditLog = require('../models/AdminAuditLog')
const PlatformSetting = require('../models/PlatformSetting')
const { getPlatformSettings, invalidateSettingsCache, recordAdminAudit } = require('./platformSettingsService')
const { isAiConfigured, getAiStatus } = require('../ai/aiService')
const { computeProjectHealth } = require('./projectHealthService')

const getDateRangeStart = (range = '30d', customStart = null) => {
    const now = Date.now()
    if (range === 'today') {
        const d = new Date()
        d.setHours(0, 0, 0, 0)
        return d
    }
    if (range === '7d') return new Date(now - 7 * 24 * 60 * 60 * 1000)
    if (range === '90d') return new Date(now - 90 * 24 * 60 * 60 * 1000)
    if (range === 'custom' && customStart) {
        const parsed = new Date(customStart)
        if (!Number.isNaN(parsed.getTime())) return parsed
    }
    return new Date(now - 30 * 24 * 60 * 60 * 1000)
}

const getOverview = async ({ range = '30d', startDate = null } = {}) => {
    const since = getDateRangeStart(range, startDate)
    const now = new Date()
    const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate())
    const weekAgo = new Date(Date.now() - 7 * 24 * 60 * 60 * 1000)
    const monthAgo = new Date(Date.now() - 30 * 24 * 60 * 60 * 1000)

    const [
        totalUsers,
        suspendedUsers,
        newToday,
        newWeek,
        newMonth,
        activeUsers,
        totalWorkspaces,
        archivedWorkspaces,
        memberStats,
        totalNotes,
        totalTasks,
        totalDecisions,
        totalMeetings,
        totalGraphNodes,
        aiAgg,
        userTrend,
        workspaceTrend,
        aiTrend,
        featureUsage
    ] = await Promise.all([
        User.countDocuments({}),
        User.countDocuments({ accountStatus: 'suspended' }),
        User.countDocuments({ createdAt: { $gte: startOfToday } }),
        User.countDocuments({ createdAt: { $gte: weekAgo } }),
        User.countDocuments({ createdAt: { $gte: monthAgo } }),
        User.countDocuments({
            accountStatus: { $ne: 'suspended' },
            $or: [{ lastSeenAt: { $gte: since } }, { lastLoginAt: { $gte: since } }]
        }),
        Workspace.countDocuments({}),
        Workspace.countDocuments({ archived: true }),
        Workspace.aggregate([
            { $project: { memberCount: { $add: [1, { $size: { $ifNull: ['$members', []] } }] } } },
            { $group: { _id: null, totalMembers: { $sum: '$memberCount' }, avgMembers: { $avg: '$memberCount' } } }
        ]),
        Note.countDocuments({}),
        ActionItem.countDocuments({}),
        Decision.countDocuments({}),
        Meeting.countDocuments({}),
        KnowledgeNode.countDocuments({}),
        AIUsage.aggregate([
            { $match: { createdAt: { $gte: since } } },
            {
                $group: {
                    _id: null,
                    totalRequests: { $sum: 1 },
                    geminiRequests: { $sum: { $cond: [{ $eq: ['$mode', 'gemini'] }, 1, 0] } },
                    fallbackRequests: { $sum: { $cond: [{ $eq: ['$mode', 'fallback'] }, 1, 0] } },
                    failedRequests: { $sum: { $cond: [{ $eq: ['$status', 'error'] }, 1, 0] } },
                    promptTokens: { $sum: '$promptTokens' },
                    candidateTokens: { $sum: '$candidateTokens' },
                    totalTokens: { $sum: '$totalTokens' },
                    avgDurationMs: { $avg: '$durationMs' }
                }
            }
        ]),
        User.aggregate([
            { $match: { createdAt: { $gte: since } } },
            { $group: { _id: { $dateToString: { format: '%Y-%m-%d', date: '$createdAt' } }, count: { $sum: 1 } } },
            { $sort: { _id: 1 } }
        ]),
        Workspace.aggregate([
            { $match: { createdAt: { $gte: since } } },
            { $group: { _id: { $dateToString: { format: '%Y-%m-%d', date: '$createdAt' } }, count: { $sum: 1 } } },
            { $sort: { _id: 1 } }
        ]),
        AIUsage.aggregate([
            { $match: { createdAt: { $gte: since } } },
            {
                $group: {
                    _id: { $dateToString: { format: '%Y-%m-%d', date: '$createdAt' } },
                    requests: { $sum: 1 },
                    tokens: { $sum: '$totalTokens' },
                    errors: { $sum: { $cond: [{ $eq: ['$status', 'error'] }, 1, 0] } }
                }
            },
            { $sort: { _id: 1 } }
        ]),
        AIUsage.aggregate([
            { $match: { createdAt: { $gte: since } } },
            { $group: { _id: '$operation', count: { $sum: 1 }, tokens: { $sum: '$totalTokens' } } },
            { $sort: { count: -1 } }
        ])
    ])

    const ms = memberStats[0] || { totalMembers: 0, avgMembers: 0 }
    const ai = aiAgg[0] || {
        totalRequests: 0,
        geminiRequests: 0,
        fallbackRequests: 0,
        failedRequests: 0,
        promptTokens: 0,
        candidateTokens: 0,
        totalTokens: 0,
        avgDurationMs: 0
    }

    return {
        range,
        since,
        users: {
            total: totalUsers,
            active: activeUsers,
            suspended: suspendedUsers,
            newToday,
            newWeek,
            newMonth
        },
        workspaces: {
            total: totalWorkspaces,
            active: Math.max(0, totalWorkspaces - archivedWorkspaces),
            archived: archivedWorkspaces,
            totalMembers: ms.totalMembers || 0,
            avgMembersPerWorkspace: Number((ms.avgMembers || 0).toFixed(2))
        },
        usage: {
            totalNotes,
            totalTasks,
            totalDecisions,
            totalMeetings,
            totalGraphNodes,
            totalAiRequests: ai.totalRequests
        },
        ai: {
            totalRequests: ai.totalRequests,
            geminiRequests: ai.geminiRequests,
            fallbackRequests: ai.fallbackRequests,
            failedRequests: ai.failedRequests,
            promptTokens: ai.promptTokens,
            candidateTokens: ai.candidateTokens,
            totalTokens: ai.totalTokens,
            avgDurationMs: Math.round(ai.avgDurationMs || 0)
        },
        trends: {
            userRegistrations: userTrend.map((x) => ({ date: x._id, count: x.count })),
            workspaceGrowth: workspaceTrend.map((x) => ({ date: x._id, count: x.count })),
            aiConsumption: aiTrend.map((x) => ({ date: x._id, requests: x.requests, tokens: x.tokens, errors: x.errors })),
            featureUsage: featureUsage.map((x) => ({ operation: x._id, count: x.count, tokens: x.tokens }))
        }
    }
}

const listUsers = async ({ search = '', filter = 'all', page = 1, limit = 20 } = {}) => {
    const query = {}
    if (filter === 'active') query.accountStatus = 'active'
    if (filter === 'suspended') query.accountStatus = 'suspended'
    if (filter === 'super_admin') query.platformRole = 'super_admin'
    if (filter === 'recent') query.createdAt = { $gte: new Date(Date.now() - 7 * 24 * 60 * 60 * 1000) }

    if (search && search.trim()) {
        const s = search.trim()
        const or = [
            { name: { $regex: s, $options: 'i' } },
            { email: { $regex: s, $options: 'i' } }
        ]
        if (mongoose.Types.ObjectId.isValid(s)) {
            or.push({ _id: new mongoose.Types.ObjectId(s) })
        }
        query.$or = or
    }

    const safeLimit = Math.min(Math.max(Number(limit) || 20, 1), 100)
    const safePage = Math.max(Number(page) || 1, 1)
    const skip = (safePage - 1) * safeLimit

    const [users, total] = await Promise.all([
        User.find(query)
            .select('name email platformRole accountStatus lastLoginAt lastSeenAt createdAt updatedAt')
            .sort({ createdAt: -1 })
            .skip(skip)
            .limit(safeLimit)
            .lean(),
        User.countDocuments(query)
    ])

    const userIds = users.map((u) => u._id)
    const [wsCounts, aiStats] = await Promise.all([
        Workspace.aggregate([
            {
                $match: {
                    $or: [{ owner: { $in: userIds } }, { 'members.user': { $in: userIds } }]
                }
            },
            {
                $project: {
                    participants: {
                        $setUnion: [
                            ['$owner'],
                            { $map: { input: { $ifNull: ['$members', []] }, as: 'm', in: '$$m.user' } }
                        ]
                    }
                }
            },
            { $unwind: '$participants' },
            { $match: { participants: { $in: userIds } } },
            { $group: { _id: '$participants', count: { $sum: 1 } } }
        ]),
        AIUsage.aggregate([
            { $match: { user: { $in: userIds } } },
            { $group: { _id: '$user', requests: { $sum: 1 }, tokens: { $sum: '$totalTokens' } } }
        ])
    ])

    const wsMap = new Map(wsCounts.map((x) => [String(x._id), x.count]))
    const aiMap = new Map(aiStats.map((x) => [String(x._id), x]))

    return {
        items: users.map((u) => ({
            ...u,
            workspaceCount: wsMap.get(String(u._id)) || 0,
            aiRequests: aiMap.get(String(u._id))?.requests || 0,
            totalTokens: aiMap.get(String(u._id))?.tokens || 0
        })),
        pagination: { page: safePage, limit: safeLimit, total, totalPages: Math.ceil(total / safeLimit) }
    }
}

const getUserDetails = async (userId) => {
    if (!mongoose.Types.ObjectId.isValid(userId)) return null
    const user = await User.findById(userId)
        .select('name email platformRole accountStatus lastLoginAt lastSeenAt tokenVersion createdAt updatedAt')
        .lean()
    if (!user) return null

    const [ownedWorkspaces, memberWorkspaces, aiSummary, recentActivity, auditLogs] = await Promise.all([
        Workspace.find({ owner: user._id }).select('name primaryMode archived createdAt').lean(),
        Workspace.find({ 'members.user': user._id, owner: { $ne: user._id } }).select('name primaryMode archived createdAt').lean(),
        AIUsage.aggregate([
            { $match: { user: user._id } },
            {
                $group: {
                    _id: null,
                    requests: { $sum: 1 },
                    tokens: { $sum: '$totalTokens' },
                    promptTokens: { $sum: '$promptTokens' },
                    candidateTokens: { $sum: '$candidateTokens' }
                }
            }
        ]),
        WorkspaceActivity.find({ actor: user._id })
            .select('workspace eventType category title createdAt')
            .sort({ createdAt: -1 })
            .limit(20)
            .lean(),
        AdminAuditLog.find({ targetId: String(user._id) })
            .sort({ createdAt: -1 })
            .limit(20)
            .lean()
    ])

    return {
        user,
        ownedWorkspaces,
        memberWorkspaces,
        aiUsage: aiSummary[0] || { requests: 0, tokens: 0, promptTokens: 0, candidateTokens: 0 },
        recentActivity,
        auditLogs
    }
}

const updateUserStatus = async ({ targetUserId, accountStatus, actor, ipAddress }) => {
    const user = await User.findById(targetUserId)
    if (!user) return { error: 'User not found', status: 404 }

    if (accountStatus === 'suspended' && user.platformRole === 'super_admin') {
        const superAdminCount = await User.countDocuments({ platformRole: 'super_admin', accountStatus: 'active' })
        if (superAdminCount <= 1) {
            return { error: 'Cannot suspend the last active Super Admin.', status: 400 }
        }
    }

    user.accountStatus = accountStatus
    if (accountStatus === 'suspended') {
        user.tokenVersion = (user.tokenVersion || 0) + 1
    }
    await user.save()

    await recordAdminAudit({
        actorId: actor.id,
        actorEmail: actor.email,
        action: accountStatus === 'suspended' ? 'user_suspended' : 'user_reactivated',
        targetType: 'User',
        targetId: String(user._id),
        ipAddress,
        metadata: { targetEmail: user.email, newStatus: accountStatus }
    })

    return {
        user: {
            _id: user._id,
            name: user.name,
            email: user.email,
            platformRole: user.platformRole,
            accountStatus: user.accountStatus,
            tokenVersion: user.tokenVersion
        }
    }
}

const revokeUserSessions = async ({ targetUserId, actor, ipAddress }) => {
    const user = await User.findById(targetUserId)
    if (!user) return { error: 'User not found', status: 404 }

    user.tokenVersion = (user.tokenVersion || 0) + 1
    await user.save()

    await recordAdminAudit({
        actorId: actor.id,
        actorEmail: actor.email,
        action: 'user_sessions_revoked',
        targetType: 'User',
        targetId: String(user._id),
        ipAddress,
        metadata: { targetEmail: user.email, tokenVersion: user.tokenVersion }
    })

    return { userId: user._id, tokenVersion: user.tokenVersion }
}

const updateUserProfile = async ({ targetUserId, name, actor, ipAddress }) => {
    const user = await User.findById(targetUserId)
    if (!user) return { error: 'User not found', status: 404 }
    if (typeof name === 'string' && name.trim()) {
        user.name = name.trim().slice(0, 120)
    }
    await user.save()

    await recordAdminAudit({
        actorId: actor.id,
        actorEmail: actor.email,
        action: 'user_updated',
        targetType: 'User',
        targetId: String(user._id),
        ipAddress,
        metadata: { targetEmail: user.email, name: user.name }
    })

    return {
        user: {
            _id: user._id,
            name: user.name,
            email: user.email,
            platformRole: user.platformRole,
            accountStatus: user.accountStatus
        }
    }
}

const listWorkspaces = async ({ search = '', status = 'all', page = 1, limit = 20 } = {}) => {
    const query = {}
    if (status === 'active') query.archived = { $ne: true }
    if (status === 'archived') query.archived = true
    if (search && search.trim()) {
        query.name = { $regex: search.trim(), $options: 'i' }
    }

    const safeLimit = Math.min(Math.max(Number(limit) || 20, 1), 100)
    const safePage = Math.max(Number(page) || 1, 1)
    const skip = (safePage - 1) * safeLimit

    const [workspaces, total] = await Promise.all([
        Workspace.find(query)
            .populate('owner', 'name email')
            .select('name primaryMode owner members archived createdAt updatedAt')
            .sort({ createdAt: -1 })
            .skip(skip)
            .limit(safeLimit)
            .lean(),
        Workspace.countDocuments(query)
    ])

    const wsIds = workspaces.map((w) => w._id)
    const [noteCounts, taskCounts, decCounts, aiCounts] = await Promise.all([
        Note.aggregate([{ $match: { workspace: { $in: wsIds } } }, { $group: { _id: '$workspace', count: { $sum: 1 } } }]),
        ActionItem.aggregate([{ $match: { workspace: { $in: wsIds } } }, { $group: { _id: '$workspace', count: { $sum: 1 } } }]),
        Decision.aggregate([{ $match: { workspace: { $in: wsIds } } }, { $group: { _id: '$workspace', count: { $sum: 1 } } }]),
        AIUsage.aggregate([{ $match: { workspace: { $in: wsIds } } }, { $group: { _id: '$workspace', requests: { $sum: 1 }, tokens: { $sum: '$totalTokens' } } }])
    ])

    const mapOf = (arr) => new Map(arr.map((x) => [String(x._id), x]))
    const nMap = mapOf(noteCounts)
    const tMap = mapOf(taskCounts)
    const dMap = mapOf(decCounts)
    const aMap = mapOf(aiCounts)

    return {
        items: workspaces.map((w) => ({
            _id: w._id,
            name: w.name,
            primaryMode: w.primaryMode,
            owner: w.owner,
            memberCount: 1 + (w.members?.length || 0),
            notesCount: nMap.get(String(w._id))?.count || 0,
            tasksCount: tMap.get(String(w._id))?.count || 0,
            decisionsCount: dMap.get(String(w._id))?.count || 0,
            aiRequests: aMap.get(String(w._id))?.requests || 0,
            aiTokens: aMap.get(String(w._id))?.tokens || 0,
            archived: Boolean(w.archived),
            createdAt: w.createdAt
        })),
        pagination: { page: safePage, limit: safeLimit, total, totalPages: Math.ceil(total / safeLimit) }
    }
}

const getWorkspaceDetails = async (workspaceId) => {
    if (!mongoose.Types.ObjectId.isValid(workspaceId)) return null
    const workspace = await Workspace.findById(workspaceId)
        .populate('owner', 'name email platformRole accountStatus')
        .populate('members.user', 'name email accountStatus')
        .lean()
    if (!workspace) return null

    const [notesCount, tasksCount, decisionsCount, meetingsCount, activity, health] = await Promise.all([
        Note.countDocuments({ workspace: workspaceId }),
        ActionItem.countDocuments({ workspace: workspaceId }),
        Decision.countDocuments({ workspace: workspaceId }),
        Meeting.countDocuments({ workspace: workspaceId }),
        WorkspaceActivity.find({ workspace: workspaceId })
            .select('eventType category title actorName createdAt')
            .sort({ createdAt: -1 })
            .limit(20)
            .lean(),
        computeProjectHealth({ workspaceId, saveSnapshot: false }).catch(() => null)
    ])

    return {
        workspace,
        counts: { notesCount, tasksCount, decisionsCount, meetingsCount },
        recentActivity: activity,
        health: health ? { score: health.score, statusLabel: health.statusLabel, breakdown: health.breakdown } : null
    }
}

const setWorkspaceArchived = async ({ workspaceId, archived, actor, ipAddress }) => {
    const workspace = await Workspace.findById(workspaceId)
    if (!workspace) return { error: 'Workspace not found', status: 404 }
    workspace.archived = Boolean(archived)
    await workspace.save()

    await recordAdminAudit({
        actorId: actor.id,
        actorEmail: actor.email,
        action: archived ? 'workspace_archived' : 'workspace_restored',
        targetType: 'Workspace',
        targetId: String(workspace._id),
        ipAddress,
        metadata: { workspaceName: workspace.name }
    })

    return { workspace: { _id: workspace._id, name: workspace.name, archived: workspace.archived } }
}

const getAiAnalytics = async ({ range = '30d', userId = null } = {}) => {
    const since = getDateRangeStart(range)
    const match = { createdAt: { $gte: since } }
    if (userId && mongoose.Types.ObjectId.isValid(userId)) {
        match.user = new mongoose.Types.ObjectId(userId)
    }

    const [summary, byOperation, byModel, byUser, byWorkspace] = await Promise.all([
        AIUsage.aggregate([
            { $match: match },
            {
                $group: {
                    _id: null,
                    totalCalls: { $sum: 1 },
                    geminiCalls: { $sum: { $cond: [{ $eq: ['$mode', 'gemini'] }, 1, 0] } },
                    fallbackCalls: { $sum: { $cond: [{ $eq: ['$mode', 'fallback'] }, 1, 0] } },
                    failedCalls: { $sum: { $cond: [{ $eq: ['$status', 'error'] }, 1, 0] } },
                    promptTokens: { $sum: '$promptTokens' },
                    candidateTokens: { $sum: '$candidateTokens' },
                    totalTokens: { $sum: '$totalTokens' },
                    avgDurationMs: { $avg: '$durationMs' }
                }
            }
        ]),
        AIUsage.aggregate([
            { $match: match },
            { $group: { _id: '$operation', calls: { $sum: 1 }, tokens: { $sum: '$totalTokens' }, avgMs: { $avg: '$durationMs' } } },
            { $sort: { calls: -1 } }
        ]),
        AIUsage.aggregate([
            { $match: match },
            { $group: { _id: { $ifNull: ['$returnedModel', 'fallback'] }, calls: { $sum: 1 }, tokens: { $sum: '$totalTokens' } } },
            { $sort: { calls: -1 } }
        ]),
        AIUsage.aggregate([
            { $match: { ...match, user: { $ne: null } } },
            { $group: { _id: '$user', calls: { $sum: 1 }, tokens: { $sum: '$totalTokens' } } },
            { $sort: { tokens: -1 } },
            { $limit: 15 },
            { $lookup: { from: 'users', localField: '_id', foreignField: '_id', as: 'userDoc' } },
            { $project: { calls: 1, tokens: 1, name: { $arrayElemAt: ['$userDoc.name', 0] }, email: { $arrayElemAt: ['$userDoc.email', 0] } } }
        ]),
        AIUsage.aggregate([
            { $match: { ...match, workspace: { $ne: null } } },
            { $group: { _id: '$workspace', calls: { $sum: 1 }, tokens: { $sum: '$totalTokens' } } },
            { $sort: { tokens: -1 } },
            { $limit: 15 },
            { $lookup: { from: 'workspaces', localField: '_id', foreignField: '_id', as: 'wsDoc' } },
            { $project: { calls: 1, tokens: 1, name: { $arrayElemAt: ['$wsDoc.name', 0] } } }
        ])
    ])

    return {
        range,
        summary: summary[0] || {
            totalCalls: 0,
            geminiCalls: 0,
            fallbackCalls: 0,
            failedCalls: 0,
            promptTokens: 0,
            candidateTokens: 0,
            totalTokens: 0,
            avgDurationMs: 0
        },
        byOperation,
        byModel,
        byUser,
        byWorkspace
    }
}

const getPlatformActivity = async ({ page = 1, limit = 30, category = 'all' } = {}) => {
    const query = {}
    if (category && category !== 'all') query.category = category
    const safeLimit = Math.min(Math.max(Number(limit) || 30, 1), 100)
    const safePage = Math.max(Number(page) || 1, 1)

    const [items, total] = await Promise.all([
        WorkspaceActivity.find(query)
            .populate('workspace', 'name')
            .select('workspace actorName eventType category entityType title createdAt')
            .sort({ createdAt: -1 })
            .skip((safePage - 1) * safeLimit)
            .limit(safeLimit)
            .lean(),
        WorkspaceActivity.countDocuments(query)
    ])

    return { items, pagination: { page: safePage, limit: safeLimit, total, totalPages: Math.ceil(total / safeLimit) } }
}

const getJobs = async ({ status = 'all', page = 1, limit = 30 } = {}) => {
    const query = {}
    if (status && status !== 'all') query.status = status
    const safeLimit = Math.min(Math.max(Number(limit) || 30, 1), 100)
    const safePage = Math.max(Number(page) || 1, 1)

    const [items, total, countsAgg] = await Promise.all([
        AIJob.find(query)
            .populate('workspace', 'name')
            .sort({ createdAt: -1 })
            .skip((safePage - 1) * safeLimit)
            .limit(safeLimit)
            .lean(),
        AIJob.countDocuments(query),
        AIJob.aggregate([{ $group: { _id: '$status', count: { $sum: 1 } } }])
    ])

    const counts = { queued: 0, running: 0, completed: 0, failed: 0, skipped: 0 }
    for (const c of countsAgg) counts[c._id] = c.count

    return { items, counts, pagination: { page: safePage, limit: safeLimit, total, totalPages: Math.ceil(total / safeLimit) } }
}

const retryJob = async ({ jobId, actor, ipAddress }) => {
    const job = await AIJob.findById(jobId)
    if (!job) return { error: 'Job not found', status: 404 }
    if (job.status !== 'failed') return { error: 'Only failed jobs can be retried', status: 400 }

    job.status = 'queued'
    job.errorMessage = ''
    await job.save()

    await recordAdminAudit({
        actorId: actor.id,
        actorEmail: actor.email,
        action: 'job_retry_queued',
        targetType: 'AIJob',
        targetId: String(job._id),
        ipAddress,
        metadata: { jobType: job.jobType }
    })

    return { job }
}

const getAuditLogs = async ({ action = '', page = 1, limit = 40 } = {}) => {
    const query = {}
    if (action && action.trim()) query.action = action.trim()
    const safeLimit = Math.min(Math.max(Number(limit) || 40, 1), 100)
    const safePage = Math.max(Number(page) || 1, 1)

    const [items, total] = await Promise.all([
        AdminAuditLog.find(query)
            .sort({ createdAt: -1 })
            .skip((safePage - 1) * safeLimit)
            .limit(safeLimit)
            .lean(),
        AdminAuditLog.countDocuments(query)
    ])

    return { items, pagination: { page: safePage, limit: safeLimit, total, totalPages: Math.ceil(total / safeLimit) } }
}

const updatePlatformSettings = async ({ updates = {}, actor, ipAddress }) => {
    let settings = await PlatformSetting.findOne({ key: 'global' })
    if (!settings) {
        settings = await PlatformSetting.create({ key: 'global' })
    }

    if (updates.featureFlags && typeof updates.featureFlags === 'object') {
        const allowed = ['registrationsEnabled', 'meetingUploadsEnabled', 'simulationsEnabled', 'memoryGraphEnabled', 'briefingsEnabled', 'projectHealthEnabled']
        for (const key of allowed) {
            if (typeof updates.featureFlags[key] === 'boolean') {
                settings.featureFlags[key] = updates.featureFlags[key]
            }
        }
    }

    if (updates.usageLimits && typeof updates.usageLimits === 'object') {
        if (typeof updates.usageLimits.perUserAiDailyLimit === 'number' && updates.usageLimits.perUserAiDailyLimit >= 0) {
            settings.usageLimits.perUserAiDailyLimit = Math.floor(updates.usageLimits.perUserAiDailyLimit)
        }
        if (typeof updates.usageLimits.perWorkspaceAiDailyLimit === 'number' && updates.usageLimits.perWorkspaceAiDailyLimit >= 0) {
            settings.usageLimits.perWorkspaceAiDailyLimit = Math.floor(updates.usageLimits.perWorkspaceAiDailyLimit)
        }
    }

    if (updates.maintenanceMode && typeof updates.maintenanceMode === 'object') {
        if (typeof updates.maintenanceMode.enabled === 'boolean') {
            settings.maintenanceMode.enabled = updates.maintenanceMode.enabled
        }
        if (typeof updates.maintenanceMode.message === 'string') {
            settings.maintenanceMode.message = updates.maintenanceMode.message.trim().slice(0, 400)
        }
    }

    settings.updatedBy = actor.id
    await settings.save()
    invalidateSettingsCache()

    await recordAdminAudit({
        actorId: actor.id,
        actorEmail: actor.email,
        action: 'platform_settings_updated',
        targetType: 'PlatformSetting',
        targetId: 'global',
        ipAddress,
        metadata: {
            featureFlags: settings.featureFlags,
            usageLimits: settings.usageLimits,
            maintenanceEnabled: settings.maintenanceMode.enabled
        }
    })

    return settings.toObject()
}

const getSystemHealth = async () => {
    const dbConnected = mongoose.connection.readyState === 1
    const aiStatus = typeof getAiStatus === 'function' ? getAiStatus() : { configured: isAiConfigured() }
    const [failedAi24h, failedJobs24h] = await Promise.all([
        AIUsage.countDocuments({ status: 'error', createdAt: { $gte: new Date(Date.now() - 24 * 60 * 60 * 1000) } }),
        AIJob.countDocuments({ status: 'failed', createdAt: { $gte: new Date(Date.now() - 24 * 60 * 60 * 1000) } })
    ])

    return {
        backend: 'ok',
        uptimeSeconds: Math.round(process.uptime()),
        nodeVersion: process.version,
        mongodb: dbConnected ? 'connected' : 'disconnected',
        geminiConfigured: isAiConfigured(),
        aiMode: aiStatus?.mode || (isAiConfigured() ? 'gemini' : 'fallback'),
        embeddingConfigured: Boolean(process.env.GEMINI_EMBEDDING_MODEL || isAiConfigured()),
        vectorSearchConfigured: Boolean(process.env.ATLAS_VECTOR_INDEX?.trim()),
        oauthConfigured: Boolean(process.env.GOOGLE_CLIENT_ID && process.env.GOOGLE_CLIENT_SECRET),
        jobRunnerMode: 'in-process',
        failedAiLast24h: failedAi24h,
        failedJobsLast24h: failedJobs24h,
        commitSha: process.env.RENDER_GIT_COMMIT || ''
    }
}

module.exports = {
    getOverview,
    listUsers,
    getUserDetails,
    updateUserStatus,
    revokeUserSessions,
    updateUserProfile,
    listWorkspaces,
    getWorkspaceDetails,
    setWorkspaceArchived,
    getAiAnalytics,
    getPlatformActivity,
    getJobs,
    retryJob,
    getAuditLogs,
    getPlatformSettings,
    updatePlatformSettings,
    getSystemHealth
}
