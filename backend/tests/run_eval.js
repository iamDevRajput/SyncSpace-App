const fs = require('fs')
const path = require('path')
const { extractFallbackIntelligence } = require('../ai/services/extractionService')
const { detectConflictsHeuristic } = require('../ai/services/conflictDetectionService')

const dataset = JSON.parse(
    fs.readFileSync(path.join(__dirname, 'eval_dataset.json'), 'utf8')
)

const prf = (tp, fp, fn) => {
    const precision = tp + fp === 0 ? 1 : tp / (tp + fp)
    const recall = tp + fn === 0 ? 1 : tp / (tp + fn)
    const f1 = precision + recall === 0 ? 0 : (2 * precision * recall) / (precision + recall)
    return {
        precision: Number(precision.toFixed(2)),
        recall: Number(recall.toFixed(2)),
        f1: Number(f1.toFixed(2)),
        tp,
        fp,
        fn
    }
}

const scoreBucket = (bucket, expectedCount, actualCount) => {
    const tp = Math.min(expectedCount, actualCount)
    const fp = Math.max(0, actualCount - expectedCount)
    const fn = Math.max(0, expectedCount - actualCount)
    bucket.tp += tp
    bucket.fp += fp
    bucket.fn += fn
}

const counts = {
    tasks: { tp: 0, fp: 0, fn: 0 },
    decisions: { tp: 0, fp: 0, fn: 0 },
    blockers: { tp: 0, fp: 0, fn: 0 }
}

const enabledModules = { tasks: true, decisions: true, conflicts: true, knowledge: true }

for (const sample of dataset.extractionCases) {
    const res = extractFallbackIntelligence({ content: sample.content, enabledModules })
    scoreBucket(counts.tasks, sample.expected.tasks, res.tasks.length)
    scoreBucket(counts.decisions, sample.expected.decisions, res.decisions.length)
    scoreBucket(counts.blockers, sample.expected.blockers, res.insights.length)

    const anyFp =
        res.tasks.length > sample.expected.tasks ||
        res.decisions.length > sample.expected.decisions ||
        res.insights.length > sample.expected.blockers
    const anyFn =
        res.tasks.length < sample.expected.tasks ||
        res.decisions.length < sample.expected.decisions ||
        res.insights.length < sample.expected.blockers

    if (anyFp || anyFn) {
        console.log(
            `[Delta] ${sample.id}: expected=${JSON.stringify(sample.expected)} actual=${JSON.stringify({
                tasks: res.tasks.length,
                decisions: res.decisions.length,
                blockers: res.insights.length
            })}`
        )
    }
}

const conflictStats = { tp: 0, fp: 0, fn: 0, tn: 0 }
for (const c of dataset.conflictCases) {
    const flagged = detectConflictsHeuristic(c.candidate, [c.historical]).length > 0
    if (c.shouldFlag && flagged) conflictStats.tp += 1
    else if (!c.shouldFlag && flagged) conflictStats.fp += 1
    else if (c.shouldFlag && !flagged) conflictStats.fn += 1
    else conflictStats.tn += 1
}

console.log('\n=== SyncSpace Fallback Extraction Evaluation ===')
console.log('Tasks     :', prf(counts.tasks.tp, counts.tasks.fp, counts.tasks.fn))
console.log('Decisions :', prf(counts.decisions.tp, counts.decisions.fp, counts.decisions.fn))
console.log('Blockers  :', prf(counts.blockers.tp, counts.blockers.fp, counts.blockers.fn))
console.log('Conflicts :', { ...prf(conflictStats.tp, conflictStats.fp, conflictStats.fn), tn: conflictStats.tn })
