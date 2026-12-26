import { useState, useEffect, useCallback, useMemo } from 'react'
import { useNavigate } from 'react-router-dom'
import API from '../api/axios'
import NoteCard from '../components/NoteCard'
import Navbar from '../components/Navbar'
import Footer from '../components/Footer'
import ActionBar from '../components/ActionBar'
import LoginModal from '../components/LoginModal'
import WorkspaceModal from '../components/WorkspaceModal'
import { listWorkspaces, getWorkspaceDashboard } from '../api/intelligence'
import { AmbientBackground, AnimatedSection, DepthCard, GlassPanel } from '../components/ui/DesignSystem'
import InteractiveOrb from '../components/ui/InteractiveOrb'

const WORK_PHRASES = ['all in one place.', 'always in sync.', 'ready when you are.']

const PREVIEW_FEATURES = [
    {
        id: 'notes',
        tag: 'Editor',
        title: 'Collaborative Notes',
        description: 'Write and preview Markdown together in real time with autosave, room join codes, and unique online-user presence.'
    },
    {
        id: 'discussion',
        tag: 'Room Chat',
        title: 'Room Discussion',
        description: 'Every note room includes a persistent group chat, reactions, pins, file sharing, and optional private 1:1 member DMs.'
    },
    {
        id: 'voice',
        tag: 'Audio AI',
        title: 'Voice Notes + Transcription',
        description: 'Record or upload audio in English, Hindi, or Hinglish and turn speech into structured notes inside your editor.'
    },
    {
        id: 'graph',
        tag: 'RAG Memory',
        title: 'Team Memory Graph',
        description: 'Generate group-only AI conclusions with source citations and explore connected decisions, tasks, and notes in 3D or 2D.'
    }
]

function MemoryGraphPreview() {
    const [activeNode, setActiveNode] = useState('decision')
    const nodes = [
        { id: 'note', label: 'Note', x: 58, y: 54, detail: 'Q3 Architecture Plan' },
        { id: 'chat', label: 'Discussion', x: 162, y: 42, detail: 'Room #RXGBU8 thread' },
        { id: 'decision', label: 'Decision', x: 112, y: 112, detail: 'Keep PostgreSQL' },
        { id: 'task', label: 'Task', x: 56, y: 158, detail: 'Finalize API docs' },
        { id: 'voice', label: 'Voice', x: 170, y: 154, detail: 'Standup transcript' }
    ]
    const current = nodes.find((n) => n.id === activeNode) || nodes[2]

    return (
        <div className="w-[244px] rounded-3xl sync-glass p-4 select-none">
            <div className="flex items-center justify-between text-[10px] font-medium text-ink-2 mb-2">
                <span>Memory Graph Preview</span>
                <span className="font-mono text-accent">RAG</span>
            </div>
            <svg viewBox="0 0 224 190" className="w-full h-[168px]" role="img" aria-label="Interactive SyncSpace knowledge graph preview">
                <g stroke="#d9cfc0" strokeWidth="1.5">
                    <line x1="58" y1="54" x2="112" y2="112" />
                    <line x1="162" y1="42" x2="112" y2="112" />
                    <line x1="56" y1="158" x2="112" y2="112" />
                    <line x1="170" y1="154" x2="112" y2="112" />
                    <line x1="58" y1="54" x2="162" y2="42" strokeDasharray="3 3" />
                </g>
                {nodes.map((node) => {
                    const isActive = node.id === activeNode
                    return (
                        <g
                            key={node.id}
                            className="cursor-pointer"
                            onClick={() => setActiveNode(node.id)}
                        >
                            <circle
                                cx={node.x}
                                cy={node.y}
                                r={isActive ? 20 : 15}
                                fill={isActive ? '#c2570d' : '#f8ede3'}
                                stroke={isActive ? '#1c1917' : '#d9cfc0'}
                                strokeWidth={isActive ? 2 : 1.5}
                            />
                            <text
                                x={node.x}
                                y={node.y + (isActive ? 31 : 27)}
                                textAnchor="middle"
                                fontSize="9"
                                fontWeight={isActive ? '700' : '500'}
                                fill="#1c1917"
                            >
                                {node.label}
                            </text>
                        </g>
                    )
                })}
            </svg>
            <div className="mt-2 pt-2 border-t border-edge flex items-center justify-between text-[11px]">
                <span className="font-semibold text-ink">{current.label}</span>
                <span className="text-ink-2 truncate max-w-[130px]">{current.detail}</span>
            </div>
        </div>
    )
}

