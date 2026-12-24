const AIConversation = require('../../models/AIConversation')
const ActionItem = require('../../models/ActionItem')
const Decision = require('../../models/Decision')
const WorkspaceInsight = require('../../models/WorkspaceInsight')
const { isAiConfigured, callGemini } = require('../aiService')
const { buildWorkspaceRagPrompt } = require('../prompts/extractionPrompts')
const { searchWorkspaceKnowledge } = require('./retrievalService')

const buildStructuredAnswer = async (workspaceId, question) => {
    const q = question.toLowerCase()
    const now = new Date()

    if (/\b(overdue|missed deadline|late task)\b/.test(q)) {
        const items = await ActionItem.find({
            workspace: workspaceId,
            approvalStatus: { $ne: 'rejected' },
            status: { $ne: 'completed' },
            dueDate: { $ne: null, $lt: now }
        }).select('title dueDateText dueDate sourceRoomId assignedNameMentioned').limit(10)

        return items.map((t) => ({
            type: 'task',
            id: t._id.toString(),
            roomId: t.sourceRoomId,
            title: `[Overdue] ${t.title}`,
            snippet: `${t.assignedNameMentioned ? `Mentioned: ${t.assignedNameMentioned}. ` : ''}Due: ${t.dueDateText || t.dueDate?.toISOString().slice(0, 10)}.`,
            score: 1
        }))
    }

    if (/\bunassigned\b/.test(q)) {
        const items = await ActionItem.find({
            workspace: workspaceId,
            approvalStatus: { $ne: 'rejected' },
            status: { $ne: 'completed' },
            assignedTo: null,
            assignedNameMentioned: ''
        }).select('title supportingText sourceRoomId status').limit(10)

        return items.map((t) => ({
            type: 'task',
            id: t._id.toString(),
            roomId: t.sourceRoomId,
            title: `[Unassigned] ${t.title}`,
            snippet: t.supportingText || `Status: ${t.status}`,
            score: 1
        }))
    }

    if (/\b(blockers?|blocked|conflicts?|contradict\w*|risks?)\b/.test(q)) {
        const items = await WorkspaceInsight.find({
            workspace: workspaceId,
            type: { $in: ['blocker', 'conflict', 'risk'] },
            status: { $in: ['open', 'acknowledged'] }
        }).select('type severity title description supportingEvidence sourceRoomId').limit(10)

        return items.map((ins) => ({
            type: 'insight',
            id: ins._id.toString(),
            roomId: ins.sourceRoomId,
            title: `[${ins.type} · ${ins.severity}] ${ins.title}`,
            snippet: ins.description || ins.supportingEvidence,
            score: 1
        }))
    }

    if (/\bpending decision|awaiting review|decision.*pending\b/.test(q)) {
        const items = await Decision.find({
            workspace: workspaceId,
            $or: [{ status: { $in: ['proposed', 'under_review'] } }, { approvalStatus: 'pending_review' }]
        }).select('title status reasoning supportingEvidence sourceRoomId').limit(10)

        return items.map((d) => ({
            type: 'decision',
            id: d._id.toString(),
            roomId: d.sourceRoomId,
            title: `[${d.status}] ${d.title}`,
            snippet: d.reasoning || d.supportingEvidence,
            score: 1
        }))
    }

    return null
}

const askWorkspaceAssistant = async ({ workspace, userId, question, history = [] }) => {
    const structuredEvidence = await buildStructuredAnswer(workspace._id, question)
    const semanticEvidence = await searchWorkspaceKnowledge({
        workspaceId: workspace._id,
        query: question,
        limit: 8
    })

    const evidenceItems = (structuredEvidence && structuredEvidence.length > 0)
        ? structuredEvidence
        : semanticEvidence

    const citations = evidenceItems.map((item) => ({
        type: item.type,
        id: item.id,
        roomId: item.roomId,
        title: item.title,
        snippet: item.snippet
    }))

    let answer = ''
    let mode = isAiConfigured() ? 'gemini' : 'fallback'

    if (evidenceItems.length === 0) {
        answer = `I could not find supporting evidence in "${workspace.name}" to answer that question. Try running Workspace Analysis on your notes or rephrasing your query.`
    } else if (isAiConfigured()) {
        try {
            const prompt = buildWorkspaceRagPrompt({
                workspace,
                question,
                evidenceItems,
                history: history.slice(-6)
            })
            answer = await callGemini(prompt, {
                meta: { operation: 'rag_ask', workspaceId: workspace._id, userId }
            })
        } catch (err) {
            console.warn('Workspace RAG Gemini fallback:', err.message)
            mode = 'fallback'
        }
    }

    if (!answer) {
        const summaryLines = evidenceItems
            .slice(0, 6)
            .map((item, i) => `[S${i + 1}] **${item.title}** (Room \`${item.roomId}\`): ${item.snippet.slice(0, 180)}`)
        answer = `${mode === 'fallback' && !isAiConfigured() ? 'Showing evidence-backed local retrieval results (add GEMINI_API_KEY for synthesized answers):\n\n' : ''}${summaryLines.join('\n\n')}`
    }

    // Persist conversation history per user + workspace
    let convo = await AIConversation.findOne({
        workspace: workspace._id,
        user: userId,
        scope: 'workspace'
    })
    if (!convo) {
        convo = new AIConversation({
            workspace: workspace._id,
            user: userId,
            scope: 'workspace',
            messages: []
        })
    }
    convo.messages.push({ role: 'user', content: question, citations: [] })
    convo.messages.push({ role: 'assistant', content: answer, citations })
    if (convo.messages.length > 40) {
        convo.messages = convo.messages.slice(-40)
    }
    await convo.save()

    return {
        available: isAiConfigured(),
        fallback: mode === 'fallback',
        mode,
        answer,
        citations
    }
}

module.exports = {
    askWorkspaceAssistant
}
