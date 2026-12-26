import { useState, useEffect, useRef } from 'react'
import API from '../api/axios'
import { useNavigate } from 'react-router-dom'

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/

function GoogleIcon() {
    return (
        <svg className="w-4 h-4 shrink-0" viewBox="0 0 24 24" aria-hidden="true">
            <path
                fill="#4285F4"
                d="M23.49 12.27c0-.82-.07-1.64-.22-2.43H12v4.61h6.46a5.52 5.52 0 0 1-2.39 3.62v3h3.87c2.26-2.08 3.55-5.15 3.55-8.8Z"
            />
            <path
                fill="#34A853"
                d="M12 24c3.24 0 5.95-1.07 7.94-2.93l-3.87-3c-1.07.72-2.45 1.15-4.07 1.15-3.13 0-5.78-2.11-6.73-4.96H1.28v3.1A12 12 0 0 0 12 24Z"
            />
            <path
                fill="#FBBC05"
                d="M5.27 14.26A7.2 7.2 0 0 1 4.89 12c0-.79.14-1.56.38-2.26v-3.1H1.28A12 12 0 0 0 0 12c0 1.94.46 3.77 1.28 5.36l3.99-3.1Z"
            />
            <path
                fill="#EA4335"
                d="M12 4.78c1.76 0 3.34.61 4.58 1.8l3.44-3.44C17.95 1.19 15.24 0 12 0A12 12 0 0 0 1.28 6.64l3.99 3.1C6.22 6.89 8.87 4.78 12 4.78Z"
            />
        </svg>
    )
}

