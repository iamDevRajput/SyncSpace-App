const fs = require('fs')
const path = require('path')
const { extractFallbackIntelligence } = require('../ai/services/extractionService')
const { detectConflictsHeuristic } = require('../ai/services/conflictDetectionService')
const { tokenizeText, lexicalSimilarity } = require('../ai/services/embeddingService')

const datasetPath = path.join(__dirname, 'eval_dataset_v2.json')
const dataset = JSON.parse(fs.readFileSync(datasetPath, 'utf8'))

const computeBinaryMetrics = ({ tp, fp, fn, tn }) => {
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

const enabledModules = { tasks: true, decisions: true, conflicts: true, knowledge: true }

// 1. Task Extraction
const taskStats = { tp: 0, fp: 0, fn: 0, tn: 0 }
const taskByDomain = {}
const taskFailures = []
let assigneeMatches = 0
let assigneeTotal = 0

for (const c of dataset.taskCases) {
    taskByDomain[c.domain] = taskByDomain[c.domain] || { tp: 0, fp: 0, fn: 0, tn: 0 }
    const res = extractFallbackIntelligence({ content: c.text, enabledModules })
    const predicted = res.tasks.length > 0

    if (c.expected && predicted) { taskStats.tp++; taskByDomain[c.domain].tp++ }
    else if (!c.expected && predicted) { taskStats.fp++; taskByDomain[c.domain].fp++; taskFailures.push({ id: c.id, type: 'FP', text: c.text }) }
    else if (c.expected && !predicted) { taskStats.fn++; taskByDomain[c.domain].fn++; taskFailures.push({ id: c.id, type: 'FN', text: c.text }) }
    else { taskStats.tn++; taskByDomain[c.domain].tn++ }

    if (c.expected && c.expectedAssignee) {
        assigneeTotal++
        if (res.tasks.some((t) => (t.assignedNameMentioned || '').toLowerCase() === c.expectedAssignee.toLowerCase())) {
            assigneeMatches++
        }
    }
}

// 2. Decision Extraction
const decisionStats = { tp: 0, fp: 0, fn: 0, tn: 0 }
const decisionByDomain = {}
const decisionFailures = []

for (const c of dataset.decisionCases) {
    decisionByDomain[c.domain] = decisionByDomain[c.domain] || { tp: 0, fp: 0, fn: 0, tn: 0 }
    const res = extractFallbackIntelligence({ content: c.text, enabledModules })
    const predicted = res.decisions.length > 0

    if (c.expected && predicted) { decisionStats.tp++; decisionByDomain[c.domain].tp++ }
    else if (!c.expected && predicted) { decisionStats.fp++; decisionByDomain[c.domain].fp++; decisionFailures.push({ id: c.id, type: 'FP', text: c.text }) }
    else if (c.expected && !predicted) { decisionStats.fn++; decisionByDomain[c.domain].fn++; decisionFailures.push({ id: c.id, type: 'FN', text: c.text }) }
    else { decisionStats.tn++; decisionByDomain[c.domain].tn++ }
}

// 3. Blocker / Risk Extraction
const blockerStats = { tp: 0, fp: 0, fn: 0, tn: 0 }
const blockerByDomain = {}
const blockerFailures = []

for (const c of dataset.blockerCases) {
    blockerByDomain[c.domain] = blockerByDomain[c.domain] || { tp: 0, fp: 0, fn: 0, tn: 0 }
    const res = extractFallbackIntelligence({ content: c.text, enabledModules })
    const predicted = res.insights.length > 0

    if (c.expected && predicted) { blockerStats.tp++; blockerByDomain[c.domain].tp++ }
    else if (!c.expected && predicted) { blockerStats.fp++; blockerByDomain[c.domain].fp++; blockerFailures.push({ id: c.id, type: 'FP', text: c.text }) }
    else if (c.expected && !predicted) { blockerStats.fn++; blockerByDomain[c.domain].fn++; blockerFailures.push({ id: c.id, type: 'FN', text: c.text }) }
    else { blockerStats.tn++; blockerByDomain[c.domain].tn++ }
}

// 4. Conflict Detection
const conflictStats = { tp: 0, fp: 0, fn: 0, tn: 0 }
const conflictFailures = []

for (const c of dataset.conflictCases) {
    const hits = detectConflictsHeuristic(c.candidate, [c.historical])
    const predicted = hits.length > 0
    if (c.shouldFlag && predicted) conflictStats.tp++
    else if (!c.shouldFlag && predicted) { conflictStats.fp++; conflictFailures.push({ id: c.id, type: 'FP' }) }
    else if (c.shouldFlag && !predicted) { conflictStats.fn++; conflictFailures.push({ id: c.id, type: 'FN' }) }
    else conflictStats.tn++
}

// 5. Retrieval Relevance & Citation Correctness (lexical fallback over corpus)
const corpus = dataset.retrievalCorpus.map((doc) => ({
    ...doc,
    tokens: tokenizeText(`${doc.title} ${doc.text}`)
}))

const retrievalStats = { tp: 0, fp: 0, fn: 0, tn: 0 }
let top1Correct = 0
let positiveQueries = 0
const retrievalFailures = []

for (const c of dataset.retrievalCases) {
    const qTokens = tokenizeText(c.query)
    const scored = corpus
        .map((doc) => ({
            id: doc.id,
            score: lexicalSimilarity(qTokens, doc.tokens, `${doc.title} ${doc.text}`)
        }))
        .filter((d) => d.score >= 0.25)
        .sort((a, b) => b.score - a.score)

    const top = scored[0] || null
    const predictedMatch = Boolean(top)

    if (c.shouldMatch) {
        positiveQueries++
        if (predictedMatch && top.id === c.expectedDocId) {
            retrievalStats.tp++
            top1Correct++
        } else {
            retrievalStats.fn++
            retrievalFailures.push({ id: c.id, expected: c.expectedDocId, got: top ? top.id : null })
        }
    } else {
        if (!predictedMatch) {
            retrievalStats.tn++
        } else {
            retrievalStats.fp++
            retrievalFailures.push({ id: c.id, expected: null, got: top.id })
        }
    }
}

const totalCases =
    dataset.taskCases.length +
    dataset.decisionCases.length +
    dataset.blockerCases.length +
    dataset.conflictCases.length +
    dataset.retrievalCases.length

const report = {
    generatedAt: new Date().toISOString(),
    mode: process.env.GEMINI_API_KEY?.trim() ? 'gemini-note-fallback-eval' : 'deterministic-fallback',
    datasetVersion: dataset.version,
    totalCases,
    metrics: {
        tasks: computeBinaryMetrics(taskStats),
        explicitAssigneeAccuracy: assigneeTotal ? Number((assigneeMatches / assigneeTotal).toFixed(3)) : 1,
        decisions: computeBinaryMetrics(decisionStats),
        blockers: computeBinaryMetrics(blockerStats),
        conflicts: computeBinaryMetrics(conflictStats),
        retrieval: {
            ...computeBinaryMetrics(retrievalStats),
            top1CitationAccuracy: positiveQueries ? Number((top1Correct / positiveQueries).toFixed(3)) : 1
        }
    },
    byDomain: {
        tasks: Object.fromEntries(Object.entries(taskByDomain).map(([d, s]) => [d, computeBinaryMetrics(s)])),
        decisions: Object.fromEntries(Object.entries(decisionByDomain).map(([d, s]) => [d, computeBinaryMetrics(s)])),
        blockers: Object.fromEntries(Object.entries(blockerByDomain).map(([d, s]) => [d, computeBinaryMetrics(s)]))
    },
    failures: {
        tasks: taskFailures,
        decisions: decisionFailures,
        blockers: blockerFailures,
        conflicts: conflictFailures,
        retrieval: retrievalFailures
    }
}

const reportPath = path.join(__dirname, 'eval_report.json')
fs.writeFileSync(reportPath, JSON.stringify(report, null, 2))

console.log(`=== SyncSpace ML Evaluation (v${dataset.version}, ${totalCases} cases, mode=${report.mode}) ===`)
console.log('Tasks     :', report.metrics.tasks)
console.log('Assignees :', report.metrics.explicitAssigneeAccuracy)
console.log('Decisions :', report.metrics.decisions)
console.log('Blockers  :', report.metrics.blockers)
console.log('Conflicts :', report.metrics.conflicts)
console.log('Retrieval :', report.metrics.retrieval)
console.log('Failures  :', {
    tasks: taskFailures.length,
    decisions: decisionFailures.length,
    blockers: blockerFailures.length,
    conflicts: conflictFailures.length,
    retrieval: retrievalFailures.length
})
console.log(`Saved report to ${reportPath}`)
