const { getDomainProfile } = require('../../utils/domainConfig')

const buildDomainContext = (workspace) => {
    const primary = getDomainProfile(workspace?.primaryDomain)
    const extras = (workspace?.additionalDomains || [])
        .map((id) => getDomainProfile(id))
        .filter((p) => p && p.id !== primary.id)

    const terminology = [
        ...primary.terminology,
        ...extras.flatMap((p) => p.terminology),
        ...(workspace?.aiConfig?.customTerminology || [])
    ]

    const focusAreas = [
        ...primary.focusAreas,
        ...extras.flatMap((p) => p.focusAreas)
    ]

    const strictnessMap = {
        strict: 'Only extract items with explicit, unmistakable evidence in the text. Omit ambiguous statements.',
        balanced: 'Extract clearly stated items with direct supporting quotes. Mark uncertain proposals as proposed/pending_review.',
        exploratory: 'Surface potential commitments, open questions, and emerging risks too, clearly distinguishing inferred items with lower confidence.'
    }
    const strictness = strictnessMap[workspace?.aiConfig?.extractionStrictness] || strictnessMap.balanced

    return `Workspace Domain: ${primary.label}${extras.length ? ` (+ ${extras.map((e) => e.label).join(', ')})` : ''}
Domain Terminology: ${[...new Set(terminology)].join(', ')}
Focus Areas:
${focusAreas.map((f) => `- ${f}`).join('\n')}
Extraction Policy: ${strictness}`
}

module.exports = { buildDomainContext }
