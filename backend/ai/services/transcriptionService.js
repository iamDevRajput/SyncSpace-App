const crypto = require('crypto')
const fs = require('fs')
const fsp = require('fs/promises')
const os = require('os')
const path = require('path')
const { execFile } = require('child_process')
const { promisify } = require('util')
const ffmpegPath = require('ffmpeg-static')
const ffprobePath = require('ffprobe-static').path
const aiService = require('../aiService')
const { recordAiUsage } = require('./usageLogger')
const TranscriptionJob = require('../../models/TranscriptionJob')

const execFileAsync = promisify(execFile)

const DEFAULT_TRANSCRIBE_MODEL = 'gemini-transcribe-1'
const MAX_AUDIO_FILE_BYTES = Number(process.env.MAX_AUDIO_FILE_BYTES) || 100 * 1024 * 1024
const MAX_AUDIO_DURATION_SEC = Number(process.env.MAX_AUDIO_DURATION_SEC) || 3600
const SEGMENT_DURATION_SEC = Number(process.env.TRANSCRIBE_SEGMENT_SEC) || 300
const SEGMENT_OVERLAP_SEC = 5
const TRANSCRIBE_TIMEOUT_MS = 60000
const RETRYABLE_STATUSES = new Set([429, 500, 502, 503, 504])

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

const validateAudioMagicBytes = (buffer, mimeType = '', originalName = '', totalSize = null) => {
    const sizeToCheck = totalSize !== null ? totalSize : (Buffer.isBuffer(buffer) ? buffer.length : 0)
    if (!Buffer.isBuffer(buffer) || buffer.length < 12 || sizeToCheck < 12) {
        return { valid: false, reason: 'Audio file is empty or too small' }
    }
    if (sizeToCheck > MAX_AUDIO_FILE_BYTES) {
        return { valid: false, reason: `Audio file exceeds ${Math.round(MAX_AUDIO_FILE_BYTES / (1024 * 1024))}MB limit` }
    }

    const headAscii = buffer.subarray(0, 12).toString('ascii')
    const ext = (originalName.split('.').pop() || '').toLowerCase()
    const cleanMime = String(mimeType || '').split(';')[0].trim().toLowerCase()

    const isWav = headAscii.startsWith('RIFF') && buffer.subarray(8, 12).toString('ascii') === 'WAVE'
    const isWebm = buffer[0] === 0x1a && buffer[1] === 0x45 && buffer[2] === 0xdf && buffer[3] === 0xa3
    const isOgg = headAscii.startsWith('OggS')
    const isMp4OrM4a = buffer.subarray(4, 8).toString('ascii') === 'ftyp'
    const isMp3 = headAscii.startsWith('ID3') || (buffer[0] === 0xff && (buffer[1] & 0xe0) === 0xe0)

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

const validateAudioFileHeader = async (filePath, mimeType, originalName) => {
    const stat = await fsp.stat(filePath)
    const fh = await fsp.open(filePath, 'r')
    try {
        const header = Buffer.alloc(16)
        const { bytesRead } = await fh.read(header, 0, 16, 0)
        return validateAudioMagicBytes(header.subarray(0, bytesRead), mimeType, originalName, stat.size)
    } finally {
        await fh.close()
    }
}

const hashFileStream = (filePath) =>
    new Promise((resolve, reject) => {
        const hash = crypto.createHash('sha256')
        const stream = fs.createReadStream(filePath)
        stream.on('data', (chunk) => hash.update(chunk))
        stream.on('end', () => resolve(hash.digest('hex')))
        stream.on('error', reject)
    })

const probeAudioMetadata = async (filePath) => {
    const { stdout } = await execFileAsync(ffprobePath, [
        '-v', 'error',
        '-select_streams', 'a:0',
        '-show_entries', 'stream=codec_name,sample_rate,channels:format=duration',
        '-of', 'json',
        filePath
    ], { timeout: 15000 })

    const parsed = JSON.parse(stdout || '{}')
    const hasAudioStream = Array.isArray(parsed.streams) && parsed.streams.length > 0
    if (!hasAudioStream) {
        throw new Error('Uploaded file contains no valid audio stream.')
    }
    const duration = Number(parsed?.format?.duration || 0)
    return {
        durationSeconds: Number.isFinite(duration) ? Math.round(duration) : 0,
        codec: parsed.streams[0].codec_name || ''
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
        const timeout = setTimeout(() => controller.abort(), TRANSCRIBE_TIMEOUT_MS)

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
            clearTimeout(timeout)
        }
    }
}

/**
 * Merges ordered segment transcripts while deduplicating short boundary overlaps
 * (3 to 12 matching words between end of previous segment and start of next segment).
 */
