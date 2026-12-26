import { useState, useEffect } from 'react'
import { getAdminAuditLogs } from '../api/admin'

export default function AdminAuditLogs() {
    const [logs, setLogs] = useState([])
    const [loading, setLoading] = useState(true)

    useEffect(() => {
        getAdminAuditLogs({ limit: 50 })
            .then((res) => setLogs(res.data?.data?.items || []))
            .finally(() => setLoading(false))
    }, [])

    return (
        <div className="space-y-4">
            <div>
                <h2 className="text-lg font-bold text-white">Immutable Admin Audit Logs</h2>
                <p className="text-xs text-zinc-500">Every sensitive administrative action is recorded permanently (passwords & JWTs never logged).</p>
            </div>

            <div className="rounded-2xl border border-zinc-800 bg-zinc-900 overflow-x-auto">
                <table className="w-full text-left text-xs">
                    <thead className="border-b border-zinc-800 text-zinc-500 uppercase text-[10px]">
                        <tr>
                            <th className="px-4 py-3">Action</th>
                            <th className="px-4 py-3">Actor</th>
                            <th className="px-4 py-3">Target</th>
                            <th className="px-4 py-3">IP</th>
                            <th className="px-4 py-3">Timestamp</th>
                        </tr>
                    </thead>
                    <tbody className="divide-y divide-zinc-800/70">
                        {loading ? (
                            <tr><td colSpan={5} className="px-4 py-8 text-center text-zinc-500">Loading audit logs…</td></tr>
                        ) : logs.length === 0 ? (
                            <tr><td colSpan={5} className="px-4 py-8 text-center text-zinc-500">No audit events recorded yet.</td></tr>
                        ) : logs.map((log) => (
                            <tr key={log._id}>
                                <td className="px-4 py-3 font-semibold text-orange-400">{log.action}</td>
                                <td className="px-4 py-3 text-zinc-300">{log.actorEmail || '—'}</td>
                                <td className="px-4 py-3 text-zinc-400">{log.targetType}: {log.targetId || '—'}</td>
                                <td className="px-4 py-3 text-zinc-500 font-mono text-[11px]">{log.ipAddress || '—'}</td>
                                <td className="px-4 py-3 text-zinc-500">{new Date(log.createdAt).toLocaleString()}</td>
                            </tr>
                        ))}
                    </tbody>
                </table>
            </div>
        </div>
    )
}
