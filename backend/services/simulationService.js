const DecisionSimulation = require('../models/DecisionSimulation')
const Decision = require('../models/Decision')
const ActionItem = require('../models/ActionItem')
const WorkspaceInsight = require('../models/WorkspaceInsight')
const KnowledgeEdge = require('../models/KnowledgeEdge')
const KnowledgeNode = require('../models/KnowledgeNode')
const Note = require('../models/Note')
const { searchWorkspaceKnowledge } = require('../ai/services/retrievalService')
const { isAiConfigured, callGemini, extractJson } = require('../ai/aiService')
const { recordWorkspaceActivity } = require('./activityService')
const { syncWorkspaceMemoryGraph } = require('./memoryGraphService')

const tokenize = (text) =>
    String(text || '')
        .toLowerCase()
        .replace(/[^a-z0-9\s]/g, ' ')
        .split(/\s+/)
        .filter((w) => w.length > 2)

const runDecisionSimulation = async ({ workspaceId, userId, scenarioPrompt, baselineDecisionId = null, save = true }) => {
    const tokens = tokenize(scenarioPrompt)

    const [decisions, tasks, insights, graphEdges, ragResult] = await Promise.all([
        Decision.find({ workspace: workspaceId }).sort({ updatedAt: -1 }).limit(30).lean(),
        ActionItem.find({ workspace: workspaceId, status: { $ne: 'completed' } }).limit(40).lean(),
        WorkspaceInsight.find({ workspace: workspaceId, status: 'open' }).limit(30).lean(),
        KnowledgeEdge.find({ workspace: workspaceId }).limit(100).lean(),
        searchWorkspaceKnowledge({ workspaceId, query: scenarioPrompt, limit: 6 }).catch(() => ({ chunks: [] }))
    ])

    const baselineDecision = baselineDecisionId
        ? decisions.find((d) => String(d._id) === String(baselineDecisionId)) || null
        : null

    const scoreRelevance = (text) => {
        const lower = String(text || '').toLowerCase()
        return tokens.reduce((acc, tok) => (lower.includes(tok) ? acc + 1 : acc), 0)
    }

    const relatedDecisions = decisions
        .map((d) => ({
            ...d,
            score: (baselineDecision && String(d._id) === String(baselineDecision._id) ? 10 : 0) +
                scoreRelevance(`${d.title} ${d.description} ${d.reasoning}`)
        }))
        .sort((a, b) => b.score - a.score)
        .slice(0, 5)

    const relatedTasks = tasks
        .map((t) => ({ ...t, score: scoreRelevance(`${t.title} ${t.description}`) }))
        .sort((a, b) => b.score - a.score)
        .slice(0, 5)

    const relatedInsights = insights
        .map((i) => ({ ...i, score: scoreRelevance(`${i.title} ${i.description}`) }))
        .sort((a, b) => b.score - a.score)
        .slice(0, 5)

    const citations = (ragResult?.chunks || []).map((c) => ({
        noteId: c.noteId || c.note || null,
        roomId: c.roomId || '',
        title: c.noteTitle || c.title || 'Workspace Note',
        excerpt: String(c.text || c.content || '').slice(0, 260)
    }))

    const verifiedFacts = []
    if (baselineDecision) {
        verifiedFacts.push(`Baseline decision (${baselineDecision.status}): "${baselineDecision.title}"`)
    }
    for (const d of relatedDecisions.slice(0, 3)) {
        if (!baselineDecision || String(d._id) !== String(baselineDecision._id)) {
            verifiedFacts.push(`Existing ${d.status} decision: "${d.title}"`)
        }
    }
    for (const t of relatedTasks.slice(0, 3)) {
        verifiedFacts.push(`Open task (${t.status}): "${t.title}"`)
    }
    for (const i of relatedInsights.filter((x) => x.score > 0).slice(0, 2)) {
        verifiedFacts.push(`Open ${i.type} (${i.severity}): "${i.title}"`)
    }
    if (verifiedFacts.length === 0) {
        verifiedFacts.push('No directly matching prior decisions or tasks were found in workspace records.')
    }

    let analysis = {
        overallRiskLevel: relatedInsights.some((i) => i.severity === 'high' && i.score > 0) ? 'high' : 'medium',
        estimatedComplexity: {
            level: relatedDecisions.length >= 2 || relatedTasks.length >= 3 ? 'high' : 'medium',
            uncertaintyNote: 'Complexity estimate is inferred from workspace records; codebase-level effort is unverified.'
        },
        summary: `Impact analysis for scenario: "${scenarioPrompt}". Evaluated ${decisions.length} workspace decision(s), ${tasks.length} open task(s), ${insights.length} active risk/blocker(s), and ${graphEdges.length} memory graph link(s).`,
        inferences: [
            relatedDecisions.length > 0
                ? `Changing course may require reviewing ${relatedDecisions.length} related decision(s) for compatibility.`
                : 'No historical decisions directly constrain this change, though undocumented team conventions may exist.',
            relatedTasks.length > 0
                ? `${relatedTasks.length} open task(s) in the workspace could require scope or dependency updates.`
                : 'No active tasks matched keywords in the scenario.'
        ],
        assumptions: [
            'Assumes existing workspace notes and approved decisions reflect the current system state.',
            'Assumes team capacity and external deadlines remain unchanged unless explicitly updated.'
        ],
        unknowns: [
            citations.length === 0 ? 'No supporting note excerpts were retrieved from RAG for this scenario.' : null,
            'Exact engineering hours, external vendor constraints, and unrecorded verbal agreements are unknown.'
        ].filter(Boolean),
        affectedDecisions: relatedDecisions.map((d) => ({
            decisionId: d._id,
            title: d.title,
            status: d.status,
            impact: d.score > 0 ? 'Directly referenced by scenario keywords' : 'Potentially related workspace context'
        })),
        dependentTasks: relatedTasks.map((t) => ({
            taskId: t._id,
            title: t.title,
            status: t.status,
            impact: t.score > 0 ? 'May require re-scoping or dependency update' : 'Monitor for indirect impact'
        })),
        migrationRisks: [
            {
                title: 'Decision Reversal & Rework Risk',
                severity: relatedDecisions.length > 0 ? 'high' : 'medium',
                explanation: 'Shifting from established workspace decisions can invalidate in-flight tasks and documentation.'
            },
            ...relatedInsights.filter((i) => i.score > 0).map((i) => ({
                title: i.title,
                severity: i.severity || 'medium',
                explanation: i.description || `Existing open ${i.type} in workspace.`
            }))
        ],
        performanceImplications: [
            'Evaluate latency, data migration overhead, and rollback safety before confirming any architectural change.'
        ],
        requiredChanges: [
            'Review affected decisions with workspace owners before superseding.',
            'Update impacted tasks and add explicit migration verification criteria.'
        ],
        alternativeScenarios: [
            {
                name: 'Phased / Hybrid Adoption',
                pros: 'Limits blast radius and preserves existing workflows during transition.',
                cons: 'Temporary dual-maintenance overhead.'
            },
            {
                name: 'Defer Change & Mitigate Current Pain Points',
                pros: 'Zero migration risk to current deliverables.',
                cons: 'Underlying architectural limitation remains.'
            }
        ],
        recommendedNextSteps: [
            'Validate unknowns with the team in a shared note.',
            'Convert approved scenario into a Proposed Decision (requires human confirmation).'
        ]
    }
    let analysisMode = 'fallback'

    if (isAiConfigured()) {
        try {
            const prompt = [
                'You are a Principal Software Architect running a What-If Decision Impact Simulation.',
                'CRITICAL RULES:',
                '- Never invent dependencies, people, or deadlines not present in the context.',
                '- Clearly separate verifiedFacts (from context), inferences, assumptions, and unknowns.',
                '- Return strict JSON matching keys: overallRiskLevel (low|medium|high|critical|uncertain), estimatedComplexity ({level, uncertaintyNote}), summary, verifiedFacts (string[]), inferences (string[]), assumptions (string[]), unknowns (string[]), migrationRisks ([{title, severity, explanation}]), performanceImplications (string[]), requiredChanges (string[]), alternativeScenarios ([{name, pros, cons}]), recommendedNextSteps (string[]).',
                `Scenario: ${scenarioPrompt}`,
                `Baseline Decision: ${JSON.stringify(baselineDecision ? { title: baselineDecision.title, status: baselineDecision.status, reasoning: baselineDecision.reasoning } : null)}`,
                `Related Decisions: ${JSON.stringify(relatedDecisions.map((d) => ({ title: d.title, status: d.status, reasoning: d.reasoning })))}`,
                `Open Tasks: ${JSON.stringify(relatedTasks.map((t) => ({ title: t.title, status: t.status, priority: t.priority })))}`,
                `Active Blockers/Risks: ${JSON.stringify(relatedInsights.map((i) => ({ type: i.type, severity: i.severity, title: i.title })))}`,
                `RAG Evidence: ${JSON.stringify(citations.map((c) => ({ title: c.title, excerpt: c.excerpt })))}`
            ].join('\n\n')

            const aiRes = await callGemini(prompt, {
                jsonMode: true,
                maxRetries: 1,
                meta: { workspaceId, userId, feature: 'decision_simulation' }
            })
            const parsed = extractJson(aiRes?.text)
            if (parsed && typeof parsed === 'object') {
                analysis = {
                    ...analysis,
                    ...parsed,
                    verifiedFacts: Array.isArray(parsed.verifiedFacts) && parsed.verifiedFacts.length > 0 ? parsed.verifiedFacts : verifiedFacts,
                    inferences: Array.isArray(parsed.inferences) ? parsed.inferences : analysis.inferences,
                    assumptions: Array.isArray(parsed.assumptions) ? parsed.assumptions : analysis.assumptions,
                    unknowns: Array.isArray(parsed.unknowns) ? parsed.unknowns : analysis.unknowns
                }
                analysisMode = 'gemini'
            }
        } catch {
            // Retain deterministic fallback analysis
        }
    }

    const payload = {
        workspace: workspaceId,
        createdBy: userId,
        baselineDecision: baselineDecision?._id || null,
        scenarioPrompt,
        overallRiskLevel: analysis.overallRiskLevel || 'medium',
        estimatedComplexity: analysis.estimatedComplexity || { level: 'medium', uncertaintyNote: 'Estimated with incomplete context.' },
        analysisMode,
        summary: analysis.summary,
        verifiedFacts: Array.isArray(analysis.verifiedFacts) && analysis.verifiedFacts.length > 0
            ? analysis.verifiedFacts
            : verifiedFacts,
        inferences: analysis.inferences,
        assumptions: analysis.assumptions,
        unknowns: analysis.unknowns,
        affectedDecisions: analysis.affectedDecisions,
        dependentTasks: analysis.dependentTasks,
        migrationRisks: analysis.migrationRisks,
        performanceImplications: analysis.performanceImplications,
        requiredChanges: analysis.requiredChanges,
        alternativeScenarios: analysis.alternativeScenarios,
        recommendedNextSteps: analysis.recommendedNextSteps,
        citations,
        isSaved: Boolean(save)
    }

    const doc = save ? await DecisionSimulation.create(payload) : payload

    if (save) {
        await recordWorkspaceActivity({
            workspaceId,
            actorId: userId,
            eventType: 'simulation_created',
            entityType: 'DecisionSimulation',
            entityId: doc._id,
            title: `Decision simulation: ${scenarioPrompt.slice(0, 80)}`,
            summary: analysis.summary
        }).catch(() => {})
    }

    return doc
}