const mergeSegmentTranscripts = (segments) => {
    const ordered = [...segments].sort((a, b) => a.index - b.index)
    let mergedWords = []

    for (const seg of ordered) {
        const text = String(seg.transcript || '').trim()
        if (!text) continue
        const nextWords = text.split(/\s+/).filter(Boolean)
        if (mergedWords.length === 0) {
            mergedWords = nextWords
            continue
        }

        const maxOverlap = Math.min(12, mergedWords.length, nextWords.length)
        let overlapCount = 0
        for (let k = maxOverlap; k >= 3; k--) {
            const tail = mergedWords.slice(-k).map((w) => w.toLowerCase().replace(/[.,!?।]/g, '')).join(' ')
            const head = nextWords.slice(0, k).map((w) => w.toLowerCase().replace(/[.,!?।]/g, '')).join(' ')
            if (tail === head) {
                overlapCount = k
                break
            }
        }
        mergedWords = mergedWords.concat(nextWords.slice(overlapCount))
    }

    return mergedWords.join(' ').trim()
}

const buildSegmentPlan = (durationSeconds, segmentSec = SEGMENT_DURATION_SEC, overlapSec = SEGMENT_OVERLAP_SEC) => {
    const total = Math.max(1, Number(durationSeconds) || 1)
    if (total <= segmentSec) {
        return [{ index: 0, startSec: 0, endSec: total }]
    }
    const windows = []
    let start = 0
    let idx = 0
    while (start < total) {
        const end = Math.min(total, start + segmentSec)
        windows.push({ index: idx, startSec: start, endSec: end })
        if (end >= total) break
        start = Math.max(start + 1, end - overlapSec)
        idx += 1
    }
    return windows
}

const splitAudioIntoWavSegments = async ({ inputPath, outDir, durationSeconds }) => {
    await fsp.mkdir(outDir, { recursive: true })
    const plan = buildSegmentPlan(durationSeconds)
    const segments = []

    for (const item of plan) {
        const segPath = path.join(outDir, `seg_${String(item.index).padStart(4, '0')}.wav`)
        const segDur = Math.max(1, item.endSec - item.startSec)
        await execFileAsync(ffmpegPath, [
            '-y',
            '-ss', String(item.startSec),
            '-t', String(segDur),
            '-i', inputPath,
            '-vn',
            '-acodec', 'pcm_s16le',
            '-ar', '16000',
            '-ac', '1',
            segPath
        ], { timeout: 60000 })

        segments.push({
            index: item.index,
            startSec: item.startSec,
            endSec: item.endSec,
            status: 'pending',
            tempPath: segPath
        })
    }

    return segments
}

const cleanupTempDir = async (dirPath) => {
    if (!dirPath) return
    await fsp.rm(dirPath, { recursive: true, force: true }).catch(() => {})
}

const processTranscriptionJob = async (jobId) => {
    const job = await TranscriptionJob.findById(jobId)
    if (!job || job.status === 'cancelled') return

    job.status = 'processing'
    await job.save()

    for (const seg of job.segments) {
        const latest = await TranscriptionJob.findById(jobId).select('status').lean()
        if (!latest || latest.status === 'cancelled') {
            await cleanupTempDir(job.tempDir)
            return
        }

        if (seg.status === 'completed') continue
        seg.status = 'processing'
        seg.errorMessage = ''
        await job.save()

        try {
            const buf = await fsp.readFile(seg.tempPath)
            const res = await callGeminiTranscribe({
                buffer: buf,
                mimeType: 'audio/wav',
                language: job.language,
                meta: { userId: job.user, workspaceId: job.workspace }
            })
            seg.transcript = res.transcript
            seg.status = 'completed'
            job.model = res.model || job.model
        } catch (err) {
            seg.status = 'failed'
            seg.errorMessage = err.message || 'Segment transcription failed'
        }

        const completedCount = job.segments.filter((s) => s.status === 'completed').length
        const failedCount = job.segments.filter((s) => s.status === 'failed').length
        job.completedSegments = completedCount
        job.failedSegments = failedCount
        job.progressPct = Math.round((completedCount / Math.max(1, job.totalSegments)) * 100)
        await job.save()
    }

    const allCompleted = job.segments.every((s) => s.status === 'completed')
    if (allCompleted) {
        const merged = mergeSegmentTranscripts(job.segments)
        const words = merged ? merged.split(/\s+/).filter(Boolean) : []
        const hasUnclear = /\[unclear\]|\[inaudible\]/i.test(merged)
        job.mergedTranscript = merged
        job.detectedLanguage = detectLanguageLabel(merged, job.language)
        job.wordCount = words.length
        job.isIncomplete = words.length === 0 || hasUnclear
        job.status = 'completed'
        job.progressPct = 100
        await job.save()
        await cleanupTempDir(job.tempDir)
    } else {
        job.status = 'partial_failed'
        job.errorMessage = `${job.failedSegments} segment(s) failed. You can retry failed segments.`
        await job.save()
    }
}

