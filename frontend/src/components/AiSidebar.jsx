import { useState, useEffect, useRef } from 'react'
import { useNavigate } from 'react-router-dom'
import {
    getAiStatus,
    summarizeNote,
    assistWriting,
    suggestTitles,
    chatWithNote
} from '../api/ai'
import { extractWorkspaceIntelligence } from '../api/intelligence'
import VoiceNotesPanel from './VoiceNotesPanel'
import InteractiveOrb from './ui/InteractiveOrb'

const TABS = [
    { id: 'chat', label: 'Ask AI' },
    { id: 'summarize', label: 'Summarize' },
    { id: 'assist', label: 'Rewrite' },
    { id: 'titles', label: 'Titles' },
    { id: 'voice', label: 'Voice' }
]

const ASSIST_MODES = [
    { id: 'polish', label: 'Polish' },
    { id: 'grammar', label: 'Fix Grammar' },
    { id: 'professional', label: 'Professional' },
    { id: 'meeting-notes', label: 'Meeting Notes' },
    { id: 'bullets', label: 'Bullet Points' }
]

const QUICK_QUESTIONS = [
    'What are the key points of this note?',
    'List all action items and deadlines.',
    'What questions or gaps remain?'
]

function LoadingSkeleton() {
    return (
        <div className="space-y-2.5 animate-pulse py-2">
            <div className="h-3 bg-surface-3 rounded-full w-3/4" />
            <div className="h-3 bg-surface-3 rounded-full w-full" />
            <div className="h-3 bg-surface-3 rounded-full w-5/6" />
        </div>
    )
}

