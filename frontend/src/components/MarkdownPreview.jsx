import ReactMarkdown from 'react-markdown'
import remarkGfm from 'remark-gfm'

function MarkdownPreview({ content }) {
    if (!content?.trim()) {
        return (
            <div className="py-12 text-center text-ink-3 text-sm">
                Nothing to preview yet — switch to Write to add Markdown content.
            </div>
        )
    }

    return (
        <div className="text-ink text-sm sm:text-base leading-relaxed space-y-3">
            <ReactMarkdown
                remarkPlugins={[remarkGfm]}
                components={{
                    h1: ({ children }) => (
                        <h1 className="text-2xl font-bold text-ink tracking-tight pt-2 pb-1 border-b border-edge">
                            {children}
                        </h1>
                    ),
                    h2: ({ children }) => (
                        <h2 className="text-xl font-semibold text-ink tracking-tight pt-2">
                            {children}
                        </h2>
                    ),
                    h3: ({ children }) => (
                        <h3 className="text-lg font-semibold text-ink pt-1">
                            {children}
                        </h3>
                    ),
                    p: ({ children }) => (
                        <p className="text-ink leading-7 whitespace-pre-wrap">{children}</p>
                    ),
                    ul: ({ children }) => (
                        <ul className="list-disc pl-5 space-y-1.5 text-ink">{children}</ul>
                    ),
                    ol: ({ children }) => (
                        <ol className="list-decimal pl-5 space-y-1.5 text-ink">{children}</ol>
                    ),
                    li: ({ children, className }) => {
                        const isTask = className?.includes('task-list-item')
                        return (
                            <li className={isTask ? 'list-none -ml-5 flex items-start gap-2' : 'leading-7'}>
                                {children}
                            </li>
                        )
                    },
                    input: ({ checked, ...props }) => (
                        <input
                            {...props}
                            type="checkbox"
                            checked={Boolean(checked)}
                            readOnly
                            className="mt-1.5 accent-[var(--color-accent)] rounded cursor-default"
                        />
                    ),
                    blockquote: ({ children }) => (
                        <blockquote className="border-l-3 border-accent pl-4 py-0.5 text-ink-2 italic bg-surface/60 rounded-r-lg">
                            {children}
                        </blockquote>
                    ),
                    code: ({ inline, children, className }) => {
                        const isBlock = !inline && (className || String(children).includes('\n'))
                        if (isBlock) {
                            return (
                                <pre className="bg-surface border border-edge rounded-xl p-4 overflow-x-auto text-xs font-mono text-ink leading-6">
                                    <code>{children}</code>
                                </pre>
                            )
                        }
                        return (
                            <code className="bg-surface border border-edge-subtle px-1.5 py-0.5 rounded text-xs font-mono text-accent">
                                {children}
                            </code>
                        )
                    },
                    a: ({ href, children }) => (
                        <a
                            href={href}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="text-accent underline underline-offset-2 hover:text-accent-hover"
                        >
                            {children}
                        </a>
                    ),
                    hr: () => <hr className="border-edge my-4" />,
                    table: ({ children }) => (
                        <div className="overflow-x-auto rounded-xl border border-edge">
                            <table className="w-full text-left text-xs border-collapse">
                                {children}
                            </table>
                        </div>
                    ),
                    th: ({ children }) => (
                        <th className="bg-surface px-3 py-2 font-semibold text-ink border-b border-edge">
                            {children}
                        </th>
                    ),
                    td: ({ children }) => (
                        <td className="px-3 py-2 border-b border-edge-subtle text-ink">
                            {children}
                        </td>
                    )
                }}
            >
                {content}
            </ReactMarkdown>
        </div>
    )
}

export default MarkdownPreview
