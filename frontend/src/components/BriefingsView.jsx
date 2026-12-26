import { useState, useEffect, useCallback } from 'react'
import { useNavigate } from 'react-router-dom'
import { getWorkspaceBriefing, markBriefingRead } from '../api/platform'

const FILTERS = [
    { id: 'all', label: 'All' },
    { id: 'my_tasks', label: 'My Tasks' },
    { id: 'decisions', label: 'Decisions' },
    { id: 'blockers', label: 'Blockers' },
    { id: 'discussions', label: 'Discussions' }
]

export default function BriefingsView({ workspaceId }) {
    const navigate = useNavigate()
    const [briefing, setBriefing] = useState(null)
    const [filter, setFilter] = useState('all')
    const [loading, setLoading] = useState(true)
    const [error, setError] = useState('')

    const loadBriefing = useCallback(async () => {
        if (!workspaceId) return
        setLoading(true)
        setError('')
        try {
            const res = await getWorkspaceBriefing(workspaceId, { filter })
            setBriefing(res.data?.data || null)
        } catch (err) {
            setError(err?.response?.data?.message || 'Failed to load briefing')
        } finally {
            setLoading(false)
        }
    }, [workspaceId, filter])

    useEffect(() => {
        loadBriefing()
    }, [loadBriefing])

    const handleMarkAllRead = async () => {
        try {
            await markBriefingRead(workspaceId, { markAll: true })
            await loadBriefing()
        } catch (err) {
            setError(err?.response?.data?.message || 'Failed to mark briefing read')
        }
    }

    const handleMarkItemRead = async (activityId) => {
        try {
            await markBriefingRead(workspaceId, { activityIds: [activityId] })
            await loadBriefing()
        } catch {
            // ignore
        }
    }

    const counts = briefing?.counts || {}

    return (
        <div className="space-y-4">
            <div className="rounded-2xl border border-edge bg-surface-2 p-5">
                <div className="flex flex-wrap items-start justify-between gap-3">
                    <div>
                        <div className="flex items-center gap-2">
                            <h2 className="text-lg font-bold text-ink">
                                {briefing?.welcomeLine || 'What Changed Since You Were Away?'}
                            </h2>
                            {briefing?.summaryMode && (
                                <span className="px-2 py-0.5 text-[10px] font-semibold uppercase rounded-full bg-accent/15 text-accent">
                                    {briefing.summaryMode}
                                </span>
                            )}
                        </div>
                        <p className="text-sm text-ink-2 mt-1">
                            {loading ? 'Preparing your personalized workspace briefing...' : briefing?.briefingSummary}
                        </p>
                    </div>
                    <button
                        onClick={handleMarkAllRead}
                        disabled={loading || !briefing?.unreadCount}
                        className="px-3.5 py-1.5 text-xs font-semibold rounded-xl bg-accent text-accent-fg hover:opacity-90 disabled:opacity-50"
                    >
                        Mark All Read ({briefing?.unreadCount ?? 0})
                    </button>
                </div>

                <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2.5 mt-4">
                    <div className="p-3 rounded-xl bg-surface border border-edge">
                        <div className="text-[11px] text-ink-2">Discussions</div>
                        <div className="text-xl font-bold text-ink">{counts.newDiscussions ?? 0}</div>
                    </div>
                    <div className="p-3 rounded-xl bg-surface border border-edge">
                        <div className="text-[11px] text-ink-2">Decisions Updated</div>
                        <div className="text-xl font-bold text-ink">{counts.decisionsUpdated ?? 0}</div>
                    </div>
                    <div className="p-3 rounded-xl bg-surface border border-edge">
                        <div className="text-[11px] text-ink-2">Assigned to You</div>
                        <div className="text-xl font-bold text-accent">{counts.tasksAssignedToMe ?? 0}</div>
                    </div>
                    <div className="p-3 rounded-xl bg-surface border border-edge">
                        <div className="text-[11px] text-ink-2">Active Blockers</div>
                        <div className="text-xl font-bold text-red-700">{counts.activeBlockers ?? 0}</div>
                    </div>
                    <div className="p-3 rounded-xl bg-surface border border-edge">
                        <div className="text-[11px] text-ink-2">Upcoming Deadlines</div>
                        <div className="text-xl font-bold text-ink">{counts.upcomingDeadlines ?? 0}</div>
                    </div>
                    <div className="p-3 rounded-xl bg-surface border border-edge">
                        <div className="text-[11px] text-ink-2">Superseded</div>
                        <div className="text-xl font-bold text-amber-700">{counts.supersededDecisions ?? 0}</div>
                    </div>
                </div>
            </div>

            {error && (
                <div className="p-3 rounded-xl bg-red-500/10 border border-red-500/30 text-xs text-red-700">
                    {error}
                </div>
            )}

            <div className="flex flex-wrap items-center gap-2">
                {FILTERS.map((f) => (
                    <button
                        key={f.id}
                        onClick={() => setFilter(f.id)}
                        className={`px-3 py-1.5 text-xs font-semibold rounded-xl border transition ${
                            filter === f.id
                                ? 'bg-accent text-accent-fg border-accent'
                                : 'bg-surface-2 text-ink-2 border-edge hover:text-ink'
                        }`}
                    >
                        {f.label}
                    </button>
                ))}
            </div>

            <div className="space-y-2.5">
                {!loading && (!briefing?.items || briefing.items.length === 0) && (
                    <div className="p-8 text-center rounded-2xl border border-edge bg-surface-2 text-xs text-ink-2">
                        No updates match this filter since your last visit.
                    </div>
                )}
                {(briefing?.items || []).map((item) => (
                    <div
                        key={item._id}
                        className={`p-4 rounded-2xl border transition flex flex-wrap items-start justify-between gap-3 ${
                            item.isRead ? 'bg-surface border-edge opacity-75' : 'bg-surface-2 border-accent/40'
                        }`}
                    >
                        <div className="space-y-1 max-w-2xl">
                            <div className="flex items-center gap-2">
                                <span className="px-2 py-0.5 text-[10px] font-semibold uppercase rounded-full bg-surface-3 text-ink">
                                    {item.category}
                                </span>
                                <span className="text-[11px] text-ink-3">
                                    {new Date(item.createdAt).toLocaleString()}
                                </span>
                                {!item.isRead && (
                                    <span className="w-2 h-2 rounded-full bg-accent" title="Unread" />
                                )}
                            </div>
                            <h4 className="text-sm font-semibold text-ink">{item.title}</h4>
                            {item.summary && <p className="text-xs text-ink-2">{item.summary}</p>}
                        </div>
                        <div className="flex items-center gap-2">
                            {item.sourceRoomId && (
                                <button
                                    onClick={() => navigate(`/editor/${item.sourceRoomId}`)}
                                    className="px-3 py-1.5 text-xs font-medium rounded-xl border border-edge bg-surface hover:border-accent text-ink"
                                >
                                    View Note ({item.sourceRoomId})
                                </button>
                            )}
                            {!item.isRead && (
                                <button
                                    onClick={() => handleMarkItemRead(item._id)}
                                    className="px-3 py-1.5 text-xs font-medium rounded-xl bg-surface-3 text-ink hover:opacity-80"
                                >
                                    Mark Read
                                </button>
                            )}
                        </div>
                    </div>
                ))}
            </div>
        </div>
    )
}
