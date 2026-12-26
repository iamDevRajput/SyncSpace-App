import { useState, useEffect } from 'react'
import { getAdminSystemHealth } from '../api/admin'

export default function AdminSystemHealth() {
    const [health, setHealth] = useState(null)
    const [loading, setLoading] = useState(true)

    useEffect(() => {
        getAdminSystemHealth()
            .then((res) => setHealth(res.data?.data || null))
            .finally(() => setLoading(false))
    }, [])

    if (loading) {
        return <div className="p-8 text-center text-xs text-zinc-500">Checking system health…</div>
    }

    const rows = [
        ['Backend Status', health?.backend || 'unknown', health?.backend === 'ok'],
        ['MongoDB Connection', health?.mongodb || 'unknown', health?.mongodb === 'connected'],
        ['Gemini API Key', health?.geminiConfigured ? 'Configured' : 'Not configured', health?.geminiConfigured],
        ['AI Operating Mode', health?.aiMode || 'fallback', health?.aiMode === 'gemini'],
        ['Embeddings', health?.embeddingConfigured ? 'Configured' : 'Not configured', health?.embeddingConfigured],
        ['Atlas Vector Search', health?.vectorSearchConfigured ? 'Configured' : 'Not configured (cosine/lexical fallback)', health?.vectorSearchConfigured],
        ['Google OAuth', health?.oauthConfigured ? 'Configured' : 'Disabled', health?.oauthConfigured],
        ['Job Runner Mode', health?.jobRunnerMode || 'in-process', true],
        ['Node.js Version', health?.nodeVersion || '—', true],
        ['Uptime', `${health?.uptimeSeconds ?? 0}s`, true],
        ['Failed AI Calls (24h)', String(health?.failedAiLast24h ?? 0), (health?.failedAiLast24h ?? 0) === 0],
        ['Failed Jobs (24h)', String(health?.failedJobsLast24h ?? 0), (health?.failedJobsLast24h ?? 0) === 0],
        ['Deployed Commit SHA', health?.commitSha ? health.commitSha.slice(0, 7) : 'local', true]
    ]

    return (
        <div className="space-y-4">
            <div>
                <h2 className="text-lg font-bold text-white">System Health & Configuration</h2>
                <p className="text-xs text-zinc-500">Shows configured/not-configured status only — secrets are never exposed.</p>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3 text-xs">
                {rows.map(([label, val, ok]) => (
                    <div key={label} className="p-4 rounded-2xl bg-zinc-900 border border-zinc-800 flex items-center justify-between gap-2">
                        <span className="text-zinc-400">{label}</span>
                        <span className={`font-semibold ${ok ? 'text-emerald-400' : 'text-amber-400'}`}>{val}</span>
                    </div>
                ))}
            </div>
        </div>
    )
}
