const Workspace = require('../models/Workspace')
const Note = require('../models/Note')
const ActionItem = require('../models/ActionItem')
const Decision = require('../models/Decision')
const WorkspaceInsight = require('../models/WorkspaceInsight')
const KnowledgeChunk = require('../models/KnowledgeChunk')
const AIJob = require('../models/AIJob')
const { DOMAIN_ENUM } = Workspace
const { getAllDomainProfiles, getDomainProfile } = require('../utils/domainConfig')
const {
    normalizeInviteCode,
    generateInviteCode,
    canManageWorkspace,
    loadAuthorizedWorkspace
} = require('../utils/workspaceAccess')

const sanitizeModules = (raw = {}) => ({
    tasks: typeof raw.tasks === 'boolean' ? raw.tasks : true,
    decisions: typeof raw.decisions === 'boolean' ? raw.decisions : true,
    conflicts: typeof raw.conflicts === 'boolean' ? raw.conflicts : true,
    knowledge: typeof raw.knowledge === 'boolean' ? raw.knowledge : true
})

const sanitizeDomains = (list, primary) => {
    if (!Array.isArray(list)) return []
    return [...new Set(
        list.filter((d) => DOMAIN_ENUM.includes(d) && d !== primary)
    )]
}

const getDomains = (req, res) => {
    return res.status(200).json({ domains: getAllDomainProfiles() })
}

const createWorkspace = async (req, res) => {
    try {
        const userId = req.user.id
        const name = typeof req.body.name === 'string' ? req.body.name.trim() : ''
        const description = typeof req.body.description === 'string' ? req.body.description.trim().slice(0, 500) : ''
        const primaryDomain = DOMAIN_ENUM.includes(req.body.primaryDomain) ? req.body.primaryDomain : 'software_dev'
        const additionalDomains = sanitizeDomains(req.body.additionalDomains, primaryDomain)
        const enabledModules = sanitizeModules(req.body.enabledModules)
        const customTerminology = Array.isArray(req.body.aiConfig?.customTerminology)
            ? req.body.aiConfig.customTerminology.map((t) => String(t).trim()).filter(Boolean).slice(0, 20)
            : []
        const extractionStrictness = ['balanced', 'strict', 'exploratory'].includes(req.body.aiConfig?.extractionStrictness)
            ? req.body.aiConfig.extractionStrictness
            : 'balanced'

        if (!name) {
            return res.status(400).json({ message: 'Workspace name is required' })
        }

        let inviteCode = generateInviteCode()
        while (await Workspace.exists({ inviteCode })) {
            inviteCode = generateInviteCode()
        }

        const workspace = await Workspace.create({
            name,
            description,
            primaryDomain,
            additionalDomains,
            enabledModules,
            aiConfig: { customTerminology, extractionStrictness },
            owner: userId,
            members: [{ user: userId, role: 'owner' }],
            inviteCode
        })

        return res.status(201).json({
            workspace,
            domainProfile: getDomainProfile(workspace.primaryDomain)
        })
    } catch (error) {
        console.error('Create Workspace Error', error)
        return res.status(500).json({ message: 'Unable to create workspace' })
    }
}

const listWorkspaces = async (req, res) => {
    try {
        const userId = req.user.id
        const workspaces = await Workspace.find({
            archived: false,
            $or: [{ owner: userId }, { 'members.user': userId }]
        })
            .populate('owner', 'name email')
            .sort({ updatedAt: -1 })

        const enriched = workspaces.map((ws) => ({
            ...ws.toObject(),
            domainProfile: getDomainProfile(ws.primaryDomain)
        }))

        return res.status(200).json({ workspaces: enriched })
    } catch (error) {
        console.error('List Workspaces Error', error)
        return res.status(500).json({ message: 'Unable to fetch workspaces' })
    }
}

const getWorkspace = async (req, res) => {
    try {
        const result = await loadAuthorizedWorkspace(req.params.workspaceId, req.user.id)
        if (result.error) return res.status(result.status).json({ message: result.error })

        return res.status(200).json({
            workspace: result.workspace,
            role: result.role,
            domainProfile: getDomainProfile(result.workspace.primaryDomain)
        })
    } catch (error) {
        console.error('Get Workspace Error', error)
        return res.status(500).json({ message: 'Unable to load workspace' })
    }
}

