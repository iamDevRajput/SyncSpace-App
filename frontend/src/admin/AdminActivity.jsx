import { useState, useEffect, useCallback } from 'react'
import { getAdminActivity } from '../api/admin'

export default function AdminActivity() {
    const [items, setItems] = useState([])
    const [category, setCategory] = useState('all')
    const [loading, setLoading] = useState(true)

    const load = useCallback(async () => {
        setLoading(true)
        try {
            const res = await getAdminActivity({ category, limit: 40 })
            setItems(res.data?.data?.items || [])
        } finally {
            setLoading(false)
        }
    }, [category])

    useEffect(() => {
        load()
    }, [load])

    return (
        <div className="space-y-4">
            <div className="flex flex-wrap gap-1.5">
                {['all', 'discussions', 'tasks', 'decisions', 'blockers', 'meetings'].map((c) => (
                    <button
                        key={c}
                        onClick={() => setCategory(c)}
                        className={`cursor-pointer px-3 py-1.5 rounded-xl text-xs border ${
                            category === c ? 'bg-orange-600/20 border-orange-500/40 text-orange-400' : 'bg-zinc-900 border-zinc-800 text-zinc-400'
                        }`}
                    >
                        {c}
                    </button>
                ))}
            </div>

            <div className="rounded-2xl border border-zinc-800 bg-zinc-900 divide-y divide-zinc-800/70">
                {loading ? (
                    <div className="p-8 text-center text-xs text-zinc-500">Loading platform activity…</div>
                ) : items.length === 0 ? (
                    <div className="p-8 text-center text-xs text-zinc-500">No activity recorded for this filter.</div>
                ) : items.map((act) => (
                    <div key={act._id} className="p-4 flex flex-wrap items-center justify-between gap-2 text-xs">
                        <div>
                            <div className="flex items-center gap-2">
                                <span className="px-2 py-0.5 rounded-full bg-zinc-800 text-orange-400 text-[10px] uppercase font-semibold">{act.category}</span>
                                <span className="font-semibold text-zinc-100">{act.title}</span>
                            </div>
                            <div className="text-zinc-500 mt-1">
                                {act.workspace?.name || 'Workspace'} · {act.actorName} · {act.eventType}
                            </div>
                        </div>
                        <div className="text-zinc-500 text-[11px]">{new Date(act.createdAt).toLocaleString()}</div>
                    </div>
                ))}
            </div>
        </div>
    )
}
