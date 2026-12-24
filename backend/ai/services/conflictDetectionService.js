const Decision = require('../../models/Decision')
const { isAiConfigured, callGemini, extractJson } = require('../aiService')
const { buildConflictCheckPrompt } = require('../prompts/extractionPrompts')
const { tokenizeText } = require('./embeddingService')
const { clampConfidence, createFingerprint } = require('../validators/aiValidators')

const MUTUALLY_EXCLUSIVE_GROUPS = [
    ['mongodb', 'postgresql', 'postgres', 'mysql', 'sqlite', 'dynamodb', 'firebase'],
    ['jwt', 'session', 'oauth', 'cookies'],
    ['react', 'vue', 'angular', 'svelte'],
    ['rest', 'graphql', 'grpc'],
    ['vercel', 'netlify', 'aws', 'render', 'railway', 'heroku'],
    ['monolith', 'microservices']
]

const NEGATION_RE = /\b(instead of|migrate|switch|replace|drop|move away|abandon|contradict|reconsider|change from|no longer)\b/i

const detectConflictsHeuristic = (newDecision, historicalDecisions) => {
    const newText = `${newDecision.title} ${newDecision.description} ${newDecision.supportingEvidence}`.toLowerCase()
    const newTokens = new Set(tokenizeText(newText))
    const conflicts = []

    for (const hist of historicalDecisions) {
        const histText = `${hist.title} ${hist.description} ${hist.reasoning} ${hist.supportingEvidence}`.toLowerCase()
        const histTokens = tokenizeText(histText)
        const sharedTopicTokens = histTokens.filter((t) => newTokens.has(t))

        let groupConflict = null
        for (const group of MUTUALLY_EXCLUSIVE_GROUPS) {
            const inNew = group.filter((term) => newText.includes(term))
            const inHist = group.filter((term) => histText.includes(term))
            if (inNew.length > 0 && inHist.length > 0) {
                const different =
                    inNew.some((term) => !inHist.includes(term)) ||
                    inHist.some((term) => !inNew.includes(term))
                if (different) {
                    groupConflict = { inHist, inNew }
                    break
                }
            }
        }

        const hasTension = Boolean(groupConflict) || (sharedTopicTokens.length >= 2 && NEGATION_RE.test(newText))
        if (hasTension) {
            const reason = groupConflict
                ? `Previous decision referenced "${groupConflict.inHist.join(', ')}" while the new statement introduces "${groupConflict.inNew.join(', ')}". Review whether this supersedes or conflicts with the prior decision.`
                : `New statement overlaps on [${sharedTopicTokens.slice(0, 4).join(', ')}] and uses change/replacement wording compared to an existing decision.`

            conflicts.push({
                historicalDecision: hist,
                severity: groupConflict ? 'high' : 'medium',
                title: `Potential conflict with "${hist.title}"`,
                description: reason,
                supportingEvidence: newDecision.supportingEvidence || newDecision.description,
                aiConfidence: groupConflict ? 0.72 : 0.52
            })
        }
    }

    return conflicts.slice(0, 3)
}

const detectConflictsForDecision = async ({ workspaceId, sourceNote, newDecision }) => {
    if (!workspaceId || !newDecision) return []

    const historicalDecisions = await Decision.find({
        workspace: workspaceId,
        sourceNote: { $ne: sourceNote._id },
        status: { $in: ['confirmed', 'proposed', 'under_review'] },
        approvalStatus: { $ne: 'rejected' }
    })
        .sort({ decisionDate: -1 })
        .limit(20)
        .select('title description reasoning supportingEvidence status sourceRoomId sourceNote')

    if (historicalDecisions.length === 0) return []

    if (!isAiConfigured()) {
        return detectConflictsHeuristic(newDecision, historicalDecisions).map((c) => ({
            ...c,
            sourceType: 'fallback_extracted',
            fingerprint: createFingerprint('conflict', c.title, c.supportingEvidence)
        }))
    }

    try {
        const prompt = buildConflictCheckPrompt({ newDecision, historicalDecisions })
        const raw = await callGemini(prompt, {
            jsonMode: true,
            meta: { operation: 'conflict_check', workspaceId }
        })
        const parsed = extractJson(raw)
        if (!Array.isArray(parsed.conflicts)) return []

        return parsed.conflicts
            .map((c) => {
                const idx = Number(c.historicalIndex) - 1
                const hist = historicalDecisions[idx]
                if (!hist) return null
                const title = String(c.title || `Potential conflict with "${hist.title}"`).slice(0, 200)
                return {
                    historicalDecision: hist,
                    severity: ['low', 'medium', 'high'].includes(c.severity) ? c.severity : 'medium',
                    title,
                    description: String(c.explanation || '').slice(0, 2000),
                    supportingEvidence: newDecision.supportingEvidence || newDecision.description,
                    aiConfidence: clampConfidence(c.confidence, 0.65),
                    sourceType: 'ai_extracted',
                    fingerprint: createFingerprint('conflict', title, newDecision.supportingEvidence || '')
                }
            })
            .filter(Boolean)
    } catch {
        return detectConflictsHeuristic(newDecision, historicalDecisions).map((c) => ({
            ...c,
            sourceType: 'fallback_extracted',
            fingerprint: createFingerprint('conflict', c.title, c.supportingEvidence)
        }))
    }
}

module.exports = {
    detectConflictsHeuristic,
    detectConflictsForDecision
}
