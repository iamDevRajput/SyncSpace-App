require('dotenv').config()
const fs = require('fs')
const path = require('path')
const { extractFallbackIntelligence } = require('../ai/services/extractionService')
const { detectConflictsHeuristic } = require('../ai/services/conflictDetectionService')
const { tokenizeText, lexicalSimilarity, generateEmbedding, cosineSimilarity } = require('../ai/services/embeddingService')
const { isAiConfigured, callGemini, extractJson } = require('../ai/aiService')

const dataset = JSON.parse(fs.readFileSync(path.join(__dirname, 'eval_heldout_v1.json'), 'utf8'))

const metricsOf = ({ tp, fp, fn, tn }) => {
    const precision = tp + fp === 0 ? 1 : tp / (tp + fp)
    const recall = tp + fn === 0 ? 1 : tp / (tp + fn)
    const f1 = precision + recall === 0 ? 0 : (2 * precision * recall) / (precision + recall)
    const fpr = fp + tn === 0 ? 0 : fp / (fp + tn)
    return {
        precision: Number(precision.toFixed(3)),
        recall: Number(recall.toFixed(3)),
        f1: Number(f1.toFixed(3)),
        falsePositiveRate: Number(fpr.toFixed(3)),
        tp, fp, fn, tn
    }
}

const enabled = { tasks: true, decisions: true, conflicts: true, knowledge: true }

function evalFallback() {
    const t = { tp: 0, fp: 0, fn: 0, tn: 0 }
    const d = { tp: 0, fp: 0, fn: 0, tn: 0 }
    const b = { tp: 0, fp: 0, fn: 0, tn: 0 }
    const c = { tp: 0, fp: 0, fn: 0, tn: 0 }
    const r = { tp: 0, fp: 0, fn: 0, tn: 0 }
    let assigneeOk = 0
    let assigneeTotal = 0

    for (const item of dataset.taskCases) {
        const res = extractFallbackIntelligence({ content: item.text, enabledModules: enabled })
        const pred = res.tasks.length > 0
        if (item.expected && pred) t.tp++
        else if (!item.expected && pred) t.fp++
        else if (item.expected && !pred) t.fn++
        else t.tn++
        if (item.expected && item.expectedAssignee) {
            assigneeTotal++
            if (res.tasks.some((x) => (x.assignedNameMentioned || '').toLowerCase() === item.expectedAssignee.toLowerCase())) {
                assigneeOk++
            }
        }
    }

    for (const item of dataset.decisionCases) {
        const res = extractFallbackIntelligence({ content: item.text, enabledModules: enabled })
        const pred = res.decisions.length > 0
        if (item.expected && pred) d.tp++
        else if (!item.expected && pred) d.fp++
        else if (item.expected && !pred) d.fn++
        else d.tn++
    }

    for (const item of dataset.blockerCases) {
        const res = extractFallbackIntelligence({ content: item.text, enabledModules: enabled })
        const pred = res.insights.length > 0
        if (item.expected && pred) b.tp++
        else if (!item.expected && pred) b.fp++
        else if (item.expected && !pred) b.fn++
        else b.tn++
    }

    for (const item of dataset.conflictCases) {
        const pred = detectConflictsHeuristic(item.candidate, [item.historical]).length > 0
        if (item.shouldFlag && pred) c.tp++
        else if (!item.shouldFlag && pred) c.fp++
        else if (item.shouldFlag && !pred) c.fn++
        else c.tn++
    }

    const corpus = dataset.corpus.map((doc) => ({ ...doc, tokens: tokenizeText(`${doc.title} ${doc.text}`) }))
    for (const item of dataset.retrievalCases) {
        const qTok = tokenizeText(item.query)
        const top = corpus
            .map((doc) => ({ id: doc.id, score: lexicalSimilarity(qTok, doc.tokens, `${doc.title} ${doc.text}`) }))
            .filter((x) => x.score >= 0.25)
            .sort((a, b) => b.score - a.score)[0]
        if (item.shouldMatch) {
            if (top && top.id === item.expectedDocId) r.tp++
            else r.fn++
        } else {
            if (!top) r.tn++
            else r.fp++
        }
    }

    return {
        tasks: metricsOf(t),
        assigneeAccuracy: Number((assigneeOk / assigneeTotal).toFixed(3)),
        decisions: metricsOf(d),
        blockers: metricsOf(b),
        conflicts: metricsOf(c),
        retrieval: metricsOf(r)
    }
}