const FILTERS = [
    { id: 'all', label: 'All' },
    { id: 'owned', label: 'My Notes' },
    { id: 'shared', label: 'Shared with Me' }
]

function Dashboard() {
    const [notes, setNotes] = useState([])
    const [workspaces, setWorkspaces] = useState([])
    const [selectedWorkspaceId, setSelectedWorkspaceId] = useState('all') // 'all' | 'personal' | workspaceId
    const [wsDashboard, setWsDashboard] = useState(null)
    const [showWorkspaceModal, setShowWorkspaceModal] = useState(false)
    const [currentUser, setCurrentUser] = useState(null)
    const [loading, setLoading] = useState(true)
    const [showLoginModal, setShowLoginModal] = useState(false)
    const [loginError, setLoginError] = useState('')
    const [actionError, setActionError] = useState('')
    const [pendingRoomId, setPendingRoomId] = useState(null)
    const [redirectPath, setRedirectPath] = useState('')
    const [searchQuery, setSearchQuery] = useState('')
    const [activeFilter, setActiveFilter] = useState('all')
    const navigate = useNavigate()
    const isLoggedIn = !!localStorage.getItem('token')

    const handleAuthRequired = useCallback((roomId = null) => {
        setPendingRoomId(roomId)
        setShowLoginModal(true)
    }, [])

    useEffect(() => {
        const params = new URLSearchParams(window.location.search)
        const oauthError = params.get('error')
        const joinCode = params.get('join')?.trim().toUpperCase()
        const rawRedirect = params.get('redirect')
        const safeRedirect =
            rawRedirect && rawRedirect.startsWith('/') && !rawRedirect.startsWith('//')
                ? rawRedirect
                : ''

        if (oauthError === 'google_oauth_not_configured') {
            setLoginError('Google OAuth is not configured yet. Add GOOGLE_CLIENT_ID & GOOGLE_CLIENT_SECRET in backend/.env, or sign in with email & password.')
            setShowLoginModal(true)
            window.history.replaceState({}, '', window.location.pathname)
        } else if (oauthError) {
            setLoginError('Google sign-in failed. Please try again or use email & password.')
            setShowLoginModal(true)
            window.history.replaceState({}, '', window.location.pathname)
        } else if (safeRedirect && !localStorage.getItem('token')) {
            setRedirectPath(safeRedirect)
            setShowLoginModal(true)
            window.history.replaceState({}, '', window.location.pathname)
        } else if (joinCode) {
            window.history.replaceState({}, '', window.location.pathname)
            if (!localStorage.getItem('token')) {
                handleAuthRequired(joinCode)
            } else {
                API.post('/notes/join', { roomId: joinCode })
                    .then((res) => navigate(`/editor/${res.data.roomId || joinCode}`))
                    .catch((err) => {
                        if (err.response?.status === 401) {
                            handleAuthRequired(joinCode)
                        } else {
                            setActionError(err.response?.data?.message || 'Unable to join invited room.')
                        }
                    })
            }
        }
    }, [handleAuthRequired, navigate])

    // ── Typewriter: workspace subtitle cycling phrases ───────────────
    const [workIdx, setWorkIdx] = useState(0)
    const [workTyped, setWorkTyped] = useState('')
    const [workDeleting, setWorkDeleting] = useState(false)
    useEffect(() => {
        const current = WORK_PHRASES[workIdx]
        let t
        if (!workDeleting && workTyped.length < current.length)
            t = setTimeout(() => setWorkTyped(current.slice(0, workTyped.length + 1)), 75)
        else if (!workDeleting && workTyped.length === current.length)
            t = setTimeout(() => setWorkDeleting(true), 2000)
        else if (workDeleting && workTyped.length > 0)
            t = setTimeout(() => setWorkTyped(current.slice(0, workTyped.length - 1)), 38)
        else { setWorkDeleting(false); setWorkIdx(i => (i + 1) % WORK_PHRASES.length) }
        return () => clearTimeout(t)
    }, [workTyped, workDeleting, workIdx])

    const fetchWorkspace = useCallback(async () => {
        try {
            const token = localStorage.getItem('token')
            if (!token) {
                setNotes([])
                setCurrentUser(null)
                setLoading(false)
                return
            }
            const [notesRes, meRes, wsRes] = await Promise.all([
                API.get('/notes', {
                    params: selectedWorkspaceId !== 'all' ? { workspaceId: selectedWorkspaceId } : {}
                }),
                API.get('/auth/me').catch(() => null),
                listWorkspaces().catch(() => ({ data: { workspaces: [] } }))
            ])
            setNotes(notesRes.data)
            setWorkspaces(wsRes.data?.workspaces || [])
            if (meRes?.data?.user) {
                setCurrentUser(meRes.data.user)
            }
            if (selectedWorkspaceId !== 'all' && selectedWorkspaceId !== 'personal') {
                getWorkspaceDashboard(selectedWorkspaceId)
                    .then((res) => setWsDashboard(res.data))
                    .catch(() => setWsDashboard(null))
            } else {
                setWsDashboard(null)
            }
            setActionError('')
        } catch (err) {
            if (err.response?.status === 401) {
                setNotes([])
                setWorkspaces([])
                setWsDashboard(null)
                setCurrentUser(null)
                handleAuthRequired(null)
            } else {
                setActionError(err.response?.data?.message || 'Unable to load your notes right now.')
            }
        } finally {
            setLoading(false)
        }
    }, [handleAuthRequired, selectedWorkspaceId])

    useEffect(() => { fetchWorkspace() }, [fetchWorkspace])

    const deleteNote = async (roomId) => {
        try {
            setActionError('')
            await API.delete(`/notes/${roomId}`)
            setNotes(prev => prev.filter(note => note.roomId !== roomId))
        } catch (err) {
            if (err.response?.status === 401) {
                handleAuthRequired(null)
                return
            }
            setActionError(err.response?.data?.message || 'Unable to delete note.')
        }
    }

    const handleLoginSuccess = () => {
        setShowLoginModal(false)
        setPendingRoomId(null)
        setLoginError('')
        setActionError('')
        setLoading(true)
        fetchWorkspace()
    }

    const filteredNotes = useMemo(() => {
        const query = searchQuery.trim().toLowerCase()
        const uid = currentUser?.id?.toString()

        return notes.filter((note) => {
            if (activeFilter === 'owned' && uid && note.owner?.toString() !== uid) {
                return false
            }
            if (activeFilter === 'shared' && uid && note.owner?.toString() === uid) {
                return false
            }
            if (!query) return true
            return (
                (note.title || '').toLowerCase().includes(query) ||
                (note.content || '').toLowerCase().includes(query) ||
                (note.roomId || '').toLowerCase().includes(query)
            )
        })
    }, [notes, searchQuery, activeFilter, currentUser])

    return (
        <div className="min-h-screen text-ink flex flex-col relative overflow-hidden bg-surface">

            {/* ── Background decorations ── */}
            <AmbientBackground />
            <div className="pointer-events-none select-none fixed inset-0 z-0 overflow-hidden">
                <div className="absolute -top-40 -left-40 w-[600px] h-[600px] bg-ink/[0.03] rounded-full blur-[140px]" />
                <div className="absolute bottom-0 -right-48 w-[500px] h-[500px] bg-edge/[0.5] rounded-full blur-[120px]" />
                <div className="absolute inset-0 opacity-[0.2]" style={{
                    backgroundImage: 'linear-gradient(rgba(160,70,10,0.45) 1px, transparent 1px), linear-gradient(90deg, rgba(160,70,10,0.45) 1px, transparent 1px)',
                    backgroundSize: '60px 60px'
                }} />
                <div className="absolute inset-0 opacity-[0.14]" style={{
                    backgroundImage: 'linear-gradient(rgba(160,70,10,0.7) 1px, transparent 1px), linear-gradient(90deg, rgba(160,70,10,0.7) 1px, transparent 1px)',
                    backgroundSize: '180px 180px'
                }} />
            </div>

            <div className="relative z-10 flex flex-col flex-1">
                <Navbar onLoginClick={() => setShowLoginModal(true)} />

                <main className="flex-1 max-w-5xl mx-auto w-full px-6 py-12">

                    {/* ── Hero ── */}
                    <AnimatedSection className="mb-10 relative">
                        {isLoggedIn ? (
                            <div className="flex items-center justify-between gap-4">
                                <div>
                                    <h1 className="text-2xl font-bold text-ink tracking-tight mb-1">
                                        {currentUser?.name ? `${currentUser.name}'s Workspace` : 'Workspace'}
                                    </h1>
                                    <p className="text-ink-2 text-sm">
                                        Your notes,{' '}
                                        <span>
                                            {workTyped}
                                            <span className="inline-block w-[2px] h-[0.85em] bg-accent align-middle ml-0.5 animate-pulse" />
                                        </span>
                                    </p>
                                </div>
                                <div className="hidden sm:flex items-center gap-3">
                                    <InteractiveOrb state="idle" size={64} />
                                </div>
                            </div>
                        ) : (
                            <div className="flex flex-col md:flex-row md:items-center justify-between gap-8">
                                <div className="max-w-lg">
                                    <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full border border-edge bg-surface-2 text-ink-2 text-xs mb-5">
                                        <span className="w-1.5 h-1.5 rounded-full bg-accent" aria-hidden="true" />
                                        Real-time AI collaboration
                                    </div>
                                    <h1 className="text-3xl sm:text-4xl font-bold text-ink tracking-tight mb-3 leading-tight">
                                        Notes that think{' '}
                                        <span className="text-accent">together.</span>
                                    </h1>
                                    <p className="text-ink-2 text-base max-w-md leading-relaxed">
                                        Create, share and edit notes with your team — live, with built-in AI assistance.
                                    </p>
                                </div>
                                <div className="hidden md:flex items-center justify-center shrink-0">
                                    <MemoryGraphPreview />
                                </div>
                            </div>
                        )}
                    </AnimatedSection>

                    {/* ── Workspace Switcher (Logged-in users) ── */}
                    {isLoggedIn && (
                        <div className="mb-6 flex flex-col gap-3">
                            <div className="flex flex-wrap items-center gap-1.5">
                                <button
                                    onClick={() => setSelectedWorkspaceId('all')}
                                    className={`cursor-pointer px-3 py-1.5 rounded-full text-xs font-medium border transition-colors ${
                                        selectedWorkspaceId === 'all'
                                            ? 'bg-ink text-surface border-ink'
                                            : 'bg-surface-2 border-edge text-ink-2 hover:text-ink'
                                    }`}
                                >
                                    All Notes
                                </button>
                                <button
                                    onClick={() => setSelectedWorkspaceId('personal')}
                                    className={`cursor-pointer px-3 py-1.5 rounded-full text-xs font-medium border transition-colors ${
                                        selectedWorkspaceId === 'personal'
                                            ? 'bg-ink text-surface border-ink'
                                            : 'bg-surface-2 border-edge text-ink-2 hover:text-ink'
                                    }`}
                                >
                                    Personal
                                </button>
                                {workspaces.map((ws) => (
                                    <button
                                        key={ws._id}
                                        onClick={() => setSelectedWorkspaceId(ws._id)}
                                        className={`cursor-pointer px-3 py-1.5 rounded-full text-xs font-medium border transition-colors ${
                                            selectedWorkspaceId === ws._id
                                                ? 'bg-accent text-accent-fg border-accent'
                                                : 'bg-surface-2 border-edge text-ink-2 hover:text-ink'
                                        }`}
                                    >
                                        {ws.name}
                                    </button>
                                ))}
                                <button
                                    onClick={() => setShowWorkspaceModal(true)}
                                    className="cursor-pointer px-3 py-1.5 rounded-full text-xs font-medium border border-dashed border-ink-3 text-ink-2 hover:text-ink hover:border-ink"
                                >
                                    + Workspace
                                </button>
                            </div>

                            {wsDashboard && (
                                <GlassPanel className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                                    <div className="flex flex-wrap items-center gap-4 text-xs">
                                        <span className="font-semibold text-ink">
                                            {wsDashboard.domainProfile?.shortLabel}
                                        </span>
                                        <span className="text-ink-2">
                                            <strong className="text-ink">{wsDashboard.metrics.pendingTasks}</strong> pending tasks
                                        </span>
                                        <span className="text-ink-2">
                                            <strong className="text-ink">{wsDashboard.metrics.decisionsAwaitingReview}</strong> decisions awaiting review
                                        </span>
                                        <span className="text-ink-2">
                                            <strong className="text-ink">{wsDashboard.metrics.openBlockers + wsDashboard.metrics.potentialConflicts}</strong> blockers/conflicts
                                        </span>
                                    </div>
                                    <button
                                        onClick={() => navigate(`/workspace/${selectedWorkspaceId}/intelligence`)}
                                        className="cursor-pointer h-8 px-4 rounded-full text-xs font-semibold bg-accent text-accent-fg hover:bg-accent-hover self-start sm:self-auto"
                                    >
                                        Open Intelligence Hub →
                                    </button>
                                </GlassPanel>
                            )}
                        </div>
                    )}

                    {/* ── ActionBar ── */}
                    <ActionBar
                        onAuthRequired={() => handleAuthRequired(null)}
                        onCreate={async (title) => {
                            try {
                                setActionError('')
                                const workspaceIdPayload =
                                    selectedWorkspaceId !== 'all' && selectedWorkspaceId !== 'personal'
                                        ? selectedWorkspaceId
                                        : null
                                const res = await API.post('/notes', {
                                    title,
                                    content: '',
                                    ...(workspaceIdPayload ? { workspaceId: workspaceIdPayload } : {})
                                })
                                setNotes(prev => [res.data.note, ...prev])
                            } catch (err) {
                                if (err.response?.status === 401) {
                                    handleAuthRequired(null)
                                    return
                                }
                                setActionError(err.response?.data?.message || 'Unable to create note.')
                            }
                        }}
                        onJoin={async (roomId) => {
                            const normalizedRoomId = roomId.trim().toUpperCase()
                            if (!localStorage.getItem('token')) {
                                handleAuthRequired(normalizedRoomId); return
                            }
                            try {
                                setActionError('')
                                const res = await API.post('/notes/join', { roomId: normalizedRoomId })
                                navigate(`/editor/${res.data.roomId || normalizedRoomId}`)
                            } catch (err) {
                                if (err.response?.status === 401) {
                                    handleAuthRequired(normalizedRoomId)
                                    return
                                }
                                setActionError(err.response?.data?.message || 'Unable to join room.')
                            }
                        }}
                    />

                    {/* ── Search & Filters (Logged-in users) ── */}
                    {isLoggedIn && !loading && notes.length > 0 && (
                        <div className="mb-6 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                            <div className="relative flex-1 sm:max-w-xs">
                                <input
                                    type="text"
                                    value={searchQuery}
                                    onChange={(e) => setSearchQuery(e.target.value)}
                                    placeholder="Search notes or room codes…"
                                    className="w-full bg-surface-2 border border-edge text-ink placeholder-ink-3 rounded-xl px-3.5 py-2 text-xs outline-none focus:border-accent transition-colors"
                                />
                                {searchQuery && (
                                    <button
                                        onClick={() => setSearchQuery('')}
                                        className="cursor-pointer absolute right-2.5 top-1/2 -translate-y-1/2 text-ink-3 hover:text-ink text-xs"
                                        aria-label="Clear search"
                                    >
                                        ✕
                                    </button>
                                )}
                            </div>

                            <div className="flex items-center p-0.5 rounded-xl border border-edge bg-surface-2 self-start sm:self-auto">
                                {FILTERS.map((filter) => (
                                    <button
                                        key={filter.id}
                                        onClick={() => setActiveFilter(filter.id)}
                                        className={`cursor-pointer px-3 py-1.5 rounded-[10px] text-[11px] font-medium transition-all ${
                                            activeFilter === filter.id
                                                ? 'bg-surface text-ink shadow-xs'
                                                : 'text-ink-2 hover:text-ink'
                                        }`}
                                    >
                                        {filter.label}
                                    </button>
                                ))}
                            </div>
                        </div>
                    )}

                    {actionError && (
                        <div className="mb-6 flex items-center justify-between gap-3 px-4 py-2.5 rounded-xl bg-red-500/10 border border-red-500/20 text-red-500 text-xs">
                            <span>{actionError}</span>
                            <button
                                onClick={() => setActionError('')}
                                className="cursor-pointer text-red-500/80 hover:text-red-500 font-semibold"
                                aria-label="Dismiss error"
                            >
                                ✕
                            </button>
                        </div>
                    )}

                    {/* ── Notes area ── */}
                    {loading ? (
                        <div className="flex items-center gap-2.5 text-ink-3 text-sm">
                            <svg className="w-4 h-4 animate-spin" viewBox="0 0 24 24" fill="none">
                                <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" />
                                <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8v4l3-3-3-3v4a8 8 0 00-8 8h4z" />
                            </svg>
                            Loading…
                        </div>
                    ) : !isLoggedIn ? (
                        <AnimatedSection delayMs={80} className="pt-2 pb-8 space-y-6">
                            <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-2">
                                <div>
                                    <h2 className="text-lg font-semibold text-ink tracking-tight">
                                        Everything your team needs in one room
                                    </h2>
                                    <p className="text-sm text-ink-2 mt-0.5">
                                        Write together, discuss decisions, transcribe meetings, and recall context with RAG.
                                    </p>
                                </div>
                                <span className="text-xs text-ink-2 font-mono">
                                    ROOM → WRITE → DISCUSS → DECIDE
                                </span>
                            </div>

                            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                                {PREVIEW_FEATURES.map((feat) => (
                                    <DepthCard key={feat.id} className="p-5 flex flex-col gap-2">
                                        <span className="self-start text-[10px] font-semibold uppercase tracking-wider px-2 py-0.5 rounded-full bg-surface border border-edge text-accent">
                                            {feat.tag}
                                        </span>
                                        <h3 className="text-sm font-semibold text-ink">{feat.title}</h3>
                                        <p className="text-xs text-ink-2 leading-relaxed">{feat.description}</p>
                                    </DepthCard>
                                ))}
                            </div>

                            <div className="rounded-2xl border border-edge bg-surface-2 px-5 py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                                <p className="text-xs text-ink-2">
                                    Sign in to create rooms, view your notes, and collaborate with your team.
                                </p>
                                <button
                                    type="button"
                                    onClick={() => handleAuthRequired(null)}
                                    className="cursor-pointer min-h-[44px] px-5 rounded-full text-xs font-semibold bg-accent text-accent-fg hover:bg-accent-hover transition focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink self-start sm:self-auto"
                                >
                                    Sign in to start
                                </button>
                            </div>
                        </AnimatedSection>
                    ) : notes.length === 0 ? (
                        <div className="py-16 text-center">
                            <p className="text-ink-3 text-md">Start creating notes!</p>
                        </div>
                    ) : filteredNotes.length === 0 ? (
                        <div className="py-12 text-center space-y-2">
                            <p className="text-ink-2 text-sm">No notes match your search or filter.</p>
                            <button
                                onClick={() => { setSearchQuery(''); setActiveFilter('all') }}
                                className="cursor-pointer text-xs text-accent hover:underline"
                            >
                                Clear filters
                            </button>
                        </div>
                    ) : (
                        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                            {filteredNotes.map(note => (
                                <NoteCard
                                    key={note._id}
                                    note={note}
                                    currentUserId={currentUser?.id}
                                    onDelete={deleteNote}
                                />
                            ))}
                        </div>
                    )}
                </main>

                <Footer />

                <LoginModal
                    isOpen={showLoginModal}
                    onClose={() => { setShowLoginModal(false); setPendingRoomId(null); setRedirectPath(''); setLoginError('') }}
                    onSuccess={handleLoginSuccess}
                    pendingRoomId={pendingRoomId}
                    redirectPath={redirectPath}
                    initialError={loginError}
                />

                <WorkspaceModal
                    isOpen={showWorkspaceModal}
                    onClose={() => setShowWorkspaceModal(false)}
                    onSaved={(ws) => {
                        setSelectedWorkspaceId(ws._id)
                        fetchWorkspace()
                    }}
                />
            </div>
        </div>
    )
}

export default Dashboard
