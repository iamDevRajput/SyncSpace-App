const crypto = require('crypto')
const aiService = require('../aiService')
const { recordAiUsage } = require('./usageLogger')

const DEFAULT_TRANSCRIBE_MODEL = 'gemini-transcribe-1'
const MAX_AUDIO_FILE_BYTES = Number(process.env.MAX_AUDIO_FILE_BYTES) || 20 * 1024 * 1024
const MAX_AUDIO_DURATION_SEC = Number(process.env.MAX_AUDIO_DURATION_SEC) || 600
const TRANSCRIBE_TIMEOUT_MS = 45000
const RETRYABLE_STATUSES = new Set([429, 500, 502, 503, 504])

// Bounded in-memory deduplication cache (prevents duplicate charges on double-submit)
const dedupeCache = new Map()
const DEDUPE_TTL_MS = 5 * 60 * 1000

const getCachedTranscript = (key) => {
    const entry = dedupeCache.get(key)
    if (!entry) return null
    if (Date.now() > entry.expiresAt) {
        dedupeCache.delete(key)
        return null
    }
    return entry.value
}

const setCachedTranscript = (key, value) => {
    if (dedupeCache.size >= 100) {
        const oldest = dedupeCache.keys().next().value
        if (oldest) dedupeCache.delete(oldest)
    }
    dedupeCache.set(key, { value, expiresAt: Date.now() + DEDUPE_TTL_MS })
}

const validateAudioMagicBytes = (buffer, mimeType = '', originalName = '') => {
    if (!Buffer.isBuffer(buffer) || buffer.length < 12) {
        return { valid: false, reason: 'Audio file is empty or too small' }
    }
    if (buffer.length > MAX_AUDIO_FILE_BYTES) {
        return { valid: false, reason: `Audio file exceeds ${Math.round(MAX_AUDIO_FILE_BYTES / (1024 * 1024))}MB limit` }
    }

    const headAscii = buffer.subarray(0, 12).toString('ascii')
    const ext = (originalName.split('.').pop() || '').toLowerCase()
    const cleanMime = String(mimeType || '').split(';')[0].trim().toLowerCase()

    const isWav = headAscii.startsWith('RIFF') && buffer.subarray(8, 12).toString('ascii') === 'WAVE'
    const isWebm = buffer[0] === 0x1a && buffer[1] === 0x45 && buffer[2] === 0xdf && buffer[3] === 0xa3
    const isOgg = headAscii.startsWith('OggS')
    const isMp4OrM4a = buffer.subarray(4, 8).toString('ascii') === 'ftyp'
    const isMp3 =
        headAscii.startsWith('ID3') ||
        (buffer[0] === 0xff && (buffer[1] & 0xe0) === 0xe0)

    if (isWav) return { valid: true, normalizedMime: 'audio/wav' }
    if (isWebm) return { valid: true, normalizedMime: 'audio/webm' }
    if (isOgg) return { valid: true, normalizedMime: 'audio/ogg' }
    if (isMp4OrM4a) return { valid: true, normalizedMime: ext === 'm4a' ? 'audio/mp4' : (cleanMime || 'audio/mp4') }
    if (isMp3) return { valid: true, normalizedMime: 'audio/mpeg' }

    return {
        valid: false,
        reason: 'Invalid audio file signature. Supported formats: WAV, MP3, WebM, OGG, M4A/MP4.'
    }
}

const detectLanguageLabel = (text, preferred = 'auto') => {
    const str = String(text || '').trim()
    if (!str) return preferred === 'auto' ? 'unknown' : preferred
    const hasDevanagari = /[\u0900-\u097F]/.test(str)
    const hasLatin = /[A-Za-z]/.test(str)
    if (hasDevanagari && hasLatin) return 'hinglish'
    if (hasDevanagari) return 'hindi'
    if (preferred === 'hinglish') return 'hinglish'
    if (preferred === 'hi') return 'hindi'
    return 'english'
}

const buildVerbatimPrompt = (language = 'auto') => {
    const langHint = language === 'hi'
        ? 'Primary spoken language is Hindi. Preserve Hindi naturally in Devanagari or natural spoken form.'
        : language === 'en-IN'
            ? 'Primary spoken language is English (India).'
            : language === 'hinglish'
                ? 'Speaker uses Hinglish (Hindi-English code-switching). Preserve both Hindi and English words naturally without translating.'
                : 'Auto-detect language (supports Hindi, English, and Hinglish code-switching). Preserve the original spoken language naturally without translating.'

    return [
        'Transcribe this audio verbatim.',
        langHint,
        'Rules:',
        '- Preserve exact spoken words, complete sentences, numbers, dates, names, and abbreviations.',
        '- Apply sensible punctuation.',
        '- Do NOT summarize, rewrite, or invent words to fill silence or noise.',
        '- If audio is silent or has no recognizable speech, return an empty response.',
        '- Mark genuinely unintelligible portions as [unclear].',
        '- Domain terms that may appear if spoken (only include if actually spoken): React, Node.js, MongoDB, Socket.IO, API, JavaScript, PostgreSQL, Gemini, SyncSpace.'
    ].join('\n')
}

