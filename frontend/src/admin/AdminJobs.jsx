import { useState, useEffect, useCallback } from 'react'
import { getAdminJobs, retryAdminJob } from '../api/admin'

export default function AdminJobs({ notify }) {
    const [data, setData] = useState({ items: [], counts: {} })
    const [status, setStatus] = useState('all')
    const [loading, setLoading] = useState(true)

    const load = useCallback(async () => {
        setLoading(true)
        try {
            const res = await getAdminJobs({ status, limit: 40 })
            setData(res.data?.data || { items: [], counts: {} })
        } finally {
            setLoading(false)
        }
    }, [status])

    useEffect(() => {
        load()
    }, [load])

    const handleRetry = async (jobId) => {
        try {
            await retryAdminJob(jobId)
            notify('Failed job queued for retry')
            await load()
        } catch (err) {
            notify(err?.response?.data?.message || 'Retry failed', 'error')
        }
    }

    const counts = data.counts || {}

    return (
        <div className="space-y-4">
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
                {[
                    ['Queued', counts.queued ?? 0],
                    ['Running', counts.running ?? 0],
                    ['Completed', counts.completed ?? 0],
                    ['Failed', counts.failed ?? 0]
                ].map(([label, val]) => (
                    <div key={label} className="p-3.5 rounded-2xl bg-zinc-900 border border-zinc-800">
                        <div className="text-zinc-500">{label}</div>
                        <div className="text-xl font-bold text-white mt-0.5">{val}</div>
                    </div>
                ))}
            </div>

            <div className="text-[11px] text-amber-400/90 bg-amber-500/10 border border-amber-500/20 rounded-xl px-3.5 py-2">
                Note: SyncSpace currently executes AI jobs in-process (no Redis/BullMQ queue).
            </div>

            <div className="flex flex-wrap gap-1.5">
                {['all', 'queued', 'running', 'completed', 'failed'].map((s) => (
                    <button
                        key={s}
                        onClick={() => setStatus(s)}
                        className={`cursor-pointer px-3 py-1.5 rounded-xl text-xs border ${
                            status === s ? 'bg-orange-600/20 border-orange-500/40 text-orange-400' : 'bg-zinc-900 border-zinc-800 text-zinc-400'
                        }`}
                    >
                        {s}
                    </button>
                ))}
            </div>

            <div className="rounded-2xl border border-zinc-800 bg-zinc-900 overflow-x-auto">
                <table className="w-full text-left text-xs">
                    <thead className="border-b border-zinc-800 text-zinc-500 uppercase text-[10px]">
                        <tr>
                            <th className="px-4 py-3">Job Type</th>
                            <th className="px-4 py-3">Workspace</th>
                            <th className="px-4 py-3">Status</th>
                            <th className="px-4 py-3">Error</th>
                            <th className="px-4 py-3">Created</th>
                            <th className="px-4 py-3 text-right">Action</th>
                        </tr>
                    </thead>
                    <tbody className="divide-y divide-zinc-800/70">
                        {loading ? (
                            <tr><td colSpan={6} className="px-4 py-8 text-center text-zinc-500">Loading jobs…</td></tr>
                        ) : (data.items || []).length === 0 ? (
                            <tr><td colSpan={6} className="px-4 py-8 text-center text-zinc-500">No jobs found.</td></tr>
                        ) : data.items.map((j) => (
                            <tr key={j._id}>
                                <td className="px-4 py-3 font-medium text-zinc-200">{j.jobType}</td>
                                <td className="px-4 py-3 text-zinc-400">{j.workspace?.name || '—'}</td>
                                <td className="px-4 py-3">
                                    <span className={`px-2 py-0.5 rounded-full text-[10px] font-semibold ${j.status === 'failed' ? 'bg-red-500/20 text-red-400' : j.status === 'completed' ? 'bg-emerald-500/20 text-emerald-400' : 'bg-zinc-800 text-zinc-300'}`}>
                                        {j.status}
                                    </span>
                                </td>
                                <td className="px-4 py-3 text-red-400 max-w-xs truncate">{j.errorMessage || '—'}</td>
                                <td className="px-4 py-3 text-zinc-500">{new Date(j.createdAt).toLocaleString()}</td>
                                <td className="px-4 py-3 text-right">
                                    {j.status === 'failed' && (
                                        <button onClick={() => handleRetry(j._id)} className="cursor-pointer px-2.5 py-1 rounded-lg bg-orange-600/20 border border-orange-500/30 text-orange-400">
                                            Retry
                                        </button>
                                    )}
                                </td>
                            </tr>
                        ))}
                    </tbody>
                </table>
            </div>
        </div>
    )
}