function LoginModal({ isOpen, onClose, onSuccess, pendingRoomId, redirectPath = '', initialError = '' }) {
    const [isLogin, setIsLogin] = useState(true)
    const [name, setName] = useState('')
    const [email, setEmail] = useState('')
    const [password, setPassword] = useState('')
    const [showPassword, setShowPassword] = useState(false)
    const [showForgotInfo, setShowForgotInfo] = useState(false)
    const [error, setError] = useState('')
    const [loading, setLoading] = useState(false)
    const navigate = useNavigate()

    const dialogRef = useRef(null)
    const firstInputRef = useRef(null)
    const previousFocusRef = useRef(null)
    const onCloseRef = useRef(onClose)

    useEffect(() => {
        onCloseRef.current = onClose
    }, [onClose])

    useEffect(() => {
        if (isOpen) {
            previousFocusRef.current = document.activeElement
            setIsLogin(true)
            setName('')
            setEmail('')
            setPassword('')
            setShowPassword(false)
            setShowForgotInfo(false)
            setError(initialError || '')
            firstInputRef.current?.focus()
        }
    }, [isOpen, initialError])

    useEffect(() => {
        if (!isOpen) return undefined

        const handleKey = (e) => {
            if (e.key === 'Escape') {
                e.preventDefault()
                onCloseRef.current()
                return
            }
            if (e.key === 'Tab' && dialogRef.current) {
                const focusables = Array.from(dialogRef.current.querySelectorAll(
                    'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])'
                )).filter((el) => el.offsetParent !== null)
                if (focusables.length === 0) return
                const first = focusables[0]
                const last = focusables[focusables.length - 1]
                if (e.shiftKey) {
                    if (document.activeElement === first || !dialogRef.current.contains(document.activeElement)) {
                        e.preventDefault()
                        last.focus()
                    }
                } else if (document.activeElement === last || !dialogRef.current.contains(document.activeElement)) {
                    e.preventDefault()
                    first.focus()
                }
            }
        }

        window.addEventListener('keydown', handleKey, true)
        return () => {
            window.removeEventListener('keydown', handleKey, true)
            if (previousFocusRef.current && typeof previousFocusRef.current.focus === 'function') {
                previousFocusRef.current.focus()
            }
        }
    }, [isOpen])

    if (!isOpen) return null

    const contextualSubtitle = pendingRoomId
        ? `Sign in to join room ${pendingRoomId}`
        : redirectPath
            ? 'Sign in to join this session'
            : isLogin
                ? 'Welcome back to SyncSpace'
                : 'Start collaborating for free'

    const handleSubmit = async (e) => {
        e.preventDefault()
        const trimmedName = name.trim()
        const trimmedEmail = email.trim()

        if (!isLogin && !trimmedName) {
            setError('Please enter your full name.')
            return
        }
        if (!trimmedEmail) {
            setError('Please enter your email address.')
            return
        }
        if (!EMAIL_RE.test(trimmedEmail)) {
            setError('Please enter a valid email address.')
            return
        }
        if (!password) {
            setError('Please enter your password.')
            return
        }
        if (!isLogin && password.length < 6) {
            setError('Password must be at least 6 characters long.')
            return
        }

        setLoading(true)
        setError('')

        try {
            const endpoint = isLogin ? '/auth/login' : '/auth/register'
            const body = isLogin
                ? { email: trimmedEmail, password }
                : { name: trimmedName, email: trimmedEmail, password }

            const res = await API.post(endpoint, body)
            localStorage.setItem('token', res.data.token)

            if (pendingRoomId) {
                let targetRoomId = pendingRoomId
                try {
                    const joinRes = await API.post('/notes/join', { roomId: pendingRoomId })
                    targetRoomId = joinRes.data.roomId || pendingRoomId
                } catch {
                    // Proceed to editor route even if already joined
                }
                onClose()
                navigate(`/editor/${targetRoomId}`)
            } else {
                const storedRedirect = redirectPath || localStorage.getItem('redirectAfterLogin') || ''
                if (storedRedirect && storedRedirect.startsWith('/') && !storedRedirect.startsWith('//')) {
                    localStorage.removeItem('redirectAfterLogin')
                    onClose()
                    navigate(storedRedirect)
                } else {
                    onClose()
                    onSuccess?.()
                }
            }
        } catch (err) {
            setError(err.response?.data?.message || 'Something went wrong. Please try again.')
        } finally {
            setLoading(false)
        }
    }

    const handleGoogleLogin = () => {
        if (pendingRoomId) {
            localStorage.setItem('pendingRoomId', pendingRoomId)
        }
        if (redirectPath && redirectPath.startsWith('/') && !redirectPath.startsWith('//')) {
            localStorage.setItem('redirectAfterLogin', redirectPath)
        }
        const apiUrl = import.meta.env.VITE_API_URL || 'http://localhost:3000/api'
        window.location.href = `${apiUrl}/auth/google`
    }

    return (
        <div
            className="fixed inset-0 z-50 flex items-center justify-center p-4 overflow-y-auto bg-ink/[0.38] backdrop-blur-sm"
            onClick={(e) => { if (e.target === e.currentTarget) onClose() }}
        >
            <div
                ref={dialogRef}
                role="dialog"
                aria-modal="true"
                aria-labelledby="auth-modal-title"
                className="w-full max-w-sm my-auto bg-surface border border-edge rounded-2xl p-6 shadow-2xl animate-fade-up"
            >
                {/* Header */}
                <div className="flex items-start justify-between gap-2 mb-5">
                    <div>
                        <h2 id="auth-modal-title" className="text-ink text-lg font-semibold mb-0.5 tracking-tight">
                            {isLogin ? 'Sign in' : 'Create account'}
                        </h2>
                        <p className="text-ink-2 text-xs">
                            {contextualSubtitle}
                        </p>
                    </div>
                    <button
                        type="button"
                        onClick={onClose}
                        aria-label="Close modal"
                        className="cursor-pointer min-w-[44px] min-h-[44px] -mr-2 -mt-2 flex items-center justify-center rounded-xl text-ink-2 hover:text-ink hover:bg-surface-2 transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink"
                    >
                        <span aria-hidden="true" className="text-base leading-none">✕</span>
                    </button>
                </div>

                {/* Tab toggle */}
                <div role="tablist" aria-label="Authentication mode" className="flex p-1 bg-surface-3 border border-edge rounded-xl mb-5">
                    <button
                        type="button"
                        role="tab"
                        aria-selected={isLogin}
                        onClick={() => { setIsLogin(true); setError(''); setShowForgotInfo(false) }}
                        className={`cursor-pointer flex-1 min-h-[44px] rounded-[10px] text-xs font-semibold transition-all duration-150 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink ${isLogin
                            ? 'bg-surface text-ink shadow-sm'
                            : 'text-ink-2 hover:text-ink'
                            }`}
                    >
                        Sign In
                    </button>
                    <button
                        type="button"
                        role="tab"
                        aria-selected={!isLogin}
                        onClick={() => { setIsLogin(false); setError(''); setShowForgotInfo(false) }}
                        className={`cursor-pointer flex-1 min-h-[44px] rounded-[10px] text-xs font-semibold transition-all duration-150 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink ${!isLogin
                            ? 'bg-surface text-ink shadow-sm'
                            : 'text-ink-2 hover:text-ink'
                            }`}
                    >
                        Sign Up
                    </button>
                </div>

                {/* Real form */}
                <form onSubmit={handleSubmit} noValidate className="flex flex-col gap-3">
                    {!isLogin && (
                        <div>
                            <label htmlFor="auth-name" className="block text-xs font-medium text-ink-2 mb-1">
                                Full name
                            </label>
                            <input
                                ref={!isLogin ? firstInputRef : undefined}
                                id="auth-name"
                                name="name"
                                type="text"
                                autoComplete="name"
                                required
                                placeholder="Dev Rajput"
                                value={name}
                                onChange={(e) => setName(e.target.value)}
                                className="w-full min-h-[44px] bg-surface-2 border border-edge text-ink placeholder-ink-3 rounded-xl px-4 py-2.5 text-sm outline-none focus:border-accent focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-accent transition-colors"
                            />
                        </div>
                    )}

                    <div>
                        <label htmlFor="auth-email" className="block text-xs font-medium text-ink-2 mb-1">
                            Email address
                        </label>
                        <input
                            ref={isLogin ? firstInputRef : undefined}
                            id="auth-email"
                            name="email"
                            type="email"
                            autoComplete="email"
                            required
                            placeholder="you@example.com"
                            value={email}
                            onChange={(e) => setEmail(e.target.value)}
                            className="w-full min-h-[44px] bg-surface-2 border border-edge text-ink placeholder-ink-3 rounded-xl px-4 py-2.5 text-sm outline-none focus:border-accent focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-accent transition-colors"
                        />
                    </div>

                    <div>
                        <div className="flex items-center justify-between mb-1">
                            <label htmlFor="auth-password" className="block text-xs font-medium text-ink-2">
                                Password
                            </label>
                            {isLogin && (
                                <button
                                    type="button"
                                    onClick={() => setShowForgotInfo((prev) => !prev)}
                                    className="cursor-pointer text-[11px] font-medium text-accent hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink rounded"
                                >
                                    Forgot password?
                                </button>
                            )}
                        </div>
                        <div className="relative">
                            <input
                                id="auth-password"
                                name="password"
                                type={showPassword ? 'text' : 'password'}
                                autoComplete={isLogin ? 'current-password' : 'new-password'}
                                required
                                placeholder={isLogin ? 'Enter your password' : 'At least 6 characters'}
                                value={password}
                                onChange={(e) => setPassword(e.target.value)}
                                className="w-full min-h-[44px] bg-surface-2 border border-edge text-ink placeholder-ink-3 rounded-xl pl-4 pr-12 py-2.5 text-sm outline-none focus:border-accent focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-accent transition-colors"
                            />
                            <button
                                type="button"
                                onClick={() => setShowPassword((prev) => !prev)}
                                aria-label={showPassword ? 'Hide password' : 'Show password'}
                                className="cursor-pointer absolute right-1 top-1/2 -translate-y-1/2 min-w-[40px] min-h-[40px] flex items-center justify-center rounded-lg text-ink-2 hover:text-ink text-xs font-medium focus-visible:outline-2 focus-visible:outline-ink"
                            >
                                {showPassword ? 'Hide' : 'Show'}
                            </button>
                        </div>
                    </div>

                    {showForgotInfo && isLogin && (
                        <div
                            role="status"
                            aria-live="polite"
                            className="px-3 py-2.5 rounded-xl bg-amber-50 border border-amber-200 text-amber-900 text-xs leading-relaxed"
                        >
                            Email-based password reset is not enabled on this server yet. If you registered with Google, use Continue with Google below.
                        </div>
                    )}

                    {error && (
                        <div
                            role="alert"
                            aria-live="polite"
                            className="px-3 py-2.5 rounded-xl bg-red-50 border border-red-200 text-red-700 text-xs font-medium"
                        >
                            {error}
                        </div>
                    )}

                    {/* Primary Email Auth Submit */}
                    <button
                        type="submit"
                        disabled={loading}
                        className="cursor-pointer w-full min-h-[44px] rounded-full text-xs font-semibold bg-accent text-accent-fg hover:bg-accent-hover active:scale-[0.98] transition-all duration-150 disabled:opacity-45 disabled:cursor-not-allowed focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink mt-1"
                    >
                        {loading ? 'Please wait…' : isLogin ? 'Sign In' : 'Create Account'}
                    </button>
                </form>

                {/* Divider */}
                <div className="flex items-center gap-2.5 my-3.5">
                    <div className="flex-1 h-px bg-edge" />
                    <span className="text-ink-2 text-[10px] font-medium tracking-wider">OR</span>
                    <div className="flex-1 h-px bg-edge" />
                </div>

                {/* Inline Google OAuth button */}
                <button
                    type="button"
                    onClick={handleGoogleLogin}
                    className="cursor-pointer w-full min-h-[44px] flex items-center justify-center gap-2 bg-surface-2 border border-edge text-ink rounded-full text-xs font-medium hover:border-ink-3 transition-all duration-150 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink"
                >
                    <GoogleIcon />
                    Continue with Google
                </button>
            </div>
        </div>
    )
}

export default LoginModal
