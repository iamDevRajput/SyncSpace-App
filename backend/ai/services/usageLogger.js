const AIUsage = require('../../models/AIUsage')

const recordAiUsage = async ({
    workspace = null,
    user = null,
    operation,
    requestedModel = '',
    returnedModel = '',
    mode = 'fallback',
    usage = null,
    durationMs = 0,
    status = 'ok'
}) => {
    try {
        await AIUsage.create({
            workspace,
            user,
            operation,
            requestedModel,
            returnedModel,
            mode,
            promptTokens: Number(usage?.promptTokenCount) || 0,
            candidateTokens: Number(usage?.candidatesTokenCount) || 0,
            totalTokens: Number(usage?.totalTokenCount) || 0,
            durationMs: Math.round(durationMs),
            status
        })
    } catch {
        // Usage telemetry must never break user-facing requests
    }
}

module.exports = { recordAiUsage }
