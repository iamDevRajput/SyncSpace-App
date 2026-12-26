import { useState, useEffect, useRef, useCallback } from 'react'
import { useNavigate } from 'react-router-dom'
import socket from '../socket/socket'
import InteractiveOrb from './ui/InteractiveOrb'
import {
    getRoomDiscussion,
    getRoomParticipants,
    startRoomMemberDm,
    getMessages,
    sendMessage,
    editMessage,
    deleteMessage,
    reactToMessage,
    togglePinMessage,
    searchConversationMessages,
    uploadChatAttachment,
    markConversationRead,
    generateRoomConclusion,
    approveRoomConclusion,
    createTaskFromRoomConclusion,
    saveDecisionFromRoomConclusion
} from '../api/comm'

const QUICK_REACTIONS = ['👍', '✅', '❤️', '🔥']

export default function RoomDiscussionDrawer({
    isOpen,
    onClose,
    roomId,
    workspaceId,
    onlineUserIds = [],
    onInsertIntoNote,
    onUnreadChange
}) {
    const navigate = useNavigate()
    const [tab, setTab] = useState('group') // 'group' | 'participants' | 'dm' | 'ai'
    const [groupConv, setGroupConv] = useState(null)
    const [dmConv, setDmConv] = useState(null)
    const [dmPeer, setDmPeer] = useState(null)
    const [selectedParticipant, setSelectedParticipant] = useState(null)

    const [participants, setParticipants] = useState([])
    const [messages, setMessages] = useState([])
    const [pinnedIds, setPinnedIds] = useState([])
    const [loading, setLoading] = useState(false)
    const [sending, setSending] = useState(false)
    const [error, setError] = useState('')
    const [draft, setDraft] = useState('')
    const [replyTo, setReplyTo] = useState(null)
    const [editingId, setEditingId] = useState(null)
    const [editingText, setEditingText] = useState('')
    const [searchOpen, setSearchOpen] = useState(false)
    const [searchQ, setSearchQ] = useState('')
    const [searchResults, setSearchResults] = useState(null)
    const [typingNames, setTypingNames] = useState({})
    const [selectedMsgIds, setSelectedMsgIds] = useState([])
    const [highlightedMsgId, setHighlightedMsgId] = useState(null)

    // AI Conclusion state
    const [aiScope, setAiScope] = useState('room') // 'room' | 'workspace' | 'selected'
    const [aiLoading, setAiLoading] = useState(false)
    const [conclusion, setConclusion] = useState(null)
    const [showSources, setShowSources] = useState(false)
    const [actionFeedback, setActionFeedback] = useState('')

    const listEndRef = useRef(null)
    const fileInputRef = useRef(null)
    const typingTimerRef = useRef(null)

    const activeConv = tab === 'dm' ? dmConv : groupConv
    const activeConvId = activeConv?._id

    const loadThread = useCallback(async (convId) => {
        if (!convId) return
        setLoading(true)
        setError('')
        try {
            const res = await getMessages(convId, { limit: 60 })
            const rows = res.data?.data?.messages || res.data?.data || []
            setMessages(Array.isArray(rows) ? rows : [])
            if (rows.length > 0) {
                markConversationRead(convId, rows[rows.length - 1]._id).catch(() => {})
            }
            if (onUnreadChange) onUnreadChange(0)
        } catch (err) {
            setError(err.response?.data?.message || 'Unable to load messages')
        } finally {
            setLoading(false)
        }
    }, [onUnreadChange])

    useEffect(() => {
        if (!isOpen || !roomId) return undefined
        let active = true
        setError('')
        Promise.all([getRoomDiscussion(roomId), getRoomParticipants(roomId)])
            .then(([discRes, partRes]) => {
                if (!active) return
                const conv = discRes.data?.data?.conversation
                setGroupConv(conv || null)
                setPinnedIds((conv?.pinnedMessages || []).map(String))
                setParticipants(partRes.data?.data || [])
                if (conv?._id && tab === 'group') {
                    loadThread(conv._id)
                }
            })
            .catch((err) => {
                if (active) setError(err.response?.data?.message || 'Unable to load room discussion')
            })
        return () => { active = false }
    }, [isOpen, roomId, loadThread, tab])

    useEffect(() => {
        if (!isOpen || !activeConvId) return undefined
        socket.emit('conversation:join', activeConvId)

        const onNew = (payload) => {
            if (String(payload?.conversationId) !== String(activeConvId)) return
            const msg = payload.message
            if (!msg) return
            setMessages((prev) => (prev.some((m) => String(m._id) === String(msg._id)) ? prev : [...prev, msg]))
            markConversationRead(activeConvId, msg._id).catch(() => {})
        }
        const onEdit = (payload) => {
            if (String(payload?.conversationId) !== String(activeConvId)) return
            setMessages((prev) => prev.map((m) => (String(m._id) === String(payload.messageId) ? { ...m, content: payload.content, editedAt: payload.editedAt } : m)))
        }
        const onDelete = (payload) => {
            if (String(payload?.conversationId) !== String(activeConvId)) return
            setMessages((prev) => prev.map((m) => (String(m._id) === String(payload.messageId) ? { ...m, deletedAt: new Date().toISOString(), content: '' } : m)))
        }
        const onPinned = (payload) => {
            if (String(payload?.conversationId) !== String(activeConvId)) return
            setPinnedIds((payload.pinnedMessages || []).map(String))
        }
        const onTypingStart = (payload) => {
            if (String(payload?.conversationId) !== String(activeConvId)) return
            setTypingNames((prev) => ({ ...prev, [payload.userId]: payload.userName || 'Someone' }))
        }
        const onTypingStop = (payload) => {
            if (String(payload?.conversationId) !== String(activeConvId)) return
            setTypingNames((prev) => {
                const copy = { ...prev }
                delete copy[payload.userId]
                return copy
            })
        }

        socket.on('message:new', onNew)
        socket.on('message:edit', onEdit)
        socket.on('message:delete', onDelete)
        socket.on('conversation:pinned', onPinned)
        socket.on('typing:start', onTypingStart)
        socket.on('typing:stop', onTypingStop)

        return () => {
            socket.emit('conversation:leave', activeConvId)
            socket.off('message:new', onNew)
            socket.off('message:edit', onEdit)
            socket.off('message:delete', onDelete)
            socket.off('conversation:pinned', onPinned)
            socket.off('typing:start', onTypingStart)
            socket.off('typing:stop', onTypingStop)
        }
    }, [isOpen, activeConvId])

    useEffect(() => {
        if (listEndRef.current && (tab === 'group' || tab === 'dm')) {
            listEndRef.current.scrollIntoView({ behavior: 'smooth' })
        }
    }, [messages.length, tab])

    if (!isOpen) return null

    const handleSend = async (e) => {
        e.preventDefault()
        if (!activeConvId || !draft.trim() || sending) return
        const text = draft.trim()
        setSending(true)
        setError('')
        try {
            const idempotencyKey = `web_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`
            const res = await sendMessage(activeConvId, {
                content: text,
                replyTo: replyTo?._id || null,
                idempotencyKey
            })
            const msg = res.data?.data?.message || res.data?.data
            if (msg) {
                setMessages((prev) => (prev.some((m) => String(m._id) === String(msg._id)) ? prev : [...prev, msg]))
            }
            setDraft('')
            setReplyTo(null)
            socket.emit('typing:stop', { conversationId: activeConvId })
        } catch (err) {
            setError(err.response?.data?.message || 'Failed to send message')
        } finally {
            setSending(false)
        }
    }

    const handleFileSelect = async (e) => {
        const file = e.target.files?.[0]
        if (!file || !activeConvId) return
        e.target.value = ''
        setSending(true)
        setError('')
        try {
            const fd = new FormData()
            fd.append('file', file)
            const up = await uploadChatAttachment(activeConvId, fd)
            const att = up.data?.data
            if (att?._id) {
                const res = await sendMessage(activeConvId, {
                    content: file.name,
                    messageType: att.isVoiceMessage ? 'voice' : 'file',
                    attachments: [att._id]
                })
                const msg = res.data?.data?.message || res.data?.data
                if (msg) {
                    setMessages((prev) => (prev.some((m) => String(m._id) === String(msg._id)) ? prev : [...prev, msg]))
                }
            }
        } catch (err) {
            setError(err.response?.data?.message || 'Attachment upload failed')
        } finally {
            setSending(false)
        }
    }

    const handleStartPrivateChat = async (participant) => {
        setError('')
        try {
            const res = await startRoomMemberDm(roomId, participant._id)
            const { conversation, peer } = res.data?.data || {}
            if (conversation?._id) {
                setDmConv(conversation)
                setDmPeer(peer || participant)
                setSelectedParticipant(null)
                setTab('dm')
                loadThread(conversation._id)
            }
        } catch (err) {
            setError(err.response?.data?.message || 'Unable to start private chat')
        }
    }

    const handleSearch = async (e) => {
        e.preventDefault()
        if (!activeConvId || !searchQ.trim()) {
            setSearchResults(null)
            return
        }
        try {
            const res = await searchConversationMessages(activeConvId, searchQ.trim())
            setSearchResults(res.data?.data || [])
        } catch (err) {
            setError(err.response?.data?.message || 'Search failed')
        }
    }

    const handleGenerateConclusion = async () => {
        setAiLoading(true)
        setError('')
        setActionFeedback('')
        try {
            const res = await generateRoomConclusion(roomId, {
                conversationId: groupConv?._id || null,
                scope: aiScope,
                selectedMessageIds: aiScope === 'selected' ? selectedMsgIds : []
            })
            setConclusion(res.data?.data || null)
        } catch (err) {
            setError(err.response?.data?.message || 'Unable to generate AI conclusion')
        } finally {
            setAiLoading(false)
        }
    }

    const formatConclusionMarkdown = (c) => {
        if (!c) return ''
        const lines = [
            `## Group Discussion Conclusion (Room ${roomId})`,
            '',
            `### Discussion Summary\n${c.discussionSummary || ''}`,
            c.newDecisions?.length ? `### Decisions Reached\n${c.newDecisions.map((d) => `- **[${d.status}]** ${d.title} (${d.author || 'Team'})`).join('\n')}` : '',
            c.actionItems?.length ? `### Action Items\n${c.actionItems.map((a) => `- ${a.title}${a.suggestedOwner ? ` (${a.suggestedOwner})` : ''}${a.deadline ? ` — ${a.deadline}` : ''}`).join('\n')}` : '',
            c.openQuestions?.length ? `### Open Questions\n${c.openQuestions.map((q) => `- ${q.question}`).join('\n')}` : '',
            `### Final Conclusion\n${c.finalConclusion || ''}`
        ].filter(Boolean)
        return lines.join('\n\n')
    }

    const scrollToMessage = (messageId) => {
        setTab('group')
        setHighlightedMsgId(String(messageId))
        setTimeout(() => {
            const el = document.getElementById(`room-msg-${messageId}`)
            if (el) el.scrollIntoView({ behavior: 'smooth', block: 'center' })
        }, 120)
    }

    const typingText = Object.values(typingNames).slice(0, 2).join(', ')
    const displayedMessages = searchResults !== null ? searchResults : messages

    return (
        <aside className="fixed inset-0 z-40 md:static md:inset-auto w-full md:w-[430px] lg:w-[470px] border-l border-edge bg-surface flex flex-col min-h-0 shrink-0">
            {/* Top Header */}
            <div className="px-4 py-3 border-b border-edge flex items-center justify-between gap-2 bg-surface">
                <div className="flex items-center gap-2 min-w-0">
                    <button
                        type="button"
                        onClick={tab === 'dm' ? () => { setTab('group'); if (groupConv?._id) loadThread(groupConv._id) } : onClose}
                        className="cursor-pointer p-1.5 rounded-lg text-ink-2 hover:text-ink hover:bg-surface-2"
                        title={tab === 'dm' ? 'Back to Room Discussion' : 'Close Discussion'}
                    >
                        ←
                    </button>
                    <div className="min-w-0">
                        <div className="text-xs font-bold text-ink truncate">
                            {tab === 'dm'
                                ? `Private: ${dmPeer?.displayName || dmPeer?.name || 'Member'}`
                                : `Room ${roomId} Discussion`}
                        </div>
                        <div className="text-[11px] text-ink-2 truncate">
                            {tab === 'dm'
                                ? '1:1 private chat · Excluded from Room AI'
                                : `${participants.length} participant(s) · ${onlineUserIds.length || 1} online`}
                        </div>
                    </div>
                </div>

                <div className="flex items-center gap-1.5 shrink-0">
                    {tab === 'group' && (
                        <button
                            type="button"
                            onClick={() => { setSearchOpen((s) => !s); setSearchResults(null) }}
                            className="cursor-pointer h-8 px-2.5 rounded-full text-[11px] border border-edge bg-surface-2 text-ink-2 hover:text-ink"
                            title="Search messages"
                        >
                            Search
                        </button>
                    )}
                    <button
                        type="button"
                        onClick={() => setTab('ai')}
                        className={`cursor-pointer h-8 px-3 rounded-full text-[11px] font-semibold border transition ${
                            tab === 'ai'
                                ? 'bg-accent text-accent-fg border-accent'
                                : 'bg-accent/10 border-accent/40 text-accent hover:bg-accent/20'
                        }`}
                    >
                        ✨ AI Conclusion
                    </button>
                </div>
            </div>

            {/* Sub-Navigation */}
            <div className="px-3 py-2 border-b border-edge bg-surface-2 flex items-center gap-1.5 overflow-x-auto">
                {[
                    { id: 'group', label: 'Group Chat' },
                    { id: 'participants', label: `Members (${participants.length})` },
                    ...(dmConv ? [{ id: 'dm', label: `DM: @${dmPeer?.username || 'member'}` }] : []),
                    { id: 'ai', label: 'AI Conclusion' }
                ].map((item) => (
                    <button
                        key={item.id}
                        type="button"
                        onClick={() => {
                            setTab(item.id)
                            if (item.id === 'group' && groupConv?._id) loadThread(groupConv._id)
                            if (item.id === 'dm' && dmConv?._id) loadThread(dmConv._id)
                        }}
                        className={`cursor-pointer shrink-0 px-3 py-1 rounded-full text-[11px] font-medium transition ${
                            tab === item.id ? 'bg-surface text-ink shadow-xs border border-edge' : 'text-ink-2 hover:text-ink'
                        }`}
                    >
                        {item.label}
                    </button>
                ))}
            </div>

            {error && (
                <div className="mx-3 mt-2 px-3 py-2 rounded-xl bg-red-500/10 border border-red-500/20 text-red-500 text-xs flex justify-between gap-2">
                    <span>{error}</span>
                    <button type="button" onClick={() => setError('')} className="cursor-pointer font-semibold">✕</button>
                </div>
            )}

            {/* Search bar */}
            {searchOpen && (tab === 'group' || tab === 'dm') && (
                <form onSubmit={handleSearch} className="px-3 py-2 border-b border-edge flex gap-2 bg-surface">
                    <input
                        type="text"
                        value={searchQ}
                        onChange={(e) => setSearchQ(e.target.value)}
                        placeholder="Search messages in this thread…"
                        className="flex-1 h-8 px-3 rounded-lg border border-edge bg-surface-2 text-xs text-ink outline-none focus:border-accent"
                    />
                    <button type="submit" className="cursor-pointer h-8 px-3 rounded-lg bg-accent text-accent-fg text-xs font-medium">Find</button>
                    {searchResults !== null && (
                        <button type="button" onClick={() => { setSearchResults(null); setSearchQ('') }} className="cursor-pointer h-8 px-2 text-xs text-ink-2">Clear</button>
                    )}
                </form>
            )}

            {/* TAB: GROUP OR DM MESSAGES */}
            {(tab === 'group' || tab === 'dm') && (
                <>
                    <div className="flex-1 overflow-y-auto p-3 space-y-2.5">
                        {loading ? (
                            <div className="text-xs text-ink-2 py-8 text-center">Loading messages…</div>
                        ) : displayedMessages.length === 0 ? (
                            <div className="text-xs text-ink-2 py-10 text-center">
                                {tab === 'dm'
                                    ? 'Start a private conversation. Private DMs are never shared with Room AI.'
                                    : 'No group messages yet. Start the discussion for this Room.'}
                            </div>
                        ) : (
                            displayedMessages.map((msg) => {
                                const isDeleted = Boolean(msg.deletedAt)
                                const isPinned = pinnedIds.includes(String(msg._id))
                                const isSelected = selectedMsgIds.includes(String(msg._id))
                                const isHighlighted = highlightedMsgId === String(msg._id)
                                return (
                                    <div
                                        key={msg._id}
                                        id={`room-msg-${msg._id}`}
                                        className={`p-2.5 rounded-xl border text-xs transition ${
                                            isHighlighted
                                                ? 'border-accent bg-accent/10'
                                                : isPinned
                                                    ? 'border-amber-500/40 bg-amber-500/5'
                                                    : 'border-edge bg-surface-2'
                                        }`}
                                    >
                                        <div className="flex items-center justify-between gap-2 mb-1">
                                            <div className="flex items-center gap-1.5 min-w-0">
                                                {tab === 'group' && !isDeleted && (
                                                    <input
                                                        type="checkbox"
                                                        checked={isSelected}
                                                        onChange={(e) => {
                                                            setSelectedMsgIds((prev) =>
                                                                e.target.checked
                                                                    ? [...prev, String(msg._id)]
                                                                    : prev.filter((id) => id !== String(msg._id))
                                                            )
                                                        }}
                                                        title="Select for AI Conclusion"
                                                        className="accent-accent"
                                                    />
                                                )}
                                                <span className="font-semibold text-ink truncate">
                                                    {msg.sender?.displayName || msg.sender?.name || 'Member'}
                                                </span>
                                                {msg.sender?.username && (
                                                    <span className="text-[10px] text-ink-3">@{msg.sender.username}</span>
                                                )}
                                                {isPinned && <span className="text-[10px] text-amber-600 font-medium">📌 Pinned</span>}
                                            </div>
                                            <span className="text-[10px] text-ink-3 shrink-0">
                                                {new Date(msg.createdAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                                            </span>
                                        </div>

                                        {msg.replyTo && !msg.replyTo.deletedAt && (
                                            <div className="mb-1.5 px-2 py-1 rounded bg-surface border-l-2 border-accent text-[11px] text-ink-2 truncate">
                                                ↩ {msg.replyTo.content}
                                            </div>
                                        )}

                                        {editingId === msg._id ? (
                                            <div className="flex gap-1.5 mt-1">
                                                <input
                                                    value={editingText}
                                                    onChange={(e) => setEditingText(e.target.value)}
                                                    className="flex-1 h-8 px-2 rounded border border-edge bg-surface text-xs"
                                                />
                                                <button
                                                    type="button"
                                                    onClick={async () => {
                                                        await editMessage(msg._id, editingText)
                                                        setMessages((prev) => prev.map((m) => (m._id === msg._id ? { ...m, content: editingText, editedAt: new Date().toISOString() } : m)))
                                                        setEditingId(null)
                                                    }}
                                                    className="cursor-pointer px-2 rounded bg-accent text-accent-fg text-[11px]"
                                                >
                                                    Save
                                                </button>
                                            </div>
                                        ) : (
                                            <p className="text-ink whitespace-pre-wrap break-words">
                                                {isDeleted ? <em className="text-ink-3">Message deleted</em> : msg.content}
                                            </p>
                                        )}

                                        {!isDeleted && msg.attachments?.length > 0 && (
                                            <div className="mt-1.5 flex flex-wrap gap-1.5">
                                                {msg.attachments.map((att) => (
                                                    <span key={att._id || att} className="px-2 py-1 rounded bg-surface border border-edge text-[11px] text-ink-2">
                                                        📎 {att.originalName || 'Attachment'}
                                                    </span>
                                                ))}
                                            </div>
                                        )}

                                        {!isDeleted && (
                                            <div className="mt-2 flex flex-wrap items-center gap-1.5 text-[10px]">
                                                {QUICK_REACTIONS.map((emoji) => (
                                                    <button
                                                        key={emoji}
                                                        type="button"
                                                        onClick={async () => {
                                                            const r = await reactToMessage(msg._id, emoji)
                                                            const updated = r.data?.data?.reactions
                                                            if (updated) setMessages((prev) => prev.map((m) => (m._id === msg._id ? { ...m, reactions: updated } : m)))
                                                        }}
                                                        className="cursor-pointer px-1.5 py-0.5 rounded bg-surface border border-edge hover:border-ink-3"
                                                    >
                                                        {emoji}
                                                    </button>
                                                ))}
                                                {(msg.reactions || []).map((r) => (
                                                    <span key={r.emoji} className="px-1.5 py-0.5 rounded bg-accent/10 text-accent font-medium">
                                                        {r.emoji} {r.users?.length || 1}
                                                    </span>
                                                ))}
                                                <button type="button" onClick={() => setReplyTo(msg)} className="cursor-pointer text-ink-2 hover:text-ink ml-auto">Reply</button>
                                                <button
                                                    type="button"
                                                    onClick={() => togglePinMessage(activeConvId, msg._id)}
                                                    className="cursor-pointer text-ink-2 hover:text-ink"
                                                >
                                                    {isPinned ? 'Unpin' : 'Pin'}
                                                </button>
                                                <button
                                                    type="button"
                                                    onClick={() => { setEditingId(msg._id); setEditingText(msg.content) }}
                                                    className="cursor-pointer text-ink-2 hover:text-ink"
                                                >
                                                    Edit
                                                </button>
                                                <button
                                                    type="button"
                                                    onClick={async () => {
                                                        await deleteMessage(msg._id)
                                                        setMessages((prev) => prev.map((m) => (m._id === msg._id ? { ...m, deletedAt: new Date().toISOString(), content: '' } : m)))
                                                    }}
                                                    className="cursor-pointer text-red-500 hover:underline"
                                                >
                                                    Delete
                                                </button>
                                            </div>
                                        )}
                                    </div>
                                )
                            })
                        )}
                        <div ref={listEndRef} />
                    </div>

                    {typingText && (
                        <div className="px-4 py-1 text-[11px] text-accent animate-pulse">
                            {typingText} typing…
                        </div>
                    )}

                    {/* Composer */}
                    <form onSubmit={handleSend} className="p-3 border-t border-edge bg-surface space-y-2">
                        {replyTo && (
                            <div className="flex items-center justify-between px-2.5 py-1 rounded-lg bg-surface-2 text-[11px] text-ink-2">
                                <span className="truncate">Replying to: {replyTo.content}</span>
                                <button type="button" onClick={() => setReplyTo(null)} className="cursor-pointer font-semibold">✕</button>
                            </div>
                        )}
                        <div className="flex items-center gap-2">
                            <input ref={fileInputRef} type="file" onChange={handleFileSelect} className="hidden" />
                            <button
                                type="button"
                                onClick={() => fileInputRef.current?.click()}
                                className="cursor-pointer h-9 px-2.5 rounded-xl border border-edge bg-surface-2 text-xs hover:border-ink-3"
                                title="Attach file or audio"
                            >
                                📎
                            </button>
                            <input
                                type="text"
                                value={draft}
                                onChange={(e) => {
                                    setDraft(e.target.value)
                                    if (activeConvId) {
                                        socket.emit('typing:start', { conversationId: activeConvId })
                                        clearTimeout(typingTimerRef.current)
                                        typingTimerRef.current = setTimeout(() => {
                                            socket.emit('typing:stop', { conversationId: activeConvId })
                                        }, 1800)
                                    }
                                }}
                                placeholder={tab === 'dm' ? 'Send private message…' : 'Message room discussion… (@mention)'}
                                className="flex-1 h-9 px-3 rounded-xl border border-edge bg-surface-2 text-xs text-ink outline-none focus:border-accent"
                            />
                            <button
                                type="submit"
                                disabled={!draft.trim() || sending}
                                className="cursor-pointer h-9 px-3.5 rounded-xl bg-accent text-accent-fg text-xs font-semibold disabled:opacity-40"
                            >
                                {sending ? '…' : 'Send'}
                            </button>
                        </div>
                    </form>
                </>
            )}

            {/* TAB: PARTICIPANTS */}
            {tab === 'participants' && (
                <div className="flex-1 overflow-y-auto p-3 space-y-2.5">
                    {selectedParticipant && (
                        <div className="p-3.5 rounded-2xl border border-accent/40 bg-accent/5 space-y-2 text-xs">
                            <div className="flex items-center justify-between">
                                <div>
                                    <div className="font-bold text-ink">{selectedParticipant.displayName}</div>
                                    {selectedParticipant.username && <div className="text-ink-2">@{selectedParticipant.username}</div>}
                                    {selectedParticipant.designation && <div className="text-ink-3">{selectedParticipant.designation}</div>}
                                </div>
                                <button type="button" onClick={() => setSelectedParticipant(null)} className="cursor-pointer text-ink-2">✕</button>
                            </div>
                            <button
                                type="button"
                                onClick={() => handleStartPrivateChat(selectedParticipant)}
                                className="cursor-pointer w-full h-9 rounded-xl bg-accent text-accent-fg font-semibold"
                            >
                                Private Message
                            </button>
                        </div>
                    )}

                    {participants.map((p) => {
                        const isOnline = onlineUserIds.includes(String(p._id))
                        return (
                            <div
                                key={p._id}
                                onClick={() => setSelectedParticipant(p)}
                                className="cursor-pointer p-3 rounded-xl border border-edge bg-surface-2 hover:border-ink-3 flex items-center justify-between gap-3"
                            >
                                <div className="flex items-center gap-2.5 min-w-0">
                                    <div className={`w-2.5 h-2.5 rounded-full shrink-0 ${isOnline ? 'bg-emerald-500' : 'bg-ink-3'}`} />
                                    <div className="min-w-0">
                                        <div className="text-xs font-semibold text-ink truncate">{p.displayName}</div>
                                        <div className="text-[11px] text-ink-2 truncate">
                                            {p.username ? `@${p.username} · ` : ''}{p.role}
                                        </div>
                                    </div>
                                </div>
                                <button
                                    type="button"
                                    onClick={(e) => { e.stopPropagation(); handleStartPrivateChat(p) }}
                                    className="cursor-pointer h-8 px-2.5 rounded-lg border border-edge bg-surface text-[11px] font-medium hover:border-accent"
                                >
                                    Private Chat
                                </button>
                            </div>
                        )
                    })}
                </div>
            )}

            {/* TAB: GROUP-ONLY RAG AI CONCLUSION */}
            {tab === 'ai' && (
                <div className="flex-1 overflow-y-auto p-3.5 space-y-3 text-xs">
                    <div className="p-3 rounded-xl border border-edge bg-surface-2 sync-depth-card space-y-2.5">
                        <div className="flex items-center gap-2.5">
                            <InteractiveOrb
                                state={error ? 'error' : aiLoading ? 'thinking' : conclusion ? 'success' : 'idle'}
                                size={36}
                                showLabel
                            />
                            <div className="font-semibold text-ink">Context Scope (Group Discussions Only)</div>
                        </div>
                        <select
                            value={aiScope}
                            onChange={(e) => setAiScope(e.target.value)}
                            className="w-full h-9 px-2.5 rounded-lg border border-edge bg-surface text-xs text-ink"
                        >
                            <option value="room">This Room (Note + Group Chat + Room History)</option>
                            {workspaceId && <option value="workspace">This Room + Workspace Knowledge (RAG)</option>}
                            <option value="selected">Selected Messages ({selectedMsgIds.length}) + Room Knowledge</option>
                        </select>
                        <button
                            type="button"
                            onClick={handleGenerateConclusion}
                            disabled={aiLoading}
                            className="cursor-pointer w-full h-9 rounded-xl bg-accent text-accent-fg font-semibold disabled:opacity-50"
                        >
                            {aiLoading ? 'Analyzing Group Discussion & RAG Context…' : conclusion ? 'Regenerate AI Conclusion' : 'Generate AI Conclusion'}
                        </button>
                    </div>

                    {actionFeedback && (
                        <div className="px-3 py-2 rounded-xl bg-emerald-500/10 border border-emerald-500/30 text-emerald-700 text-xs">
                            {actionFeedback}
                        </div>
                    )}

                    {conclusion && (
                        <div className="space-y-3">
                            <div className="p-3 rounded-xl border border-edge bg-surface-2 sync-depth-card space-y-1.5">
                                <div className="font-bold text-ink">Discussion Summary</div>
                                <p className="text-ink-2 leading-relaxed">{conclusion.discussionSummary}</p>
                            </div>

                            {conclusion.conflicts?.length > 0 && (
                                <div className="p-3 rounded-xl border border-amber-500/40 bg-amber-500/10 space-y-1">
                                    <div className="font-bold text-amber-700">Conflicts with Historical Decisions</div>
                                    {conclusion.conflicts.map((c, idx) => (
                                        <div key={idx} className="text-[11px] text-ink">
                                            • <strong>{c.historicalDecisionTitle}</strong>: {c.description}
                                        </div>
                                    ))}
                                </div>
                            )}

                            {conclusion.newDecisions?.length > 0 && (
                                <div className="p-3 rounded-xl border border-edge bg-surface-2 space-y-2">
                                    <div className="font-bold text-ink">Decisions Reached</div>
                                    {conclusion.newDecisions.map((d, idx) => (
                                        <div key={idx} className="p-2 rounded-lg bg-surface border border-edge space-y-1">
                                            <div className="flex items-center justify-between gap-2">
                                                <span className="font-semibold text-ink">{d.title}</span>
                                                <span className="px-2 py-0.5 rounded-full text-[10px] bg-accent/10 text-accent">{d.status}</span>
                                            </div>
                                            <div className="flex items-center gap-2 text-[10px] text-ink-2">
                                                {d.messageId && (
                                                    <button type="button" onClick={() => scrollToMessage(d.messageId)} className="cursor-pointer text-accent underline">
                                                        View source ({d.author})
                                                    </button>
                                                )}
                                                <button
                                                    type="button"
                                                    onClick={async () => {
                                                        await saveDecisionFromRoomConclusion(roomId, conclusion.conclusionId, {
                                                            title: d.title,
                                                            reasoning: d.reasoning,
                                                            supportingEvidence: d.evidence,
                                                            sourceMessageId: d.messageId
                                                        })
                                                        setActionFeedback(`Saved confirmed decision: "${d.title}"`)
                                                    }}
                                                    className="cursor-pointer ml-auto px-2 py-0.5 rounded bg-surface-2 border border-edge hover:border-accent"
                                                >
                                                    Save Decision
                                                </button>
                                            </div>
                                        </div>
                                    ))}
                                </div>
                            )}

                            {conclusion.actionItems?.length > 0 && (
                                <div className="p-3 rounded-xl border border-edge bg-surface-2 space-y-2">
                                    <div className="font-bold text-ink">Suggested Action Items</div>
                                    {conclusion.actionItems.map((a, idx) => (
                                        <div key={idx} className="p-2 rounded-lg bg-surface border border-edge space-y-1">
                                            <div className="font-medium text-ink">{a.title}</div>
                                            <div className="text-[10px] text-ink-2">
                                                {a.suggestedOwner ? `Owner: ${a.suggestedOwner} · ` : ''}
                                                {a.deadline ? `Deadline: ${a.deadline}` : 'No explicit deadline'}
                                                {a.duplicateOfTaskId && ' · Similar task exists'}
                                            </div>
                                            <div className="flex items-center gap-2 text-[10px]">
                                                {a.messageId && (
                                                    <button type="button" onClick={() => scrollToMessage(a.messageId)} className="cursor-pointer text-accent underline">
                                                        Source message
                                                    </button>
                                                )}
                                                <button
                                                    type="button"
                                                    onClick={async () => {
                                                        const r = await createTaskFromRoomConclusion(roomId, conclusion.conclusionId, {
                                                            title: a.title,
                                                            dueDateText: a.deadline || '',
                                                            sourceMessageId: a.messageId
                                                        })
                                                        setActionFeedback(r.data?.data?.deduplicated ? `Existing task matched: "${a.title}"` : `Task created: "${a.title}"`)
                                                    }}
                                                    className="cursor-pointer ml-auto px-2 py-0.5 rounded bg-accent text-accent-fg font-semibold"
                                                >
                                                    Approve &amp; Create Task
                                                </button>
                                            </div>
                                        </div>
                                    ))}
                                </div>
                            )}

                            {conclusion.openQuestions?.length > 0 && (
                                <div className="p-3 rounded-xl border border-edge bg-surface-2 space-y-1">
                                    <div className="font-bold text-ink">Open Questions</div>
                                    {conclusion.openQuestions.map((q, idx) => (
                                        <div key={idx} className="text-[11px] text-ink-2">• {q.question}</div>
                                    ))}
                                </div>
                            )}

                            <div className="p-3 rounded-xl border border-edge bg-surface-2 space-y-2">
                                <div className="font-bold text-ink">Final Conclusion</div>
                                <p className="text-ink-2">{conclusion.finalConclusion}</p>
                                <div className="flex flex-wrap gap-1.5 pt-1">
                                    <button
                                        type="button"
                                        onClick={async () => {
                                            await approveRoomConclusion(roomId, conclusion.conclusionId)
                                            setActionFeedback('Conclusion approved and indexed for future Room RAG.')
                                        }}
                                        className="cursor-pointer px-2.5 py-1 rounded-lg bg-emerald-600 text-white text-[11px] font-medium"
                                    >
                                        Approve Conclusion
                                    </button>
                                    {onInsertIntoNote && (
                                        <button
                                            type="button"
                                            onClick={() => {
                                                onInsertIntoNote(formatConclusionMarkdown(conclusion))
                                                setActionFeedback('Inserted approved summary into note.')
                                            }}
                                            className="cursor-pointer px-2.5 py-1 rounded-lg border border-edge bg-surface text-[11px] font-medium"
                                        >
                                            Insert into Note
                                        </button>
                                    )}
                                    <button
                                        type="button"
                                        onClick={() => {
                                            navigator.clipboard?.writeText(formatConclusionMarkdown(conclusion))
                                            setActionFeedback('Copied conclusion to clipboard.')
                                        }}
                                        className="cursor-pointer px-2.5 py-1 rounded-lg border border-edge bg-surface text-[11px]"
                                    >
                                        Copy
                                    </button>
                                    <button
                                        type="button"
                                        onClick={() => setShowSources((s) => !s)}
                                        className="cursor-pointer px-2.5 py-1 rounded-lg border border-edge bg-surface text-[11px]"
                                    >
                                        Sources ({conclusion.citations?.length || 0})
                                    </button>
                                    <button
                                        type="button"
                                        onClick={() => setConclusion(null)}
                                        className="cursor-pointer px-2.5 py-1 rounded-lg text-ink-2 text-[11px]"
                                    >
                                        Dismiss
                                    </button>
                                </div>
                            </div>

                            {showSources && conclusion.citations?.length > 0 && (
                                <div className="p-3 rounded-xl border border-edge bg-surface-2 space-y-1.5">
                                    <div className="font-bold text-ink">Retrieved Sources &amp; Citations</div>
                                    {conclusion.citations.map((cit, idx) => (
                                        <button
                                            key={idx}
                                            type="button"
                                            onClick={() => {
                                                if (cit.sourceType === 'Group Message') scrollToMessage(cit.sourceId)
                                                else if (cit.deepLink && cit.deepLink !== `/editor/${roomId}`) navigate(cit.deepLink)
                                            }}
                                            className="cursor-pointer w-full text-left p-2 rounded-lg bg-surface border border-edge hover:border-accent block"
                                        >
                                            <div className="font-semibold text-ink">[{cit.sourceType}] {cit.title}</div>
                                            <div className="text-[10px] text-ink-2 truncate">{cit.excerpt}</div>
                                        </button>
                                    ))}
                                </div>
                            )}
                        </div>
                    )}
                </div>
            )}
        </aside>
    )
}
