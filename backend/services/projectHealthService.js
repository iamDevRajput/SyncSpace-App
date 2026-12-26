const ProjectHealthSnapshot = require('../models/ProjectHealthSnapshot')
const ActionItem = require('../models/ActionItem')
const Decision = require('../models/Decision')
const WorkspaceInsight = require('../models/WorkspaceInsight')
const WorkspaceActivity = require('../models/WorkspaceActivity')
const Workspace = require('../models/Workspace')
const { isAiConfigured, callGemini } = require('../ai/aiService')

const computeProjectHealth = async ({ workspaceId, userId = null, saveSnapshot = true }) => {
    const sevenDaysAgo = new Date(Date.now() - 7 * 24 * 60 * 60 * 1000)

    const [workspace, tasks, decisions, insights, recentActivities] = await Promise.all([
        Workspace.findById(workspaceId).populate('owner', 'name email').populate('members.user', 'name email').lean(),
        ActionItem.find({ workspace: workspaceId }).populate('assignedTo', 'name email').lean(),
        Decision.find({ workspace: workspaceId }).lean(),
        WorkspaceInsight.find({ workspace: workspaceId }).lean(),
        WorkspaceActivity.find({ workspace: workspaceId, createdAt: { $gte: sevenDaysAgo } }).select('createdAt category').lean()
    ])

    const totalTasks = tasks.length
    const completedTasks = tasks.filter((t) => t.status === 'completed').length
    const pendingTasks = tasks.filter((t) => t.status !== 'completed').length
    const overdueTasks = tasks.filter((t) => {
        if (t.status === 'completed') return false
        if (!t.dueDate) return false
        return new Date(t.dueDate) < new Date()
    }).length
    const unassignedTasks = tasks.filter((t) => t.status !== 'completed' && !t.assignedTo && !t.assignedNameMentioned).length
    const upcomingDeadlines = tasks.filter((t) => t.status !== 'completed' && (t.dueDate || t.dueDateText)).length

    const openInsights = insights.filter((i) => i.status === 'open')
    const activeBlockers = openInsights.filter((i) => i.type === 'blocker').length
    const unresolvedRisks = openInsights.filter((i) => i.type === 'risk' || i.type === 'dependency').length
    const decisionConflicts = openInsights.filter((i) => i.type === 'conflict').length

    const pendingDecisionApprovals = decisions.filter((d) => d.status === 'proposed' || d.approvalStatus === 'pending').length

    // Transparent deterministic weighted scoring (100 points total)
    const completionRatio = totalTasks > 0 ? completedTasks / totalTasks : 1
    const overduePenalty = Math.min(15, overdueTasks * 5)
    const taskExecution = Math.max(0, Math.round(completionRatio * 35 - overduePenalty))

    const highBlockers = openInsights.filter((i) => i.type === 'blocker' && i.severity === 'high').length
    const blockerPenalty = activeBlockers * 6 + highBlockers * 4 + unresolvedRisks * 3
    const blockerControl = Math.max(0, 30 - Math.min(30, blockerPenalty))

    const conflictPenalty = decisionConflicts * 7 + Math.min(8, pendingDecisionApprovals * 2)
    const decisionClarity = Math.max(0, 20 - Math.min(20, conflictPenalty))

    const openAssignedRatio = pendingTasks > 0 ? (pendingTasks - unassignedTasks) / pendingTasks : 1
    const ownershipCoverage = Math.max(0, Math.round(openAssignedRatio * 15))

    const score = Math.max(0, Math.min(100, taskExecution + blockerControl + decisionClarity + ownershipCoverage))
    const statusLabel = score >= 80 ? 'healthy' : score >= 60 ? 'watch' : score >= 40 ? 'at_risk' : 'critical'

    // Member workload distribution
    const workloadMap = new Map()
    const memberDirectory = new Map()
    if (workspace?.owner?._id) memberDirectory.set(String(workspace.owner._id), workspace.owner.name || 'Owner')
    for (const m of workspace?.members || []) {
        if (m.user?._id) memberDirectory.set(String(m.user._id), m.user.name || m.user.email || 'Member')
    }

    for (const t of tasks.filter((x) => x.status !== 'completed')) {
        const key = t.assignedTo?._id ? t.assignedTo.name || memberDirectory.get(String(t.assignedTo._id)) || 'Assigned' : (t.assignedNameMentioned || 'Unassigned')
        workloadMap.set(key, (workloadMap.get(key) || 0) + 1)
    }
    const workloadByMember = Array.from(workloadMap.entries()).map(([member, openTasks]) => ({ member, openTasks }))

    // 7-day activity trend
    const trendMap = new Map()
    for (let i = 6; i >= 0; i -= 1) {
        const day = new Date(Date.now() - i * 24 * 60 * 60 * 1000).toISOString().slice(0, 10)
        trendMap.set(day, 0)
    }
    for (const act of recentActivities) {
        const day = new Date(act.createdAt).toISOString().slice(0, 10)
        if (trendMap.has(day)) trendMap.set(day, trendMap.get(day) + 1)
    }
    const activityTrend = Array.from(trendMap.entries()).map(([date, count]) => ({ date, count }))

    const recommendations = []
    if (activeBlockers > 0) recommendations.push(`Resolve ${activeBlockers} active blocker(s) currently slowing workspace execution.`)
    if (decisionConflicts > 0) recommendations.push(`Review ${decisionConflicts} decision conflict(s) to prevent contradictory work.`)
    if (unassignedTasks > 0) recommendations.push(`Assign owners to ${unassignedTasks} unassigned open task(s) for clear accountability.`)
    if (pendingDecisionApprovals > 0) recommendations.push(`Confirm or reject ${pendingDecisionApprovals} pending decision proposal(s).`)
    if (overdueTasks > 0) recommendations.push(`Re-prioritize ${overdueTasks} overdue task(s).`)
    if (recommendations.length === 0) recommendations.push('Workspace health is strong. Keep capturing decisions and reviewing AI extractions.')

    const metrics = {
        totalTasks,
        completedTasks,
        pendingTasks,
        overdueTasks,
        unassignedTasks,
        activeBlockers,
        unresolvedRisks,
        pendingDecisionApprovals,
        decisionConflicts,
        upcomingDeadlines
    }

    const breakdown = {
        taskExecution,
        blockerControl,
        decisionClarity,
        ownershipCoverage
    }

    let aiAssessment = `Project health is ${statusLabel.replace('_', ' ')} (${score}/100) based on ${totalTasks} task(s), ${activeBlockers} active blocker(s), and ${decisionConflicts} decision conflict(s).`
    let assessmentMode = 'deterministic'

    if (isAiConfigured() && (totalTasks > 0 || decisions.length > 0 || insights.length > 0)) {
        try {
            const prompt = [
                'Provide a concise 2-sentence executive project health assessment using ONLY these verified metrics.',
                `Score: ${score}/100 (${statusLabel})`,
                `Breakdown: ${JSON.stringify(breakdown)}`,
                `Metrics: ${JSON.stringify(metrics)}`
            ].join('\n')
            const aiRes = await callGemini(prompt, {
                jsonMode: false,
                maxRetries: 1,
                meta: { workspaceId, userId, feature: 'project_health' }
            })
            if (aiRes?.text && aiRes.text.trim()) {
                aiAssessment = aiRes.text.trim()
                assessmentMode = 'gemini'
            }
        } catch {
            // Retain deterministic assessment
        }
    }

    if (saveSnapshot) {
        await ProjectHealthSnapshot.create({
            workspace: workspaceId,
            score,
            statusLabel,
            breakdown,
            metrics,
            recommendations,
            aiAssessment,
            assessmentMode
        })
    }

    const history = await ProjectHealthSnapshot.find({ workspace: workspaceId })
        .sort({ createdAt: -1 })
        .limit(14)
        .lean()

    return {
        score,
        statusLabel,
        breakdown,
        formula: {
            taskExecutionMax: 35,
            blockerControlMax: 30,
            decisionClarityMax: 20,
            ownershipCoverageMax: 15
        },
        metrics,
        workloadByMember,
        activityTrend,
        recommendations,
        aiAssessment,
        assessmentMode,
        history: history.reverse()
    }
}

module.exports = {
    computeProjectHealth
}
