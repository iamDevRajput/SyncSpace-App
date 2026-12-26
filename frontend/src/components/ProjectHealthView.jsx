import { useState, useEffect, useCallback } from 'react'
import { getProjectHealth, createProjectHealthSnapshot } from '../api/platform'

export default function ProjectHealthView({ workspaceId }) {
    const [health, setHealth] = useState(null)
    const [loading, setLoading] = useState(true)
    const [saving, setSaving] = useState(false)
    const [error, setError] = useState('')

    const loadHealth = useCallback(async () => {
        if (!workspaceId) return
        setLoading(true)
        setError('')
        try {
            const res = await getProjectHealth(workspaceId)
            setHealth(res.data?.data || null)
        } catch (err) {
            setError(err?.response?.data?.message || 'Failed to compute project health')
        } finally {
            setLoading(false)
        }
    }, [workspaceId])

    useEffect(() => {
        loadHealth()
    }, [loadHealth])

    const handleSnapshot = async () => {
        setSaving(true)
        try {
            const res = await createProjectHealthSnapshot(workspaceId)
            setHealth(res.data?.data || health)
        } catch (err) {
            setError(err?.response?.data?.message || 'Failed to save snapshot')
        } finally {
            setSaving(false)
        }
    }

    if (loading) {
        return <div className="p-8 text-center text-xs text-ink-2">Computing AI Project Health Radar...</div>
    }

    const m = health?.metrics || {}
    const b = health?.breakdown || {}
    const maxTrend = Math.max(1, ...(health?.activityTrend || []).map((d) => d.count))
    const maxWorkload = Math.max(1, ...(health?.workloadByMember || []).map((w) => w.openTasks))

    const scoreColor = (health?.score ?? 0) >= 80
        ? 'text-emerald-700'
        : (health?.score ?? 0) >= 60
            ? 'text-amber-700'
            : 'text-red-700'

    return (
        <div className="space-y-4">
            {error && <div className="p-3 rounded-xl bg-red-500/10 border border-red-500/30 text-xs text-red-700">{error}</div>}

            <div className="rounded-2xl border border-edge bg-surface-2 p-5 flex flex-wrap items-center justify-between gap-4">
                <div>
                    <div className="flex items-center gap-2">
                        <h2 className="text-base font-bold text-ink">AI Project Health Radar</h2>
                        <span className="px-2 py-0.5 text-[10px] font-semibold uppercase rounded-full bg-accent/15 text-accent">
                            {health?.assessmentMode || 'deterministic'}
                        </span>
                    </div>
                    <p className="text-xs text-ink-2 mt-1 max-w-2xl">{health?.aiAssessment}</p>
                </div>
                <div className="flex items-center gap-4">
                    <div className="text-right">
                        <div className={`text-3xl font-extrabold ${scoreColor}`}>{health?.score ?? 0}/100</div>
                        <div className="text-[11px] uppercase font-semibold text-ink-2">
                            {(health?.statusLabel || 'healthy').replace('_', ' ')}
                        </div>
                    </div>
                    <button
                        onClick={handleSnapshot}
                        disabled={saving}
                        className="px-3.5 py-2 text-xs font-semibold rounded-xl bg-accent text-accent-fg hover:opacity-90 disabled:opacity-50"
                    >
                        {saving ? 'Saving...' : 'Save Snapshot'}
                    </button>
                </div>
            </div>

            {/* Transparent Weighted Formula Breakdown */}
            <div className="rounded-2xl border border-edge bg-surface-2 p-4 space-y-3">
                <div className="text-xs font-bold text-ink">Transparent Health Score Formula (100 Points)</div>
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 text-xs">
                    {[
                        { label: 'Task Execution', val: b.taskExecution ?? 0, max: 35 },
                        { label: 'Blocker Control', val: b.blockerControl ?? 0, max: 30 },
                        { label: 'Decision Clarity', val: b.decisionClarity ?? 0, max: 20 },
                        { label: 'Ownership Coverage', val: b.ownershipCoverage ?? 0, max: 15 }
                    ].map((item) => (
                        <div key={item.label} className="p-3 rounded-xl bg-surface border border-edge space-y-1.5">
                            <div className="flex justify-between font-semibold text-ink">
                                <span>{item.label}</span>
                                <span>{item.val}/{item.max}</span>
                            </div>
                            <div className="h-2 rounded-full bg-surface-3 overflow-hidden">
                                <div
                                    className="h-full bg-accent rounded-full"
                                    style={{ width: `${Math.min(100, Math.round((item.val / item.max) * 100))}%` }}
                                />
                            </div>
                        </div>
                    ))}
                </div>
            </div>

            {/* Core Metrics Grid */}
            <div className="grid grid-cols-2 sm:grid-cols-5 gap-3 text-xs">
                {[
                    ['Total Tasks', m.totalTasks ?? 0],
                    ['Completed', m.completedTasks ?? 0],
                    ['Pending', m.pendingTasks ?? 0],
                    ['Overdue', m.overdueTasks ?? 0],
                    ['Unassigned', m.unassignedTasks ?? 0],
                    ['Active Blockers', m.activeBlockers ?? 0],
                    ['Unresolved Risks', m.unresolvedRisks ?? 0],
                    ['Pending Decisions', m.pendingDecisionApprovals ?? 0],
                    ['Decision Conflicts', m.decisionConflicts ?? 0],
                    ['Upcoming Deadlines', m.upcomingDeadlines ?? 0]
                ].map(([label, val]) => (
                    <div key={label} className="p-3 rounded-xl bg-surface-2 border border-edge">
                        <div className="text-[11px] text-ink-2">{label}</div>
                        <div className="text-lg font-bold text-ink mt-0.5">{val}</div>
                    </div>
                ))}
            </div>

            {/* Charts: Activity Trend & Member Workload */}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div className="rounded-2xl border border-edge bg-surface-2 p-4 space-y-3">
                    <div className="text-xs font-bold text-ink">7-Day Workspace Activity Trend</div>
                    <div className="flex items-end gap-2 h-32 pt-2">
                        {(health?.activityTrend || []).map((day) => (
                            <div key={day.date} className="flex-1 flex flex-col items-center gap-1">
                                <div className="text-[10px] text-ink-2">{day.count}</div>
                                <div
                                    className="w-full rounded-t-lg bg-accent/80 transition-all"
                                    style={{ height: `${Math.max(6, Math.round((day.count / maxTrend) * 84))}px` }}
                                />
                                <div className="text-[9px] text-ink-3">{day.date.slice(5)}</div>
                            </div>
                        ))}
                    </div>
                </div>

                <div className="rounded-2xl border border-edge bg-surface-2 p-4 space-y-3">
                    <div className="text-xs font-bold text-ink">Open Task Workload by Member</div>
                    {(health?.workloadByMember || []).length === 0 ? (
                        <p className="text-xs text-ink-2">No open tasks in workspace.</p>
                    ) : (
                        <div className="space-y-2 text-xs">
                            {health.workloadByMember.map((w) => (
                                <div key={w.member} className="space-y-1">
                                    <div className="flex justify-between text-ink">
                                        <span>{w.member}</span>
                                        <span className="font-semibold">{w.openTasks} open</span>
                                    </div>
                                    <div className="h-2 rounded-full bg-surface-3 overflow-hidden">
                                        <div
                                            className="h-full bg-emerald-600 rounded-full"
                                            style={{ width: `${Math.round((w.openTasks / maxWorkload) * 100)}%` }}
                                        />
                                    </div>
                                </div>
                            ))}
                        </div>
                    )}
                </div>
            </div>

            {/* Recommendations */}
            <div className="rounded-2xl border border-edge bg-surface-2 p-4 space-y-2">
                <div className="text-xs font-bold text-ink">Actionable Recommendations</div>
                <ul className="list-disc pl-4 text-xs text-ink-2 space-y-1">
                    {(health?.recommendations || []).map((rec, i) => <li key={i}>{rec}</li>)}
                </ul>
            </div>
        </div>
    )
}