async function evalLiveGemini() {
    if (!isAiConfigured()) return { skipped: true, reason: 'GEMINI_API_KEY not configured' }

    const t = { tp: 0, fp: 0, fn: 0, tn: 0 }
    const d = { tp: 0, fp: 0, fn: 0, tn: 0 }
    const b = { tp: 0, fp: 0, fn: 0, tn: 0 }
    const r = { tp: 0, fp: 0, fn: 0, tn: 0 }

    const prompt = `Classify each item below as JSON.
Return {"tasks": [{"id":"...","isTask":bool,"assignee":"name or empty"}], "decisions":[{"id":"...","isDecision":bool}], "blockers":[{"id":"...","isBlocker":bool}]}

Tasks:
${dataset.taskCases.map((x) => `- ${x.id}: ${x.text}`).join('\n')}

Decisions:
${dataset.decisionCases.map((x) => `- ${x.id}: ${x.text}`).join('\n')}

Blockers:
${dataset.blockerCases.map((x) => `- ${x.id}: ${x.text}`).join('\n')}`

    const raw = await callGemini(prompt, { jsonMode: true })
    const parsed = extractJson(raw)

    let assigneeOk = 0
    let assigneeTotal = 0
    for (const item of dataset.taskCases) {
        const predObj = (parsed.tasks || []).find((x) => x.id === item.id)
        const pred = Boolean(predObj?.isTask)
        if (item.expected && pred) t.tp++
        else if (!item.expected && pred) t.fp++
        else if (item.expected && !pred) t.fn++
        else t.tn++
        if (item.expected && item.expectedAssignee) {
            assigneeTotal++
            if ((predObj?.assignee || '').toLowerCase().includes(item.expectedAssignee.toLowerCase())) {
                assigneeOk++
            }
        }
    }

    for (const item of dataset.decisionCases) {
        const pred = Boolean((parsed.decisions || []).find((x) => x.id === item.id)?.isDecision)
        if (item.expected && pred) d.tp++
        else if (!item.expected && pred) d.fp++
        else if (item.expected && !pred) d.fn++
        else d.tn++
    }

    for (const item of dataset.blockerCases) {
        const pred = Boolean((parsed.blockers || []).find((x) => x.id === item.id)?.isBlocker)
        if (item.expected && pred) b.tp++
        else if (!item.expected && pred) b.fp++
        else if (item.expected && !pred) b.fn++
        else b.tn++
    }

    // Live Gemini Embedding 2 retrieval check
    const docVecs = []
    for (const doc of dataset.corpus) {
        const emb = await generateEmbedding(`${doc.title}\n${doc.text}`)
        docVecs.push({ ...doc, vec: emb.embedding, model: emb.model, dimensions: emb.dimensions })
    }
    for (const item of dataset.retrievalCases) {
        const qEmb = await generateEmbedding(item.query)
        const top = docVecs
            .map((doc) => ({ id: doc.id, score: cosineSimilarity(qEmb.embedding, doc.vec) }))
            .sort((a, b) => b.score - a.score)[0]
        const matched = top && top.score >= 0.58
        if (item.shouldMatch) {
            if (matched && top.id === item.expectedDocId) r.tp++
            else r.fn++
        } else {
            if (!matched) r.tn++
            else r.fp++
        }
    }

    return {
        model: process.env.GEMINI_MODEL || 'gemini-3.5-flash-lite',
        embeddingModel: docVecs[0]?.model || '',
        embeddingDimensions: docVecs[0]?.dimensions || 0,
        tasks: metricsOf(t),
        assigneeAccuracy: Number((assigneeOk / assigneeTotal).toFixed(3)),
        decisions: metricsOf(d),
        blockers: metricsOf(b),
        retrieval: metricsOf(r)
    }
}

async function main() {
    const fallback = evalFallback()
    const liveGemini = await evalLiveGemini()

    const report = {
        generatedAt: new Date().toISOString(),
        datasetVersion: dataset.version,
        sampleSizes: {
            tasks: dataset.taskCases.length,
            decisions: dataset.decisionCases.length,
            blockers: dataset.blockerCases.length,
            conflicts: dataset.conflictCases.length,
            retrieval: dataset.retrievalCases.length
        },
        fallbackEvaluation: fallback,
        liveGeminiEvaluation: liveGemini
    }

    const outPath = path.join(__dirname, 'eval_heldout_report.json')
    fs.writeFileSync(outPath, JSON.stringify(report, null, 2))
    console.log(JSON.stringify(report, null, 2))
}

main().catch((err) => {
    console.error(err)
    process.exit(1)
})
