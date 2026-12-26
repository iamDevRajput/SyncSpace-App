import { useState, useRef, useEffect } from 'react'
import { useNavigate } from 'react-router-dom'
import API from '../api/axios'
import {
    transcribeVoiceAudio,
    startLongTranscriptionJob,
    getTranscriptionJobStatus,
    retryTranscriptionJob,
    cancelTranscriptionJob,
    formatVoiceTranscript,
    sendVoiceChat
} from '../api/ai'

const LANGUAGES = [
    { id: 'auto', label: 'Auto Detect' },
    { id: 'hinglish', label: 'Hinglish' },
    { id: 'hi', label: 'Hindi' },
    { id: 'en-IN', label: 'English (IN)' }
]

const FORMAT_STYLES = [
    { id: 'bullets', label: 'Bullet Points' },
    { id: 'headings', label: 'Headings' },
    { id: 'paragraphs', label: 'Paragraphs' },
    { id: 'numbered', label: 'Numbered List' },
    { id: 'action_items', label: 'Action Items' },
    { id: 'meeting_notes', label: 'Meeting Notes' },
    { id: 'study_notes', label: 'Study Notes' },
    { id: 'project_notes', label: 'Project Notes' }
]

const pickSupportedMimeType = () => {
    if (typeof MediaRecorder === 'undefined') return ''
    const candidates = [
        'audio/webm;codecs=opus',
        'audio/webm',
        'audio/mp4',
        'audio/ogg;codecs=opus',
        'audio/ogg'
    ]
    for (const mime of candidates) {
        if (MediaRecorder.isTypeSupported(mime)) return mime
    }
    return ''
}

