import { useState, useEffect, useCallback, lazy, Suspense } from 'react'
import { useParams, useNavigate } from 'react-router-dom'
import Navbar from '../components/Navbar'
import Footer from '../components/Footer'
import WorkspaceModal from '../components/WorkspaceModal'
import socket from '../socket/socket'

const MemoryGraphView = lazy(() => import('../components/MemoryGraphView'))
const BriefingsView = lazy(() => import('../components/BriefingsView'))
const DecisionSimulatorView = lazy(() => import('../components/DecisionSimulatorView'))
const MeetingsView = lazy(() => import('../components/MeetingsView'))
const ProjectHealthView = lazy(() => import('../components/ProjectHealthView'))
import {
    getWorkspace,
    getWorkspaceDashboard,
    listTasks,
    createTask,
    updateTask,
    listDecisions,
    createDecision,
    updateDecision,
    listInsights,
    updateInsight,
    extractWorkspaceIntelligence,
    searchWorkspaceKnowledge,
    askWorkspaceAssistant,
    getWorkspaceConversation
} from '../api/intelligence'

const DECISION_STATUSES = ['proposed', 'confirmed', 'under_review', 'superseded', 'rejected']

function MetricCard({ label, value, highlight = false }) {
    return (
        <div className={`p-4 rounded-2xl border ${highlight ? 'bg-accent/5 border-accent/30' : 'bg-surface-2 border-edge'}`}>
            <div className="text-[11px] text-ink-2">{label}</div>
            <div className={`text-2xl font-bold mt-1 tracking-tight ${highlight ? 'text-accent' : 'text-ink'}`}>
                {value}
            </div>
        </div>
    )
}

