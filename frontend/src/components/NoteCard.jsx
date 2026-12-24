import { useState, useEffect } from 'react'
import { useNavigate } from 'react-router-dom'

const formatTimeAgo = (dateStr, now) => {
    if (!dateStr) return ''
    const diff = Math.max(0, now - new Date(dateStr).getTime())
    const m = Math.floor(diff / 60000)
    if (m < 1) return 'just now'
    if (m < 60) return `${m}m ago`
    const h = Math.floor(m / 60)
    if (h < 24) return `${h}h ago`
    return `${Math.floor(h / 24)}d ago`
}

function NoteCard({ note, currentUserId, onDelete }) {
    const navigate = useNavigate()
    const [now, setNow] = useState(() => Date.now())
    const [copiedLink, setCopiedLink] = useState(false)

    useEffect(() => {
        const timer = setInterval(() => setNow(Date.now()), 60000)
        return () => clearInterval(timer)
    }, [])

    const isOwner = Boolean(currentUserId && note.owner?.toString() === currentUserId)

    const handleCopyInvite = (e) => {
        e.stopPropagation()
        const inviteUrl = `${window.location.origin}/?join=${note.roomId}`
        navigator.clipboard.writeText(inviteUrl)
        setCopiedLink(true)
        setTimeout(() => setCopiedLink(false), 1800)
    }

    const handleDownloadMarkdown = (e) => {
        e.stopPropagation()
        const safeName = (note.title || 'note')
            .toLowerCase()
            .replace(/[^a-z0-9]+/g, '-')
            .replace(/^-|-$/g, '') || 'note'
        const markdown = `# ${note.title || 'Untitled'}\n\n${note.content || ''}`
        const blob = new Blob([markdown], { type: 'text/markdown;charset=utf-8' })
        const url = URL.createObjectURL(blob)
        const link = document.createElement('a')
        link.href = url
        link.download = `${safeName}.md`
        document.body.appendChild(link)
        link.click()
        link.remove()
        URL.revokeObjectURL(url)
    }

    return (
        <div
            onClick={() => navigate(`/editor/${note.roomId}`)}
            className="group relative flex flex-col bg-surface-2 border border-edge rounded-2xl overflow-hidden hover:border-ink-2 transition-all duration-200 cursor-pointer"
            style={{ boxShadow: '0 1px 0 0 rgba(28,25,23,0.04) inset' }}
        >
            {/* Top strip */}
            <div className="flex items-center justify-between px-4 pt-4 pb-3 gap-2">
                <span className="text-ink-3 text-[10px] font-mono bg-surface px-2 py-0.5 rounded-md border border-edge">
                    #{note.roomId?.slice(0, 6)}
                </span>
                {currentUserId && (
                    <span className={`text-[10px] px-2 py-0.5 rounded-full border ${
                        isOwner
                            ? 'bg-surface border-edge text-ink-2'
                            : 'bg-accent/10 border-accent/25 text-accent'
                    }`}>
                        {isOwner ? 'Owner' : 'Shared'}
                    </span>
                )}
            </div>

            {/* Title + preview */}
            <div className="flex-1 px-4 pb-4">
                <h3 className="text-ink font-semibold text-sm mb-1.5 leading-snug line-clamp-1">
                    {note.title || 'Untitled'}
                </h3>
                <p className="text-ink text-xs leading-relaxed line-clamp-3 min-h-[3rem]">
                    {note.content || 'No content yet — click to start writing.'}
                </p>
            </div>

            {/* Footer */}
            <div className="flex items-center justify-between px-4 py-2.5 border-t border-edge bg-surface-2 gap-2">
                <span className="text-ink-3 text-[10px] shrink-0">
                    {formatTimeAgo(note.updatedAt || note.createdAt, now)}
                </span>

                <div className="flex items-center gap-2.5">
                    <button
                        onClick={handleCopyInvite}
                        className="cursor-pointer text-[10px] text-ink-3 hover:text-ink transition-colors duration-150"
                        title="Copy invitation link"
                    >
                        {copiedLink ? 'Copied!' : 'Invite'}
                    </button>
                    <button
                        onClick={handleDownloadMarkdown}
                        className="cursor-pointer text-[10px] text-ink-3 hover:text-ink transition-colors duration-150"
                        title="Download as Markdown"
                    >
                        .md
                    </button>
                    {(!currentUserId || isOwner) && (
                        <button
                            onClick={(e) => { e.stopPropagation(); onDelete(note.roomId) }}
                            className="cursor-pointer text-[10px] text-ink-3 hover:text-red-500 transition-colors duration-150 sm:opacity-0 sm:group-hover:opacity-100"
                        >
                            Delete
                        </button>
                    )}
                </div>
            </div>
        </div>
    )
}

export default NoteCard
