import { useState, useEffect, useCallback } from 'react'
import { getAdminWorkspaces, archiveAdminWorkspace, restoreAdminWorkspace } from '../api/admin'

export default function AdminWorkspaces({ notify }) {
    const [workspaces, setWorkspaces] = useState([])
    const [search, setSearch] = useState('')
    const [status, setStatus] = useState('all')
    const [loading, setLoading] = useState(true)

    const load = useCallback(async () => {
        setLoading(true)
        try {
            const res = await getAdminWorkspaces({ search: search.trim(), status, limit: 50 })
            setWorkspaces(res.data?.data?.items || [])
        } catch (err) {
            notify(err?.response?.data?.message || 'Failed to load workspaces', 'error')
        } finally {
            setLoading(false)
        }
    }, [search, status, notify])

    useEffect(() => {
        load()
    }, [load])

    const toggleArchive = async (ws) => {
        try {
            if (ws.archived) {
                await restoreAdminWorkspace(ws._id)
                notify(`Restored "${ws.name}"`)
            } else {
                await archiveAdminWorkspace(ws._id)
                notify(`Archived "${ws.name}"`)
            }
            await load()
        } catch (err) {
            notify(err?.response?.data?.message || 'Operation failed', 'error')
        }
    }

    return (
        <div className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
                <input
                    type="text"
                    value={search}
                    onChange={(e) => setSearch(e.target.value)}
                    placeholder="Search workspaces…"
                    className="w-full sm:w-72 px-3.5 py-2 rounded-xl bg-zinc-900 border border-zinc-800 text-xs text-zinc-100 focus:outline-none focus:border-orange-500"
                />
                <div className="flex gap-1.5">
                    {['all', 'active', 'archived'].map((s) => (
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
            </div>

            <div className="rounded-2xl border border-zinc-800 bg-zinc-900 overflow-x-auto">
                <table className="w-full text-left text-xs">
                    <thead className="border-b border-zinc-800 text-zinc-500 uppercase text-[10px]">
                        <tr>
                            <th className="px-4 py-3">Workspace</th>
                            <th className="px-4 py-3">Owner</th>
                            <th className="px-4 py-3">Domain</th>
                            <th className="px-4 py-3">Members</th>
                            <th className="px-4 py-3">Notes / Tasks / Decisions</th>
                            <th className="px-4 py-3">AI Usage</th>
                            <th className="px-4 py-3">Status</th>
                            <th className="px-4 py-3 text-right">Action</th>
                        </tr>
                    </thead>
                    <tbody className="divide-y divide-zinc-800/70">
                        {loading ? (
                            <tr><td colSpan={8} className="px-4 py-8 text-center text-zinc-500">Loading workspaces…</td></tr>
                        ) : workspaces.length === 0 ? (
                            <tr><td colSpan={8} className="px-4 py-8 text-center text-zinc-500">No workspaces found.</td></tr>
                        ) : workspaces.map((ws) => (
                            <tr key={ws._id} className="hover:bg-zinc-800/40">
                                <td className="px-4 py-3 font-semibold text-zinc-100">{ws.name}</td>
                                <td className="px-4 py-3 text-zinc-400">{ws.owner?.email || '—'}</td>
                                <td className="px-4 py-3 text-zinc-300">{ws.primaryMode}</td>
                                <td className="px-4 py-3 text-zinc-300">{ws.memberCount}</td>
                                <td className="px-4 py-3 text-zinc-300">{ws.notesCount} / {ws.tasksCount} / {ws.decisionsCount}</td>
                                <td className="px-4 py-3 text-zinc-300">{ws.aiRequests} calls ({(ws.aiTokens || 0).toLocaleString()})</td>
                                <td className="px-4 py-3">
                                    <span className={`px-2 py-0.5 rounded-full text-[10px] font-semibold ${ws.archived ? 'bg-amber-500/20 text-amber-400' : 'bg-emerald-500/20 text-emerald-400'}`}>
                                        {ws.archived ? 'archived' : 'active'}
                                    </span>
                                </td>
                                <td className="px-4 py-3 text-right">
                                    <button
                                        onClick={() => toggleArchive(ws)}
                                        className="cursor-pointer px-2.5 py-1 rounded-lg border border-zinc-700 text-zinc-300 hover:bg-zinc-800"
                                    >
                                        {ws.archived ? 'Restore' : 'Archive'}
                                    </button>
                                </td>
                            </tr>
                        ))}
                    </tbody>
                </table>
            </div>
        </div>
    )
}
