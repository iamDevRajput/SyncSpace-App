const {
    buildSummarizePrompt,
    buildWriteAssistPrompt,
    buildTitlePrompt,
    buildChatPrompt
} = require('./promptTemplates')
const { recordAiUsage } = require('./services/usageLogger')

const DEFAULT_MODEL = 'gemini-3.5-flash-lite'
const GEMINI_TIMEOUT_MS = 25000
const GEMINI_MAX_RETRIES = 2
const RETRYABLE_STATUSES = new Set([429, 500, 502, 503, 504])

const isAiConfigured = () => Boolean(process.env.GEMINI_API_KEY?.trim())
const getActiveGenerationModel = () => process.env.GEMINI_MODEL?.trim() || DEFAULT_MODEL

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms))

const extractJson = (rawText) => {
    if (typeof rawText !== 'string' || !rawText.trim()) {
        throw new Error('Empty JSON response')
    }
    const cleaned = rawText
        .trim()
        .replace(/^```(?:json)?\s*/i, '')
        .replace(/\s*```$/i, '')
        .trim()
    return JSON.parse(cleaned)
}

const callGemini = async (
    prompt,
    { jsonMode = false, maxRetries = GEMINI_MAX_RETRIES, meta = null } = {}
) => {
    const apiKey = process.env.GEMINI_API_KEY?.trim()
    if (!apiKey) {
        const err = new Error('GEMINI_API_KEY is not configured')
        err.code = 'AI_NOT_CONFIGURED'
        throw err
    }

    const model = getActiveGenerationModel()
    const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(apiKey)}`
    const startedAt = Date.now()

    let lastError = null
    for (let attempt = 0; attempt <= maxRetries; attempt++) {
        const controller = new AbortController()
        const timeout = setTimeout(() => controller.abort(), GEMINI_TIMEOUT_MS)

        try {
            const response = await fetch(endpoint, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                signal: controller.signal,
                body: JSON.stringify({
                    contents: [{ role: 'user', parts: [{ text: prompt }] }],
                    generationConfig: {
                        temperature: 0.3,
                        ...(jsonMode ? { responseMimeType: 'application/json' } : {})
                    }
                })
            })

            const payload = await response.json().catch(() => ({}))
            if (!response.ok) {
                const errMsg = payload?.error?.message || `Gemini API returned ${response.status}`
                const err = new Error(errMsg)
                err.status = response.status
                err.code =
                    response.status === 429
                        ? 'AI_RATE_LIMITED'
                        : response.status === 401 || response.status === 403
                            ? 'AI_AUTH_ERROR'
                            : 'AI_HTTP_ERROR'

                if (RETRYABLE_STATUSES.has(response.status) && attempt < maxRetries) {
                    lastError = err
                    await sleep(400 * Math.pow(2, attempt))
                    continue
                }
                if (meta?.operation) {
                    recordAiUsage({
                        workspace: meta.workspaceId || null,
                        user: meta.userId || null,
                        operation: meta.operation,
                        requestedModel: model,
                        mode: 'gemini',
                        durationMs: Date.now() - startedAt,
                        status: 'error'
                    })
                }
                throw err
            }

            const text = payload?.candidates?.[0]?.content?.parts
                ?.map((part) => (typeof part.text === 'string' ? part.text : ''))
                .join('')
                .trim()

            if (!text) {
                const err = new Error('Empty response from Gemini API')
                err.code = 'AI_BAD_RESPONSE'
                throw err
            }

            if (meta?.operation) {
                recordAiUsage({
                    workspace: meta.workspaceId || null,
                    user: meta.userId || null,
                    operation: meta.operation,
                    requestedModel: model,
                    returnedModel: payload.modelVersion || model,
                    mode: 'gemini',
                    usage: payload.usageMetadata || null,
                    durationMs: Date.now() - startedAt,
                    status: 'ok'
                })
            }

            return text
        } catch (err) {
            if (err.name === 'AbortError') {
                const timeoutErr = new Error('Gemini API request timed out')
                timeoutErr.code = 'AI_TIMEOUT'
                lastError = timeoutErr
                if (attempt < maxRetries) {
                    await sleep(400 * Math.pow(2, attempt))
                    continue
                }
                throw timeoutErr
            }
            if (err.code === 'AI_AUTH_ERROR' || err.code === 'AI_BAD_RESPONSE' || err.status === 400) {
                throw err
            }
            lastError = err
            if (attempt < maxRetries && !err.code) {
                await sleep(400 * Math.pow(2, attempt))
                continue
            }
            throw err
        } finally {
            clearTimeout(timeout)
        }
    }

    throw lastError || new Error('Gemini API request failed')
}

// ── Graceful Local Fallbacks (when GEMINI_API_KEY is absent/unavailable) ──

const splitLines = (text) =>
    text
        .split(/\r?\n/)
        .map((line) => line.trim())
        .filter(Boolean)

const fallbackSummarize = (title, content, reason) => {
    const lines = splitLines(content)
    const sentences = content
        .replace(/\r?\n+/g, ' ')
        .split(/(?<=[.!?])\s+/)
        .map((s) => s.trim())
        .filter(Boolean)

    const summary = sentences.slice(0, 2).join(' ') ||
        lines.slice(0, 2).join(' ') ||
        `Note "${title || 'Untitled'}" currently has minimal content.`

    const takeaways = (lines.length > 0 ? lines : sentences)
        .map((line) => line.replace(/^[-*•\d.)]+\s*/, '').trim())
        .filter(Boolean)
        .slice(0, 4)

    const actionItems = lines
        .filter((line) =>
            /^(\[[ xX]?\]|[-*]\s*\[[ xX]?\])/.test(line) ||
            /\b(todo|action|follow\s*up|deadline|due|by\s+\w+|assign|need to)\b/i.test(line)
        )
        .map((line) => line.replace(/^[-*•]+\s*/, '').trim())
        .slice(0, 6)

    return {
        available: false,
        fallback: true,
        notice: reason || 'GEMINI_API_KEY is not configured — generated a local extractive summary.',
        data: {
            summary,
            takeaways: takeaways.length ? takeaways : [summary],
            actionItems
        }
    }
}

const fallbackAssist = (mode, text, reason) => {
    const trimmed = text.trim()
    let rewritten = trimmed.replace(/[ \t]+\n/g, '\n').replace(/\n{3,}/g, '\n\n')

    if (mode === 'bullets' || mode === 'meeting-notes') {
        const items = splitLines(trimmed)
            .flatMap((line) => (line.includes('. ') && itemsCountSmall(line) ? line.split(/(?<=[.!?])\s+/) : [line]))
            .map((line) => line.replace(/^[-*•]+\s*/, '').trim())
            .filter(Boolean)
            .map((line) => `- ${line}`)

        rewritten = mode === 'meeting-notes'
            ? `### Meeting Notes\n\n${items.join('\n')}`
            : items.join('\n')
    } else {
        rewritten = rewritten.replace(/(^|[.!?]\s+)([a-z])/g, (_, prefix, ch) => `${prefix}${ch.toUpperCase()}`)
    }

    return {
        available: false,
        fallback: true,
        notice: reason || 'GEMINI_API_KEY is not configured — applied basic local formatting.',
        data: { rewritten }
    }
}