const updateWorkspace = async (req, res) => {
    try {
        const result = await loadAuthorizedWorkspace(req.params.workspaceId, req.user.id)
        if (result.error) return res.status(result.status).json({ message: result.error })

        const { workspace } = result
        if (!canManageWorkspace(workspace, req.user.id)) {
            return res.status(403).json({ message: 'Only workspace owners or admins can update settings' })
        }

        if (typeof req.body.name === 'string' && req.body.name.trim()) {
            workspace.name = req.body.name.trim().slice(0, 100)
        }
        if (typeof req.body.description === 'string') {
            workspace.description = req.body.description.trim().slice(0, 500)
        }
        if (DOMAIN_ENUM.includes(req.body.primaryDomain)) {
            workspace.primaryDomain = req.body.primaryDomain
        }
        if (Array.isArray(req.body.additionalDomains)) {
            workspace.additionalDomains = sanitizeDomains(req.body.additionalDomains, workspace.primaryDomain)
        }
        if (req.body.enabledModules && typeof req.body.enabledModules === 'object') {
            workspace.enabledModules = {
                tasks: typeof req.body.enabledModules.tasks === 'boolean'
                    ? req.body.enabledModules.tasks
                    : workspace.enabledModules.tasks,
                decisions: typeof req.body.enabledModules.decisions === 'boolean'
                    ? req.body.enabledModules.decisions
                    : workspace.enabledModules.decisions,
                conflicts: typeof req.body.enabledModules.conflicts === 'boolean'
                    ? req.body.enabledModules.conflicts
                    : workspace.enabledModules.conflicts,
                knowledge: typeof req.body.enabledModules.knowledge === 'boolean'
                    ? req.body.enabledModules.knowledge
                    : workspace.enabledModules.knowledge
            }
        }
        if (req.body.aiConfig && typeof req.body.aiConfig === 'object') {
            if (Array.isArray(req.body.aiConfig.customTerminology)) {
                workspace.aiConfig.customTerminology = req.body.aiConfig.customTerminology
                    .map((t) => String(t).trim())
                    .filter(Boolean)
                    .slice(0, 20)
            }
            if (['balanced', 'strict', 'exploratory'].includes(req.body.aiConfig.extractionStrictness)) {
                workspace.aiConfig.extractionStrictness = req.body.aiConfig.extractionStrictness
            }
        }

        await workspace.save()
        return res.status(200).json({
            workspace,
            domainProfile: getDomainProfile(workspace.primaryDomain)
        })
    } catch (error) {
        console.error('Update Workspace Error', error)
        return res.status(500).json({ message: 'Unable to update workspace' })
    }
}

const joinWorkspace = async (req, res) => {
    try {
        const userId = req.user.id
        const inviteCode = normalizeInviteCode(req.body.inviteCode)
        if (!inviteCode) {
            return res.status(400).json({ message: 'Invite code is required' })
        }

        const workspace = await Workspace.findOne({ inviteCode, archived: false })
        if (!workspace) {
            return res.status(404).json({ message: 'Workspace not found — check your invite code' })
        }

        const alreadyMember = workspace.owner.toString() === userId ||
            workspace.members.some((m) => m.user.toString() === userId)

        if (!alreadyMember) {
            workspace.members.push({ user: userId, role: 'member' })
            await workspace.save()
        }

        return res.status(200).json({
            message: alreadyMember ? 'Already a member of this workspace' : 'Joined workspace successfully',
            workspace,
            domainProfile: getDomainProfile(workspace.primaryDomain)
        })
    } catch (error) {
        console.error('Join Workspace Error', error)
        return res.status(500).json({ message: 'Unable to join workspace' })
    }
}

