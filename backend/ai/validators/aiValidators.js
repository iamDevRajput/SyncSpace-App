const crypto = require('crypto')

const clampConfidence = (val, fallback = 0.6) => {
    const num = Number(val)
    if (!Number.isFinite(num)) return fallback
    return Math.round(Math.min(1, Math.max(0, num)) * 100) / 100
}

const cleanStr = (val, maxLen = 500) =>
    typeof val === 'string' ? val.trim().slice(0, maxLen) : ''

const cleanStrArray = (val, maxItems = 10, maxLen = 200) =>
    Array.isArray(val)
        ? [...new Set(val.map((item) => cleanStr(String(item), maxLen)).filter(Boolean))].slice(0, maxItems)
        : []

const createFingerprint = (prefix, title, evidence = '') =>
    crypto
        .createHash('sha256')
        .update(`${prefix}:${title.toLowerCase().trim()}:${evidence.toLowerCase().trim().slice(0, 120)}`)
        .digest('hex')
        .slice(0, 24)

const parseExplicitDate = (dueDateText) => {
    if (!dueDateText || typeof dueDateText !== 'string') return null
    const isoMatch = dueDateText.match(/\b(\d{4}-\d{2}-\d{2})\b/)
    if (isoMatch) {
        const d = new Date(`${isoMatch[1]}T23:59:59.000Z`)
        if (!Number.isNaN(d.getTime())) return d
    }
    const parsed = new Date(dueDateText)
    if (!Number.isNaN(parsed.getTime()) && parsed.getFullYear() >= 2024 && parsed.getFullYear() <= 2035) {
        return parsed
    }
    return null
}

const validateTask = (raw) => {
    if (!raw || typeof raw !== 'object') return null
    const title = cleanStr(raw.title, 200)
    if (title.length < 3) return null

    const priority = ['low', 'medium', 'high', 'unspecified'].includes(raw.priority)
        ? raw.priority
        : 'unspecified'
    const dueDateText = cleanStr(raw.dueDateText, 100)
    const supportingText = cleanStr(raw.supportingText, 1000)

    return {
        title,
        description: cleanStr(raw.description, 1000),
        supportingText,
        assignedNameMentioned: cleanStr(raw.assignedNameMentioned, 100),
        dueDateText,
        dueDate: parseExplicitDate(dueDateText),
        priority,
        dependencies: cleanStrArray(raw.dependencies, 6, 150),
        aiConfidence: clampConfidence(raw.confidence, 0.55),
        fingerprint: createFingerprint('task', title, supportingText)
    }
}

const validateDecision = (raw) => {
    if (!raw || typeof raw !== 'object') return null
    const title = cleanStr(raw.title, 200)
    if (title.length < 3) return null

    const allowedStatuses = ['proposed', 'confirmed', 'rejected', 'under_review']
    const status = allowedStatuses.includes(raw.status) ? raw.status : 'proposed'
    const supportingEvidence = cleanStr(raw.supportingEvidence, 1000)

    return {
        title,
        description: cleanStr(raw.description, 2000),
        reasoning: cleanStr(raw.reasoning, 1500),
        alternativesConsidered: cleanStrArray(raw.alternativesConsidered, 8, 200),
        rejectedAlternatives: cleanStrArray(raw.rejectedAlternatives, 8, 200),
        supportingEvidence,
        peopleInvolved: cleanStrArray(raw.peopleInvolved, 10, 100),
        // Never auto-confirm decisions solely from extraction; require review when uncertain
        status: status === 'confirmed' && supportingEvidence.length < 8 ? 'proposed' : status,
        aiConfidence: clampConfidence(raw.confidence, 0.55),
        fingerprint: createFingerprint('decision', title, supportingEvidence)
    }
}

const validateInsight = (raw) => {
    if (!raw || typeof raw !== 'object') return null
    const title = cleanStr(raw.title, 200)
    if (title.length < 3) return null

    const type = ['blocker', 'risk', 'conflict', 'dependency', 'duplicate'].includes(raw.type)
        ? raw.type
        : 'risk'
    const severity = ['low', 'medium', 'high'].includes(raw.severity) ? raw.severity : 'medium'
    const supportingEvidence = cleanStr(raw.supportingEvidence, 1000)

    return {
        type,
        severity,
        title,
        description: cleanStr(raw.description, 2000),
        supportingEvidence,
        aiConfidence: clampConfidence(raw.confidence, 0.55),
        fingerprint: createFingerprint(`insight:${type}`, title, supportingEvidence)
    }
}

module.exports = {
    clampConfidence,
    cleanStr,
    cleanStrArray,
    createFingerprint,
    parseExplicitDate,
    validateTask,
    validateDecision,
    validateInsight
}