const itemsCountSmall = (line) => line.length > 80

const fallbackTitles = (content, currentTitle, reason) => {
    const lines = splitLines(content)
    const candidates = []

    for (const line of lines) {
        const clean = line.replace(/^#+\s*|[-*•\[\]xX]+\s*/g, '').trim()
        if (clean.length >= 3) {
            const words = clean.split(/\s+/).slice(0, 6).join(' ')
            if (words && !candidates.includes(words)) {
                candidates.push(words)
            }
        }
        if (candidates.length >= 4) break
    }

    if (candidates.length === 0) {
        candidates.push(currentTitle && currentTitle !== 'Untitled' ? `${currentTitle} Notes` : 'Workspace Notes')
    }

    return {
        available: false,
        fallback: true,
        notice: reason || 'GEMINI_API_KEY is not configured — suggested titles from note headings.',
        data: { titles: candidates.slice(0, 5) }
    }
}

const fallbackChat = (noteTitle, noteContent, question, reason) => {
    const keywords = question
        .toLowerCase()
        .replace(/[^a-z0-9\s]/g, ' ')
        .split(/\s+/)
        .filter((w) => w.length > 2)

    const lines = splitLines(noteContent)
    const matched = lines.filter((line) =>
        keywords.some((kw) => line.toLowerCase().includes(kw))
    )

    const answer = matched.length > 0
        ? `GEMINI_API_KEY is not configured, so full AI chat is offline. Matching lines from "${noteTitle || 'Untitled'}":\n\n${matched.slice(0, 4).map((l) => `- ${l}`).join('\n')}`
        : `GEMINI_API_KEY is not configured. Add GEMINI_API_KEY in backend/.env to enable conversational Q&A on "${noteTitle || 'Untitled'}".`

    return {
        available: false,
        fallback: true,
        notice: reason || 'GEMINI_API_KEY is not configured.',
        data: { answer }
    }
}

// ── Public Service Operations ──────────────────────────────────────────

const getAiStatus = () => ({
    available: isAiConfigured(),
    mode: isAiConfigured() ? 'gemini' : 'fallback',
    model: isAiConfigured() ? (process.env.GEMINI_MODEL?.trim() || DEFAULT_MODEL) : null
})

const summarizeNote = async ({ title, content }) => {
    if (!isAiConfigured()) {
        return fallbackSummarize(title, content)
    }

    try {
        const raw = await callGemini(buildSummarizePrompt(title, content), { jsonMode: true })
        const parsed = extractJson(raw)
        return {
            available: true,
            fallback: false,
            data: {
                summary: typeof parsed.summary === 'string' ? parsed.summary.trim() : '',
                takeaways: Array.isArray(parsed.takeaways) ? parsed.takeaways.slice(0, 5).map(String) : [],
                actionItems: Array.isArray(parsed.actionItems) ? parsed.actionItems.slice(0, 8).map(String) : []
            }
        }
    } catch (err) {
        console.warn('Gemini summarize fallback:', err.message)
        return fallbackSummarize(title, content, 'Gemini API unavailable — showing local extractive summary.')
    }
}

const assistWriting = async ({ mode, text }) => {
    if (!isAiConfigured()) {
        return fallbackAssist(mode, text)
    }

    try {
        const rewritten = await callGemini(buildWriteAssistPrompt(mode, text))
        return {
            available: true,
            fallback: false,
            data: { rewritten }
        }
    } catch (err) {
        console.warn('Gemini assist fallback:', err.message)
        return fallbackAssist(mode, text, 'Gemini API unavailable — applied local formatting fallback.')
    }
}

const suggestTitles = async ({ content, currentTitle }) => {
    if (!isAiConfigured()) {
        return fallbackTitles(content, currentTitle)
    }

    try {
        const raw = await callGemini(buildTitlePrompt(content, currentTitle), { jsonMode: true })
        const parsed = extractJson(raw)
        const titles = Array.isArray(parsed.titles)
            ? parsed.titles.map((t) => String(t).trim()).filter(Boolean).slice(0, 5)
            : []

        if (titles.length === 0) {
            return fallbackTitles(content, currentTitle, 'No titles returned by AI — generated local suggestions.')
        }

        return {
            available: true,
            fallback: false,
            data: { titles }
        }
    } catch (err) {
        console.warn('Gemini title fallback:', err.message)
        return fallbackTitles(content, currentTitle, 'Gemini API unavailable — suggested titles from note text.')
    }
}

const chatWithNote = async ({ noteTitle, noteContent, history, question }) => {
    if (!isAiConfigured()) {
        return fallbackChat(noteTitle, noteContent, question)
    }

    try {
        const answer = await callGemini(buildChatPrompt(noteTitle, noteContent, history, question))
        return {
            available: true,
            fallback: false,
            data: { answer }
        }
    } catch (err) {
        console.warn('Gemini chat fallback:', err.message)
        return fallbackChat(noteTitle, noteContent, question, 'Gemini API unavailable right now.')
    }
}

module.exports = {
    isAiConfigured,
    callGemini,
    extractJson,
    getAiStatus,
    summarizeNote,
    assistWriting,
    suggestTitles,
    chatWithNote
}