const formatDuration = (sec) => {
    const m = Math.floor(sec / 60)
    const s = sec % 60
    return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`
}

export default function VoiceNotesPanel({
    roomId,
    workspaceId,
    title,
    content,
    hasSelection,
    onInsertAtCursor,
    onAppendToNote,
    onReplaceSelection
}) {
    const navigate = useNavigate()
    const [subMode, setSubMode] = useState('dictate') // dictate | assistant
    const [language, setLanguage] = useState('auto')
    const [recordState, setRecordState] = useState('idle') // idle | recording | paused | processing
    const [seconds, setSeconds] = useState(0)
    const [levels, setLevels] = useState([18, 28, 42, 24, 36, 20, 44, 28])
    const [uploadPct, setUploadPct] = useState(0)
    const [error, setError] = useState('')
    const [notice, setNotice] = useState('')
    const [permStatus, setPermStatus] = useState('prompt') // prompt | granted | denied | unsupported

    // Transcript preview state
    const [preview, setPreview] = useState(null) // { transcript, detectedLanguage, durationSeconds, wordCount, isIncomplete, model }
    const [activeJob, setActiveJob] = useState(null)
    const [editableText, setEditableText] = useState('')
    const [formatStyle, setFormatStyle] = useState('bullets')
    const [formatting, setFormatting] = useState(false)
    const [confirmReplace, setConfirmReplace] = useState(false)

    // Voice conversational assistant
    const [chatMessages, setChatMessages] = useState([])
    const [chatInput, setChatInput] = useState('')
    const [chatLoading, setChatLoading] = useState(false)
    const [includeNoteContext, setIncludeNoteContext] = useState(true)

    const recorderRef = useRef(null)
    const streamRef = useRef(null)
    const chunksRef = useRef([])
    const timerRef = useRef(null)
    const animRef = useRef(null)
    const audioCtxRef = useRef(null)
    const lastBlobRef = useRef(null)
    const cancelledRef = useRef(false)
    const pollTimerRef = useRef(null)

    const stopMediaTracks = () => {
        if (timerRef.current) clearInterval(timerRef.current)
        if (pollTimerRef.current) clearTimeout(pollTimerRef.current)
        if (animRef.current) cancelAnimationFrame(animRef.current)
        if (audioCtxRef.current) {
            audioCtxRef.current.close().catch(() => {})
            audioCtxRef.current = null
        }
        if (streamRef.current) {
            streamRef.current.getTracks().forEach((t) => t.stop())
            streamRef.current = null
        }
    }

    useEffect(() => () => stopMediaTracks(), [])

    const pollJob = async (jobId) => {
        try {
            const res = await getTranscriptionJobStatus(jobId)
            const job = res.data?.data
            if (!job) return
            setActiveJob(job)

            if (job.status === 'completed') {
                setPreview({
                    transcript: job.mergedTranscript || '',
                    detectedLanguage: job.detectedLanguage || language,
                    durationSeconds: job.durationSeconds || 0,
                    wordCount: job.wordCount || 0,
                    isIncomplete: Boolean(job.isIncomplete),
                    model: job.model || 'gemini-transcribe-1'
                })
                setEditableText(job.mergedTranscript || '')
                setRecordState('idle')
                return
            }

            if (job.status === 'partial_failed' || job.status === 'failed' || job.status === 'cancelled') {
                setRecordState('idle')
                if (job.status === 'partial_failed' || job.status === 'failed') {
                    setError(job.errorMessage || 'Transcription job encountered failed segment(s).')
                }
                return
            }

            pollTimerRef.current = setTimeout(() => pollJob(jobId), 2000)
        } catch {
            setRecordState('idle')
            setError('Lost connection while checking transcription job progress.')
        }
    }

    const processAudioBlob = async (blob, fileName = 'recording.webm', durationSec = seconds) => {
        setRecordState('processing')
        setUploadPct(0)
        setError('')
        setNotice('')
        setActiveJob(null)
        lastBlobRef.current = { blob, fileName, durationSec }

        try {
            const formData = new FormData()
            formData.append('audio', blob, fileName)
            formData.append('language', language)
            formData.append('durationSeconds', String(durationSec))
            if (roomId) formData.append('roomId', roomId)
            if (workspaceId) formData.append('workspaceId', workspaceId)

            const useLongJob = durationSec > 300 || blob.size > 10 * 1024 * 1024
            if (useLongJob) {
                const res = await startLongTranscriptionJob(formData, (evt) => {
                    if (evt.total) setUploadPct(Math.round((evt.loaded / evt.total) * 100))
                })
                const job = res.data?.data?.job
                if (job?._id) {
                    setActiveJob(job)
                    pollJob(job._id)
                    return
                }
            }

            const res = await transcribeVoiceAudio(formData, (evt) => {
                if (evt.total) setUploadPct(Math.round((evt.loaded / evt.total) * 100))
            })

            const data = res.data?.data
            setPreview(data)
            setEditableText(data?.transcript || '')
            setRecordState('idle')
        } catch (err) {
            setRecordState('idle')
            setError(err.response?.data?.message || 'Transcription failed. Please retry.')
        }
    }

    const startRecording = async () => {
        setError('')
        setNotice('')
        if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === 'undefined') {
            setPermStatus('unsupported')
            setError('Audio recording is not supported in this browser. You can upload an audio file instead.')
            return
        }

        try {
            const stream = await navigator.mediaDevices.getUserMedia({ audio: true })
            setPermStatus('granted')
            streamRef.current = stream
            chunksRef.current = []
            cancelledRef.current = false

            const mimeType = pickSupportedMimeType()
            const recorder = mimeType ? new MediaRecorder(stream, { mimeType }) : new MediaRecorder(stream)
            recorderRef.current = recorder

            recorder.ondataavailable = (e) => {
                if (e.data && e.data.size > 0) chunksRef.current.push(e.data)
            }

            recorder.onstop = () => {
                stopMediaTracks()
                if (cancelledRef.current) {
                    setRecordState('idle')
                    setSeconds(0)
                    return
                }
                const finalMime = recorder.mimeType || mimeType || 'audio/webm'
                const ext = finalMime.includes('mp4') ? 'm4a' : finalMime.includes('ogg') ? 'ogg' : 'webm'
                const blob = new Blob(chunksRef.current, { type: finalMime })
                processAudioBlob(blob, `voice-${Date.now()}.${ext}`, seconds)
            }

            // Live waveform analyser
            try {
                const AudioCtx = window.AudioContext || window.webkitAudioContext
                const ctx = new AudioCtx()
                audioCtxRef.current = ctx
                const src = ctx.createMediaStreamSource(stream)
                const analyser = ctx.createAnalyser()
                analyser.fftSize = 32
                src.connect(analyser)
                const buf = new Uint8Array(analyser.frequencyBinCount)
                const tick = () => {
                    analyser.getByteFrequencyData(buf)
                    const bars = Array.from({ length: 8 }, (_, idx) => Math.max(12, Math.min(100, Math.round((buf[idx] / 255) * 100))))
                    setLevels(bars)
                    animRef.current = requestAnimationFrame(tick)
                }
                tick()
            } catch {
                // Waveform animation optional
            }

            setSeconds(0)
            timerRef.current = setInterval(() => setSeconds((s) => s + 1), 1000)
            recorder.start(250)
            setRecordState('recording')
        } catch {
            setPermStatus('denied')
            setError('Microphone access was denied. Enable microphone permissions in browser settings or upload an audio file.')
        }
    }

    const pauseRecording = () => {
        if (recorderRef.current?.state === 'recording') {
            recorderRef.current.pause()
            if (timerRef.current) clearInterval(timerRef.current)
            setRecordState('paused')
        }
    }

    const resumeRecording = () => {
        if (recorderRef.current?.state === 'paused') {
            recorderRef.current.resume()
            timerRef.current = setInterval(() => setSeconds((s) => s + 1), 1000)
            setRecordState('recording')
        }
    }

    const stopRecording = () => {
        if (recorderRef.current && recorderRef.current.state !== 'inactive') {
            recorderRef.current.stop()
        }
    }

    const cancelRecording = () => {
        cancelledRef.current = true
        if (recorderRef.current && recorderRef.current.state !== 'inactive') {
            recorderRef.current.stop()
        } else {
            stopMediaTracks()
            setRecordState('idle')
            setSeconds(0)
        }
    }

    const handleFileUpload = (file) => {
        if (!file) return
        processAudioBlob(file, file.name, 0)
    }

    const handleFormatCleanNotes = async () => {
        if (!editableText.trim()) return
        setFormatting(true)
        setError('')
        try {
            const res = await formatVoiceTranscript({
                roomId,
                workspaceId,
                transcript: editableText,
                style: formatStyle
            })
            setEditableText(res.data?.data?.formatted || editableText)
            setNotice(`Formatted as ${formatStyle.replace('_', ' ')}. Review before inserting.`)
        } catch (err) {
            setError(err.response?.data?.message || 'Unable to format transcript.')
        } finally {
            setFormatting(false)
        }
    }

    const handleCreateNewNote = async () => {
        if (!editableText.trim()) return
        setError('')
        try {
            const res = await API.post('/notes', {
                title: `Voice Note (${new Date().toLocaleDateString()})`,
                content: editableText,
                workspaceId: workspaceId || null
            })
            const newRoom = res.data?.note?.roomId
            if (newRoom) navigate(`/editor/${newRoom}`)
        } catch (err) {
            setError(err.response?.data?.message || 'Unable to create new note.')
        }
    }

    const handleSendChat = async (e) => {
        e.preventDefault()
        const msg = chatInput.trim()
        if (!msg) return
        const nextHistory = [...chatMessages, { role: 'user', text: msg }]
        setChatMessages(nextHistory)
        setChatInput('')
        setChatLoading(true)
        setError('')
        try {
            const res = await sendVoiceChat({
                roomId,
                workspaceId,
                title,
                content,
                transcript: editableText,
                history: nextHistory,
                message: msg,
                includeNoteContext
            })
            setChatMessages((prev) => [...prev, { role: 'assistant', text: res.data?.data?.reply || '' }])
        } catch (err) {
            setError(err.response?.data?.message || 'Assistant failed to respond.')
        } finally {
            setChatLoading(false)
        }
    }

    const wordCount = editableText.trim() ? editableText.trim().split(/\s+/).length : 0

    return (
        <div className="space-y-3 text-xs">
            {/* Mode Switch */}
            <div className="flex gap-1 p-1 rounded-xl bg-surface-2 border border-edge">
                <button
                    type="button"
                    onClick={() => setSubMode('dictate')}
                    className={`cursor-pointer flex-1 py-1.5 rounded-lg font-medium transition ${
                        subMode === 'dictate' ? 'bg-surface text-ink shadow-xs' : 'text-ink-2 hover:text-ink'
                    }`}
                >
                    Voice Notes
                </button>
                <button
                    type="button"
                    onClick={() => setSubMode('assistant')}
                    className={`cursor-pointer flex-1 py-1.5 rounded-lg font-medium transition ${
                        subMode === 'assistant' ? 'bg-surface text-ink shadow-xs' : 'text-ink-2 hover:text-ink'
                    }`}
                >
                    Voice Chatbot
                </button>
            </div>

            {error && <div className="p-2.5 rounded-xl bg-red-500/10 border border-red-500/30 text-red-600">{error}</div>}
            {notice && <div className="p-2.5 rounded-xl bg-emerald-500/10 border border-emerald-500/30 text-emerald-700">{notice}</div>}

            {subMode === 'dictate' ? (
                <>
                    {/* Language & Privacy */}
                    <div className="p-3 rounded-xl bg-surface-2 border border-edge space-y-2">
                        <div className="flex items-center justify-between gap-2">
                            <span className="text-ink-2 font-medium">Language</span>
                            <select
                                value={language}
                                onChange={(e) => setLanguage(e.target.value)}
                                className="px-2.5 py-1 rounded-lg bg-surface border border-edge text-ink focus:outline-none focus:border-accent"
                            >
                                {LANGUAGES.map((l) => (
                                    <option key={l.id} value={l.id}>{l.label}</option>
                                ))}
                            </select>
                        </div>
                        <p className="text-[10px] text-ink-3 leading-relaxed">
                            Audio is sent to SyncSpace&apos;s configured transcription service only when you record or upload, and is discarded after transcription.
                        </p>
                    </div>

                    {/* Recorder Controls */}
                    <div className="p-4 rounded-2xl bg-surface-2 border border-edge text-center space-y-3">
                        <div className="flex items-center justify-center gap-1 h-8">
                            {levels.map((lvl, idx) => (
                                <span
                                    key={idx}
                                    className={`w-1.5 rounded-full transition-all duration-100 ${
                                        recordState === 'recording' ? 'bg-accent' : 'bg-edge'
                                    }`}
                                    style={{ height: `${recordState === 'recording' ? Math.max(20, lvl) : 24}%` }}
                                />
                            ))}
                        </div>

                        <div className="text-sm font-mono font-bold text-ink">
                            {recordState === 'processing'
                                ? `Transcribing… ${uploadPct > 0 && uploadPct < 100 ? `${uploadPct}%` : ''}`
                                : formatDuration(seconds)}
                        </div>
                        <div className="text-[10px] text-ink-2 uppercase tracking-wider">
                            {recordState === 'idle' && `Mic: ${permStatus}`}
                            {recordState === 'recording' && 'Recording active…'}
                            {recordState === 'paused' && 'Recording paused'}
                            {recordState === 'processing' && 'Processing audio…'}
                        </div>

                        <div className="flex flex-wrap justify-center gap-2">
                            {recordState === 'idle' && (
                                <button
                                    type="button"
                                    onClick={startRecording}
                                    className="cursor-pointer min-h-[44px] px-5 rounded-full bg-accent text-accent-fg font-semibold hover:bg-accent-hover transition"
                                >
                                    🎙 Start Recording
                                </button>
                            )}
                            {recordState === 'recording' && (
                                <>
                                    <button type="button" onClick={pauseRecording} className="cursor-pointer min-h-[44px] px-3.5 rounded-full border border-edge bg-surface font-medium">
                                        Pause
                                    </button>
                                    <button type="button" onClick={stopRecording} className="cursor-pointer min-h-[44px] px-4 rounded-full bg-accent text-accent-fg font-semibold">
                                        Stop &amp; Transcribe
                                    </button>
                                    <button type="button" onClick={cancelRecording} className="cursor-pointer min-h-[44px] px-3 rounded-full text-red-600">
                                        Cancel
                                    </button>
                                </>
                            )}
                            {recordState === 'paused' && (
                                <>
                                    <button type="button" onClick={resumeRecording} className="cursor-pointer min-h-[44px] px-4 rounded-full bg-accent text-accent-fg font-semibold">
                                        Resume
                                    </button>
                                    <button type="button" onClick={stopRecording} className="cursor-pointer min-h-[44px] px-4 rounded-full border border-edge bg-surface font-medium">
                                        Stop
                                    </button>
                                    <button type="button" onClick={cancelRecording} className="cursor-pointer min-h-[44px] px-3 rounded-full text-red-600">
                                        Cancel
                                    </button>
                                </>
                            )}
                        </div>

                        {recordState === 'idle' && (
                            <div className="pt-2 border-t border-edge flex flex-wrap items-center justify-center gap-2">
                                <label className="cursor-pointer px-3 py-1.5 rounded-xl border border-edge bg-surface hover:border-accent text-[11px] font-medium text-ink">
                                    Upload Audio (.wav/.mp3/.m4a/.webm/.ogg, up to 100MB / 60m)
                                    <input
                                        type="file"
                                        accept="audio/*,.wav,.mp3,.m4a,.webm,.ogg,.mp4"
                                        onChange={(e) => handleFileUpload(e.target.files?.[0])}
                                        className="hidden"
                                    />
                                </label>
                                {lastBlobRef.current && (
                                    <button
                                        type="button"
                                        onClick={() => processAudioBlob(lastBlobRef.current.blob, lastBlobRef.current.fileName, lastBlobRef.current.durationSec)}
                                        className="cursor-pointer px-3 py-1.5 rounded-xl border border-edge bg-surface text-[11px] text-ink-2 hover:text-ink"
                                    >
                                        Retry Last
                                    </button>
                                )}
                            </div>
                        )}

                        {activeJob && activeJob.status !== 'completed' && (
                            <div className="pt-3 border-t border-edge text-left space-y-2 text-[11px]">
                                <div className="flex items-center justify-between">
                                    <span className="font-semibold text-ink">
                                        {activeJob.status === 'partial_failed' ? 'Segment Failure' : 'Transcribing recording'}
                                    </span>
                                    <span className="text-ink-2">
                                        Segment {Math.min(activeJob.completedSegments + 1, activeJob.totalSegments)} of {activeJob.totalSegments} · {activeJob.progressPct}% completed
                                    </span>
                                </div>
                                <div className="h-1.5 rounded-full bg-surface-3 overflow-hidden">
                                    <div className="h-full bg-accent rounded-full transition-all" style={{ width: `${activeJob.progressPct}%` }} />
                                </div>
                                <div className="flex gap-2">
                                    {(activeJob.status === 'partial_failed' || activeJob.status === 'failed') && (
                                        <button
                                            type="button"
                                            onClick={async () => {
                                                await retryTranscriptionJob(activeJob._id)
                                                setRecordState('processing')
                                                pollJob(activeJob._id)
                                            }}
                                            className="cursor-pointer px-3 py-1 rounded-lg bg-accent text-accent-fg font-semibold"
                                        >
                                            Retry Failed Segments
                                        </button>
                                    )}
                                    {['queued', 'segmenting', 'processing'].includes(activeJob.status) && (
                                        <button
                                            type="button"
                                            onClick={async () => {
                                                await cancelTranscriptionJob(activeJob._id)
                                                if (pollTimerRef.current) clearTimeout(pollTimerRef.current)
                                                setRecordState('idle')
                                                setActiveJob((prev) => (prev ? { ...prev, status: 'cancelled' } : null))
                                            }}
                                            className="cursor-pointer px-3 py-1 rounded-lg border border-edge text-red-600"
                                        >
                                            Cancel Processing
                                        </button>
                                    )}
                                </div>
                            </div>
                        )}
                    </div>

                    {/* Transcript Preview & Controlled Insertion */}
                    {(preview || editableText) && (
                        <div className="p-3.5 rounded-2xl bg-surface-2 border border-edge space-y-2.5">
                            <div className="flex flex-wrap items-center justify-between gap-1 text-[10px] text-ink-2">
                                <span>Lang: <strong>{preview?.detectedLanguage || language}</strong></span>
                                <span>Words: <strong>{wordCount}</strong></span>
                                {preview?.model && <span>{preview.model}</span>}
                            </div>

                            {preview?.isIncomplete && (
                                <div className="p-2 rounded-lg bg-amber-500/10 border border-amber-500/30 text-[11px] text-amber-800">
                                    Transcript may be empty or contain [unclear] segments. Review carefully before inserting.
                                </div>
                            )}

                            <textarea
                                rows={5}
                                value={editableText}
                                onChange={(e) => setEditableText(e.target.value)}
                                placeholder="Review or edit transcript before inserting…"
                                className="w-full p-2.5 rounded-xl bg-surface border border-edge text-ink focus:outline-none focus:border-accent"
                            />

                            {/* Clean Notes Mode B */}
                            <div className="flex gap-1.5">
                                <select
                                    value={formatStyle}
                                    onChange={(e) => setFormatStyle(e.target.value)}
                                    className="flex-1 px-2.5 py-1.5 rounded-xl bg-surface border border-edge text-ink"
                                >
                                    {FORMAT_STYLES.map((s) => (
                                        <option key={s.id} value={s.id}>{s.label}</option>
                                    ))}
                                </select>
                                <button
                                    type="button"
                                    onClick={handleFormatCleanNotes}
                                    disabled={formatting || !editableText.trim()}
                                    className="cursor-pointer px-3 py-1.5 rounded-xl bg-surface border border-accent/40 text-accent font-semibold hover:bg-accent/10 disabled:opacity-40"
                                >
                                    {formatting ? 'Formatting…' : 'Clean Notes'}
                                </button>
                            </div>

                            {/* 4 Explicit Insertion Actions */}
                            <div className="grid grid-cols-2 gap-1.5 pt-1">
                                <button
                                    type="button"
                                    disabled={!editableText.trim()}
                                    onClick={() => {
                                        onInsertAtCursor(editableText)
                                        setNotice('Inserted at cursor.')
                                    }}
                                    className="cursor-pointer min-h-[38px] px-2.5 py-1.5 rounded-xl bg-accent text-accent-fg font-semibold hover:bg-accent-hover disabled:opacity-40"
                                >
                                    Insert at Cursor
                                </button>
                                <button
                                    type="button"
                                    disabled={!editableText.trim()}
                                    onClick={() => {
                                        onAppendToNote(editableText)
                                        setNotice('Appended to note.')
                                    }}
                                    className="cursor-pointer min-h-[38px] px-2.5 py-1.5 rounded-xl border border-edge bg-surface text-ink font-medium hover:border-accent disabled:opacity-40"
                                >
                                    Append to Note
                                </button>
                                <button
                                    type="button"
                                    disabled={!editableText.trim() || !hasSelection}
                                    onClick={() => setConfirmReplace(true)}
                                    className="cursor-pointer min-h-[38px] px-2.5 py-1.5 rounded-xl border border-edge bg-surface text-ink font-medium hover:border-accent disabled:opacity-40"
                                    title={hasSelection ? 'Replace selected note text' : 'Select text in editor first'}
                                >
                                    Replace Selection
                                </button>
                                <button
                                    type="button"
                                    disabled={!editableText.trim()}
                                    onClick={handleCreateNewNote}
                                    className="cursor-pointer min-h-[38px] px-2.5 py-1.5 rounded-xl border border-edge bg-surface text-ink font-medium hover:border-accent disabled:opacity-40"
                                >
                                    Create New Note
                                </button>
                            </div>

                            {confirmReplace && (
                                <div className="p-2.5 rounded-xl bg-amber-500/10 border border-amber-500/30 space-y-2">
                                    <div className="text-[11px] font-medium text-amber-900">Replace your selected text in the note?</div>
                                    <div className="flex gap-2">
                                        <button
                                            type="button"
                                            onClick={() => {
                                                onReplaceSelection(editableText)
                                                setConfirmReplace(false)
                                                setNotice('Replaced selection.')
                                            }}
                                            className="cursor-pointer px-3 py-1 rounded-lg bg-accent text-accent-fg font-semibold"
                                        >
                                            Confirm
                                        </button>
                                        <button
                                            type="button"
                                            onClick={() => setConfirmReplace(false)}
                                            className="cursor-pointer px-3 py-1 rounded-lg border border-edge bg-surface"
                                        >
                                            Cancel
                                        </button>
                                    </div>
                                </div>
                            )}

                            <div className="flex justify-between pt-1">
                                <button
                                    type="button"
                                    onClick={() => { navigator.clipboard.writeText(editableText); setNotice('Copied transcript.') }}
                                    className="cursor-pointer text-[11px] text-ink-2 hover:text-ink"
                                >
                                    Copy Transcript
                                </button>
                                <button
                                    type="button"
                                    onClick={() => { setPreview(null); setEditableText(''); setConfirmReplace(false) }}
                                    className="cursor-pointer text-[11px] text-red-600 hover:underline"
                                >
                                    Discard Preview
                                </button>
                            </div>
                        </div>
                    )}
                </>
            ) : (
                /* Conversational AI Chatbot */
                <div className="space-y-2.5">
                    <div className="flex items-center justify-between text-[11px]">
                        <label className="flex items-center gap-1.5 text-ink-2 cursor-pointer">
                            <input
                                type="checkbox"
                                checked={includeNoteContext}
                                onChange={(e) => setIncludeNoteContext(e.target.checked)}
                                className="accent-accent"
                            />
                            Use current note as context
                        </label>
                        {chatMessages.length > 0 && (
                            <button type="button" onClick={() => setChatMessages([])} className="cursor-pointer text-ink-3 hover:text-ink">
                                Clear chat
                            </button>
                        )}
                    </div>

                    <div className="max-h-72 overflow-y-auto space-y-2 p-2.5 rounded-xl bg-surface-2 border border-edge">
                        {chatMessages.length === 0 ? (
                            <p className="text-ink-3 text-center py-6">
                                Ask about your note, organize voice transcripts, or request structured meeting/study notes.
                            </p>
                        ) : chatMessages.map((m, i) => (
                            <div
                                key={i}
                                className={`p-2.5 rounded-xl whitespace-pre-wrap ${
                                    m.role === 'user'
                                        ? 'bg-accent text-accent-fg ml-6'
                                        : 'bg-surface border border-edge text-ink mr-4'
                                }`}
                            >
                                <div>{m.text}</div>
                                {m.role === 'assistant' && m.text && (
                                    <button
                                        type="button"
                                        onClick={() => {
                                            setEditableText(m.text)
                                            setSubMode('dictate')
                                            setNotice('Loaded assistant response into preview for confirmation.')
                                        }}
                                        className="cursor-pointer mt-1.5 text-[10px] text-accent font-semibold hover:underline"
                                    >
                                        Preview for Note Insertion →
                                    </button>
                                )}
                            </div>
                        ))}
                    </div>

                    <form onSubmit={handleSendChat} className="flex gap-1.5">
                        <input
                            type="text"
                            value={chatInput}
                            onChange={(e) => setChatInput(e.target.value)}
                            placeholder="Ask or give instructions…"
                            className="flex-1 min-h-[40px] px-3 rounded-xl bg-surface-2 border border-edge text-ink focus:outline-none focus:border-accent"
                        />
                        <button
                            type="submit"
                            disabled={chatLoading || !chatInput.trim()}
                            className="cursor-pointer min-h-[40px] px-3.5 rounded-xl bg-accent text-accent-fg font-semibold disabled:opacity-40"
                        >
                            {chatLoading ? '…' : 'Send'}
                        </button>
                    </form>
                </div>
            )}
        </div>
    )
}
