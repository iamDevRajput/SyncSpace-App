import { useRef, useState } from 'react'

const prefersReducedMotion = () =>
    typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches

const isCoarsePointer = () =>
    typeof window !== 'undefined' && window.matchMedia?.('(pointer: coarse)').matches

export function DepthCard({
    children,
    className = '',
    tilt = true,
    onClick,
    style = {},
    ...props
}) {
    const cardRef = useRef(null)
    const [transform, setTransform] = useState('')
    const [glare, setGlare] = useState({ x: 50, y: 50, active: false })

    const handleMouseMove = (e) => {
        if (!tilt || prefersReducedMotion() || isCoarsePointer()) return
        const el = cardRef.current
        if (!el) return
        const rect = el.getBoundingClientRect()
        if (!rect.width || !rect.height) return
        const px = (e.clientX - rect.left) / rect.width
        const py = (e.clientY - rect.top) / rect.height
        const rotY = (px - 0.5) * 6
        const rotX = (0.5 - py) * 5
        setTransform(`perspective(900px) rotateX(${rotX.toFixed(2)}deg) rotateY(${rotY.toFixed(2)}deg) translateY(-2px)`)
        setGlare({ x: px * 100, y: py * 100, active: true })
    }

    const handleMouseLeave = () => {
        setTransform('')
        setGlare((prev) => ({ ...prev, active: false }))
    }

    return (
        <div
            ref={cardRef}
            onClick={onClick}
            onMouseMove={handleMouseMove}
            onMouseLeave={handleMouseLeave}
            className={`sync-depth-card relative rounded-2xl border border-edge bg-surface-2 ${className}`}
            style={{
                transform: transform || undefined,
                ...style
            }}
            {...props}
        >
            {glare.active && (
                <div
                    aria-hidden="true"
                    className="pointer-events-none absolute inset-0 rounded-2xl transition-opacity duration-200"
                    style={{
                        background: `radial-gradient(240px circle at ${glare.x}% ${glare.y}%, rgba(194, 87, 13, 0.08), transparent 70%)`
                    }}
                />
            )}
            {children}
        </div>
    )
}

export function GlassPanel({ children, className = '', ...props }) {
    return (
        <div className={`sync-glass rounded-2xl ${className}`} {...props}>
            {children}
        </div>
    )
}

export function FloatingAction({ children, className = '', onClick, ...props }) {
    return (
        <button
            type="button"
            onClick={onClick}
            className={`cursor-pointer inline-flex items-center gap-2 rounded-full bg-accent text-accent-fg font-semibold px-4 py-2 text-xs shadow-md hover:bg-accent-hover active:scale-[0.97] transition-all duration-150 ${className}`}
            style={{ boxShadow: '0 8px 20px -6px rgba(194, 87, 13, 0.45)' }}
            {...props}
        >
            {children}
        </button>
    )
}

export function MotionButton({ children, className = '', variant = 'secondary', ...props }) {
    const base = 'cursor-pointer inline-flex items-center justify-center gap-1.5 rounded-full text-xs font-medium transition-all duration-150 active:scale-[0.97] disabled:opacity-45 disabled:cursor-not-allowed'
    const variants = {
        primary: 'bg-accent text-accent-fg hover:bg-accent-hover shadow-sm',
        secondary: 'bg-surface-2 border border-edge text-ink hover:border-ink-3 hover:bg-surface-3',
        ghost: 'text-ink-2 hover:text-ink hover:bg-surface-2'
    }
    return (
        <button className={`${base} ${variants[variant] || variants.secondary} ${className}`} {...props}>
            {children}
        </button>
    )
}

export function AnimatedSection({ children, className = '', delayMs = 0 }) {
    return (
        <section
            className={`animate-fade-up ${className}`}
            style={delayMs ? { animationDelay: `${delayMs}ms` } : undefined}
        >
            {children}
        </section>
    )
}

export function AmbientBackground({ className = '' }) {
    return (
        <div
            aria-hidden="true"
            className={`pointer-events-none fixed inset-0 -z-10 overflow-hidden ${className}`}
        >
            <div
                className="absolute -top-28 -right-24 w-[420px] h-[420px] rounded-full opacity-35 blur-3xl"
                style={{ background: 'radial-gradient(circle, rgba(194,87,13,0.22) 0%, transparent 70%)' }}
            />
            <div
                className="absolute -bottom-32 -left-24 w-[380px] h-[380px] rounded-full opacity-30 blur-3xl"
                style={{ background: 'radial-gradient(circle, rgba(217,119,6,0.16) 0%, transparent 70%)' }}
            />
        </div>
    )
}
