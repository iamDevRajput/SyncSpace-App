const mongoose = require('mongoose')
const KnowledgeNode = require('../models/KnowledgeNode')
const KnowledgeEdge = require('../models/KnowledgeEdge')
const Workspace = require('../models/Workspace')
const Note = require('../models/Note')
const Decision = require('../models/Decision')
const ActionItem = require('../models/ActionItem')
const WorkspaceInsight = require('../models/WorkspaceInsight')
const workspaceCache = require('../utils/workspaceCache')

const makeNodeKey = (entityType, entityId) => `${entityType}:${String(entityId)}`
const makeEdgeKey = (sourceKey, relType, targetKey) => `${sourceKey}::${relType}::${targetKey}`

const STALE_DAYS_MS = 30 * 24 * 60 * 60 * 1000

const syncWorkspaceMemoryGraph = async (workspaceId) => {
    const workspace = await Workspace.findById(workspaceId)
        .populate('owner', 'name email')
        .populate('members.user', 'name email')

    if (!workspace) return { nodes: [], edges: [] }

    const [notes, decisions, tasks, insights] = await Promise.all([
        Note.find({ workspace: workspaceId }).select('title content roomId owner updatedAt createdAt').lean(),
        Decision.find({ workspace: workspaceId }).lean(),
        ActionItem.find({ workspace: workspaceId }).lean(),
        WorkspaceInsight.find({ workspace: workspaceId }).lean()
    ])

    const MeetingModel = mongoose.models.Meeting || null
    const meetings = MeetingModel
        ? await MeetingModel.find({ workspace: workspaceId }).select('title summary status createdAt sourceRoomId').lean()
        : []

    const nodeDocs = []
    const edgeDocs = []
    const wsKey = makeNodeKey('Workspace', workspace._id)

    nodeDocs.push({
        workspace: workspace._id,
        nodeKey: wsKey,
        entityType: 'Workspace',
        entityId: workspace._id,
        label: workspace.name,
        summary: `${workspace.primaryMode} workspace`,
        status: 'active',
        confidence: 1,
        verificationStatus: 'verified',
        entityCreatedAt: workspace.createdAt,
        metadata: { primaryMode: workspace.primaryMode }
    })

    const memberIds = new Set()
    const addMemberNode = (userObj, role) => {
        if (!userObj?._id) return
        const idStr = String(userObj._id)
        if (memberIds.has(idStr)) return
        memberIds.add(idStr)
        nodeDocs.push({
            workspace: workspace._id,
            nodeKey: makeNodeKey('TeamMember', userObj._id),
            entityType: 'TeamMember',
            entityId: userObj._id,
            label: userObj.name || userObj.email || 'Member',
            summary: `${role} • ${userObj.email || ''}`.trim(),
            status: 'active',
            ownerMember: userObj._id,
            confidence: 1,
            verificationStatus: 'verified',
            entityCreatedAt: workspace.createdAt,
            metadata: { role, email: userObj.email || '' }
        })
    }

    if (workspace.owner) addMemberNode(workspace.owner, 'owner')
    for (const m of workspace.members || []) {
        if (m.user) addMemberNode(m.user, m.role || 'member')
    }

    const noteKeyById = new Map()
    for (const note of notes) {
        const key = makeNodeKey('Note', note._id)
        noteKeyById.set(String(note._id), key)
        nodeDocs.push({
            workspace: workspace._id,
            nodeKey: key,
            entityType: 'Note',
            entityId: note._id,
            label: note.title || `Note ${note.roomId}`,
            summary: String(note.content || '').slice(0, 220),
            status: 'active',
            sourceNote: note._id,
            sourceRoomId: note.roomId || '',
            ownerMember: note.owner || null,
            confidence: 1,
            verificationStatus: 'verified',
            isOutdated: Date.now() - new Date(note.updatedAt || note.createdAt).getTime() > STALE_DAYS_MS,
            entityCreatedAt: note.createdAt,
            metadata: { roomId: note.roomId }
        })
        edgeDocs.push({
            workspace: workspace._id,
            edgeKey: makeEdgeKey(key, 'DISCUSSED_IN', wsKey),
            sourceNodeKey: key,
            targetNodeKey: wsKey,
            relationshipType: 'DISCUSSED_IN',
            sourceNote: note._id,
            sourceEntityType: 'Note',
            sourceEntityId: note._id,
            confidence: 1,
            verificationStatus: 'verified',
            evidence: `Note ${note.roomId} belongs to ${workspace.name}`
        })
    }

    for (const meeting of meetings) {
        const key = makeNodeKey('Meeting', meeting._id)
        nodeDocs.push({
            workspace: workspace._id,
            nodeKey: key,
            entityType: 'Meeting',
            entityId: meeting._id,
            label: meeting.title || 'Workspace Meeting',
            summary: String(meeting.summary || '').slice(0, 220),
            status: meeting.status || 'reviewed',
            sourceRoomId: meeting.sourceRoomId || '',
            confidence: 1,
            verificationStatus: 'verified',
            entityCreatedAt: meeting.createdAt,
            metadata: { status: meeting.status }
        })
        edgeDocs.push({
            workspace: workspace._id,
            edgeKey: makeEdgeKey(key, 'DISCUSSED_IN', wsKey),
            sourceNodeKey: key,
            targetNodeKey: wsKey,
            relationshipType: 'DISCUSSED_IN',
            sourceEntityType: 'Meeting',
            sourceEntityId: meeting._id,
            confidence: 1,
            verificationStatus: 'verified',
            evidence: 'Meeting recorded in workspace'
        })
    }

    const decisionIdSet = new Set(decisions.map((d) => String(d._id)))

    for (const decision of decisions) {
        const key = makeNodeKey('Decision', decision._id)
        nodeDocs.push({
            workspace: workspace._id,
            nodeKey: key,
            entityType: 'Decision',
            entityId: decision._id,
            label: decision.title,
            summary: decision.reasoning || decision.description || '',
            status: decision.status || 'proposed',
            sourceNote: decision.sourceNote || null,
            sourceRoomId: decision.sourceRoomId || '',
            confidence: decision.confidence ?? 0.85,
            verificationStatus: decision.status === 'confirmed' ? 'verified' : 'pending_review',
            isOutdated: decision.status === 'superseded' || decision.status === 'rejected',
            entityCreatedAt: decision.decisionDate || decision.createdAt,
            metadata: {
                approvalStatus: decision.approvalStatus,
                alternativesConsidered: decision.alternativesConsidered || []
            }
        })

        if (decision.sourceNote && noteKeyById.has(String(decision.sourceNote))) {
            const noteKey = noteKeyById.get(String(decision.sourceNote))
            edgeDocs.push({
                workspace: workspace._id,
                edgeKey: makeEdgeKey(key, 'DECIDED_IN', noteKey),
                sourceNodeKey: key,
                targetNodeKey: noteKey,
                relationshipType: 'DECIDED_IN',
                sourceNote: decision.sourceNote,
                sourceEntityType: 'Decision',
                sourceEntityId: decision._id,
                confidence: decision.confidence ?? 0.9,
                verificationStatus: 'verified',
                evidence: decision.supportingEvidence || ''
            })
        }

        if (decision.approvedBy && memberIds.has(String(decision.approvedBy))) {
            const memberKey = makeNodeKey('TeamMember', decision.approvedBy)
            edgeDocs.push({
                workspace: workspace._id,
                edgeKey: makeEdgeKey(key, 'APPROVED_BY', memberKey),
                sourceNodeKey: key,
                targetNodeKey: memberKey,
                relationshipType: 'APPROVED_BY',
                sourceNote: decision.sourceNote || null,
                sourceEntityType: 'Decision',
                sourceEntityId: decision._id,
                confidence: 1,
                verificationStatus: 'verified',
                evidence: 'Explicitly approved in SyncSpace'
            })
        }

        if (decision.supersededBy && decisionIdSet.has(String(decision.supersededBy))) {
            const newerKey = makeNodeKey('Decision', decision.supersededBy)
            edgeDocs.push({
                workspace: workspace._id,
                edgeKey: makeEdgeKey(newerKey, 'SUPERSEDES', key),
                sourceNodeKey: newerKey,
                targetNodeKey: key,
                relationshipType: 'SUPERSEDES',
                sourceNote: decision.sourceNote || null,
                sourceEntityType: 'Decision',
                sourceEntityId: decision._id,
                confidence: 1,
                verificationStatus: 'verified',
                evidence: 'Marked as superseded decision'
            })
        }
    }

    for (const task of tasks) {
        const key = makeNodeKey('Task', task._id)
        nodeDocs.push({
            workspace: workspace._id,
            nodeKey: key,
            entityType: 'Task',
            entityId: task._id,
            label: task.title,
            summary: task.description || task.supportingText || '',
            status: task.status || 'pending',
            sourceNote: task.sourceNote || null,
            sourceRoomId: task.sourceRoomId || '',
            ownerMember: task.assignedTo || null,
            confidence: task.confidence ?? 0.85,
            verificationStatus: task.approvalStatus === 'approved' ? 'verified' : 'pending_review',
            entityCreatedAt: task.createdAt,
            metadata: {
                priority: task.priority,
                dueDateText: task.dueDateText || '',
                approvalStatus: task.approvalStatus
            }
        })

        if (task.sourceNote && noteKeyById.has(String(task.sourceNote))) {
            const noteKey = noteKeyById.get(String(task.sourceNote))
            edgeDocs.push({
                workspace: workspace._id,
                edgeKey: makeEdgeKey(key, 'CREATED_FROM', noteKey),
                sourceNodeKey: key,
                targetNodeKey: noteKey,
                relationshipType: 'CREATED_FROM',
                sourceNote: task.sourceNote,
                sourceEntityType: 'ActionItem',
                sourceEntityId: task._id,
                confidence: task.confidence ?? 0.9,
                verificationStatus: 'verified',
                evidence: task.supportingText || ''
            })
        }

        if (task.assignedTo && memberIds.has(String(task.assignedTo))) {
            const memberKey = makeNodeKey('TeamMember', task.assignedTo)
            edgeDocs.push({
                workspace: workspace._id,
                edgeKey: makeEdgeKey(key, 'ASSIGNED_TO', memberKey),
                sourceNodeKey: key,
                targetNodeKey: memberKey,
                relationshipType: 'ASSIGNED_TO',
                sourceNote: task.sourceNote || null,
                sourceEntityType: 'ActionItem',
                sourceEntityId: task._id,
                confidence: 1,
                verificationStatus: task.approvalStatus === 'approved' ? 'verified' : 'pending_review',
                evidence: task.assignedNameMentioned || 'Assigned team member'
            })
        }
    }

    for (const insight of insights) {
        const entityType = insight.type === 'blocker' ? 'Blocker' : 'Risk'
        const key = makeNodeKey(entityType, insight._id)
        nodeDocs.push({
            workspace: workspace._id,
            nodeKey: key,
            entityType,
            entityId: insight._id,
            label: insight.title,
            summary: insight.description || insight.supportingEvidence || '',
            status: insight.status || 'open',
            sourceNote: insight.sourceNote || null,
            sourceRoomId: insight.sourceRoomId || '',
            confidence: insight.confidence ?? 0.8,
            verificationStatus: insight.status === 'resolved' ? 'verified' : 'inferred',
            entityCreatedAt: insight.createdAt,
            metadata: {
                insightType: insight.type,
                severity: insight.severity
            }
        })

        if (insight.sourceNote && noteKeyById.has(String(insight.sourceNote))) {
            const noteKey = noteKeyById.get(String(insight.sourceNote))
            const relType = insight.type === 'blocker' || insight.type === 'dependency' ? 'BLOCKED_BY' : 'CREATED_FROM'
            edgeDocs.push({
                workspace: workspace._id,
                edgeKey: makeEdgeKey(noteKey, relType, key),
                sourceNodeKey: noteKey,
                targetNodeKey: key,
                relationshipType: relType,
                sourceNote: insight.sourceNote,
                sourceEntityType: 'WorkspaceInsight',
                sourceEntityId: insight._id,
                confidence: insight.confidence ?? 0.8,
                verificationStatus: 'inferred',
                evidence: insight.supportingEvidence || ''
            })
        }

        if (insight.relatedDecision) {
            const decKey = makeNodeKey('Decision', insight.relatedDecision)
            const relType = insight.type === 'conflict' ? 'CONTRADICTS' : 'RELATED_TO'
            edgeDocs.push({
                workspace: workspace._id,
                edgeKey: makeEdgeKey(key, relType, decKey),
                sourceNodeKey: key,
                targetNodeKey: decKey,
                relationshipType: relType,
                sourceNote: insight.sourceNote || null,
                sourceEntityType: 'WorkspaceInsight',
                sourceEntityId: insight._id,
                confidence: insight.confidence ?? 0.8,
                verificationStatus: 'inferred',
                evidence: insight.supportingEvidence || ''
            })
        }
    }

    // Compute degree for orphan detection
    const degreeCount = new Map()
    for (const edge of edgeDocs) {
        degreeCount.set(edge.sourceNodeKey, (degreeCount.get(edge.sourceNodeKey) || 0) + 1)
        degreeCount.set(edge.targetNodeKey, (degreeCount.get(edge.targetNodeKey) || 0) + 1)
    }

    for (const node of nodeDocs) {
        if (node.entityType === 'Workspace') {
            node.isOrphan = false
        } else if (node.entityType === 'Note') {
            // A note with only its DISCUSSED_IN workspace edge has no extracted knowledge links
            node.isOrphan = (degreeCount.get(node.nodeKey) || 0) <= 1
        } else {
            node.isOrphan = (degreeCount.get(node.nodeKey) || 0) === 0
        }
    }

    const validNodeKeys = nodeDocs.map((n) => n.nodeKey)
    const validEdgeKeys = edgeDocs.map((e) => e.edgeKey)

    await Promise.all([
        KnowledgeNode.deleteMany({ workspace: workspace._id, nodeKey: { $nin: validNodeKeys } }),
        KnowledgeEdge.deleteMany({ workspace: workspace._id, edgeKey: { $nin: validEdgeKeys } })
    ])

    if (nodeDocs.length > 0) {
        await KnowledgeNode.bulkWrite(
            nodeDocs.map((doc) => ({
                updateOne: {
                    filter: { workspace: doc.workspace, nodeKey: doc.nodeKey },
                    update: { $set: doc },
                    upsert: true
                }
            }))
        )
    }

    if (edgeDocs.length > 0) {
        await KnowledgeEdge.bulkWrite(
            edgeDocs.map((doc) => ({
                updateOne: {
                    filter: { workspace: doc.workspace, edgeKey: doc.edgeKey },
                    update: { $set: doc },
                    upsert: true
                }
            }))
        )
    }

    workspaceCache.invalidateWorkspace(workspaceId, ['graph'])
    return { nodeCount: nodeDocs.length, edgeCount: edgeDocs.length }
}