const getWorkspaceDashboard = async (req, res) => {
    try {
        const result = await loadAuthorizedWorkspace(req.params.workspaceId, req.user.id)
        if (result.error) return res.status(result.status).json({ message: result.error })

        const { workspace } = result
        const wsId = workspace._id
        const now = new Date()
        const sevenDaysAhead = new Date(now.getTime() + 7 * 24 * 60 * 60 * 1000)

        const [
            totalNotes,
            indexedChunks,
            pendingTasks,
            pendingTaskReviews,
            overdueTasks,
            upcomingDeadlines,
            unassignedTasks,
            recentDecisions,
            decisionsAwaitingReview,
            openBlockers,
            potentialConflicts,
            recentJobs
        ] = await Promise.all([
            Note.countDocuments({ workspace: wsId, archived: false }),
            KnowledgeChunk.countDocuments({ workspace: wsId }),
            ActionItem.countDocuments({ workspace: wsId, approvalStatus: 'approved', status: { $in: ['pending', 'in_progress', 'blocked'] } }),
            ActionItem.countDocuments({ workspace: wsId, approvalStatus: 'pending_review' }),
            ActionItem.countDocuments({ workspace: wsId, approvalStatus: { $ne: 'rejected' }, status: { $ne: 'completed' }, dueDate: { $ne: null, $lt: now } }),
            ActionItem.find({ workspace: wsId, approvalStatus: { $ne: 'rejected' }, status: { $ne: 'completed' }, dueDate: { $gte: now, $lte: sevenDaysAhead } })
                .sort({ dueDate: 1 }).limit(5).select('title dueDate dueDateText sourceRoomId status priority assignedNameMentioned'),
            ActionItem.countDocuments({ workspace: wsId, approvalStatus: { $ne: 'rejected' }, status: { $ne: 'completed' }, assignedTo: null, assignedNameMentioned: '' }),
            Decision.find({ workspace: wsId, approvalStatus: { $ne: 'rejected' } })
                .sort({ decisionDate: -1 }).limit(5).select('title status approvalStatus decisionDate sourceRoomId reasoning'),
            Decision.countDocuments({ workspace: wsId, approvalStatus: 'pending_review' }),
            WorkspaceInsight.countDocuments({ workspace: wsId, type: 'blocker', status: { $in: ['open', 'acknowledged'] } }),
            WorkspaceInsight.countDocuments({ workspace: wsId, type: 'conflict', status: { $in: ['open', 'acknowledged'] } }),
            AIJob.find({ workspace: wsId }).sort({ createdAt: -1 }).limit(5).select('jobType status mode summary createdAt')
        ])

        const recentNotes = await Note.find({ workspace: wsId, archived: false })
            .sort({ updatedAt: -1 }).limit(6).select('title roomId updatedAt owner lastExtractedAt')

        return res.status(200).json({
            workspace: {
                _id: workspace._id,
                name: workspace.name,
                primaryDomain: workspace.primaryDomain,
                enabledModules: workspace.enabledModules,
                memberCount: workspace.members.length,
                inviteCode: workspace.inviteCode
            },
            domainProfile: getDomainProfile(workspace.primaryDomain),
            metrics: {
                totalNotes,
                indexedChunks,
                pendingTasks,
                pendingTaskReviews,
                overdueTasks,
                unassignedTasks,
                decisionsAwaitingReview,
                openBlockers,
                potentialConflicts
            },
            upcomingDeadlines,
            recentDecisions,
            recentNotes,
            recentJobs
        })
    } catch (error) {
        console.error('Workspace Dashboard Error', error)
        return res.status(500).json({ message: 'Unable to load workspace dashboard' })
    }
}

const getWorkspaceNotes = async (req, res) => {
    try {
        const result = await loadAuthorizedWorkspace(req.params.workspaceId, req.user.id)
        if (result.error) return res.status(result.status).json({ message: result.error })

        const notes = await Note.find({ workspace: result.workspace._id, archived: false })
            .sort({ updatedAt: -1 })
        return res.status(200).json({ notes })
    } catch (error) {
        console.error('Workspace Notes Error', error)
        return res.status(500).json({ message: 'Unable to fetch workspace notes' })
    }
}

module.exports = {
    getDomains,
    createWorkspace,
    listWorkspaces,
    getWorkspace,
    updateWorkspace,
    joinWorkspace,
    getWorkspaceDashboard,
    getWorkspaceNotes
}