const startLongTranscriptionJob = async ({
    filePath,
    mimeType,
    originalName,
    language = 'auto',
    clientDurationSec = 0,
    userId,
    workspaceId = null,
    roomId = ''
}) => {
    const tempDir = path.join(os.tmpdir(), 'syncspace-audio', `job_${Date.now()}_${crypto.randomBytes(4).toString('hex')}`)
    try {
        const sig = await validateAudioFileHeader(filePath, mimeType, originalName)
        if (!sig.valid) {
            const err = new Error(sig.reason)
            err.status = 400
            throw err
        }

        const meta = await probeAudioMetadata(filePath)
        const durationSeconds = meta.durationSeconds || Number(clientDurationSec) || 1
        if (durationSeconds > MAX_AUDIO_DURATION_SEC) {
            const err = new Error(`Recording (${Math.round(durationSeconds / 60)} min) exceeds ${Math.round(MAX_AUDIO_DURATION_SEC / 60)} minute limit`)
            err.status = 400
            throw err
        }

        const audioHash = await hashFileStream(filePath)
        const existing = await TranscriptionJob.findOne({
            user: userId,
            audioHash,
            language,
            status: { $in: ['queued', 'segmenting', 'processing', 'completed'] }
        }).sort({ createdAt: -1 })

        if (existing) {
            await fsp.unlink(filePath).catch(() => {})
            return { job: existing, deduplicated: true }
        }

        await fsp.mkdir(tempDir, { recursive: true })
        const movedInput = path.join(tempDir, `source_${path.basename(filePath)}`)
        await fsp.rename(filePath, movedInput).catch(async () => {
            await fsp.copyFile(filePath, movedInput)
            await fsp.unlink(filePath).catch(() => {})
        })

        const segments = await splitAudioIntoWavSegments({
            inputPath: movedInput,
            outDir: tempDir,
            durationSeconds
        })
        await fsp.unlink(movedInput).catch(() => {})

        const job = await TranscriptionJob.create({
            user: userId,
            workspace: workspaceId || null,
            roomId: roomId || '',
            audioHash,
            language,
            durationSeconds,
            totalSegments: segments.length,
            completedSegments: 0,
            failedSegments: 0,
            progressPct: 0,
            status: 'queued',
            segments,
            tempDir
        })

        setImmediate(() => {
            processTranscriptionJob(job._id).catch(async (err) => {
                await TranscriptionJob.findByIdAndUpdate(job._id, {
                    status: 'failed',
                    errorMessage: err.message || 'Background transcription failed'
                }).catch(() => {})
                await cleanupTempDir(tempDir)
            })
        })

        return { job, deduplicated: false }
    } catch (err) {
        await fsp.unlink(filePath).catch(() => {})
        await cleanupTempDir(tempDir)
        throw err
    }
}

const getTranscriptionJob = async (jobId, userId) => {
    return TranscriptionJob.findOne({ _id: jobId, user: userId }).lean()
}

const retryFailedTranscriptionSegments = async (jobId, userId) => {
    const job = await TranscriptionJob.findOne({ _id: jobId, user: userId })
    if (!job) return null
    if (!['partial_failed', 'failed'].includes(job.status)) {
        const err = new Error('Only failed or partial_failed jobs can be retried')
        err.status = 400
        throw err
    }
    job.status = 'queued'
    job.errorMessage = ''
    await job.save()

    setImmediate(() => {
        processTranscriptionJob(job._id).catch(() => {})
    })
    return job
}

const cancelTranscriptionJob = async (jobId, userId) => {
    const job = await TranscriptionJob.findOne({ _id: jobId, user: userId })
    if (!job) return null
    job.status = 'cancelled'
    await job.save()
    await cleanupTempDir(job.tempDir)
    return job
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
    mergeSegmentTranscripts,
    buildSegmentPlan,
    splitAudioIntoWavSegments,
    probeAudioMetadata,
    startLongTranscriptionJob,
    getTranscriptionJob,
    retryFailedTranscriptionSegments,
    cancelTranscriptionJob,
    transcribeAudioBuffer,
    formatTranscript,
    voiceChat,
    MAX_AUDIO_FILE_BYTES,
    MAX_AUDIO_DURATION_SEC,
    SEGMENT_DURATION_SEC
}