const getWorkspaceMemoryGraph = async (workspaceId, filters = {}) => {
    const { entityType, memberId, status, search, startDate, endDate } = filters

    let nodes = await KnowledgeNode.find({ workspace: workspaceId }).limit(500).lean()
    let edges = await KnowledgeEdge.find({ workspace: workspaceId }).limit(1000).lean()

    if (nodes.length === 0) {
        await syncWorkspaceMemoryGraph(workspaceId)
        nodes = await KnowledgeNode.find({ workspace: workspaceId }).limit(500).lean()
        edges = await KnowledgeEdge.find({ workspace: workspaceId }).limit(1000).lean()
    }

    const filteredNodes = nodes.filter((node) => {
        if (entityType && entityType !== 'all' && node.entityType !== entityType) return false
        if (status && status !== 'all' && node.status !== status) return false
        if (memberId && String(node.ownerMember || '') !== String(memberId) && String(node.entityId || '') !== String(memberId)) {
            return false
        }
        if (startDate && new Date(node.entityCreatedAt) < new Date(startDate)) return false
        if (endDate && new Date(node.entityCreatedAt) > new Date(endDate)) return false
        if (search && search.trim()) {
            const q = search.trim().toLowerCase()
            const text = `${node.label} ${node.summary} ${node.entityType}`.toLowerCase()
            if (!text.includes(q)) return false
        }
        return true
    })

    const visibleKeys = new Set(filteredNodes.map((n) => n.nodeKey))
    const filteredEdges = edges.filter(
        (e) => visibleKeys.has(e.sourceNodeKey) && visibleKeys.has(e.targetNodeKey)
    )

    const disconnectedNodes = nodes.filter((n) => n.isOrphan || n.isOutdated)

    return {
        nodes: filteredNodes,
        edges: filteredEdges,
        disconnectedNodes,
        stats: {
            totalNodes: nodes.length,
            totalEdges: edges.length,
            visibleNodes: filteredNodes.length,
            visibleEdges: filteredEdges.length,
            orphanCount: nodes.filter((n) => n.isOrphan).length,
            outdatedCount: nodes.filter((n) => n.isOutdated).length
        }
    }
}

const getNodeDetails = async (workspaceId, nodeKey) => {
    const node = await KnowledgeNode.findOne({ workspace: workspaceId, nodeKey })
        .populate('sourceNote', 'title roomId content updatedAt')
        .lean()
    if (!node) return null

    const edges = await KnowledgeEdge.find({
        workspace: workspaceId,
        $or: [{ sourceNodeKey: nodeKey }, { targetNodeKey: nodeKey }]
    }).lean()

    const neighborKeys = Array.from(new Set(
        edges.flatMap((e) => [e.sourceNodeKey, e.targetNodeKey]).filter((k) => k !== nodeKey)
    ))

    const neighbors = neighborKeys.length > 0
        ? await KnowledgeNode.find({ workspace: workspaceId, nodeKey: { $in: neighborKeys } }).lean()
        : []

    return { node, edges, neighbors }
}

module.exports = {
    syncWorkspaceMemoryGraph,
    getWorkspaceMemoryGraph,
    getNodeDetails
}
