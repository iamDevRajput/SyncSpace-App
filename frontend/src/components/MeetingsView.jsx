import { useState, useEffect, useCallback } from 'react'
import { useNavigate } from 'react-router-dom'
import { listMeetings, processMeeting, reviewMeetingItems } from '../api/platform'

export default function MeetingsView({ workspaceId, onReviewed }) {
    const navigate = useNavigate()
    const [meetings, setMeetings] = useState([])
    const [selected, setSelected] = useState(null)
    const [title, setTitle] = useState('')
    const [transcript, setTranscript] = useState('')
    const [file, setFile] = useState(null)
    const [submitting, setSubmitting] = useState(false)
    const [reviewing, setReviewing] = useState(false)
    const [error, setError] = useState('')
    const [decisionsMap, setDecisionsMap] = useState({})
    const [tasksMap, setTasksMap] = useState({})
    const [insightsMap, setInsightsMap] = useState({})

    const loadMeetings = useCallback(async () => {
        if (!workspaceId) return
        try {
            const res = await listMeetings(workspaceId)
            const list = res.data?.data || []
            setMeetings(list)
            if (list.length > 0 && !selected) {
                setSelected(list[0])
            }
        } catch {
            // ignore
        }
    }, [workspaceId, selected])

    useEffect(() => {
        loadMeetings()
    }, [loadMeetings])

    const handleSubmit = async (e) => {
        e.preventDefault()
        setSubmitting(true)
        setError('')
        try {
            const formData = new FormData()
            if (title.trim()) formData.append('title', title.trim())
            if (transcript.trim()) formData.append('transcript', transcript.trim())
            if (file) formData.append('file', file)

            const res = await processMeeting(workspaceId, formData)
            const created = res.data?.data?.meeting
            setTitle('')
            setTranscript('')
            setFile(null)
            if (created) setSelected(created)
            await loadMeetings()
        } catch (err) {
            setError(err?.response?.data?.message || 'Failed to process meeting')
        } finally {
            setSubmitting(false)
        }
    }

    const handleReviewSubmit = async () => {
        if (!selected?._id) return
        setReviewing(true)
        setError('')
        try {
            const actionItems = (selected.extractedActionItems || [])
                .filter((a) => a.reviewStatus === 'pending')
                .map((a) => ({
                    itemId: a._id,
                    status: tasksMap[a._id] || 'approved'
                }))
            const decisions = (selected.extractedDecisions || [])
                .filter((d) => d.reviewStatus === 'pending')
                .map((d) => ({
                    itemId: d._id,
                    status: decisionsMap[d._id] || 'approved'
                }))
            const insights = (selected.extractedInsights || [])
                .filter((i) => i.reviewStatus === 'pending')
                .map((i) => ({
                    itemId: i._id,
                    status: insightsMap[i._id] || 'approved'
                }))

            const res = await reviewMeetingItems(workspaceId, selected._id, {
                actionItems,
                decisions,
                insights
            })
            if (res.data?.data?.meeting) {
                setSelected(res.data.data.meeting)
            }
            await loadMeetings()
            if (onReviewed) onReviewed()
        } catch (err) {
            setError(err?.response?.data?.message || 'Failed to save meeting review')
        } finally {
            setReviewing(false)
        }
    }

    return (
        <div className="space-y-4">
            <form onSubmit={handleSubmit} className="rounded-2xl border border-edge bg-surface-2 p-5 space-y-3">
                <div>
                    <h2 className="text-base font-bold text-ink">Meeting-to-Execution Intelligence</h2>
                    <p className="text-xs text-ink-2">
                        Paste a meeting transcript or upload .txt, .md, or .pdf meeting notes. AI extracts decisions, tasks, explicit owners/deadlines, blockers, and links them to your Memory Graph after human review.
                    </p>
                </div>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                    <input
                        type="text"
                        value={title}
                        onChange={(e) => setTitle(e.target.value)}
                        placeholder="Meeting title (e.g., Architecture Sync)"
                        className="px-3.5 py-2 text-xs rounded-xl bg-surface border border-edge text-ink focus:outline-none focus:border-accent"
                    />
                    <input
                        type="file"
                        accept=".txt,.md,.pdf,audio/*"
                        onChange={(e) => setFile(e.target.files?.[0] || null)}
                        className="px-3 py-1.5 text-xs rounded-xl bg-surface border border-edge text-ink-2"
                    />
                </div>
                <textarea
                    rows={4}
                    value={transcript}
                    onChange={(e) => setTranscript(e.target.value)}
                    placeholder="Paste meeting transcript or discussion notes..."
                    className="w-full px-3.5 py-2 text-xs rounded-xl bg-surface border border-edge text-ink focus:outline-none focus:border-accent"
                />
                <div className="flex justify-end">
                    <button
                        type="submit"
                        disabled={submitting || (!transcript.trim() && !file)}
                        className="px-4 py-2 text-xs font-semibold rounded-xl bg-accent text-accent-fg hover:opacity-90 disabled:opacity-50"
                    >
                        {submitting ? 'Extracting Intelligence...' : 'Process Meeting'}
                    </button>
                </div>
            </form>

            {error && <div className="p-3 rounded-xl bg-red-500/10 border border-red-500/30 text-xs text-red-700">{error}</div>}

            <div className="grid grid-cols-1 lg:grid-cols-4 gap-4">
                <div className="rounded-2xl border border-edge bg-surface-2 p-3 space-y-2 max-h-[540px] overflow-y-auto">
                    <div className="text-xs font-bold text-ink px-1">Meeting History ({meetings.length})</div>
                    {meetings.length === 0 ? (
                        <p className="text-xs text-ink-2 px-1">No meetings processed yet.</p>
                    ) : meetings.map((m) => (
                        <button
                            key={m._id}
                            onClick={() => setSelected(m)}
                            className={`w-full text-left p-2.5 rounded-xl border text-xs transition ${
                                selected?._id === m._id
                                    ? 'bg-accent/10 border-accent text-ink'
                                    : 'bg-surface border-edge text-ink-2 hover:text-ink'
                            }`}
                        >
                            <div className="font-semibold truncate">{m.title}</div>
                            <div className="text-[10px] mt-0.5 uppercase">
                                {m.status.replace(/_/g, ' ')} • {m.extractionMode}
                            </div>
                        </button>
                    ))}
                </div>

                <div className="lg:col-span-3 rounded-2xl border border-edge bg-surface-2 p-5 space-y-4">
                    {!selected ? (
                        <p className="text-xs text-ink-2 text-center py-8">Select or process a meeting to review extracted items.</p>
                    ) : (
                        <>
                            <div className="flex flex-wrap items-start justify-between gap-3">
                                <div>
                                    <h3 className="text-base font-bold text-ink">{selected.title}</h3>
                                    <p className="text-xs text-ink-2 mt-1">{selected.summary}</p>
                                    {selected.participants?.length > 0 && (
                                        <div className="text-[11px] text-ink-3 mt-1">
                                            Participants: {selected.participants.join(', ')}
                                        </div>
                                    )}
                                </div>
                                <div className="flex items-center gap-2">
                                    {selected.sourceRoomId && (
                                        <button
                                            onClick={() => navigate(`/editor/${selected.sourceRoomId}`)}
                                            className="px-3 py-1.5 text-xs rounded-xl border border-edge bg-surface hover:border-accent"
                                        >
                                            Open Note ({selected.sourceRoomId})
                                        </button>
                                    )}
                                    <button
                                        onClick={handleReviewSubmit}
                                        disabled={reviewing || selected.status === 'reviewed'}
                                        className="px-3.5 py-1.5 text-xs font-semibold rounded-xl bg-accent text-accent-fg hover:opacity-90 disabled:opacity-50"
                                    >
                                        {selected.status === 'reviewed' ? 'Reviewed & Linked' : reviewing ? 'Saving...' : 'Confirm Review Decisions'}
                                    </button>
                                </div>
                            </div>

                            <div className="space-y-3 text-xs">
                                <div>
                                    <div className="font-bold text-ink mb-1.5">Extracted Action Items ({selected.extractedActionItems?.length || 0})</div>
                                    <div className="space-y-2">
                                        {(selected.extractedActionItems || []).map((a) => (
                                            <div key={a._id} className="p-3 rounded-xl bg-surface border border-edge flex flex-wrap items-center justify-between gap-2">
                                                <div>
                                                    <div className="font-semibold text-ink">{a.title}</div>
                                                    <div className="text-[11px] text-ink-2">
                                                        Owner: {a.ownerMentioned || 'Unassigned'} • Deadline: {a.deadlineMentioned || 'Unspecified'}
                                                    </div>
                                                    {a.supportingExcerpt && <div className="text-[10px] text-ink-3 italic mt-0.5">&ldquo;{a.supportingExcerpt}&rdquo;</div>}
                                                </div>
                                                {a.reviewStatus === 'pending' ? (
                                                    <div className="flex gap-1.5">
                                                        <button
                                                            type="button"
                                                            onClick={() => setTasksMap((p) => ({ ...p, [a._id]: 'approved' }))}
                                                            className={`px-2.5 py-1 rounded-lg border ${(tasksMap[a._id] || 'approved') === 'approved' ? 'bg-emerald-600 text-white border-emerald-600' : 'border-edge'}`}
                                                        >
                                                            Approve
                                                        </button>
                                                        <button
                                                            type="button"
                                                            onClick={() => setTasksMap((p) => ({ ...p, [a._id]: 'rejected' }))}
                                                            className={`px-2.5 py-1 rounded-lg border ${tasksMap[a._id] === 'rejected' ? 'bg-red-600 text-white border-red-600' : 'border-edge'}`}
                                                        >
                                                            Reject
                                                        </button>
                                                    </div>
                                                ) : (
                                                    <span className="px-2 py-0.5 rounded-full text-[10px] font-semibold uppercase bg-surface-3">{a.reviewStatus}</span>
                                                )}
                                            </div>
                                        ))}
                                    </div>
                                </div>

                                <div>
                                    <div className="font-bold text-ink mb-1.5">Extracted Decisions ({selected.extractedDecisions?.length || 0})</div>
                                    <div className="space-y-2">
                                        {(selected.extractedDecisions || []).map((d) => (
                                            <div key={d._id} className="p-3 rounded-xl bg-surface border border-edge flex flex-wrap items-center justify-between gap-2">
                                                <div>
                                                    <div className="font-semibold text-ink">{d.title}</div>
                                                    {d.supportingExcerpt && <div className="text-[10px] text-ink-3 italic">&ldquo;{d.supportingExcerpt}&rdquo;</div>}
                                                </div>
                                                {d.reviewStatus === 'pending' ? (
                                                    <div className="flex gap-1.5">
                                                        <button
                                                            type="button"
                                                            onClick={() => setDecisionsMap((p) => ({ ...p, [d._id]: 'approved' }))}
                                                            className={`px-2.5 py-1 rounded-lg border ${(decisionsMap[d._id] || 'approved') === 'approved' ? 'bg-emerald-600 text-white border-emerald-600' : 'border-edge'}`}
                                                        >
                                                            Approve
                                                        </button>
                                                        <button
                                                            type="button"
                                                            onClick={() => setDecisionsMap((p) => ({ ...p, [d._id]: 'rejected' }))}
                                                            className={`px-2.5 py-1 rounded-lg border ${decisionsMap[d._id] === 'rejected' ? 'bg-red-600 text-white border-red-600' : 'border-edge'}`}
                                                        >
                                                            Reject
                                                        </button>
                                                    </div>
                                                ) : (
                                                    <span className="px-2 py-0.5 rounded-full text-[10px] font-semibold uppercase bg-surface-3">{d.reviewStatus}</span>
                                                )}
                                            </div>
                                        ))}
                                    </div>
                                </div>

                                {selected.extractedInsights?.length > 0 && (
                                    <div>
                                        <div className="font-bold text-ink mb-1.5">Blockers & Risks ({selected.extractedInsights.length})</div>
                                        <div className="space-y-2">
                                            {selected.extractedInsights.map((ins) => (
                                                <div key={ins._id} className="p-3 rounded-xl bg-surface border border-edge flex flex-wrap items-center justify-between gap-2">
                                                    <div>
                                                        <div className="font-semibold text-ink">{ins.title}</div>
                                                        <div className="text-[10px] text-ink-3 uppercase">{ins.type} • {ins.severity}</div>
                                                    </div>
                                                    {ins.reviewStatus === 'pending' ? (
                                                        <div className="flex gap-1.5">
                                                            <button
                                                                type="button"
                                                                onClick={() => setInsightsMap((p) => ({ ...p, [ins._id]: 'approved' }))}
                                                                className={`px-2.5 py-1 rounded-lg border ${(insightsMap[ins._id] || 'approved') === 'approved' ? 'bg-emerald-600 text-white border-emerald-600' : 'border-edge'}`}
                                                            >
                                                                Approve
                                                            </button>
                                                            <button
                                                                type="button"
                                                                onClick={() => setInsightsMap((p) => ({ ...p, [ins._id]: 'rejected' }))}
                                                                className={`px-2.5 py-1 rounded-lg border ${insightsMap[ins._id] === 'rejected' ? 'bg-red-600 text-white border-red-600' : 'border-edge'}`}
                                                            >
                                                                Reject
                                                            </button>
                                                        </div>
                                                    ) : (
                                                        <span className="px-2 py-0.5 rounded-full text-[10px] font-semibold uppercase bg-surface-3">{ins.reviewStatus}</span>
                                                    )}
                                                </div>
                                            ))}
                                        </div>
                                    </div>
                                )}
                            </div>
                        </>
                    )}
                </div>
            </div>
        </div>
    )
}
