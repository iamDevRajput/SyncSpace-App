import { useState, useEffect, useCallback } from 'react'
import { getAdminOverview } from '../api/admin'

const RANGES = [
    { id: 'today', label: 'Today' },
    { id: '7d', label: '7 Days' },
    { id: '30d', label: '30 Days' },
    { id: '90d', label: '90 Days' }
]

function StatCard({ label, value, sub = '', accent = false }) {
    return (
        <div className="rounded-2xl border border-zinc-800 bg-zinc-900 p-4">
            <div className="text-[11px] uppercase tracking-wider text-zinc-500 font-medium">{label}</div>
            <div className={`text-2xl font-bold mt-1 ${accent ? 'text-orange-400' : 'text-zinc-100'}`}>
                {value}
            </div>
            {sub && <div className="text-[11px] text-zinc-500 mt-1">{sub}</div>}
        </div>
    )
}

function MiniBarChart({ title, data, labelKey, valueKey, color = 'bg-orange-500' }) {
    const maxVal = Math.max(1, ...(data || []).map((d) => Number(d[valueKey]) || 0))
    return (
        <div className="rounded-2xl border border-zinc-800 bg-zinc-900 p-4 space-y-3">
            <div className="text-xs font-semibold text-zinc-200">{title}</div>
            {!data || data.length === 0 ? (
                <div className="text-xs text-zinc-500 py-8 text-center">No data in this window yet.</div>
            ) : (
                <div className="flex items-end gap-1.5 h-32">
                    {data.slice(-14).map((item) => (
                        <div key={item[labelKey]} className="flex-1 flex flex-col items-center gap-1 min-w-0">
                            <div className="text-[10px] text-zinc-400">{item[valueKey]}</div>
                            <div
                                className={`w-full rounded-t-md ${color} opacity-85`}
                                style={{ height: `${Math.max(4, Math.round(((Number(item[valueKey]) || 0) / maxVal) * 86))}px` }}
                            />
                            <div className="text-[9px] text-zinc-500 truncate w-full text-center">
                                {String(item[labelKey]).slice(5) || item[labelKey]}
                            </div>
                        </div>
                    ))}
                </div>
            )}
        </div>
    )
}

export default function AdminOverview() {
    const [range, setRange] = useState('30d')
    const [data, setData] = useState(null)
    const [loading, setLoading] = useState(true)
    const [error, setError] = useState('')

    const load = useCallback(async () => {
        setLoading(true)
        setError('')
        try {
            const res = await getAdminOverview({ range })
            setData(res.data?.data || null)
        } catch (err) {
            setError(err?.response?.data?.message || 'Failed to load platform overview')
        } finally {
            setLoading(false)
        }
    }, [range])

    useEffect(() => {
        load()
    }, [load])

    if (loading) {
        return <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">{Array.from({ length: 8 }).map((_, i) => <div key={i} className="h-24 rounded-2xl bg-zinc-900 border border-zinc-800 animate-pulse" />)}</div>
    }

    if (error) {
        return <div className="p-4 rounded-xl bg-red-500/10 border border-red-500/30 text-xs text-red-400">{error}</div>
    }

    const u = data?.users || {}
    const w = data?.workspaces || {}
    const us = data?.usage || {}
    const ai = data?.ai || {}

    return (
        <div className="space-y-6">
            <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                    <h2 className="text-lg font-bold text-white">Platform Overview</h2>
                    <p className="text-xs text-zinc-500">Live MongoDB metrics across all users, workspaces, and AI services.</p>
                </div>
                <div className="flex items-center gap-1.5 bg-zinc-900 border border-zinc-800 rounded-xl p-1">
                    {RANGES.map((r) => (
                        <button
                            key={r.id}
                            onClick={() => setRange(r.id)}
                            className={`cursor-pointer px-3 py-1 rounded-lg text-xs font-medium transition ${
                                range === r.id ? 'bg-orange-600 text-white' : 'text-zinc-400 hover:text-white'
                            }`}
                        >
                            {r.label}
                        </button>
                    ))}
                </div>
            </div>

            <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
                <StatCard label="Total Users" value={u.total ?? 0} sub={`+${u.newToday ?? 0} today · +${u.newWeek ?? 0} 7d · +${u.newMonth ?? 0} 30d`} accent />
                <StatCard label="Active Users" value={u.active ?? 0} sub={`${u.suspended ?? 0} suspended`} />
                <StatCard label="Workspaces" value={w.total ?? 0} sub={`${w.active ?? 0} active · ${w.archived ?? 0} archived`} />
                <StatCard label="Total Memberships" value={w.totalMembers ?? 0} sub={`Avg ${w.avgMembersPerWorkspace ?? 0} / workspace`} />
                <StatCard label="Notes" value={us.totalNotes ?? 0} />
                <StatCard label="Tasks & Decisions" value={`${us.totalTasks ?? 0} / ${us.totalDecisions ?? 0}`} sub={`${us.totalMeetings ?? 0} meetings · ${us.totalGraphNodes ?? 0} graph nodes`} />
                <StatCard label="AI Requests" value={ai.totalRequests ?? 0} sub={`${ai.geminiRequests ?? 0} Gemini · ${ai.fallbackRequests ?? 0} fallback · ${ai.failedRequests ?? 0} failed`} accent />
                <StatCard label="Total Tokens" value={(ai.totalTokens ?? 0).toLocaleString()} sub={`Prompt ${(ai.promptTokens ?? 0).toLocaleString()} · Out ${(ai.candidateTokens ?? 0).toLocaleString()}`} />
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
                <MiniBarChart title="User Registrations" data={data?.trends?.userRegistrations} labelKey="date" valueKey="count" color="bg-orange-500" />
                <MiniBarChart title="Workspace Growth" data={data?.trends?.workspaceGrowth} labelKey="date" valueKey="count" color="bg-emerald-500" />
                <MiniBarChart title="AI Requests Trend" data={data?.trends?.aiConsumption} labelKey="date" valueKey="requests" color="bg-indigo-500" />
            </div>

            <div className="rounded-2xl border border-zinc-800 bg-zinc-900 p-4">
                <div className="text-xs font-semibold text-zinc-200 mb-3">Feature Usage Breakdown</div>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
                    {(data?.trends?.featureUsage || []).length === 0 ? (
                        <div className="col-span-full text-zinc-500">No AI operations logged in this period.</div>
                    ) : data.trends.featureUsage.map((op) => (
                        <div key={op.operation} className="p-3 rounded-xl bg-zinc-950 border border-zinc-800">
                            <div className="text-zinc-400 uppercase text-[10px]">{op.operation}</div>
                            <div className="text-lg font-bold text-white mt-0.5">{op.count}</div>
                            <div className="text-[11px] text-zinc-500">{(op.tokens || 0).toLocaleString()} tokens</div>
                        </div>
                    ))}
                </div>
            </div>
        </div>
    )
}
