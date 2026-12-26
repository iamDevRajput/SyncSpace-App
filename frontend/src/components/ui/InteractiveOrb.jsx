import { lazy, Suspense, useState } from 'react'

const OrbCanvas = lazy(() => import('./OrbCanvas'))

const STATE_LABELS = {
    idle: 'Ready',
    listening: 'Listening…',
    thinking: 'Thinking…',
    generating: 'Generating…',
    success: 'Complete',
    error: 'Attention needed'
}

const STATE_COLORS = {
    idle: 'from-amber-600/80 to-orange-700/80',
    listening: 'from-amber-500 to-orange-600 animate-pulse',
    thinking: 'from-orange-600 to-amber-700 animate-spin',
    generating: 'from-amber-400 to-orange-600 animate-pulse',
    success: 'from-emerald-500 to-emerald-700',
    error: 'from-red-500 to-red-700'
}

export default function InteractiveOrb({ state = 'idle', size = 56, showLabel = false, className = '' }) {
    const [webglFailed, setWebglFailed] = useState(false)
    const reducedMotion =
        typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches

    const fallbackOrb = (
        <div
            style={{ width: size, height: size }}
            className={`rounded-full bg-gradient-to-br ${STATE_COLORS[state] || STATE_COLORS.idle} shadow-md flex items-center justify-center border border-white/30`}
            aria-hidden="true"
        >
            <div className="w-1/2 h-1/2 rounded-full bg-white/25 backdrop-blur-xs" />
        </div>
    )

    return (
        <div className={`inline-flex items-center gap-2.5 ${className}`}>
            {webglFailed || reducedMotion ? (
                fallbackOrb
            ) : (
                <Suspense fallback={fallbackOrb}>
                    <OrbCanvas state={state} size={size} onWebGLUnavailable={() => setWebglFailed(true)} />
                </Suspense>
            )}
            {showLabel && (
                <span className="text-[11px] font-medium text-ink-2">
                    {STATE_LABELS[state] || STATE_LABELS.idle}
                </span>
            )}
        </div>
    )
}