function AiSidebar({
    isOpen,
    onClose,
    roomId,
    workspaceId,
    title,
    content,
    activeTab,
    onTabChange,
    onInsertContent,
    onReplaceContent,
    onApplyTitle,
    hasSelection,
    onInsertAtCursor,
    onReplaceSelection
}) {
    const navigate = useNavigate()
    const [aiMode, setAiMode] = useState(null)
    const [loading, setLoading] = useState(false)
    const [extracting, setExtracting] = useState(false)
    const [error, setError] = useState('')
    const [notice, setNotice] = useState('')

    // Summarize state
    const [summaryData, setSummaryData] = useState(null)

    // Rewrite state
    const [assistMode, setAssistMode] = useState('polish')
    const [rewrittenText, setRewrittenText] = useState('')

    // Titles state
    const [titleSuggestions, setTitleSuggestions] = useState([])

    // Chat state
    const [messages, setMessages] = useState([])
    const [question, setQuestion] = useState('')
    const chatBottomRef = useRef(null)

    useEffect(() => {
        if (!isOpen) return
        let mounted = true
        getAiStatus()
            .then((res) => {
                if (mounted) setAiMode(res.data)
            })
            .catch(() => {
                if (mounted) setAiMode({ available: false, mode: 'fallback' })
            })
        return () => { mounted = false }
    }, [isOpen])

    useEffect(() => {
        chatBottomRef.current?.scrollIntoView({ behavior: 'smooth' })
    }, [messages, loading])

    if (!isOpen) return null

    const runSummarize = async () => {
        if (!content.trim()) {
            setError('Write some note content first to summarize.')
            return
        }
        setLoading(true)
        setError('')
        setNotice('')
        try {
            const res = await summarizeNote({ roomId, title, content })
            setSummaryData(res.data.data)
            if (res.data.notice) setNotice(res.data.notice)
        } catch (err) {
            setError(err.response?.data?.message || 'Unable to summarize note.')
        } finally {
            setLoading(false)
        }
    }

    const formatSummaryMarkdown = () => {
        if (!summaryData) return ''
        const parts = ['## Summary', summaryData.summary]
        if (summaryData.takeaways?.length) {
            parts.push('\n### Key Takeaways')
            parts.push(...summaryData.takeaways.map((t) => `- ${t}`))
        }
        if (summaryData.actionItems?.length) {
            parts.push('\n### Action Items')
            parts.push(...summaryData.actionItems.map((item) => `- [ ] ${item}`))
        }
        return parts.join('\n')
    }

    const runAssist = async (selectedMode = assistMode) => {
        if (!content.trim()) {
            setError('Write some note content first to rewrite.')
            return
        }
        setAssistMode(selectedMode)
        setLoading(true)
        setError('')
        setNotice('')
        try {
            const res = await assistWriting({ roomId, mode: selectedMode, content })
            setRewrittenText(res.data.data?.rewritten || '')
            if (res.data.notice) setNotice(res.data.notice)
        } catch (err) {
            setError(err.response?.data?.message || 'Unable to process writing assist.')
        } finally {
            setLoading(false)
        }
    }

    const runSuggestTitles = async () => {
        if (!content.trim()) {
            setError('Write some note content first to generate titles.')
            return
        }
        setLoading(true)
        setError('')
        setNotice('')
        try {
            const res = await suggestTitles({ roomId, title, content })
            setTitleSuggestions(res.data.data?.titles || [])
            if (res.data.notice) setNotice(res.data.notice)
        } catch (err) {
            setError(err.response?.data?.message || 'Unable to generate titles.')
        } finally {
            setLoading(false)
        }
    }

    const sendChat = async (customQuestion) => {
        const trimmed = (customQuestion ?? question).trim()
        if (!trimmed || loading) return

        const nextUserMsg = { role: 'user', content: trimmed }
        const nextHistory = [...messages, nextUserMsg]
        setMessages(nextHistory)
        if (!customQuestion) setQuestion('')
        setLoading(true)
        setError('')
        setNotice('')

        try {
            const res = await chatWithNote({
                roomId,
                title,
                content,
                history: messages.slice(-8),
                question: trimmed
            })
            if (res.data.notice) setNotice(res.data.notice)
            setMessages((prev) => [
                ...prev,
                { role: 'assistant', content: res.data.data?.answer || 'No response.' }
            ])
        } catch (err) {
            setError(err.response?.data?.message || 'Unable to answer question.')
        } finally {
            setLoading(false)
        }
    }

    return (
        <aside className="fixed inset-y-0 right-0 z-50 w-full sm:w-96 lg:static lg:z-auto lg:w-96 border-l border-edge bg-surface flex flex-col shrink-0 shadow-2xl lg:shadow-none">
            {/* Sidebar Header */}
            <div className="px-4 py-2.5 border-b border-edge flex items-center justify-between bg-surface-2">
                <div className="flex items-center gap-2">
                    <InteractiveOrb
                        state={error ? 'error' : (loading || extracting) ? 'generating' : activeTab === 'voice' ? 'listening' : 'idle'}
                        size={28}
                    />
                    <span className="text-xs font-semibold text-ink tracking-tight">SyncSpace AI</span>
                    {aiMode && (
                        <span
                            className={`text-[10px] px-2 py-0.5 rounded-full border ${
                                aiMode.available
                                    ? 'bg-accent/10 border-accent/30 text-accent'
                                    : 'bg-surface border-edge text-ink-2'
                            }`}
                        >
                            {aiMode.available ? 'Gemini' : 'Fallback'}
                        </span>
                    )}
                </div>
                <button
                    onClick={onClose}
                    className="cursor-pointer text-ink-2 hover:text-ink text-sm px-1.5 py-0.5 rounded-md transition-colors"
                    aria-label="Close AI sidebar"
                >
                    ✕
                </button>
            </div>

            {/* Tabs */}
            <div className="px-3 py-2 border-b border-edge bg-surface flex gap-1">
                {TABS.map((tab) => (
                    <button
                        key={tab.id}
                        onClick={() => {
                            onTabChange(tab.id)
                            setError('')
                        }}
                        className={`cursor-pointer flex-1 py-1.5 rounded-lg text-[11px] font-medium transition-all ${
                            activeTab === tab.id
                                ? 'bg-accent text-accent-fg shadow-xs'
                                : 'text-ink-2 hover:text-ink hover:bg-surface-2'
                        }`}
                    >
                        {tab.label}
                    </button>
                ))}
            </div>

            {workspaceId && (
                <div className="px-3 py-2 border-b border-edge bg-surface-2/60 flex items-center justify-between gap-2">
                    <button
                        onClick={async () => {
                            setExtracting(true)
                            setError('')
                            setNotice('')
                            try {
                                const res = await extractWorkspaceIntelligence(workspaceId, { roomId, force: true })
                                const t = res.data.totals || {}
                                setNotice(`Extracted: +${t.tasksCreated || 0} tasks, +${t.decisionsCreated || 0} decisions, +${t.insightsCreated || 0} blockers/conflicts.`)
                            } catch (err) {
                                setError(err.response?.data?.message || 'Extraction failed.')
                            } finally {
                                setExtracting(false)
                            }
                        }}
                        disabled={extracting}
                        className="cursor-pointer px-2.5 py-1 rounded-lg bg-surface border border-edge text-[11px] font-medium text-ink hover:border-accent disabled:opacity-40"
                    >
                        {extracting ? 'Extracting…' : 'Extract Intelligence'}
                    </button>
                    <button
                        onClick={() => navigate(`/workspace/${workspaceId}/intelligence`)}
                        className="cursor-pointer text-[11px] text-accent hover:underline"
                    >
                        Open Hub →
                    </button>
                </div>
            )}

            {/* Notice / Error */}
            {(notice || error) && (
                <div className="px-4 pt-3 space-y-2">
                    {notice && (
                        <div className="px-3 py-2 rounded-xl bg-surface-2 border border-edge text-ink-2 text-[11px] leading-relaxed">
                            {notice}
                        </div>
                    )}
                    {error && (
                        <div className="px-3 py-2 rounded-xl bg-red-500/10 border border-red-500/20 text-red-500 text-[11px] leading-relaxed">
                            {error}
                        </div>
                    )}
                </div>
            )}

            {/* Body */}
            <div className="flex-1 overflow-y-auto p-4 flex flex-col gap-3">
                {/* ── TAB: ASK AI ── */}
                {activeTab === 'chat' && (
                    <>
                        {messages.length === 0 ? (
                            <div className="py-4 space-y-3">
                                <p className="text-xs text-ink-2 leading-relaxed">
                                    Ask questions grounded strictly in <span className="font-medium text-ink">“{title || 'Untitled'}”</span>.
                                </p>
                                <div className="flex flex-col gap-1.5">
                                    {QUICK_QUESTIONS.map((q) => (
                                        <button
                                            key={q}
                                            onClick={() => sendChat(q)}
                                            className="cursor-pointer text-left text-[11px] px-3 py-2 rounded-xl bg-surface-2 border border-edge text-ink-2 hover:text-ink hover:border-ink-3 transition-colors"
                                        >
                                            {q}
                                        </button>
                                    ))}
                                </div>
                            </div>
                        ) : (
                            <div className="space-y-2.5 flex-1">
                                {messages.map((msg, idx) => (
                                    <div
                                        key={idx}
                                        className={`px-3 py-2.5 rounded-xl text-xs leading-relaxed whitespace-pre-wrap ${
                                            msg.role === 'user'
                                                ? 'bg-accent text-accent-fg ml-6'
                                                : 'bg-surface-2 border border-edge text-ink mr-4'
                                        }`}
                                    >
                                        {msg.content}
                                    </div>
                                ))}
                                {loading && <LoadingSkeleton />}
                                <div ref={chatBottomRef} />
                            </div>
                        )}
                    </>
                )}

                {/* ── TAB: SUMMARIZE ── */}
                {activeTab === 'summarize' && (
                    <div className="space-y-3">
                        <button
                            onClick={runSummarize}
                            disabled={loading}
                            className="cursor-pointer w-full h-9 rounded-xl text-xs font-semibold bg-accent text-accent-fg hover:bg-accent-hover transition-colors disabled:opacity-40"
                        >
                            {loading ? 'Summarizing…' : summaryData ? 'Regenerate Summary' : 'Summarize Note'}
                        </button>

                        {loading && <LoadingSkeleton />}

                        {!loading && !summaryData && (
                            <p className="text-xs text-ink-3 text-center py-6">
                                Generate a concise summary, key takeaways, and extracted action items.
                            </p>
                        )}

                        {!loading && summaryData && (
                            <div className="space-y-3">
                                <div className="p-3 rounded-xl bg-surface-2 border border-edge space-y-1.5">
                                    <h4 className="text-[11px] font-semibold uppercase tracking-wide text-ink-2">
                                        Summary
                                    </h4>
                                    <p className="text-xs text-ink leading-relaxed">{summaryData.summary}</p>
                                </div>

                                {summaryData.takeaways?.length > 0 && (
                                    <div className="p-3 rounded-xl bg-surface-2 border border-edge space-y-1.5">
                                        <h4 className="text-[11px] font-semibold uppercase tracking-wide text-ink-2">
                                            Key Takeaways
                                        </h4>
                                        <ul className="list-disc pl-4 space-y-1 text-xs text-ink">
                                            {summaryData.takeaways.map((item, i) => (
                                                <li key={i}>{item}</li>
                                            ))}
                                        </ul>
                                    </div>
                                )}

                                {summaryData.actionItems?.length > 0 && (
                                    <div className="p-3 rounded-xl bg-surface-2 border border-edge space-y-1.5">
                                        <h4 className="text-[11px] font-semibold uppercase tracking-wide text-ink-2">
                                            Action Items
                                        </h4>
                                        <ul className="list-disc pl-4 space-y-1 text-xs text-ink">
                                            {summaryData.actionItems.map((item, i) => (
                                                <li key={i}>{item}</li>
                                            ))}
                                        </ul>
                                    </div>
                                )}

                                <div className="flex gap-2">
                                    <button
                                        onClick={() => onInsertContent(formatSummaryMarkdown(), 'top')}
                                        className="cursor-pointer flex-1 h-8 rounded-lg text-[11px] font-medium border border-edge bg-surface-2 text-ink hover:border-ink-3 transition-colors"
                                    >
                                        Insert at Top
                                    </button>
                                    <button
                                        onClick={() => onInsertContent(formatSummaryMarkdown(), 'bottom')}
                                        className="cursor-pointer flex-1 h-8 rounded-lg text-[11px] font-medium border border-edge bg-surface-2 text-ink hover:border-ink-3 transition-colors"
                                    >
                                        Insert at Bottom
                                    </button>
                                </div>
                            </div>
                        )}
                    </div>
                )}

                {/* ── TAB: REWRITE ── */}
                {activeTab === 'assist' && (
                    <div className="space-y-3">
                        <div className="flex flex-wrap gap-1.5">
                            {ASSIST_MODES.map((m) => (
                                <button
                                    key={m.id}
                                    onClick={() => runAssist(m.id)}
                                    disabled={loading}
                                    className={`cursor-pointer px-2.5 py-1 rounded-lg text-[11px] font-medium border transition-colors ${
                                        assistMode === m.id
                                            ? 'bg-accent text-accent-fg border-accent'
                                            : 'bg-surface-2 border-edge text-ink-2 hover:text-ink'
                                    }`}
                                >
                                    {m.label}
                                </button>
                            ))}
                        </div>

                        {loading && <LoadingSkeleton />}

                        {!loading && !rewrittenText && (
                            <p className="text-xs text-ink-3 text-center py-6">
                                Pick a style above to rewrite, fix grammar, or structure your note.
                            </p>
                        )}

                        {!loading && rewrittenText && (
                            <div className="space-y-2.5">
                                <div className="p-3 rounded-xl bg-surface-2 border border-edge text-xs text-ink leading-relaxed whitespace-pre-wrap max-h-72 overflow-y-auto">
                                    {rewrittenText}
                                </div>
                                <div className="flex gap-2">
                                    <button
                                        onClick={() => onReplaceContent(rewrittenText)}
                                        className="cursor-pointer flex-1 h-8 rounded-lg text-[11px] font-semibold bg-accent text-accent-fg hover:bg-accent-hover transition-colors"
                                    >
                                        Apply to Note
                                    </button>
                                    <button
                                        onClick={() => navigator.clipboard.writeText(rewrittenText)}
                                        className="cursor-pointer px-3 h-8 rounded-lg text-[11px] font-medium border border-edge bg-surface-2 text-ink hover:border-ink-3 transition-colors"
                                    >
                                        Copy
                                    </button>
                                </div>
                            </div>
                        )}
                    </div>
                )}

                {/* ── TAB: TITLES ── */}
                {activeTab === 'titles' && (
                    <div className="space-y-3">
                        <button
                            onClick={runSuggestTitles}
                            disabled={loading}
                            className="cursor-pointer w-full h-9 rounded-xl text-xs font-semibold bg-accent text-accent-fg hover:bg-accent-hover transition-colors disabled:opacity-40"
                        >
                            {loading ? 'Generating…' : 'Suggest Titles'}
                        </button>

                        {loading && <LoadingSkeleton />}

                        {!loading && titleSuggestions.length === 0 && (
                            <p className="text-xs text-ink-3 text-center py-6">
                                Generate title ideas without overwriting your current title until you click one.
                            </p>
                        )}

                        {!loading && titleSuggestions.length > 0 && (
                            <div className="space-y-2">
                                <p className="text-[11px] text-ink-2">Click a suggestion to apply it:</p>
                                {titleSuggestions.map((suggested, i) => (
                                    <button
                                        key={i}
                                        onClick={() => onApplyTitle(suggested)}
                                        className="cursor-pointer w-full text-left px-3 py-2.5 rounded-xl bg-surface-2 border border-edge text-xs font-medium text-ink hover:border-accent transition-colors"
                                    >
                                        {suggested}
                                    </button>
                                ))}
                            </div>
                        )}
                    </div>
                )}

                {activeTab === 'voice' && (
                    <VoiceNotesPanel
                        roomId={roomId}
                        workspaceId={workspaceId}
                        title={title}
                        content={content}
                        hasSelection={hasSelection}
                        onInsertAtCursor={onInsertAtCursor}
                        onAppendToNote={(snippet) => onInsertContent(snippet, 'bottom')}
                        onReplaceSelection={onReplaceSelection}
                    />
                )}
            </div>

            {/* Chat Footer Input */}
            {activeTab === 'chat' && (
                <div className="p-3 border-t border-edge bg-surface-2 flex gap-2">
                    <input
                        type="text"
                        value={question}
                        onChange={(e) => setQuestion(e.target.value)}
                        onKeyDown={(e) => {
                            if (e.key === 'Enter') sendChat()
                        }}
                        placeholder="Ask about this note…"
                        className="flex-1 bg-surface border border-edge text-ink placeholder-ink-3 rounded-xl px-3 py-2 text-xs outline-none focus:border-accent"
                    />
                    <button
                        onClick={() => sendChat()}
                        disabled={loading || !question.trim()}
                        className="cursor-pointer px-3.5 rounded-xl text-xs font-semibold bg-accent text-accent-fg hover:bg-accent-hover disabled:opacity-40 transition-colors"
                    >
                        Send
                    </button>
                </div>
            )}
        </aside>
    )
}

export default AiSidebar
