import { useState, useEffect, useCallback, useRef } from 'react'
import { useParams, useNavigate } from 'react-router-dom'
import Navbar from '../components/Navbar'
import socket from '../socket/socket'
import API from '../api/axios'
import {
    getInbox,
    getMessageRequests,
    sendMessageRequest,
    respondMessageRequest,
    searchUsers,
    getWorkspaceChannels,
    getMeetingChat,
    getMessages,
    sendMessage,
    deleteMessage,
    reactToMessage,
    markConversationRead,
    uploadChatAttachment,
    transcribeVoiceMessage,
    summarizeConversation,
    suggestTasksFromChat,
    approveTaskFromChat,
    saveChatAsNote
} from '../api/comm'

const INBOX_FILTERS = [
    { id: 'all', label: 'All' },
    { id: 'personal', label: 'Personal' },
    { id: 'workspaces', label: 'Workspaces' },
    { id: 'meetings', label: 'Meetings' },
    { id: 'communities', label: 'Communities' },
    { id: 'unread', label: 'Unread' }
]

const QUICK_REACTIONS = ['👍', '❤️', '🔥', '✅']

export default function InboxPage({ mode = 'inbox' }) {
    const { conversationId, workspaceId, meetingId } = useParams()
    const navigate = useNavigate()

    const [filter, setFilter] = useState('all')
    const [showRequests, setShowRequests] = useState(mode === 'requests')
    const [conversations, setConversations] = useState([])
    const [requests, setRequests] = useState({ incoming: [], outgoing: [] })
    const [activeConv, setActiveConv] = useState(null)
    const [messages, setMessages] = useState([])
    const [nextCursor, setNextCursor] = useState(null)
    const [composer, setComposer] = useState('')
    const [replyTo, setReplyTo] = useState(null)
    const [typingUser, setTypingUser] = useState('')
    const [error, setError] = useState('')
    const [notice, setNotice] = useState('')

    // Discovery modal
    const [showNewDm, setShowNewDm] = useState(false)
    const [userQuery, setUserQuery] = useState('')
    const [userResults, setUserResults] = useState([])
    const [dmRecipient, setDmRecipient] = useState(null)
    const [dmFirstMsg, setDmFirstMsg] = useState('')

    // AI Conversation Drawer
    const [aiDrawerOpen, setAiDrawerOpen] = useState(false)
    const [aiSummary, setAiSummary] = useState('')
    const [aiTasks, setAiTasks] = useState([])
    const [aiLoading, setAiLoading] = useState(false)

    const bottomRef = useRef(null)

    const loadInbox = useCallback(async () => {
        try {
            const [inboxRes, reqRes] = await Promise.all([
                getInbox(filter),
                getMessageRequests()
            ])
            setConversations(inboxRes.data?.data || [])
            setRequests(reqRes.data?.data || { incoming: [], outgoing: [] })
        } catch (err) {
            if (err.response?.status === 401) navigate('/', { replace: true })
        }
    }, [filter, navigate])

    const loadConversation = useCallback(async (convId) => {
        if (!convId) return
        setError('')
        try {
            const res = await getMessages(convId)
            setActiveConv(res.data?.data?.conversation || null)
            setMessages(res.data?.data?.items || [])
            setNextCursor(res.data?.data?.nextCursor || null)
            await markConversationRead(convId).catch(() => {})
        } catch (err) {
            setError(err.response?.data?.message || 'Unable to load conversation')
        }
    }, [])

    useEffect(() => {
        loadInbox()
    }, [loadInbox])

    useEffect(() => {
        if (conversationId) {
            loadConversation(conversationId)
        } else if (workspaceId) {
            getWorkspaceChannels(workspaceId)
                .then((res) => {
                    const ch = res.data?.data?.[0]
                    if (ch?._id) loadConversation(ch._id)
                })
                .catch((err) => setError(err.response?.data?.message || 'Unable to load workspace chat'))
        } else if (meetingId) {
            getMeetingChat(meetingId)
                .then((res) => {
                    const ch = res.data?.data?.conversation
                    if (ch?._id) loadConversation(ch._id)
                })
                .catch((err) => setError(err.response?.data?.message || 'Unable to load meeting chat'))
        }
    }, [conversationId, workspaceId, meetingId, loadConversation])

    // Socket.IO room subscription
    useEffect(() => {
        const cid = activeConv?._id
        if (!cid) return
        const token = localStorage.getItem('token')
        if (token && !socket.connected) {
            socket.auth = { token }
            socket.connect()
        }
        socket.emit('conversation:join', cid)

        const onNew = (payload) => {
            if (payload?.conversationId !== String(cid)) return
            setMessages((prev) => {
                if (prev.some((m) => String(m._id) === String(payload.message._id))) return prev
                return [...prev, payload.message]
            })
            markConversationRead(cid, payload.message._id).catch(() => {})
        }
        const onDelete = (payload) => {
            if (payload?.conversationId !== String(cid)) return
            setMessages((prev) => prev.map((m) => (String(m._id) === payload.messageId ? { ...m, deletedAt: payload.deletedAt, content: '' } : m)))
        }
        const onReaction = (payload) => {
            if (payload?.conversationId !== String(cid)) return
            setMessages((prev) => prev.map((m) => (String(m._id) === payload.messageId ? { ...m, reactions: payload.reactions } : m)))
        }
        const onTypingStart = (payload) => {
            if (payload?.conversationId === String(cid)) setTypingUser(payload.userName || 'Someone')
        }
        const onTypingStop = (payload) => {
            if (payload?.conversationId === String(cid)) setTypingUser('')
        }

        socket.on('message:new', onNew)
        socket.on('message:delete', onDelete)
        socket.on('message:reaction', onReaction)
        socket.on('typing:start', onTypingStart)
        socket.on('typing:stop', onTypingStop)

        return () => {
            socket.emit('conversation:leave', cid)
            socket.off('message:new', onNew)
            socket.off('message:delete', onDelete)
            socket.off('message:reaction', onReaction)
            socket.off('typing:start', onTypingStart)
            socket.off('typing:stop', onTypingStop)
        }
    }, [activeConv?._id])

    useEffect(() => {
        bottomRef.current?.scrollIntoView({ behavior: 'smooth' })
    }, [messages.length])

    const handleSend = async (e) => {
        e.preventDefault()
        if (!activeConv?._id || !composer.trim()) return
        const text = composer.trim()
        setComposer('')
        setError('')
        try {
            const idempotencyKey = `${Date.now()}_${Math.random().toString(36).slice(2, 8)}`
            const res = await sendMessage(activeConv._id, {
                content: text,
                replyTo: replyTo?._id || null,
                idempotencyKey
            })
            setReplyTo(null)
            const msg = res.data?.data?.message
            if (msg) {
                setMessages((prev) => (prev.some((m) => String(m._id) === String(msg._id)) ? prev : [...prev, msg]))
            }
            socket.emit('typing:stop', { conversationId: activeConv._id })
            loadInbox()
        } catch (err) {
            setError(err.response?.data?.message || 'Failed to send message')
        }
    }

    const handleFileSend = async (file) => {
        if (!file || !activeConv?._id) return
        setError('')
        try {
            const fd = new FormData()
            fd.append('file', file)
            if (file.type.startsWith('audio/')) fd.append('isVoiceMessage', 'true')
            const up = await uploadChatAttachment(activeConv._id, fd)
            const att = up.data?.data
            if (att?._id) {
                await sendMessage(activeConv._id, {
                    messageType: att.isVoiceMessage ? 'voice' : 'file',
                    content: att.isVoiceMessage ? '' : file.name,
                    attachments: [att._id],
                    idempotencyKey: `att_${att._id}`
                })
                loadConversation(activeConv._id)
            }
        } catch (err) {
            setError(err.response?.data?.message || 'Attachment upload failed')
        }
    }

    const handleDownloadAttachment = async (att) => {
        const res = await API.get(`/chat/attachments/${att._id}/download`, { responseType: 'blob' })
        const url = URL.createObjectURL(res.data)
        const a = document.createElement('a')
        a.href = url
        a.download = att.originalName
        a.click()
        URL.revokeObjectURL(url)
    }

    const handleUserSearch = async (val) => {
        setUserQuery(val)
        if (val.trim().length < 2) {
            setUserResults([])
            return
        }
        const res = await searchUsers(val.trim())
        setUserResults(res.data?.data || [])
    }

    const handleSendRequest = async (e) => {
        e.preventDefault()
        if (!dmRecipient || !dmFirstMsg.trim()) return
        try {
            const res = await sendMessageRequest(dmRecipient.id, dmFirstMsg.trim())
            setShowNewDm(false)
            setDmRecipient(null)
            setDmFirstMsg('')
            if (res.data?.data?.alreadyConnected && res.data?.data?.conversation?._id) {
                loadConversation(res.data.data.conversation._id)
            } else {
                setNotice('Message request sent.')
                loadInbox()
            }
        } catch (err) {
            setError(err.response?.data?.message || 'Unable to send request')
        }
    }

    const runSummarize = async () => {
        if (!activeConv?._id) return
        setAiLoading(true)
        try {
            const res = await summarizeConversation(activeConv._id)
            setAiSummary(res.data?.data?.summary || '')
        } finally {
            setAiLoading(false)
        }
    }

    const runExtractTasks = async () => {
        if (!activeConv?._id) return
        setAiLoading(true)
        try {
            const res = await suggestTasksFromChat(activeConv._id)
            setAiTasks(res.data?.data?.suggestions || [])
        } finally {
            setAiLoading(false)
        }
    }

    const handleSaveAsNote = async () => {
        if (!activeConv?._id) return
        const res = await saveChatAsNote(activeConv._id, {})
        const roomId = res.data?.data?.note?.roomId
        if (roomId) setNotice(`Saved conversation as Note (${roomId}).`)
    }

    return (
        <div className="min-h-screen bg-surface text-ink flex flex-col">
            <Navbar />

            <div className="flex-1 max-w-7xl w-full mx-auto flex min-h-0 border-x border-edge">
                {/* Left Sidebar: Inbox */}
                <aside className={`w-full md:w-80 border-r border-edge bg-surface-2 flex flex-col ${activeConv && !showRequests ? 'hidden md:flex' : 'flex'}`}>
                    <div className="p-3.5 border-b border-edge space-y-2.5">
                        <div className="flex items-center justify-between gap-2">
                            <h1 className="text-sm font-bold text-ink">SyncSpace Inbox</h1>
                            <div className="flex gap-1.5">
                                <button
                                    onClick={() => setShowRequests((p) => !p)}
                                    className="cursor-pointer px-2.5 py-1 rounded-lg border border-edge bg-surface text-[11px] font-medium"
                                >
                                    Requests ({requests.incoming?.length || 0})
                                </button>
                                <button
                                    onClick={() => setShowNewDm(true)}
                                    className="cursor-pointer px-2.5 py-1 rounded-lg bg-accent text-accent-fg text-[11px] font-semibold"
                                >
                                    + DM
                                </button>
                            </div>
                        </div>

                        <div className="flex gap-1 overflow-x-auto pb-0.5">
                            {INBOX_FILTERS.map((f) => (
                                <button
                                    key={f.id}
                                    onClick={() => { setShowRequests(false); setFilter(f.id) }}
                                    className={`cursor-pointer shrink-0 px-2.5 py-1 rounded-lg text-[11px] font-medium border ${
                                        filter === f.id && !showRequests
                                            ? 'bg-accent text-accent-fg border-accent'
                                            : 'bg-surface border-edge text-ink-2'
                                    }`}
                                >
                                    {f.label}
                                </button>
                            ))}
                        </div>
                    </div>

                    <div className="flex-1 overflow-y-auto divide-y divide-edge/60">
                        {showRequests ? (
                            <div className="p-3 space-y-3 text-xs">
                                <div className="font-bold text-ink">Incoming Requests ({requests.incoming?.length || 0})</div>
                                {(requests.incoming || []).map((req) => (
                                    <div key={req._id} className="p-3 rounded-xl bg-surface border border-edge space-y-2">
                                        <div className="font-semibold text-ink">{req.fromUser?.displayName || req.fromUser?.name} (@{req.fromUser?.username || 'user'})</div>
                                        <div className="text-ink-2">{req.initialMessage}</div>
                                        <div className="flex gap-1.5">
                                            <button onClick={() => respondMessageRequest(req._id, 'accept').then((r) => { loadInbox(); if (r.data?.data?.conversation?._id) { setShowRequests(false); loadConversation(r.data.data.conversation._id) } })} className="cursor-pointer px-2.5 py-1 rounded-lg bg-accent text-accent-fg font-semibold">Accept</button>
                                            <button onClick={() => respondMessageRequest(req._id, 'reject').then(loadInbox)} className="cursor-pointer px-2.5 py-1 rounded-lg border border-edge">Reject</button>
                                            <button onClick={() => respondMessageRequest(req._id, 'block').then(loadInbox)} className="cursor-pointer px-2.5 py-1 rounded-lg text-red-600">Block</button>
                                        </div>
                                    </div>
                                ))}
                            </div>
                        ) : conversations.length === 0 ? (
                            <div className="p-6 text-center text-xs text-ink-2">No conversations yet. Click + DM or open a workspace.</div>
                        ) : conversations.map((c) => (
                            <button
                                key={c._id}
                                onClick={() => loadConversation(c._id)}
                                className={`cursor-pointer w-full text-left p-3.5 hover:bg-surface transition flex items-start justify-between gap-2 ${
                                    activeConv?._id === c._id ? 'bg-surface border-l-2 border-l-accent' : ''
                                }`}
                            >
                                <div className="min-w-0">
                                    <div className="text-xs font-semibold text-ink truncate">{c.title || c.channelSlug}</div>
                                    <div className="text-[11px] text-ink-2 truncate mt-0.5">{c.lastMessagePreview || c.type}</div>
                                </div>
                                {c.unreadCount > 0 && (
                                    <span className="px-2 py-0.5 rounded-full bg-accent text-accent-fg text-[10px] font-bold shrink-0">
                                        {c.unreadCount}
                                    </span>
                                )}
                            </button>
                        ))}
                    </div>
                </aside>

                {/* Center: Active Conversation */}
                <main className={`flex-1 flex flex-col min-w-0 bg-surface ${!activeConv ? 'hidden md:flex' : 'flex'}`}>
                    {!activeConv ? (
                        <div className="flex-1 flex items-center justify-center text-xs text-ink-2 p-6 text-center">
                            Select a conversation or start a new DM to begin collaborating.
                        </div>
                    ) : (
                        <>
                            <div className="px-4 py-3 border-b border-edge bg-surface-2 flex items-center justify-between gap-2">
                                <div className="flex items-center gap-2 min-w-0">
                                    <button onClick={() => setActiveConv(null)} className="md:hidden cursor-pointer text-xs text-ink-2 px-2 py-1">←</button>
                                    <div className="min-w-0">
                                        <div className="text-sm font-bold text-ink truncate">{activeConv.title || activeConv.channelSlug}</div>
                                        {typingUser && <div className="text-[11px] text-accent">{typingUser} is typing…</div>}
                                    </div>
                                </div>
                                <button
                                    onClick={() => setAiDrawerOpen((p) => !p)}
                                    className="cursor-pointer px-3 py-1.5 rounded-xl border border-accent/40 bg-accent/10 text-accent text-xs font-semibold shrink-0"
                                >
                                    ✨ AI Assistant
                                </button>
                            </div>

                            {error && <div className="mx-4 mt-2 p-2.5 rounded-xl bg-red-500/10 border border-red-500/30 text-xs text-red-600">{error}</div>}
                            {notice && <div className="mx-4 mt-2 p-2.5 rounded-xl bg-emerald-500/10 border border-emerald-500/30 text-xs text-emerald-700">{notice}</div>}

                            <div className="flex-1 overflow-y-auto p-4 space-y-3">
                                {nextCursor && (
                                    <button
                                        onClick={() => getMessages(activeConv._id, { cursor: nextCursor }).then((r) => {
                                            setMessages((p) => [...(r.data?.data?.items || []), ...p])
                                            setNextCursor(r.data?.data?.nextCursor || null)
                                        })}
                                        className="cursor-pointer block mx-auto text-[11px] text-accent hover:underline"
                                    >
                                        Load older messages
                                    </button>
                                )}

                                {messages.map((m) => (
                                    <div key={m._id} className="p-3 rounded-2xl bg-surface-2 border border-edge space-y-1.5 text-xs">
                                        <div className="flex items-center justify-between gap-2">
                                            <span className="font-semibold text-ink">
                                                {m.sender?.displayName || m.sender?.name || 'User'}
                                                {m.sender?.username ? <span className="text-ink-3 font-normal"> @{m.sender.username}</span> : null}
                                            </span>
                                            <span className="text-[10px] text-ink-3">{new Date(m.createdAt).toLocaleTimeString()}</span>
                                        </div>

                                        {m.deletedAt ? (
                                            <div className="italic text-ink-3">Message deleted</div>
                                        ) : (
                                            <>
                                                {m.replyTo && (
                                                    <div className="px-2.5 py-1 rounded-lg bg-surface border-l-2 border-accent text-[11px] text-ink-2 truncate">
                                                        Replying to: {m.replyTo.content || '[attachment]'}
                                                    </div>
                                                )}
                                                {m.content && <div className="text-ink whitespace-pre-wrap">{m.content}</div>}
                                                {(m.attachments || []).map((att) => (
                                                    <div key={att._id} className="p-2 rounded-xl bg-surface border border-edge flex flex-wrap items-center justify-between gap-2">
                                                        <span>{att.isVoiceMessage ? '🎙 Voice Message' : `📎 ${att.originalName}`}</span>
                                                        <div className="flex gap-2">
                                                            {att.isVoiceMessage && (
                                                                <button
                                                                    onClick={() => transcribeVoiceMessage(att._id).then(() => loadConversation(activeConv._id))}
                                                                    className="cursor-pointer text-accent font-medium"
                                                                >
                                                                    Transcribe
                                                                </button>
                                                            )}
                                                            <button onClick={() => handleDownloadAttachment(att)} className="cursor-pointer text-ink-2 hover:text-ink">
                                                                Download
                                                            </button>
                                                        </div>
                                                        {att.transcript && (
                                                            <div className="w-full text-[11px] text-ink-2 border-t border-edge pt-1 mt-1">
                                                                Transcript: {att.transcript}
                                                            </div>
                                                        )}
                                                    </div>
                                                ))}
                                                <div className="flex flex-wrap items-center gap-1.5 pt-1">
                                                    {QUICK_REACTIONS.map((em) => (
                                                        <button key={em} onClick={() => reactToMessage(m._id, em)} className="cursor-pointer px-1.5 py-0.5 rounded-md bg-surface border border-edge text-[11px] hover:border-accent">
                                                            {em} {(m.reactions || []).find((r) => r.emoji === em)?.users?.length || ''}
                                                        </button>
                                                    ))}
                                                    <button onClick={() => setReplyTo(m)} className="cursor-pointer text-[11px] text-ink-2 hover:text-ink ml-2">Reply</button>
                                                    <button onClick={() => deleteMessage(m._id)} className="cursor-pointer text-[11px] text-red-600 ml-1">Delete</button>
                                                </div>
                                            </>
                                        )}
                                    </div>
                                ))}
                                <div ref={bottomRef} />
                            </div>

                            <form onSubmit={handleSend} className="p-3 border-t border-edge bg-surface-2 space-y-2 safe-bottom">
                                {replyTo && (
                                    <div className="flex items-center justify-between text-[11px] px-2.5 py-1 rounded-lg bg-surface border border-edge">
                                        <span className="truncate">Replying to: {replyTo.content}</span>
                                        <button type="button" onClick={() => setReplyTo(null)} className="cursor-pointer text-ink-2">✕</button>
                                    </div>
                                )}
                                <div className="flex items-center gap-2">
                                    <label className="cursor-pointer min-h-[40px] px-3 rounded-xl border border-edge bg-surface flex items-center text-xs" title="Attach file or audio">
                                        📎
                                        <input type="file" onChange={(e) => handleFileSend(e.target.files?.[0])} className="hidden" />
                                    </label>
                                    <input
                                        type="text"
                                        value={composer}
                                        onChange={(e) => {
                                            setComposer(e.target.value)
                                            socket.emit('typing:start', { conversationId: activeConv._id })
                                        }}
                                        placeholder="Write a message…"
                                        className="flex-1 min-h-[40px] px-3.5 rounded-xl bg-surface border border-edge text-xs text-ink focus:outline-none focus:border-accent"
                                    />
                                    <button type="submit" disabled={!composer.trim()} className="cursor-pointer min-h-[40px] px-4 rounded-xl bg-accent text-accent-fg text-xs font-semibold disabled:opacity-40">
                                        Send
                                    </button>
                                </div>
                            </form>
                        </>
                    )}
                </main>

                {/* Right Collapsible AI Drawer */}
                {aiDrawerOpen && activeConv && (
                    <aside className="fixed inset-y-0 right-0 z-50 w-full sm:w-88 lg:static lg:z-auto border-l border-edge bg-surface-2 p-4 space-y-4 overflow-y-auto text-xs">
                        <div className="flex items-center justify-between">
                            <h3 className="font-bold text-ink">AI Conversation Intelligence</h3>
                            <button onClick={() => setAiDrawerOpen(false)} className="cursor-pointer text-ink-2">✕</button>
                        </div>
                        <p className="text-[11px] text-ink-2">
                            Explicitly requested AI actions only. Private messages are never analyzed automatically.
                        </p>
                        <div className="flex flex-col gap-2">
                            <button onClick={runSummarize} disabled={aiLoading} className="cursor-pointer py-2 px-3 rounded-xl bg-accent text-accent-fg font-semibold">
                                {aiLoading ? 'Working…' : 'Summarize Conversation'}
                            </button>
                            <button onClick={runExtractTasks} disabled={aiLoading} className="cursor-pointer py-2 px-3 rounded-xl border border-edge bg-surface font-medium">
                                Suggest Action Items
                            </button>
                            <button onClick={handleSaveAsNote} className="cursor-pointer py-2 px-3 rounded-xl border border-edge bg-surface font-medium">
                                Save Conversation as Note
                            </button>
                        </div>

                        {aiSummary && (
                            <div className="p-3 rounded-xl bg-surface border border-edge whitespace-pre-wrap">
                                <div className="font-bold text-ink mb-1">Summary</div>
                                {aiSummary}
                            </div>
                        )}

                        {aiTasks.length > 0 && (
                            <div className="space-y-2">
                                <div className="font-bold text-ink">Suggested Tasks (Approval Required)</div>
                                {aiTasks.map((t, idx) => (
                                    <div key={idx} className="p-2.5 rounded-xl bg-surface border border-edge space-y-1.5">
                                        <div className="font-medium text-ink">{t.title}</div>
                                        {activeConv.workspace && (
                                            <button
                                                onClick={() => approveTaskFromChat(activeConv._id, { title: t.title, dueDateText: t.deadlineMentioned, sourceMessageId: t.sourceMessageId }).then(() => { setNotice('Task approved & created.'); setAiTasks((p) => p.filter((_, i) => i !== idx)) })}
                                                className="cursor-pointer px-2.5 py-1 rounded-lg bg-emerald-600 text-white text-[11px] font-semibold"
                                            >
                                                Approve Task
                                            </button>
                                        )}
                                    </div>
                                ))}
                            </div>
                        )}
                    </aside>
                )}
            </div>

            {/* New DM / Request Modal */}
            {showNewDm && (
                <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4" onClick={() => setShowNewDm(false)}>
                    <form onSubmit={handleSendRequest} className="w-full max-w-md rounded-2xl bg-surface border border-edge p-5 space-y-3 text-xs" onClick={(e) => e.stopPropagation()}>
                        <div className="flex justify-between items-center">
                            <h3 className="text-sm font-bold text-ink">Start Direct Message</h3>
                            <button type="button" onClick={() => setShowNewDm(false)} className="cursor-pointer">✕</button>
                        </div>
                        <input
                            type="text"
                            value={userQuery}
                            onChange={(e) => handleUserSearch(e.target.value)}
                            placeholder="Search @username or name…"
                            className="w-full h-10 px-3 rounded-xl bg-surface-2 border border-edge text-ink"
                        />
                        {userResults.length > 0 && (
                            <div className="max-h-36 overflow-y-auto border border-edge rounded-xl divide-y divide-edge">
                                {userResults.map((u) => (
                                    <button
                                        type="button"
                                        key={u.id}
                                        onClick={() => setDmRecipient(u)}
                                        className={`cursor-pointer w-full text-left p-2.5 hover:bg-surface-2 ${dmRecipient?.id === u.id ? 'bg-accent/10 font-semibold' : ''}`}
                                    >
                                        {u.name} {u.username ? `(@${u.username})` : ''}
                                    </button>
                                ))}
                            </div>
                        )}
                        {dmRecipient && (
                            <textarea
                                rows={3}
                                required
                                value={dmFirstMsg}
                                onChange={(e) => setDmFirstMsg(e.target.value)}
                                placeholder={`Write a message request to ${dmRecipient.name}…`}
                                className="w-full p-2.5 rounded-xl bg-surface-2 border border-edge text-ink"
                            />
                        )}
                        <button type="submit" disabled={!dmRecipient || !dmFirstMsg.trim()} className="cursor-pointer w-full h-10 rounded-xl bg-accent text-accent-fg font-semibold disabled:opacity-40">
                            Send Message Request
                        </button>
                    </form>
                </div>
            )}
        </div>
    )
}
