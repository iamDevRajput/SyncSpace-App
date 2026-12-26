import { useState, useEffect, useRef, useCallback } from 'react'
import { useParams, useNavigate } from 'react-router-dom'
import API from '../api/axios'
import socket from '../socket/socket'
import OnlineUsers from '../components/OnlineUsers'
import MarkdownPreview from '../components/MarkdownPreview'
import AiSidebar from '../components/AiSidebar'
import RoomDiscussionDrawer from '../components/RoomDiscussionDrawer'

function Editor() {
    const { roomId } = useParams()
    const navigate = useNavigate()
    const [title, setTitle] = useState('')
    const [content, setContent] = useState('')
    const [workspaceId, setWorkspaceId] = useState(null)
    const [onlineUsers, setOnlineUsers] = useState(1)
    const [onlineUserIds, setOnlineUserIds] = useState([])
    const [saveStatus, setSaveStatus] = useState('saved') // 'idle' | 'unsaved' | 'saving' | 'saved' | 'error'
    const [copied, setCopied] = useState(false)
    const [loading, setLoading] = useState(true)
    const [error, setError] = useState('')

    // UI modes
    const [viewMode, setViewMode] = useState('write') // 'write' | 'preview'
    const [discussionOpen, setDiscussionOpen] = useState(false)
    const [aiOpen, setAiOpen] = useState(false)
    const [aiTab, setAiTab] = useState('chat')
    const [hasSelection, setHasSelection] = useState(false)
    const selectionRef = useRef({ start: 0, end: 0 })

    // Live typing indicator state: { [key]: userName }
    const [typingUsers, setTypingUsers] = useState({})
    const typingTimersRef = useRef({})
    const lastTypingEmitRef = useRef(0)

    // Auto-save & stale-request protection refs
    const latestDraftRef = useRef({ title: '', content: '' })
    const lastSavedRef = useRef({ title: '', content: '' })
    const saveSeqRef = useRef(0)
    const autoSaveTimerRef = useRef(null)
    const hydratedRef = useRef(false)

    const persistNote = useCallback(async (draftTitle, draftContent) => {
        const token = localStorage.getItem('token')
        if (!token) {
            localStorage.setItem('redirectAfterLogin', `/editor/${roomId}`)
            navigate('/')
            return
        }

        const safeTitle = draftTitle.trim() ? draftTitle : lastSavedRef.current.title || 'Untitled'
        if (
            safeTitle === lastSavedRef.current.title &&
            draftContent === lastSavedRef.current.content
        ) {
            setSaveStatus('saved')
            return
        }

        const currentSeq = ++saveSeqRef.current
        setSaveStatus('saving')
        setError('')

        try {
            await API.put(`/notes/${roomId}`, { title: safeTitle, content: draftContent })
            if (currentSeq !== saveSeqRef.current) return
            lastSavedRef.current = { title: safeTitle, content: draftContent }
            setSaveStatus('saved')
        } catch (err) {
            if (currentSeq !== saveSeqRef.current) return
            if (err.response?.status === 401) {
                navigate('/', { replace: true })
                return
            }
            setSaveStatus('error')
            setError(err.response?.data?.message || 'Unable to save note.')
        }
    }, [roomId, navigate])

    const scheduleAutoSave = useCallback((nextTitle, nextContent) => {
        latestDraftRef.current = { title: nextTitle, content: nextContent }
        saveSeqRef.current += 1
        setSaveStatus('unsaved')

        if (autoSaveTimerRef.current) {
            clearTimeout(autoSaveTimerRef.current)
        }
        autoSaveTimerRef.current = setTimeout(() => {
            const { title: latestTitle, content: latestContent } = latestDraftRef.current
            persistNote(latestTitle, latestContent)
        }, 2000)
    }, [persistNote])

    useEffect(() => {
        let active = true
        hydratedRef.current = false

        const fetchNote = async () => {
            try {
                setError('')
                const res = await API.get(`/notes/${roomId}`)
                if (!active) return
                const loadedTitle = res.data.title || ''
                const loadedContent = res.data.content || ''
                setTitle(loadedTitle)
                setContent(loadedContent)
                setWorkspaceId(res.data.workspace || null)
                latestDraftRef.current = { title: loadedTitle, content: loadedContent }
                lastSavedRef.current = { title: loadedTitle, content: loadedContent }
                setSaveStatus('saved')
                hydratedRef.current = true
            } catch (err) {
                if (!active) return
                if (err.response?.status === 401) {
                    navigate('/', { replace: true })
                    return
                }
                setError(err.response?.data?.message || 'Unable to load note.')
            } finally {
                if (active) setLoading(false)
            }
        }

        fetchNote()
        socket.connect()
        socket.emit('join-room', roomId)

        const handleNoteChange = ({ content: nextContent, title: nextTitle }) => {
            if (nextContent !== undefined) {
                setContent(nextContent)
                latestDraftRef.current.content = nextContent
            }
            if (nextTitle !== undefined) {
                setTitle(nextTitle)
                latestDraftRef.current.title = nextTitle
            }
            if (hydratedRef.current) {
                lastSavedRef.current = { ...latestDraftRef.current }
                setSaveStatus('saved')
            }
        }

        const handleRoomUsers = (count) => setOnlineUsers(count)
        const handleRoomOnlineUsers = (payload) => {
            if (Array.isArray(payload?.userIds)) {
                setOnlineUserIds(payload.userIds)
            }
        }

        const handleUserTyping = (payload) => {
            const userName = typeof payload === 'string' ? payload : payload?.userName
            const userId = typeof payload === 'object' && payload?.userId ? payload.userId : userName
            if (!userName) return

            setTypingUsers((prev) => ({ ...prev, [userId]: userName }))

            if (typingTimersRef.current[userId]) {
                clearTimeout(typingTimersRef.current[userId])
            }
            typingTimersRef.current[userId] = setTimeout(() => {
                setTypingUsers((prev) => {
                    const next = { ...prev }
                    delete next[userId]
                    return next
                })
                delete typingTimersRef.current[userId]
            }, 2500)
        }

        const handleRoomError = (payload) => {
            setError(payload?.message || 'Real-time sync connection rejected.')
        }

        const handleConnectError = (err) => {
            if (err?.message) {
                setError(`Live sync error: ${err.message}`)
            }
        }

        socket.on('note-change', handleNoteChange)
        socket.on('room-users', handleRoomUsers)
        socket.on('room-online-users', handleRoomOnlineUsers)
        socket.on('user-typing', handleUserTyping)
        socket.on('room-error', handleRoomError)
        socket.on('connect_error', handleConnectError)

        const timersMap = typingTimersRef.current
        return () => {
            active = false
            if (autoSaveTimerRef.current) clearTimeout(autoSaveTimerRef.current)
            Object.values(timersMap).forEach(clearTimeout)
            socket.emit('leave-room', roomId)
            socket.off('note-change', handleNoteChange)
            socket.off('room-users', handleRoomUsers)
            socket.off('room-online-users', handleRoomOnlineUsers)
            socket.off('user-typing', handleUserTyping)
            socket.off('room-error', handleRoomError)
            socket.off('connect_error', handleConnectError)
            socket.disconnect()
        }
    }, [roomId, navigate])

    const emitTypingSignal = () => {
        const now = Date.now()
        if (now - lastTypingEmitRef.current > 1000) {
            lastTypingEmitRef.current = now
            socket.emit('user-typing', { roomId })
        }
    }

    const applyLocalEdit = (nextTitle, nextContent) => {
        setTitle(nextTitle)
        setContent(nextContent)
        socket.emit('note-change', { roomId, content: nextContent, title: nextTitle })
        emitTypingSignal()
        scheduleAutoSave(nextTitle, nextContent)
    }

    const handleContentChange = (e) => {
        applyLocalEdit(title, e.target.value)
    }

    const handleTitleChange = (e) => {
        applyLocalEdit(e.target.value, content)
    }

    const handleManualSave = () => {
        if (autoSaveTimerRef.current) {
            clearTimeout(autoSaveTimerRef.current)
            autoSaveTimerRef.current = null
        }
        persistNote(title, content)
    }

    const copyRoomId = () => {
        navigator.clipboard.writeText(roomId)
        setCopied(true)
        setTimeout(() => setCopied(false), 2000)
    }

    const typingNames = Object.values(typingUsers)
    const typingLabel =
        typingNames.length === 1
            ? `${typingNames[0]} is typing…`
            : typingNames.length > 1
                ? `${typingNames.length} people typing…`
                : ''

    if (loading) return (
        <div className="min-h-screen flex items-center justify-center bg-surface">
            <div className="text-ink-2 text-sm">Loading note...</div>
        </div>
    )

    return (
        <div className="min-h-screen text-ink flex flex-col bg-surface">

            {/* ── Top bar ── */}
            <header className="sticky top-0 z-40 border-b border-edge backdrop-blur-xl" style={{ background: 'var(--color-panel)' }}>
                <div className="px-4 sm:px-6 h-14 flex items-center justify-between gap-2 sm:gap-3">

                    {/* Left: back + status */}
                    <div className="flex items-center gap-3 shrink-0">
                        <button
                            onClick={() => navigate('/')}
                            className="cursor-pointer flex items-center gap-1.5 text-ink-2 hover:text-ink text-xs transition-colors duration-150"
                        >
                            <svg className="w-3.5 h-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                                <path strokeLinecap="round" strokeLinejoin="round" d="M15 19l-7-7 7-7" />
                            </svg>
                            <span className="hidden sm:inline">Back</span>
                        </button>

                        <span className={`hidden md:inline-flex items-center gap-1 text-[11px] ${
                            saveStatus === 'error'
                                ? 'text-red-500'
                                : saveStatus === 'saving'
                                    ? 'text-accent'
                                    : 'text-ink-3'
                        }`}>
                            {saveStatus === 'saving' && 'Saving…'}
                            {saveStatus === 'saved' && 'Saved'}
                            {saveStatus === 'unsaved' && 'Editing…'}
                            {saveStatus === 'error' && 'Save failed'}
                        </span>
                    </div>

                    {/* Center: room pill + Write/Preview toggle */}
                    <div className="flex items-center gap-2 min-w-0">
                        <button
                            onClick={copyRoomId}
                            className="cursor-pointer flex items-center gap-1.5 sm:gap-2 px-2.5 sm:px-3 py-1.5 rounded-full border border-edge hover:border-ink-3 bg-surface-2 hover:bg-surface-3 transition-all duration-150 group min-w-0"
                            title={copied ? 'Copied!' : 'Copy room code'}
                        >
                            <span className="hidden sm:inline text-ink-2 text-xs shrink-0">Room</span>
                            <span className="hidden sm:inline text-ink text-xs font-mono truncate max-w-[100px]">{roomId}</span>
                            <span className={`text-xs transition-colors duration-150 ${copied ? 'text-amber-500' : 'text-ink-2 group-hover:text-ink'}`}>
                                {copied ? (
                                    <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M5 13l4 4L19 7" />
                                    </svg>
                                ) : (
                                    <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M8 16H6a2 2 0 01-2-2V6a2 2 0 012-2h8a2 2 0 012 2v2m-6 12h8a2 2 0 002-2v-8a2 2 0 00-2-2h-8a2 2 0 00-2 2v8a2 2 0 002 2z" />
                                    </svg>
                                )}
                            </span>
                            <span className="sm:hidden text-ink-2 text-[10px] font-mono">{roomId?.slice(0, 6)}</span>
                        </button>

                        {/* Write / Preview / Discussion Segmented Control (Desktop/Tablet) */}
                        <div className="hidden sm:flex p-0.5 rounded-full border border-edge bg-surface-2">
                            <button
                                onClick={() => setViewMode('write')}
                                className={`cursor-pointer px-2.5 py-1 rounded-full text-[11px] font-medium transition-colors ${
                                    viewMode === 'write'
                                        ? 'bg-surface text-ink shadow-xs'
                                        : 'text-ink-2 hover:text-ink'
                                }`}
                            >
                                Write
                            </button>
                            <button
                                onClick={() => setViewMode('preview')}
                                className={`cursor-pointer px-2.5 py-1 rounded-full text-[11px] font-medium transition-colors ${
                                    viewMode === 'preview'
                                        ? 'bg-surface text-ink shadow-xs'
                                        : 'text-ink-2 hover:text-ink'
                                }`}
                            >
                                Preview
                            </button>
                            <button
                                onClick={() => setDiscussionOpen((prev) => !prev)}
                                className={`cursor-pointer px-2.5 py-1 rounded-full text-[11px] font-medium transition-colors ${
                                    discussionOpen
                                        ? 'bg-accent text-accent-fg shadow-xs'
                                        : 'text-ink-2 hover:text-ink'
                                }`}
                            >
                                Discussion
                            </button>
                        </div>
                    </div>

                    {/* Right: typing indicator, online users, AI toggle, manual Save */}
                    <div className="flex items-center gap-2 sm:gap-2.5 shrink-0">
                        {typingLabel && (
                            <span className="hidden lg:inline text-[11px] text-accent font-medium animate-pulse">
                                {typingLabel}
                            </span>
                        )}

                        <span className="hidden sm:flex">
                            <OnlineUsers users={onlineUsers} />
                        </span>

                        <button
                            onClick={() => setAiOpen((prev) => !prev)}
                            className={`cursor-pointer h-8 px-3 rounded-full text-xs font-medium border transition-all duration-150 ${
                                aiOpen
                                    ? 'bg-accent/10 border-accent text-accent'
                                    : 'bg-surface-2 border-edge text-ink hover:border-ink-3'
                            }`}
                        >
                            ✨ AI
                        </button>

                        <button
                            onClick={handleManualSave}
                            disabled={saveStatus === 'saving'}
                            className={`cursor-pointer h-8 px-3 sm:px-4 rounded-full text-xs font-semibold transition-all duration-150 disabled:opacity-40 disabled:cursor-not-allowed ${
                                saveStatus === 'saved'
                                    ? 'bg-green-600 text-white'
                                    : 'bg-accent text-accent-fg hover:bg-accent-hover active:scale-[0.97]'
                            }`}
                        >
                            {saveStatus === 'saved' ? '✓ Saved' : saveStatus === 'saving' ? 'Saving…' : 'Save'}
                        </button>
                    </div>
                </div>
            </header>

            {/* Mobile status & mode bar */}
            <div className="sm:hidden px-3 py-2 border-b border-edge bg-surface flex items-center justify-between gap-2 text-[11px]">
                <div className="flex p-0.5 rounded-full border border-edge bg-surface-2">
                    <button
                        onClick={() => setViewMode('write')}
                        className={`cursor-pointer px-2.5 py-1 rounded-full text-[11px] font-medium transition-colors ${
                            viewMode === 'write'
                                ? 'bg-surface text-ink shadow-xs'
                                : 'text-ink-2 hover:text-ink'
                        }`}
                    >
                        Write
                    </button>
                    <button
                        onClick={() => setViewMode('preview')}
                        className={`cursor-pointer px-2.5 py-1 rounded-full text-[11px] font-medium transition-colors ${
                            viewMode === 'preview'
                                ? 'bg-surface text-ink shadow-xs'
                                : 'text-ink-2 hover:text-ink'
                        }`}
                    >
                        Preview
                    </button>
                    <button
                        onClick={() => setDiscussionOpen((prev) => !prev)}
                        className={`cursor-pointer px-2.5 py-1 rounded-full text-[11px] font-medium transition-colors ${
                            discussionOpen
                                ? 'bg-accent text-accent-fg shadow-xs'
                                : 'text-ink-2 hover:text-ink'
                        }`}
                    >
                        Discussion
                    </button>
                </div>
                <OnlineUsers users={onlineUsers} />
            </div>

            {/* ── Main Workspace + Optional AI Sidebar ── */}
            <div className="flex-1 flex min-h-0">
                <main className="flex-1 flex flex-col bg-surface-2 min-w-0">
                    <div className="max-w-3xl mx-auto w-full px-5 sm:px-8 flex-1 flex flex-col py-8 sm:py-10">

                        {typingLabel && (
                            <div className="lg:hidden mb-3 text-[11px] text-accent font-medium animate-pulse">
                                {typingLabel}
                            </div>
                        )}

                        {error && (
                            <div className="mb-6 flex items-center justify-between gap-3 px-4 py-2.5 rounded-xl bg-red-500/10 border border-red-500/20 text-red-500 text-xs">
                                <span>{error}</span>
                                <button
                                    onClick={() => setError('')}
                                    className="cursor-pointer text-red-500/80 hover:text-red-500 font-semibold"
                                    aria-label="Dismiss error"
                                >
                                    ✕
                                </button>
                            </div>
                        )}

                        {/* Title row + Smart Title quick trigger */}
                        <div className="flex items-center gap-3 pb-6 sm:pb-7">
                            <input
                                type="text"
                                value={title}
                                onChange={handleTitleChange}
                                readOnly={viewMode === 'preview'}
                                placeholder="Untitled"
                                className="cursor-text bg-transparent text-xl sm:text-2xl font-bold text-ink outline-none placeholder-ink-3 tracking-tight flex-1 min-w-0"
                            />
                            <button
                                type="button"
                                onClick={() => {
                                    setAiOpen(true)
                                    setAiTab('titles')
                                }}
                                className="cursor-pointer shrink-0 px-2.5 py-1 rounded-full text-[11px] font-medium border border-edge bg-surface text-ink-2 hover:text-ink hover:border-ink-3 transition-colors"
                                title="Suggest AI titles without overwriting"
                            >
                                Suggest title
                            </button>
                        </div>

                        {/* Separator */}
                        <div className="border-t border-edge mb-6 sm:mb-7" />

                        {/* Content or Markdown Preview */}
                        {viewMode === 'write' ? (
                            <textarea
                                value={content}
                                onChange={handleContentChange}
                                onSelect={(e) => {
                                    const start = e.target.selectionStart ?? 0
                                    const end = e.target.selectionEnd ?? 0
                                    selectionRef.current = { start, end }
                                    setHasSelection(end > start)
                                }}
                                onKeyUp={(e) => {
                                    const start = e.target.selectionStart ?? 0
                                    const end = e.target.selectionEnd ?? 0
                                    selectionRef.current = { start, end }
                                    setHasSelection(end > start)
                                }}
                                onClick={(e) => {
                                    const start = e.target.selectionStart ?? 0
                                    const end = e.target.selectionEnd ?? 0
                                    selectionRef.current = { start, end }
                                    setHasSelection(end > start)
                                }}
                                placeholder="Start writing… (Markdown supported)"
                                className="cursor-text flex-1 bg-transparent text-ink-1 text-md leading-7 outline-none resize-none placeholder-ink-3 w-full min-h-[60vh]"
                            />
                        ) : (
                            <div className="flex-1 min-h-[60vh]">
                                <MarkdownPreview content={content} />
                            </div>
                        )}
                    </div>
                </main>

                <RoomDiscussionDrawer
                    isOpen={discussionOpen}
                    onClose={() => setDiscussionOpen(false)}
                    roomId={roomId}
                    workspaceId={workspaceId}
                    onlineUserIds={onlineUserIds}
                    onInsertIntoNote={(snippet) => {
                        const nextContent = `${content}\n\n${snippet}`.trim()
                        applyLocalEdit(title, nextContent)
                    }}
                />

                <AiSidebar
                    isOpen={aiOpen}
                    onClose={() => setAiOpen(false)}
                    roomId={roomId}
                    workspaceId={workspaceId}
                    title={title}
                    content={content}
                    activeTab={aiTab}
                    onTabChange={setAiTab}
                    hasSelection={hasSelection}
                    onInsertAtCursor={(snippet) => {
                        const pos = Math.min(selectionRef.current.start ?? content.length, content.length)
                        const before = content.slice(0, pos)
                        const after = content.slice(pos)
                        const spacerBefore = before && !before.endsWith('\n') ? '\n' : ''
                        const spacerAfter = after && !after.startsWith('\n') ? '\n' : ''
                        applyLocalEdit(title, `${before}${spacerBefore}${snippet}${spacerAfter}${after}`)
                    }}
                    onReplaceSelection={(snippet) => {
                        const start = Math.min(selectionRef.current.start ?? 0, content.length)
                        const end = Math.min(selectionRef.current.end ?? start, content.length)
                        if (end <= start) return
                        const nextContent = `${content.slice(0, start)}${snippet}${content.slice(end)}`
                        selectionRef.current = { start: start + snippet.length, end: start + snippet.length }
                        setHasSelection(false)
                        applyLocalEdit(title, nextContent)
                    }}
                    onInsertContent={(snippet, position) => {
                        const nextContent =
                            position === 'top'
                                ? `${snippet}\n\n${content}`.trim()
                                : `${content}\n\n${snippet}`.trim()
                        applyLocalEdit(title, nextContent)
                    }}
                    onReplaceContent={(nextContent) => {
                        applyLocalEdit(title, nextContent)
                    }}
                    onApplyTitle={(nextTitle) => {
                        applyLocalEdit(nextTitle, content)
                    }}
                />
            </div>
        </div>
    )
}

export default Editor
