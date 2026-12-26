import { useState, useEffect, useCallback } from 'react'
import { getAdminAiAnalytics } from '../api/admin'

export default function AdminAIAnalytics() {
    const [range, setRange] = useState('30d')
    const [data, setData] = useState(null)
    const [loading, setLoading] = useState(true)

    const load = useCallback(async () => {
        setLoading(true)
        try {
            const res = await getAdminAiAnalytics({ range })
            setData(res.data?.data || null)
        } finally {
            setLoading(false)
        }
    }, [range])

    useEffect(() => {
        load()
    }, [load])

    const s = data?.summary || {}

    return (
        <div className="space-y-5">
            <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                    <h2 className="text-lg font-bold text-white">AI Usage & Telemetry</h2>
                    <p className="text-xs text-zinc-500">Aggregated from AIUsage collection (prompts & secrets are never exposed).</p>
                </div>
                <div className="flex gap-1.5 bg-zinc-900 border border-zinc-800 p-1 rounded-xl">
                    {['today', '7d', '30d', '90d'].map((r) => (
                        <button
                            key={r}
                            onClick={() => setRange(r)}
                            className={`cursor-pointer px-3 py-1 rounded-lg text-xs ${range === r ? 'bg-orange-600 text-white' : 'text-zinc-400 hover:text-white'}`}
                        >
                            {r}
                        </button>
                    ))}
                </div>
            </div>

            {loading ? (
                <div className="p-8 text-center text-xs text-zinc-500">Loading AI analytics…</div>
            ) : (
                <>
                    <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 text-xs">
                        <div className="p-4 rounded-2xl bg-zinc-900 border border-zinc-800">
                            <div className="text-zinc-500">Total AI Calls</div>
                            <div className="text-2xl font-bold text-orange-400 mt-1">{s.totalCalls ?? 0}</div>
                            <div className="text-zinc-500 mt-1">{s.geminiCalls ?? 0} Gemini · {s.fallbackCalls ?? 0} fallback</div>
                        </div>
                        <div className="p-4 rounded-2xl bg-zinc-900 border border-zinc-800">
                            <div className="text-zinc-500">Failed Calls</div>
                            <div className="text-2xl font-bold text-red-400 mt-1">{s.failedCalls ?? 0}</div>
                        </div>
                        <div className="p-4 rounded-2xl bg-zinc-900 border border-zinc-800">
                            <div className="text-zinc-500">Total Tokens</div>
                            <div className="text-2xl font-bold text-white mt-1">{(s.totalTokens ?? 0).toLocaleString()}</div>
                            <div className="text-zinc-500 mt-1">In {(s.promptTokens ?? 0).toLocaleString()} · Out {(s.candidateTokens ?? 0).toLocaleString()}</div>
                        </div>
                        <div className="p-4 rounded-2xl bg-zinc-900 border border-zinc-800">
                            <div className="text-zinc-500">Avg Latency</div>
                            <div className="text-2xl font-bold text-emerald-400 mt-1">{Math.round(s.avgDurationMs ?? 0)} ms</div>
                        </div>
                    </div>

                    <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 text-xs">
                        <div className="p-4 rounded-2xl bg-zinc-900 border border-zinc-800 space-y-2.5">
                            <div className="font-semibold text-zinc-200">By Operation</div>
                            {(data?.byOperation || []).map((op) => (
                                <div key={op._id} className="flex items-center justify-between p-2.5 rounded-xl bg-zinc-950 border border-zinc-800">
                                    <span className="uppercase text-zinc-300">{op._id}</span>
                                    <span className="text-zinc-400">{op.calls} calls · {(op.tokens || 0).toLocaleString()} tok · {Math.round(op.avgMs || 0)} ms</span>
                                </div>
                            ))}
                        </div>
                        <div className="p-4 rounded-2xl bg-zinc-900 border border-zinc-800 space-y-2.5">
                            <div className="font-semibold text-zinc-200">By Model</div>
                            {(data?.byModel || []).map((m) => (
                                <div key={m._id} className="flex items-center justify-between p-2.5 rounded-xl bg-zinc-950 border border-zinc-800">
                                    <span className="text-zinc-300">{m._id || 'fallback'}</span>
                                    <span className="text-zinc-400">{m.calls} calls · {(m.tokens || 0).toLocaleString()} tok</span>
                                </div>
                            ))}
                        </div>
                    </div>
                </>
            )}
        </div>
    )
}