const listSimulations = async (workspaceId) => {
    return DecisionSimulation.find({ workspace: workspaceId })
        .populate('createdBy', 'name email')
        .populate('baselineDecision', 'title status')
        .sort({ createdAt: -1 })
        .limit(30)
        .lean()
}

const convertSimulationToProposal = async ({ workspaceId, simulationId, userId, decisionTitle, createTasks = false }) => {
    const simulation = await DecisionSimulation.findOne({ _id: simulationId, workspace: workspaceId })
    if (!simulation) return null

    // Find a workspace note to attach provenance to, or create none if unavailable
    const fallbackNote = await Note.findOne({ workspace: workspaceId }).sort({ updatedAt: -1 }).lean()
    if (!fallbackNote) {
        throw new Error('At least one workspace note is required to anchor a proposed decision.')
    }

    // Always create as 'proposed' — never auto-confirmed
    const decision = await Decision.create({
        workspace: workspaceId,
        sourceNote: fallbackNote._id,
        sourceRoomId: fallbackNote.roomId,
        title: (decisionTitle || `Proposal: ${simulation.scenarioPrompt}`).slice(0, 200),
        description: simulation.summary || simulation.scenarioPrompt,
        reasoning: (simulation.inferences || []).join(' '),
        alternativesConsidered: (simulation.alternativeScenarios || []).map((a) => a.name).filter(Boolean),
        supportingEvidence: `Generated from Decision Impact Simulation (${simulation._id})`,
        status: 'proposed',
        approvalStatus: 'pending_review'
    })

    const createdTaskIds = []
    if (createTasks && Array.isArray(simulation.requiredChanges)) {
        for (const change of simulation.requiredChanges.slice(0, 5)) {
            const task = await ActionItem.create({
                workspace: workspaceId,
                sourceNote: fallbackNote._id,
                sourceRoomId: fallbackNote.roomId,
                title: String(change).slice(0, 200),
                description: `From simulation: ${simulation.scenarioPrompt}`,
                supportingText: simulation.summary?.slice(0, 300) || '',
                status: 'pending',
                approvalStatus: 'pending_review',
                priority: 'medium'
            })
            createdTaskIds.push(task._id)
        }
    }

    simulation.convertedToProposal = {
        convertedAt: new Date(),
        convertedBy: userId,
        createdDecisionId: decision._id,
        createdTaskIds
    }
    await simulation.save()

    await Promise.all([
        syncWorkspaceMemoryGraph(workspaceId).catch(() => {}),
        recordWorkspaceActivity({
            workspaceId,
            actorId: userId,
            eventType: 'decision_created',
            entityType: 'Decision',
            entityId: decision._id,
            sourceNoteId: fallbackNote._id,
            sourceRoomId: fallbackNote.roomId,
            title: `Proposed decision from simulation: ${decision.title}`,
            summary: decision.description
        }).catch(() => {})
    ])

    return { simulation, decision, createdTaskIds }
}

module.exports = {
    runDecisionSimulation,
    listSimulations,
    convertSimulationToProposal
}
