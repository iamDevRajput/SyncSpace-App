import { useState, useEffect, useCallback } from 'react'
import {
    getAdminUsers,
    getAdminUserDetails,
    updateAdminUserStatus,
    revokeAdminUserSessions
} from '../api/admin'

export default function AdminUsers({ notify }) {
    const [users, setUsers] = useState([])
    const [pagination, setPagination] = useState({ page: 1, totalPages: 1, total: 0 })
    const [search, setSearch] = useState('')
    const [filter, setFilter] = useState('all')
    const [page, setPage] = useState(1)
    const [loading, setLoading] = useState(true)
    const [selected, setSelected] = useState(null)
    const [error, setError] = useState('')

    const load = useCallback(async () => {
        setLoading(true)
        setError('')
        try {
            const res = await getAdminUsers({ search: search.trim(), filter, page, limit: 20 })
            setUsers(res.data?.data?.items || [])
            setPagination(res.data?.data?.pagination || { page: 1, totalPages: 1, total: 0 })
        } catch (err) {
            setError(err?.response?.data?.message || 'Failed to load users')
        } finally {
            setLoading(false)
        }
    }, [search, filter, page])

    useEffect(() => {
        load()
    }, [load])

    const openDetails = async (userId) => {
        try {
            const res = await getAdminUserDetails(userId)
            setSelected(res.data?.data || null)
        } catch (err) {
            notify(err?.response?.data?.message || 'Failed to load user details', 'error')
        }
    }

    const handleStatusToggle = async (u) => {
        const nextStatus = u.accountStatus === 'suspended' ? 'active' : 'suspended'
        try {
            await updateAdminUserStatus(u._id, nextStatus)
            notify(`User ${nextStatus === 'suspended' ? 'suspended' : 'reactivated'}`)
            await load()
            if (selected?.user?._id === u._id) await openDetails(u._id)
        } catch (err) {
            notify(err?.response?.data?.message || 'Action failed', 'error')
        }
    }

    const handleRevoke = async (userId) => {
        try {
            await revokeAdminUserSessions(userId)
            notify('Existing sessions revoked')
            await openDetails(userId)
        } catch (err) {
            notify(err?.response?.data?.message || 'Failed to revoke sessions', 'error')
        }
    }

    return (
        <div className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
                <input
                    type="text"
                    value={search}
                    onChange={(e) => { setSearch(e.target.value); setPage(1) }}
                    placeholder="Search name, email, or User ID…"
                    className="w-full sm:w-80 px-3.5 py-2 rounded-xl bg-zinc-900 border border-zinc-800 text-xs text-zinc-100 focus:outline-none focus:border-orange-500"
                />
                <div className="flex flex-wrap gap-1.5">
                    {['all', 'active', 'suspended', 'super_admin', 'recent'].map((f) => (
                        <button
                            key={f}
                            onClick={() => { setFilter(f); setPage(1) }}
                            className={`cursor-pointer px-3 py-1.5 rounded-xl text-xs border transition ${
                                filter === f
                                    ? 'bg-orange-600/20 border-orange-500/40 text-orange-400'
                                    : 'bg-zinc-900 border-zinc-800 text-zinc-400 hover:text-white'
                            }`}
                        >
                            {f.replace('_', ' ')}
                        </button>
                    ))}
                </div>
            </div>

            {error && <div className="p-3 rounded-xl bg-red-500/10 border border-red-500/30 text-xs text-red-400">{error}</div>}

            <div className="rounded-2xl border border-zinc-800 bg-zinc-900 overflow-x-auto">
                <table className="w-full text-left text-xs">
                    <thead className="border-b border-zinc-800 text-zinc-500 uppercase text-[10px]">
                        <tr>
                            <th className="px-4 py-3">User</th>
                            <th className="px-4 py-3">Role</th>
                            <th className="px-4 py-3">Status</th>
                            <th className="px-4 py-3">Workspaces</th>
                            <th className="px-4 py-3">AI Calls / Tokens</th>
                            <th className="px-4 py-3">Last Login</th>
                            <th className="px-4 py-3 text-right">Actions</th>
                        </tr>
                    </thead>
                    <tbody className="divide-y divide-zinc-800/70">
                        {loading ? (
                            <tr><td colSpan={7} className="px-4 py-8 text-center text-zinc-500">Loading users…</td></tr>
                        ) : users.length === 0 ? (
                            <tr><td colSpan={7} className="px-4 py-8 text-center text-zinc-500">No users found.</td></tr>
                        ) : users.map((u) => (
                            <tr key={u._id} className="hover:bg-zinc-800/40">
                                <td className="px-4 py-3">
                                    <button onClick={() => openDetails(u._id)} className="cursor-pointer text-left">
                                        <div className="font-semibold text-zinc-100 hover:text-orange-400">{u.name}</div>
                                        <div className="text-zinc-500">{u.email}</div>
                                    </button>
                                </td>
                                <td className="px-4 py-3">
                                    <span className={`px-2 py-0.5 rounded-full text-[10px] font-semibold ${u.platformRole === 'super_admin' ? 'bg-orange-500/20 text-orange-400' : 'bg-zinc-800 text-zinc-400'}`}>
                                        {u.platformRole}
                                    </span>
                                </td>
                                <td className="px-4 py-3">
                                    <span className={`px-2 py-0.5 rounded-full text-[10px] font-semibold ${u.accountStatus === 'suspended' ? 'bg-red-500/20 text-red-400' : 'bg-emerald-500/20 text-emerald-400'}`}>
                                        {u.accountStatus}
                                    </span>
                                </td>
                                <td className="px-4 py-3 text-zinc-300">{u.workspaceCount}</td>
                                <td className="px-4 py-3 text-zinc-300">{u.aiRequests} / {(u.totalTokens || 0).toLocaleString()}</td>
                                <td className="px-4 py-3 text-zinc-400">{u.lastLoginAt ? new Date(u.lastLoginAt).toLocaleDateString() : '—'}</td>
                                <td className="px-4 py-3 text-right space-x-2">
                                    <button
                                        onClick={() => openDetails(u._id)}
                                        className="cursor-pointer px-2.5 py-1 rounded-lg border border-zinc-700 text-zinc-300 hover:bg-zinc-800"
                                    >
                                        Inspect
                                    </button>
                                    <button
                                        onClick={() => handleStatusToggle(u)}
                                        className={`cursor-pointer px-2.5 py-1 rounded-lg text-[11px] font-semibold ${u.accountStatus === 'suspended' ? 'bg-emerald-600/20 text-emerald-400 border border-emerald-500/30' : 'bg-red-600/20 text-red-400 border border-red-500/30'}`}
                                    >
                                        {u.accountStatus === 'suspended' ? 'Reactivate' : 'Suspend'}
                                    </button>
                                </td>
                            </tr>
                        ))}
                    </tbody>
                </table>
            </div>

            <div className="flex items-center justify-between text-xs text-zinc-500">
                <span>Total: {pagination.total} users</span>
                <div className="flex gap-2">
                    <button disabled={page <= 1} onClick={() => setPage((p) => p - 1)} className="px-3 py-1 rounded-lg border border-zinc-800 disabled:opacity-40">Prev</button>
                    <span className="px-2 py-1">Page {pagination.page} / {pagination.totalPages || 1}</span>
                    <button disabled={page >= (pagination.totalPages || 1)} onClick={() => setPage((p) => p + 1)} className="px-3 py-1 rounded-lg border border-zinc-800 disabled:opacity-40">Next</button>
                </div>
            </div>

            {selected && (
                <div className="fixed inset-0 z-50 bg-black/70 flex justify-end" onClick={() => setSelected(null)}>
                    <div className="w-full max-w-md bg-zinc-900 border-l border-zinc-800 h-full overflow-y-auto p-6 space-y-5" onClick={(e) => e.stopPropagation()}>
                        <div className="flex items-start justify-between">
                            <div>
                                <h3 className="text-lg font-bold text-white">{selected.user.name}</h3>
                                <p className="text-xs text-zinc-400">{selected.user.email}</p>
                            </div>
                            <button onClick={() => setSelected(null)} className="text-zinc-400 hover:text-white">✕</button>
                        </div>

                        <div className="grid grid-cols-2 gap-3 text-xs">
                            <div className="p-3 rounded-xl bg-zinc-950 border border-zinc-800">
                                <div className="text-zinc-500">Platform Role</div>
                                <div className="font-semibold text-orange-400 mt-0.5">{selected.user.platformRole}</div>
                            </div>
                            <div className="p-3 rounded-xl bg-zinc-950 border border-zinc-800">
                                <div className="text-zinc-500">Status</div>
                                <div className="font-semibold text-white mt-0.5">{selected.user.accountStatus}</div>
                            </div>
                            <div className="p-3 rounded-xl bg-zinc-950 border border-zinc-800">
                                <div className="text-zinc-500">AI Calls</div>
                                <div className="font-semibold text-white mt-0.5">{selected.aiUsage.requests}</div>
                            </div>
                            <div className="p-3 rounded-xl bg-zinc-950 border border-zinc-800">
                                <div className="text-zinc-500">Tokens Used</div>
                                <div className="font-semibold text-white mt-0.5">{(selected.aiUsage.tokens || 0).toLocaleString()}</div>
                            </div>
                        </div>

                        <div className="flex gap-2">
                            <button
                                onClick={() => handleStatusToggle(selected.user)}
                                className="cursor-pointer flex-1 py-2 rounded-xl bg-red-600/20 border border-red-500/30 text-red-400 text-xs font-semibold hover:bg-red-600/30"
                            >
                                {selected.user.accountStatus === 'suspended' ? 'Reactivate Account' : 'Suspend Account'}
                            </button>
                            <button
                                onClick={() => handleRevoke(selected.user._id)}
                                className="cursor-pointer flex-1 py-2 rounded-xl bg-zinc-800 border border-zinc-700 text-zinc-200 text-xs font-semibold hover:bg-zinc-700"
                            >
                                Revoke Sessions
                            </button>
                        </div>

                        <div className="space-y-2 text-xs">
                            <div className="font-semibold text-zinc-300">Owned Workspaces ({selected.ownedWorkspaces.length})</div>
                            {selected.ownedWorkspaces.map((ws) => (
                                <div key={ws._id} className="p-2.5 rounded-xl bg-zinc-950 border border-zinc-800 flex justify-between">
                                    <span>{ws.name}</span>
                                    <span className="text-zinc-500">{ws.primaryMode}</span>
                                </div>
                            ))}
                        </div>

                        <div className="space-y-2 text-xs">
                            <div className="font-semibold text-zinc-300">Audit Events ({selected.auditLogs.length})</div>
                            {selected.auditLogs.map((log) => (
                                <div key={log._id} className="p-2.5 rounded-xl bg-zinc-950 border border-zinc-800">
                                    <div className="font-medium text-orange-400">{log.action}</div>
                                    <div className="text-[11px] text-zinc-500">{new Date(log.createdAt).toLocaleString()} · {log.actorEmail}</div>
                                </div>
                            ))}
                        </div>
                    </div>
                </div>
            )}
        </div>
    )
}