const callGeminiTranscribe = async ({ buffer, mimeType, language, meta = {} }) => {
    const apiKey = process.env.GEMINI_API_KEY?.trim()
    if (!apiKey) {
        const err = new Error('GEMINI_API_KEY is not configured on the server')
        err.code = 'AI_NOT_CONFIGURED'
        err.status = 503
        throw err
    }

    const model = process.env.GEMINI_TRANSCRIBE_MODEL?.trim() || DEFAULT_TRANSCRIBE_MODEL
    const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(apiKey)}`
    const prompt = buildVerbatimPrompt(language)
    const base64Audio = buffer.toString('base64')
    const startedAt = Date.now()

    for (let attempt = 0; attempt <= 2; attempt++) {
        const controller = new AbortController()
        const timer = setTimeout(() => controller.abort(), TRANSCRIBE_TIMEOUT_MS)

        try {
            const response = await fetch(endpoint, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                signal: controller.signal,
                body: JSON.stringify({
                    contents: [{
                        role: 'user',
                        parts: [
                            { inlineData: { mimeType, data: base64Audio } },
                            { text: prompt }
                        ]
                    }],
                    generationConfig: { temperature: 0 }
                })
            })

            const payload = await response.json().catch(() => ({}))
            if (!response.ok) {
                const err = new Error(payload?.error?.message || `Transcription API returned ${response.status}`)
                err.status = response.status
                if (RETRYABLE_STATUSES.has(response.status) && attempt < 2) {
                    await new Promise((r) => setTimeout(r, 450 * Math.pow(2, attempt)))
                    continue
                }
                recordAiUsage({
                    workspace: meta.workspaceId || null,
                    user: meta.userId || null,
                    operation: 'transcribe',
                    requestedModel: model,
                    mode: 'gemini',
                    durationMs: Date.now() - startedAt,
                    status: 'error'
                })
                throw err
            }

            const parts = payload?.candidates?.[0]?.content?.parts || []
            const rawText = parts.map((p) => p.text || '').join('').trim()
            const cleanedText = rawText === '[NO_SPEECH]' ? '' : rawText
            const usage = payload?.usageMetadata || {}

            recordAiUsage({
                workspace: meta.workspaceId || null,
                user: meta.userId || null,
                operation: 'transcribe',
                requestedModel: model,
                returnedModel: payload?.modelVersion || model,
                mode: 'gemini',
                promptTokens: usage.promptTokenCount || 0,
                candidateTokens: usage.candidatesTokenCount || 0,
                totalTokens: usage.totalTokenCount || 0,
                durationMs: Date.now() - startedAt,
                status: 'ok'
            })

            return {
                transcript: cleanedText,
                provider: 'gemini',
                model: payload?.modelVersion || model
            }
        } catch (err) {
            if (err.name === 'AbortError' && attempt < 2) continue
            throw err
        } finally {
            clearTimeout(timer)
        }
    }
}

const transcribeAudioBuffer = async ({
    buffer,
    mimeType,
    originalName = '',
    language = 'auto',
    durationSeconds = 0,
    userId = null,
    workspaceId = null,
    skipCache = false
}) => {
    if (Number(durationSeconds) > MAX_AUDIO_DURATION_SEC) {
        const err = new Error(`Recording exceeds maximum ${Math.round(MAX_AUDIO_DURATION_SEC / 60)} minute limit`)
        err.status = 400
        throw err
    }

    const sig = validateAudioMagicBytes(buffer, mimeType, originalName)
    if (!sig.valid) {
        const err = new Error(sig.reason)
        err.status = 400
        throw err
    }

    const audioHash = crypto.createHash('sha256').update(buffer).digest('hex')
    const cacheKey = `${userId || 'anon'}:${audioHash}:${language}`
    if (!skipCache) {
        const cached = getCachedTranscript(cacheKey)
        if (cached) return { ...cached, deduplicated: true }
    }

    const provider = (process.env.TRANSCRIPTION_PROVIDER || 'gemini').trim().toLowerCase()
    if (provider !== 'gemini') {
        const err = new Error(`Transcription provider "${provider}" is not configured on this server`)
        err.status = 501
        throw err
    }

    const result = await callGeminiTranscribe({
        buffer,
        mimeType: sig.normalizedMime,
        language,
        meta: { userId, workspaceId }
    })

    const transcript = result.transcript
    const words = transcript ? transcript.split(/\s+/).filter(Boolean) : []
    const hasUnclear = /\[unclear\]|\[inaudible\]/i.test(transcript)

    const output = {
        transcript,
        detectedLanguage: detectLanguageLabel(transcript, language),
        durationSeconds: Number(durationSeconds) || 0,
        wordCount: words.length,
        hasUnclearSegments: hasUnclear,
        isIncomplete: words.length === 0 || hasUnclear,
        provider: result.provider,
        model: result.model,
        deduplicated: false
    }

    setCachedTranscript(cacheKey, output)
    return output
}

const FORMAT_INSTRUCTIONS = {
    headings: 'Organize into clear Markdown headings (##) and concise paragraphs.',
    paragraphs: 'Format into clean, well-punctuated paragraphs.',
    bullets: 'Convert into concise Markdown bullet points (- ).',
    numbered: 'Convert into a clean numbered list (1. 2. 3.).',
    key_points: 'Extract Key Points as a bold-headed bullet list.',
    action_items: 'Extract explicit Action Items as a Markdown checklist (- [ ]). Never guess owners or deadlines.',
    meeting_notes: 'Format as structured Meeting Notes with Summary, Key Discussion Points, Decisions, and Action Items.',
    study_notes: 'Format as structured Study Notes with Topic Headings, Key Concepts, and Summary.',
    project_notes: 'Format as Project Notes with Context, Technical Details, and Next Steps.'
}

const formatTranscript = async ({ transcript, style = 'bullets', userId = null, workspaceId = null }) => {
    const clean = String(transcript || '').trim()
    if (!clean) {
        const err = new Error('Transcript text is required')
        err.status = 400
        throw err
    }

    const instruction = FORMAT_INSTRUCTIONS[style] || FORMAT_INSTRUCTIONS.bullets

    if (!aiService.isAiConfigured()) {
        const lines = clean.split(/(?<=[.!?।])\s+/).filter(Boolean)
        const formatted = style === 'numbered'
            ? lines.map((l, i) => `${i + 1}. ${l}`).join('\n')
            : style === 'action_items'
                ? lines.map((l) => `- [ ] ${l}`).join('\n')
                : lines.map((l) => `- ${l}`).join('\n')
        return { formatted, style, mode: 'fallback' }
    }

    const prompt = [
        'You are a careful note formatting assistant.',
        `Task: ${instruction}`,
        'STRICT RULES:',
        '- Preserve the exact meaning, facts, names, numbers, dates, and commitments from the transcript.',
        '- Preserve Hindi/Hinglish/English naturally without translating unless asked.',
        '- Do NOT invent new facts, tasks, or deadlines.',
        `Transcript:\n${clean.slice(0, 20000)}`
    ].join('\n\n')

    const res = await aiService.callGemini(prompt, {
        jsonMode: false,
        maxRetries: 1,
        meta: { userId, workspaceId, operation: 'format_transcript' }
    })

    const raw = typeof res === 'string' ? res : res?.text
    return {
        formatted: (raw || clean).trim(),
        style,
        mode: 'gemini'
    }
}

const voiceChat = async ({ message, noteTitle = '', noteContent = '', transcript = '', history = [], userId = null, workspaceId = null }) => {
    const question = String(message || '').trim()
    if (!question) {
        const err = new Error('Message is required')
        err.status = 400
        throw err
    }

    if (!aiService.isAiConfigured()) {
        return {
            reply: 'GEMINI_API_KEY is not configured. You can still review/edit your transcript and insert it into the note.',
            mode: 'fallback',
            suggestedInsertion: null
        }
    }

    const safeHistory = (Array.isArray(history) ? history : [])
        .slice(-8)
        .map((m) => `${m.role === 'user' ? 'User' : 'Assistant'}: ${String(m.text || '').slice(0, 1200)}`)
        .join('\n')

    const prompt = [
        'You are SyncSpace Voice & Notes Assistant.',
        'Help the user organize spoken thoughts, answer questions about their current note, summarize, rewrite, or prepare structured note content.',
        'CRITICAL: You NEVER directly modify the note. If the user asks to format or prepare text to insert into their note, provide the prepared Markdown inside your response clearly so they can confirm insertion.',
        noteTitle ? `Current Note Title: ${noteTitle}` : '',
        noteContent ? `Current Note Content:\n${String(noteContent).slice(0, 10000)}` : '',
        transcript ? `Current Voice Transcript Draft:\n${String(transcript).slice(0, 8000)}` : '',
        safeHistory ? `Recent Chat:\n${safeHistory}` : '',
        `User: ${question}`
    ].filter(Boolean).join('\n\n')

    const res = await aiService.callGemini(prompt, {
        jsonMode: false,
        maxRetries: 1,
        meta: { userId, workspaceId, operation: 'voice_chat' }
    })

    const raw = typeof res === 'string' ? res : res?.text
    return {
        reply: (raw || '').trim(),
        mode: 'gemini'
    }
}

module.exports = {
    validateAudioMagicBytes,
    detectLanguageLabel,
    transcribeAudioBuffer,
    formatTranscript,
    voiceChat,
    MAX_AUDIO_FILE_BYTES,
    MAX_AUDIO_DURATION_SEC
}