function IntelligenceHub() {
    const { workspaceId } = useParams()
    const navigate = useNavigate()

    const [workspace, setWorkspace] = useState(null)
    const [domainProfile, setDomainProfile] = useState(null)
    const [dashboard, setDashboard] = useState(null)
    const [tasks, setTasks] = useState([])
    const [decisions, setDecisions] = useState([])
    const [insights, setInsights] = useState([])
    const [loading, setLoading] = useState(true)
    const [activeTab, setActiveTab] = useState('overview')
    const [error, setError] = useState('')
    const [statusMessage, setStatusMessage] = useState('')
    const [analyzing, setAnalyzing] = useState(false)
    const [showSettings, setShowSettings] = useState(false)
    const [copiedCode, setCopiedCode] = useState(false)

    // Filters
    const [taskFilter, setTaskFilter] = useState('all') // all | pending_review | overdue | unassigned | completed
    const [decisionSearch, setDecisionSearch] = useState('')
    const [decisionStatusFilter, setDecisionStatusFilter] = useState('all')
    const [insightTypeFilter, setInsightTypeFilter] = useState('all')

    // Manual creation forms
    const [newTaskTitle, setNewTaskTitle] = useState('')
    const [newTaskDue, setNewTaskDue] = useState('')
    const [newDecisionTitle, setNewDecisionTitle] = useState('')
    const [newDecisionReason, setNewDecisionReason] = useState('')

    // Knowledge & RAG Assistant
    const [searchQuery, setSearchQuery] = useState('')
    const [searchResults, setSearchResults] = useState([])
    const [searching, setSearching] = useState(false)
    const [chatMessages, setChatMessages] = useState([])
    const [chatQuestion, setChatQuestion] = useState('')
    const [asking, setAsking] = useState(false)

    const loadAll = useCallback(async () => {
        try {
            setError('')
            const [wsRes, dashRes, taskRes, decRes, insRes, convRes] = await Promise.all([
                getWorkspace(workspaceId),
                getWorkspaceDashboard(workspaceId),
                listTasks(workspaceId),
                listDecisions(workspaceId),
                listInsights(workspaceId),
                getWorkspaceConversation(workspaceId)
            ])
            setWorkspace(wsRes.data.workspace)
            setDomainProfile(wsRes.data.domainProfile)
            setDashboard(dashRes.data)
            setTasks(taskRes.data.tasks || [])
            setDecisions(decRes.data.decisions || [])
            setInsights(insRes.data.insights || [])
            setChatMessages(convRes.data.messages || [])
        } catch (err) {
            if (err.response?.status === 401) {
                navigate('/', { replace: true })
                return
            }
            setError(err.response?.data?.message || 'Unable to load workspace intelligence.')
        } finally {
            setLoading(false)
        }
    }, [workspaceId, navigate])

    useEffect(() => {
        loadAll()
    }, [loadAll])

    useEffect(() => {
        if (!workspaceId) return
        const token = localStorage.getItem('token')
        if (token && !socket.connected) {
            socket.auth = { token }
            socket.connect()
        }
        socket.emit('join-workspace', workspaceId)

        const handleLiveUpdate = () => {
            loadAll()
        }
        socket.on('intelligence:updated', handleLiveUpdate)
        socket.on('meeting:completed', handleLiveUpdate)
        socket.on('graph:updated', handleLiveUpdate)

        return () => {
            socket.emit('leave-workspace', workspaceId)
            socket.off('intelligence:updated', handleLiveUpdate)
            socket.off('meeting:completed', handleLiveUpdate)
            socket.off('graph:updated', handleLiveUpdate)
        }
    }, [workspaceId, loadAll])

    const runAnalysis = async (force = false) => {
        setAnalyzing(true)
        setError('')
        setStatusMessage('')
        try {
            const res = await extractWorkspaceIntelligence(workspaceId, { force })
            const t = res.data.totals || {}
            setStatusMessage(
                `Analysis complete (${res.data.mode}): +${t.tasksCreated || 0} tasks, +${t.decisionsCreated || 0} decisions, +${t.insightsCreated || 0} blockers/conflicts, ${t.chunksIndexed || 0} chunks indexed.`
            )
            await loadAll()
        } catch (err) {
            setError(err.response?.data?.message || 'Unable to analyze workspace notes.')
        } finally {
            setAnalyzing(false)
        }
    }

    const handleTaskUpdate = async (taskId, payload) => {
        try {
            await updateTask(workspaceId, taskId, payload)
            await loadAll()
        } catch (err) {
            setError(err.response?.data?.message || 'Unable to update task.')
        }
    }

    const handleAddTask = async (e) => {
        e.preventDefault()
        if (!newTaskTitle.trim()) return
        try {
            await createTask(workspaceId, {
                title: newTaskTitle.trim(),
                dueDate: newTaskDue || null
            })
            setNewTaskTitle('')
            setNewTaskDue('')
            await loadAll()
        } catch (err) {
            setError(err.response?.data?.message || 'Unable to create task.')
        }
    }

    const handleDecisionUpdate = async (decisionId, payload) => {
        try {
            await updateDecision(workspaceId, decisionId, payload)
            await loadAll()
        } catch (err) {
            setError(err.response?.data?.message || 'Unable to update decision.')
        }
    }

    const handleAddDecision = async (e) => {
        e.preventDefault()
        if (!newDecisionTitle.trim()) return
        try {
            await createDecision(workspaceId, {
                title: newDecisionTitle.trim(),
                reasoning: newDecisionReason.trim(),
                status: 'proposed'
            })
            setNewDecisionTitle('')
            setNewDecisionReason('')
            await loadAll()
        } catch (err) {
            setError(err.response?.data?.message || 'Unable to log decision.')
        }
    }

    const handleInsightUpdate = async (insightId, payload) => {
        try {
            await updateInsight(workspaceId, insightId, payload)
            await loadAll()
        } catch (err) {
            setError(err.response?.data?.message || 'Unable to update insight.')
        }
    }

    const handleSearch = async (e) => {
        e.preventDefault()
        if (!searchQuery.trim()) return
        setSearching(true)
        setError('')
        try {
            const res = await searchWorkspaceKnowledge(workspaceId, searchQuery.trim())
            setSearchResults(res.data.results || [])
        } catch (err) {
            setError(err.response?.data?.message || 'Unable to search knowledge.')
        } finally {
            setSearching(false)
        }
    }

    const handleAsk = async (customQ) => {
        const q = (customQ ?? chatQuestion).trim()
        if (!q || asking) return
        setAsking(true)
        setError('')
        if (!customQ) setChatQuestion('')
        const userEntry = { role: 'user', content: q, citations: [] }
        setChatMessages((prev) => [...prev, userEntry])
        try {
            const res = await askWorkspaceAssistant(workspaceId, {
                question: q,
                history: chatMessages.slice(-6).map((m) => ({ role: m.role, content: m.content }))
            })
            setChatMessages((prev) => [
                ...prev,
                { role: 'assistant', content: res.data.answer, citations: res.data.citations || [] }
            ])
        } catch (err) {
            setError(err.response?.data?.message || 'Unable to query workspace assistant.')
        } finally {
            setAsking(false)
        }
    }

    if (loading) {
        return (
            <div className="min-h-screen bg-surface text-ink flex flex-col">
                <Navbar />
                <div className="flex-1 flex items-center justify-center text-ink-2 text-sm">
                    Loading workspace intelligence…
                </div>
            </div>
        )
    }

    const enabled = workspace?.enabledModules || { tasks: true, decisions: true, conflicts: true, knowledge: true }
    const tabs = [
        { id: 'overview', label: 'Overview', show: true },
        { id: 'briefings', label: 'Activity & Briefings', show: true },
        { id: 'tasks', label: domainProfile?.taskLabel || 'Tasks', show: enabled.tasks },
        { id: 'decisions', label: domainProfile?.decisionLabel || 'Decisions', show: enabled.decisions },
        { id: 'conflicts', label: domainProfile?.insightLabel || 'Blockers & Conflicts', show: enabled.conflicts },
        { id: 'knowledge', label: 'Knowledge & AI', show: enabled.knowledge },
        { id: 'graph', label: 'Memory Graph', show: true },
        { id: 'meetings', label: 'Meetings', show: true },
        { id: 'simulator', label: 'Decision Simulator', show: true },
        { id: 'health', label: 'Project Health', show: true }
    ].filter((t) => t.show)

    const nowMs = Date.now()
    const visibleTasks = tasks.filter((t) => {
        if (taskFilter === 'pending_review') return t.approvalStatus === 'pending_review'
        if (taskFilter === 'unassigned') return !t.assignedTo && !t.assignedNameMentioned && t.status !== 'completed'
        if (taskFilter === 'overdue') return t.dueDate && new Date(t.dueDate).getTime() < nowMs && t.status !== 'completed' && t.approvalStatus !== 'rejected'
        if (taskFilter === 'completed') return t.status === 'completed'
        return t.approvalStatus !== 'rejected'
    })

    const visibleDecisions = decisions.filter((d) => {
        if (decisionStatusFilter !== 'all' && d.status !== decisionStatusFilter) return false
        if (!decisionSearch.trim()) return true
        const q = decisionSearch.toLowerCase()
        return `${d.title} ${d.description} ${d.reasoning} ${d.supportingEvidence}`.toLowerCase().includes(q)
    })

    const visibleInsights = insights.filter((ins) => {
        if (insightTypeFilter !== 'all' && ins.type !== insightTypeFilter) return false
        return true
    })

    return (
        <div className="min-h-screen bg-surface text-ink flex flex-col">
            <Navbar />

            <main className="flex-1 max-w-6xl mx-auto w-full px-5 sm:px-6 py-8">
                {/* Header */}
                <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 mb-6">
                    <div>
                        <button
                            onClick={() => navigate('/')}
                            className="cursor-pointer text-xs text-ink-2 hover:text-ink mb-2 inline-flex items-center gap-1"
                        >
                            ← Back to Workspace
                        </button>
                        <div className="flex flex-wrap items-center gap-2.5">
                            <h1 className="text-2xl font-bold tracking-tight text-ink">
                                {workspace?.name || 'Workspace'}
                            </h1>
                            {domainProfile && (
                                <span className="text-[11px] px-2.5 py-0.5 rounded-full bg-accent/10 border border-accent/25 text-accent font-medium">
                                    {domainProfile.label}
                                </span>
                            )}
                        </div>
                        {workspace?.description && (
                            <p className="text-xs text-ink-2 mt-1">{workspace.description}</p>
                        )}
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                        {workspace?.inviteCode && (
                            <button
                                onClick={() => {
                                    navigator.clipboard.writeText(workspace.inviteCode)
                                    setCopiedCode(true)
                                    setTimeout(() => setCopiedCode(false), 1800)
                                }}
                                className="cursor-pointer h-9 px-3 rounded-xl border border-edge bg-surface-2 text-xs font-mono text-ink-2 hover:text-ink hover:border-ink-3"
                                title="Copy workspace invite code"
                            >
                                {copiedCode ? 'Copied!' : `Code: ${workspace.inviteCode}`}
                            </button>
                        )}
                        <button
                            onClick={() => setShowSettings(true)}
                            className="cursor-pointer h-9 px-3 rounded-xl border border-edge bg-surface-2 text-xs text-ink hover:border-ink-3"
                        >
                            Settings
                        </button>
                        <button
                            onClick={() => runAnalysis(false)}
                            disabled={analyzing}
                            className="cursor-pointer h-9 px-4 rounded-xl bg-accent text-accent-fg text-xs font-semibold hover:bg-accent-hover disabled:opacity-40"
                        >
                            {analyzing ? 'Analyzing…' : 'Analyze Notes'}
                        </button>
                    </div>
                </div>

                {/* Feedback banners */}
                {statusMessage && (
                    <div className="mb-4 px-4 py-2.5 rounded-xl bg-green-500/10 border border-green-500/20 text-green-700 text-xs flex justify-between gap-2">
                        <span>{statusMessage}</span>
                        <button onClick={() => setStatusMessage('')} className="cursor-pointer font-semibold">✕</button>
                    </div>
                )}
                {error && (
                    <div className="mb-4 px-4 py-2.5 rounded-xl bg-red-500/10 border border-red-500/20 text-red-500 text-xs flex justify-between gap-2">
                        <span>{error}</span>
                        <button onClick={() => setError('')} className="cursor-pointer font-semibold">✕</button>
                    </div>
                )}

                {/* Tabs */}
                <div className="flex flex-wrap gap-1.5 border-b border-edge pb-3 mb-6">
                    {tabs.map((tab) => (
                        <button
                            key={tab.id}
                            onClick={() => setActiveTab(tab.id)}
                            className={`cursor-pointer px-3.5 py-2 rounded-xl text-xs font-medium transition-colors ${
                                activeTab === tab.id
                                    ? 'bg-accent text-accent-fg'
                                    : 'bg-surface-2 border border-edge text-ink-2 hover:text-ink'
                            }`}
                        >
                            {tab.label}
                        </button>
                    ))}
                </div>

                {/* ── TAB: OVERVIEW ── */}
                {activeTab === 'overview' && dashboard && (
                    <div className="space-y-6">
                        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                            <MetricCard label="Workspace Notes" value={dashboard.metrics.totalNotes} />
                            {enabled.tasks && (
                                <MetricCard
                                    label="Pending Tasks"
                                    value={dashboard.metrics.pendingTasks}
                                />
                            )}
                            {enabled.tasks && (
                                <MetricCard
                                    label="Tasks Awaiting Review"
                                    value={dashboard.metrics.pendingTaskReviews}
                                    highlight={dashboard.metrics.pendingTaskReviews > 0}
                                />
                            )}
                            {enabled.tasks && (
                                <MetricCard
                                    label="Overdue Tasks"
                                    value={dashboard.metrics.overdueTasks}
                                    highlight={dashboard.metrics.overdueTasks > 0}
                                />
                            )}
                            {enabled.decisions && (
                                <MetricCard
                                    label="Decisions Awaiting Review"
                                    value={dashboard.metrics.decisionsAwaitingReview}
                                />
                            )}
                            {enabled.conflicts && (
                                <MetricCard
                                    label="Open Blockers"
                                    value={dashboard.metrics.openBlockers}
                                    highlight={dashboard.metrics.openBlockers > 0}
                                />
                            )}
                            {enabled.conflicts && (
                                <MetricCard
                                    label="Potential Conflicts"
                                    value={dashboard.metrics.potentialConflicts}
                                    highlight={dashboard.metrics.potentialConflicts > 0}
                                />
                            )}
                            {enabled.knowledge && (
                                <MetricCard label="Indexed Knowledge Chunks" value={dashboard.metrics.indexedChunks} />
                            )}
                        </div>

                        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                            <div className="p-5 rounded-2xl bg-surface-2 border border-edge">
                                <h3 className="text-sm font-semibold text-ink mb-3">Recent Decisions</h3>
                                {dashboard.recentDecisions.length === 0 ? (
                                    <p className="text-xs text-ink-3">No decisions tracked yet. Click “Analyze Notes” to extract intelligence.</p>
                                ) : (
                                    <div className="space-y-2.5">
                                        {dashboard.recentDecisions.map((d) => (
                                            <div key={d._id} className="p-3 rounded-xl bg-surface border border-edge">
                                                <div className="flex items-center justify-between gap-2">
                                                    <span className="text-xs font-medium text-ink">{d.title}</span>
                                                    <span className="text-[10px] px-2 py-0.5 rounded-full bg-surface-2 border border-edge text-ink-2">
                                                        {d.status}
                                                    </span>
                                                </div>
                                                <button
                                                    onClick={() => navigate(`/editor/${d.sourceRoomId}`)}
                                                    className="cursor-pointer text-[10px] text-accent mt-1 hover:underline"
                                                >
                                                    Open source note #{d.sourceRoomId}
                                                </button>
                                            </div>
                                        ))}
                                    </div>
                                )}
                            </div>

                            <div className="p-5 rounded-2xl bg-surface-2 border border-edge">
                                <h3 className="text-sm font-semibold text-ink mb-3">Recent Analysis Jobs</h3>
                                {dashboard.recentJobs.length === 0 ? (
                                    <p className="text-xs text-ink-3">No AI extraction jobs have run yet.</p>
                                ) : (
                                    <div className="space-y-2">
                                        {dashboard.recentJobs.map((job) => (
                                            <div key={job._id} className="p-3 rounded-xl bg-surface border border-edge flex items-center justify-between gap-2 text-xs">
                                                <div>
                                                    <span className="font-medium text-ink">{job.status}</span>
                                                    <span className="text-ink-2 ml-2">({job.mode})</span>
                                                </div>
                                                <div className="text-[10px] text-ink-2">
                                                    +{job.summary?.tasksCreated || 0}T · +{job.summary?.decisionsCreated || 0}D · +{job.summary?.insightsCreated || 0}I
                                                </div>
                                            </div>
                                        ))}
                                    </div>
                                )}
                            </div>
                        </div>
                    </div>
                )}

                {/* ── TAB: TASKS ── */}
                {activeTab === 'tasks' && (
                    <div className="space-y-4">
                        <form onSubmit={handleAddTask} className="flex flex-col sm:flex-row gap-2">
                            <input
                                type="text"
                                value={newTaskTitle}
                                onChange={(e) => setNewTaskTitle(e.target.value)}
                                placeholder="Add a task manually…"
                                className="flex-1 bg-surface-2 border border-edge text-ink rounded-xl px-3.5 py-2 text-xs outline-none focus:border-accent"
                            />
                            <input
                                type="date"
                                value={newTaskDue}
                                onChange={(e) => setNewTaskDue(e.target.value)}
                                className="bg-surface-2 border border-edge text-ink rounded-xl px-3 py-2 text-xs outline-none focus:border-accent"
                            />
                            <button
                                type="submit"
                                className="cursor-pointer h-9 px-4 rounded-xl bg-accent text-accent-fg text-xs font-semibold hover:bg-accent-hover"
                            >
                                Add Task
                            </button>
                        </form>

                        <div className="flex flex-wrap gap-1.5">
                            {[
                                { id: 'all', label: 'All Active' },
                                { id: 'pending_review', label: 'Awaiting Confirmation' },
                                { id: 'overdue', label: 'Overdue' },
                                { id: 'unassigned', label: 'Unassigned' },
                                { id: 'completed', label: 'Completed' }
                            ].map((f) => (
                                <button
                                    key={f.id}
                                    onClick={() => setTaskFilter(f.id)}
                                    className={`cursor-pointer px-3 py-1 rounded-full text-[11px] border ${
                                        taskFilter === f.id
                                            ? 'bg-accent text-accent-fg border-accent'
                                            : 'bg-surface-2 border-edge text-ink-2 hover:text-ink'
                                    }`}
                                >
                                    {f.label}
                                </button>
                            ))}
                        </div>

                        {visibleTasks.length === 0 ? (
                            <div className="py-12 text-center text-xs text-ink-3 bg-surface-2 border border-edge rounded-2xl">
                                No tasks found in this view.
                            </div>
                        ) : (
                            <div className="space-y-2.5">
                                {visibleTasks.map((task) => {
                                    const isOverdue = task.dueDate && new Date(task.dueDate).getTime() < nowMs && task.status !== 'completed'
                                    return (
                                        <div key={task._id} className="p-4 rounded-2xl bg-surface-2 border border-edge space-y-2">
                                            <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-2">
                                                <div>
                                                    <div className="flex flex-wrap items-center gap-2">
                                                        <span className="text-sm font-semibold text-ink">{task.title}</span>
                                                        {task.approvalStatus === 'pending_review' && (
                                                            <span className="text-[10px] px-2 py-0.5 rounded-full bg-amber-500/15 text-amber-700 border border-amber-500/30">
                                                                Needs Confirmation
                                                            </span>
                                                        )}
                                                        {isOverdue && (
                                                            <span className="text-[10px] px-2 py-0.5 rounded-full bg-red-500/10 text-red-500 border border-red-500/20">
                                                                Overdue
                                                            </span>
                                                        )}
                                                        {task.assignedNameMentioned && (
                                                            <span className="text-[10px] px-2 py-0.5 rounded-full bg-surface border border-edge text-ink-2">
                                                                Mentioned: {task.assignedNameMentioned}
                                                            </span>
                                                        )}
                                                        {task.dueDateText && (
                                                            <span className="text-[10px] text-ink-2">
                                                                Due: {task.dueDateText}
                                                            </span>
                                                        )}
                                                    </div>
                                                    {task.supportingText && (
                                                        <p className="text-[11px] text-ink-2 mt-1.5 italic border-l-2 border-edge pl-2.5">
                                                            “{task.supportingText}”
                                                        </p>
                                                    )}
                                                </div>

                                                <div className="flex flex-wrap items-center gap-2 shrink-0">
                                                    {task.approvalStatus === 'pending_review' ? (
                                                        <>
                                                            <button
                                                                onClick={() => handleTaskUpdate(task._id, { approvalStatus: 'approved' })}
                                                                className="cursor-pointer px-3 py-1 rounded-lg bg-green-600 text-white text-[11px] font-medium"
                                                            >
                                                                Approve
                                                            </button>
                                                            <button
                                                                onClick={() => handleTaskUpdate(task._id, { approvalStatus: 'rejected' })}
                                                                className="cursor-pointer px-3 py-1 rounded-lg border border-edge bg-surface text-ink-2 hover:text-red-500 text-[11px]"
                                                            >
                                                                Reject
                                                            </button>
                                                        </>
                                                    ) : (
                                                        <select
                                                            value={task.status}
                                                            onChange={(e) => handleTaskUpdate(task._id, { status: e.target.value })}
                                                            className="bg-surface border border-edge rounded-lg px-2 py-1 text-[11px] text-ink outline-none"
                                                        >
                                                            <option value="pending">Pending</option>
                                                            <option value="in_progress">In Progress</option>
                                                            <option value="blocked">Blocked</option>
                                                            <option value="completed">Completed</option>
                                                        </select>
                                                    )}
                                                </div>
                                            </div>

                                            <div className="flex items-center justify-between text-[10px] text-ink-3 pt-1">
                                                <button
                                                    onClick={() => navigate(`/editor/${task.sourceRoomId}`)}
                                                    className="cursor-pointer text-accent hover:underline"
                                                >
                                                    Source note: #{task.sourceRoomId}
                                                </button>
                                                <span>
                                                    Confidence: {Math.round((task.aiConfidence || 0) * 100)}% · {task.sourceType}
                                                </span>
                                            </div>
                                        </div>
                                    )
                                })}
                            </div>
                        )}
                    </div>
                )}

                {/* ── TAB: DECISIONS ── */}
                {activeTab === 'decisions' && (
                    <div className="space-y-4">
                        <form onSubmit={handleAddDecision} className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                            <input
                                type="text"
                                value={newDecisionTitle}
                                onChange={(e) => setNewDecisionTitle(e.target.value)}
                                placeholder="Decision title…"
                                className="bg-surface-2 border border-edge text-ink rounded-xl px-3.5 py-2 text-xs outline-none focus:border-accent"
                            />
                            <input
                                type="text"
                                value={newDecisionReason}
                                onChange={(e) => setNewDecisionReason(e.target.value)}
                                placeholder="Reasoning (optional)…"
                                className="bg-surface-2 border border-edge text-ink rounded-xl px-3.5 py-2 text-xs outline-none focus:border-accent"
                            />
                            <button
                                type="submit"
                                className="cursor-pointer h-9 px-4 rounded-xl bg-accent text-accent-fg text-xs font-semibold hover:bg-accent-hover"
                            >
                                Log Decision
                            </button>
                        </form>

                        <div className="flex flex-col sm:flex-row gap-2">
                            <input
                                type="text"
                                value={decisionSearch}
                                onChange={(e) => setDecisionSearch(e.target.value)}
                                placeholder="Search decision history…"
                                className="flex-1 bg-surface-2 border border-edge text-ink rounded-xl px-3.5 py-2 text-xs outline-none focus:border-accent"
                            />
                            <select
                                value={decisionStatusFilter}
                                onChange={(e) => setDecisionStatusFilter(e.target.value)}
                                className="bg-surface-2 border border-edge text-ink rounded-xl px-3 py-2 text-xs outline-none"
                            >
                                <option value="all">All Statuses</option>
                                {DECISION_STATUSES.map((s) => (
                                    <option key={s} value={s}>{s.replace('_', ' ')}</option>
                                ))}
                            </select>
                        </div>

                        {visibleDecisions.length === 0 ? (
                            <div className="py-12 text-center text-xs text-ink-3 bg-surface-2 border border-edge rounded-2xl">
                                No decisions recorded yet.
                            </div>
                        ) : (
                            <div className="space-y-3">
                                {visibleDecisions.map((d) => (
                                    <div key={d._id} className="p-4 rounded-2xl bg-surface-2 border border-edge space-y-2">
                                        <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-2">
                                            <div>
                                                <div className="flex flex-wrap items-center gap-2">
                                                    <h3 className="text-sm font-semibold text-ink">{d.title}</h3>
                                                    <span className="text-[10px] px-2 py-0.5 rounded-full bg-surface border border-edge text-ink-2">
                                                        {d.status}
                                                    </span>
                                                    {d.approvalStatus === 'pending_review' && (
                                                        <span className="text-[10px] px-2 py-0.5 rounded-full bg-amber-500/15 text-amber-700 border border-amber-500/30">
                                                            Needs Review
                                                        </span>
                                                    )}
                                                </div>
                                                {d.reasoning && (
                                                    <p className="text-xs text-ink mt-1.5"><span className="font-medium">Reasoning:</span> {d.reasoning}</p>
                                                )}
                                                {d.rejectedAlternatives?.length > 0 && (
                                                    <p className="text-[11px] text-ink-2 mt-1">
                                                        Rejected alternatives: {d.rejectedAlternatives.join(', ')}
                                                    </p>
                                                )}
                                                {d.supportingEvidence && (
                                                    <p className="text-[11px] text-ink-2 mt-1.5 italic border-l-2 border-edge pl-2.5">
                                                        “{d.supportingEvidence}”
                                                    </p>
                                                )}
                                            </div>
                                            <div className="flex items-center gap-2 shrink-0">
                                                <select
                                                    value={d.status}
                                                    onChange={(e) => handleDecisionUpdate(d._id, { status: e.target.value, approvalStatus: 'approved' })}
                                                    className="bg-surface border border-edge rounded-lg px-2 py-1 text-[11px] text-ink outline-none"
                                                >
                                                    {DECISION_STATUSES.map((s) => (
                                                        <option key={s} value={s}>{s.replace('_', ' ')}</option>
                                                    ))}
                                                </select>
                                            </div>
                                        </div>
                                        <div className="flex items-center justify-between text-[10px] text-ink-3 pt-1">
                                            <button
                                                onClick={() => navigate(`/editor/${d.sourceRoomId}`)}
                                                className="cursor-pointer text-accent hover:underline"
                                            >
                                                Source note: #{d.sourceRoomId}
                                            </button>
                                            <span>{new Date(d.decisionDate).toLocaleDateString()} · Confidence: {Math.round((d.aiConfidence || 0) * 100)}%</span>
                                        </div>
                                    </div>
                                ))}
                            </div>
                        )}
                    </div>
                )}

                {/* ── TAB: BLOCKERS & CONFLICTS ── */}
                {activeTab === 'conflicts' && (
                    <div className="space-y-4">
                        <div className="flex flex-wrap gap-1.5">
                            {['all', 'conflict', 'blocker', 'risk', 'dependency'].map((type) => (
                                <button
                                    key={type}
                                    onClick={() => setInsightTypeFilter(type)}
                                    className={`cursor-pointer px-3 py-1 rounded-full text-[11px] border capitalize ${
                                        insightTypeFilter === type
                                            ? 'bg-accent text-accent-fg border-accent'
                                            : 'bg-surface-2 border-edge text-ink-2 hover:text-ink'
                                    }`}
                                >
                                    {type}
                                </button>
                            ))}
                        </div>

                        {visibleInsights.length === 0 ? (
                            <div className="py-12 text-center text-xs text-ink-3 bg-surface-2 border border-edge rounded-2xl">
                                No blockers, risks, or conflicts detected yet.
                            </div>
                        ) : (
                            <div className="space-y-3">
                                {visibleInsights.map((ins) => (
                                    <div key={ins._id} className="p-4 rounded-2xl bg-surface-2 border border-edge space-y-2">
                                        <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-2">
                                            <div>
                                                <div className="flex flex-wrap items-center gap-2">
                                                    <span className={`text-[10px] px-2 py-0.5 rounded-full uppercase font-semibold ${
                                                        ins.severity === 'high'
                                                            ? 'bg-red-500/15 text-red-600'
                                                            : 'bg-amber-500/15 text-amber-700'
                                                    }`}>
                                                        {ins.type} · {ins.severity}
                                                    </span>
                                                    <h3 className="text-sm font-semibold text-ink">{ins.title}</h3>
                                                </div>
                                                <p className="text-xs text-ink-2 mt-1.5 leading-relaxed">{ins.description}</p>
                                                {ins.supportingEvidence && (
                                                    <p className="text-[11px] text-ink-2 mt-1.5 italic border-l-2 border-edge pl-2.5">
                                                        “{ins.supportingEvidence}”
                                                    </p>
                                                )}
                                                {ins.relatedDecision && (
                                                    <div className="mt-2 p-2 rounded-lg bg-surface border border-edge text-[11px]">
                                                        <span className="font-medium text-ink">Related decision:</span> {ins.relatedDecision.title}{' '}
                                                        <button
                                                            onClick={() => navigate(`/editor/${ins.relatedDecision.sourceRoomId}`)}
                                                            className="cursor-pointer text-accent hover:underline ml-1"
                                                        >
                                                            (#{ins.relatedDecision.sourceRoomId})
                                                        </button>
                                                    </div>
                                                )}
                                            </div>
                                            <div className="flex flex-wrap gap-1.5 shrink-0">
                                                {ins.status !== 'resolved' && (
                                                    <button
                                                        onClick={() => handleInsightUpdate(ins._id, { status: 'resolved', approvalStatus: 'confirmed' })}
                                                        className="cursor-pointer px-2.5 py-1 rounded-lg bg-green-600 text-white text-[11px]"
                                                    >
                                                        Resolve
                                                    </button>
                                                )}
                                                {ins.status !== 'dismissed' && (
                                                    <button
                                                        onClick={() => handleInsightUpdate(ins._id, { status: 'dismissed', approvalStatus: 'dismissed' })}
                                                        className="cursor-pointer px-2.5 py-1 rounded-lg border border-edge bg-surface text-ink-2 hover:text-ink text-[11px]"
                                                    >
                                                        Dismiss
                                                    </button>
                                                )}
                                            </div>
                                        </div>
                                        <div className="flex items-center justify-between text-[10px] text-ink-3 pt-1">
                                            <button
                                                onClick={() => navigate(`/editor/${ins.sourceRoomId}`)}
                                                className="cursor-pointer text-accent hover:underline"
                                            >
                                                Source note: #{ins.sourceRoomId}
                                            </button>
                                            <span>Status: {ins.status} · Confidence: {Math.round((ins.aiConfidence || 0) * 100)}%</span>
                                        </div>
                                    </div>
                                ))}
                            </div>
                        )}
                    </div>
                )}

                {/* ── TAB: KNOWLEDGE & AI ASSISTANT ── */}
                {activeTab === 'knowledge' && (
                    <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
                        {/* Semantic Search */}
                        <div className="p-5 rounded-2xl bg-surface-2 border border-edge flex flex-col gap-4">
                            <div>
                                <h3 className="text-sm font-semibold text-ink">Knowledge Search</h3>
                                <p className="text-[11px] text-ink-2">
                                    Search across authorized notes, decisions, tasks & insights in this workspace.
                                </p>
                            </div>
                            <form onSubmit={handleSearch} className="flex gap-2">
                                <input
                                    type="text"
                                    value={searchQuery}
                                    onChange={(e) => setSearchQuery(e.target.value)}
                                    placeholder="e.g. authentication architecture, database…"
                                    className="flex-1 bg-surface border border-edge text-ink rounded-xl px-3 py-2 text-xs outline-none focus:border-accent"
                                />
                                <button
                                    type="submit"
                                    disabled={searching}
                                    className="cursor-pointer px-4 rounded-xl bg-accent text-accent-fg text-xs font-semibold hover:bg-accent-hover disabled:opacity-40"
                                >
                                    {searching ? '…' : 'Search'}
                                </button>
                            </form>

                            <div className="space-y-2.5 max-h-96 overflow-y-auto">
                                {searchResults.length === 0 ? (
                                    <p className="text-xs text-ink-3 text-center py-6">
                                        Enter a query to retrieve matching passages with citations.
                                    </p>
                                ) : (
                                    searchResults.map((item, idx) => (
                                        <div key={idx} className="p-3 rounded-xl bg-surface border border-edge space-y-1">
                                            <div className="flex items-center justify-between gap-2">
                                                <span className="text-xs font-semibold text-ink">{item.title}</span>
                                                <span className="text-[10px] px-2 py-0.5 rounded-full bg-surface-2 text-ink-2">
                                                    {item.type} · {item.retrievalMethod}
                                                </span>
                                            </div>
                                            <p className="text-[11px] text-ink-2 leading-relaxed">{item.snippet}</p>
                                            {item.roomId && (
                                                <button
                                                    onClick={() => navigate(`/editor/${item.roomId}`)}
                                                    className="cursor-pointer text-[10px] text-accent hover:underline"
                                                >
                                                    Open note #{item.roomId}
                                                </button>
                                            )}
                                        </div>
                                    ))
                                )}
                            </div>
                        </div>

                        {/* Evidence-backed Workspace Assistant */}
                        <div className="p-5 rounded-2xl bg-surface-2 border border-edge flex flex-col gap-3 max-h-[540px]">
                            <div>
                                <h3 className="text-sm font-semibold text-ink">Workspace AI Assistant</h3>
                                <p className="text-[11px] text-ink-2">
                                    Evidence-backed Q&A strictly scoped to {workspace?.name}.
                                </p>
                            </div>

                            <div className="flex-1 overflow-y-auto space-y-2.5 pr-1">
                                {chatMessages.length === 0 ? (
                                    <div className="space-y-1.5 py-2">
                                        {[
                                            'What are our current project blockers?',
                                            'Show me unassigned tasks.',
                                            'What decisions are still pending?'
                                        ].map((prompt) => (
                                            <button
                                                key={prompt}
                                                onClick={() => handleAsk(prompt)}
                                                className="cursor-pointer w-full text-left px-3 py-2 rounded-xl bg-surface border border-edge text-xs text-ink-2 hover:text-ink hover:border-ink-3"
                                            >
                                                {prompt}
                                            </button>
                                        ))}
                                    </div>
                                ) : (
                                    chatMessages.map((msg, i) => (
                                        <div
                                            key={i}
                                            className={`p-3 rounded-xl text-xs leading-relaxed whitespace-pre-wrap ${
                                                msg.role === 'user'
                                                    ? 'bg-accent text-accent-fg ml-8'
                                                    : 'bg-surface border border-edge text-ink mr-4'
                                            }`}
                                        >
                                            {msg.content}
                                            {msg.citations?.length > 0 && (
                                                <div className="mt-2 pt-2 border-t border-edge flex flex-wrap gap-1.5">
                                                    {msg.citations.slice(0, 5).map((c, ci) => (
                                                        <button
                                                            key={ci}
                                                            onClick={() => c.roomId && navigate(`/editor/${c.roomId}`)}
                                                            className="cursor-pointer text-[10px] px-2 py-0.5 rounded-full bg-surface-2 border border-edge text-accent hover:border-accent"
                                                        >
                                                            [S{ci + 1}] {c.title?.slice(0, 28)}
                                                        </button>
                                                    ))}
                                                </div>
                                            )}
                                        </div>
                                    ))
                                )}
                            </div>

                            <div className="flex gap-2 pt-2 border-t border-edge">
                                <input
                                    type="text"
                                    value={chatQuestion}
                                    onChange={(e) => setChatQuestion(e.target.value)}
                                    onKeyDown={(e) => { if (e.key === 'Enter') handleAsk() }}
                                    placeholder="Ask about decisions, tasks, blockers…"
                                    className="flex-1 bg-surface border border-edge text-ink rounded-xl px-3 py-2 text-xs outline-none focus:border-accent"
                                />
                                <button
                                    onClick={() => handleAsk()}
                                    disabled={asking || !chatQuestion.trim()}
                                    className="cursor-pointer px-4 rounded-xl bg-accent text-accent-fg text-xs font-semibold hover:bg-accent-hover disabled:opacity-40"
                                >
                                    {asking ? '…' : 'Ask'}
                                </button>
                            </div>
                        </div>
                    </div>
                )}

                {activeTab === 'briefings' && (
                    <Suspense fallback={<div className="p-8 text-center text-xs text-ink-2">Loading Briefings...</div>}>
                        <BriefingsView workspaceId={workspaceId} />
                    </Suspense>
                )}

                {activeTab === 'graph' && (
                    <Suspense fallback={<div className="p-8 text-center text-xs text-ink-2">Loading Memory Graph...</div>}>
                        <MemoryGraphView workspaceId={workspaceId} />
                    </Suspense>
                )}

                {activeTab === 'meetings' && (
                    <Suspense fallback={<div className="p-8 text-center text-xs text-ink-2">Loading Meetings...</div>}>
                        <MeetingsView workspaceId={workspaceId} onReviewed={loadAll} />
                    </Suspense>
                )}

                {activeTab === 'simulator' && (
                    <Suspense fallback={<div className="p-8 text-center text-xs text-ink-2">Loading Decision Simulator...</div>}>
                        <DecisionSimulatorView workspaceId={workspaceId} decisions={decisions} />
                    </Suspense>
                )}

                {activeTab === 'health' && (
                    <Suspense fallback={<div className="p-8 text-center text-xs text-ink-2">Loading Project Health Radar...</div>}>
                        <ProjectHealthView workspaceId={workspaceId} />
                    </Suspense>
                )}
            </main>

            <Footer />

            <WorkspaceModal
                isOpen={showSettings}
                onClose={() => setShowSettings(false)}
                editingWorkspace={workspace}
                onSaved={() => loadAll()}
            />
        </div>
    )
}

export default IntelligenceHub
