import { useState, useEffect, useRef } from 'react'
import { useNavigate } from 'react-router-dom'
import API from '../api/axios'

const getInitials = (name = '') => {
    const parts = String(name || 'U').trim().split(/\s+/).filter(Boolean)
    if (parts.length === 0) return 'U'
    if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase()
    return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase()
}

function Navbar({ onLoginClick, user: userProp = null }) {
    const navigate = useNavigate()
    const token = localStorage.getItem('token')
    const [fetchedUser, setFetchedUser] = useState(null)
    const user = userProp || (token ? fetchedUser : null)
    const [menuOpen, setMenuOpen] = useState(false)
    const [installPrompt, setInstallPrompt] = useState(null)
    const menuRef = useRef(null)

    useEffect(() => {
        if (userProp || !token) return
        let active = true
        API.get('/auth/me')
            .then((res) => {
                if (active && res.data?.user) setFetchedUser(res.data.user)
            })
            .catch(() => {})
        return () => { active = false }
    }, [token, userProp])

    useEffect(() => {
        const handleBeforeInstall = (e) => {
            e.preventDefault()
            setInstallPrompt(e)
        }
        window.addEventListener('beforeinstallprompt', handleBeforeInstall)
        return () => window.removeEventListener('beforeinstallprompt', handleBeforeInstall)
    }, [])

    useEffect(() => {
        const handleClickOutside = (e) => {
            if (menuRef.current && !menuRef.current.contains(e.target)) {
                setMenuOpen(false)
            }
        }
        document.addEventListener('mousedown', handleClickOutside)
        return () => document.removeEventListener('mousedown', handleClickOutside)
    }, [])

    const handleInstall = async () => {
        if (!installPrompt) return
        installPrompt.prompt()
        await installPrompt.userChoice.catch(() => {})
        setInstallPrompt(null)
    }

    const logout = () => {
        localStorage.removeItem('token')
        setFetchedUser(null)
        setMenuOpen(false)
        navigate('/', { replace: true })
        window.location.reload()
    }

    const displayName = user?.displayName || user?.name || 'Account'

    return (
        <header className="sticky top-0 z-40 border-b border-edge backdrop-blur-xl safe-top" style={{ background: 'var(--color-panel)' }}>
            <div className="max-w-5xl mx-auto px-4 sm:px-6 h-14 flex items-center justify-between gap-2">
                {/* Logo */}
                <button
                    type="button"
                    onClick={() => navigate('/')}
                    className="cursor-pointer flex items-center gap-2 select-none group min-h-[44px] px-1 -ml-1 rounded-lg focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink"
                >
                    <img src="/favicon.svg" alt="SyncSpace logo" className="w-7 h-7 shrink-0" />
                    <span className="text-sm font-semibold text-ink tracking-tight group-hover:text-ink transition-colors">
                        SyncSpace
                    </span>
                </button>

                {/* Right */}
                <div className="flex items-center gap-1.5 sm:gap-2">
                    {token && (
                        <>
                            <button
                                onClick={() => navigate('/inbox')}
                                className="cursor-pointer h-9 px-2.5 sm:px-3 rounded-full text-xs font-medium text-ink-2 hover:text-ink hover:bg-surface-2 transition"
                            >
                                Inbox
                            </button>
                            <button
                                onClick={() => navigate('/communities')}
                                className="cursor-pointer h-9 px-2.5 sm:px-3 rounded-full text-xs font-medium text-ink-2 hover:text-ink hover:bg-surface-2 transition"
                            >
                                Communities
                            </button>
                        </>
                    )}
                    {installPrompt && (
                        <button
                            onClick={handleInstall}
                            className="cursor-pointer h-9 px-3 rounded-full text-xs font-medium border border-accent/40 text-accent bg-accent/10 hover:bg-accent/15 transition"
                        >
                            Install App
                        </button>
                    )}

                    {token ? (
                        <div className="relative" ref={menuRef}>
                            <button
                                onClick={() => setMenuOpen((prev) => !prev)}
                                aria-expanded={menuOpen}
                                aria-label="Open account menu"
                                className="cursor-pointer flex items-center gap-2 h-10 pl-1.5 pr-3 rounded-full border border-edge bg-surface-2 hover:border-ink-3 transition"
                            >
                                {user?.avatarUrl ? (
                                    <img
                                        src={user.avatarUrl}
                                        alt={displayName}
                                        className="w-7 h-7 rounded-full object-cover border border-edge"
                                    />
                                ) : (
                                    <span className="w-7 h-7 rounded-full bg-accent text-accent-fg text-[11px] font-bold flex items-center justify-center">
                                        {getInitials(displayName)}
                                    </span>
                                )}
                                <span className="hidden sm:inline text-xs font-medium text-ink max-w-[120px] truncate">
                                    {displayName}
                                </span>
                                <svg className="w-3.5 h-3.5 text-ink-2" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 9l-7 7-7-7" />
                                </svg>
                            </button>

                            {menuOpen && (
                                <div className="absolute right-0 mt-2 w-64 rounded-2xl border border-edge bg-surface shadow-xl p-2 z-50 text-xs">
                                    <div className="px-3 py-2.5 border-b border-edge mb-1.5">
                                        <div className="flex items-center justify-between gap-2">
                                            <span className="font-semibold text-ink truncate">{user?.name || 'SyncSpace User'}</span>
                                            <span className="px-2 py-0.5 rounded-full text-[10px] font-semibold bg-accent/15 text-accent shrink-0">
                                                {user?.platformRole === 'super_admin' ? 'Super Admin' : 'User'}
                                            </span>
                                        </div>
                                        <div className="text-[11px] text-ink-2 truncate mt-0.5">{user?.email || ''}</div>
                                    </div>

                                    <button
                                        onClick={() => { setMenuOpen(false); navigate('/settings/profile') }}
                                        className="cursor-pointer w-full text-left px-3 py-2.5 rounded-xl text-ink hover:bg-surface-2 transition flex items-center justify-between"
                                    >
                                        <span>My Profile</span>
                                        <span className="text-ink-3">→</span>
                                    </button>
                                    <button
                                        onClick={() => { setMenuOpen(false); navigate('/settings/profile?tab=security') }}
                                        className="cursor-pointer w-full text-left px-3 py-2.5 rounded-xl text-ink hover:bg-surface-2 transition flex items-center justify-between"
                                    >
                                        <span>Account &amp; Security</span>
                                        <span className="text-ink-3">→</span>
                                    </button>
                                    {user?.platformRole === 'super_admin' && (
                                        <button
                                            onClick={() => { setMenuOpen(false); navigate('/admin') }}
                                            className="cursor-pointer w-full text-left px-3 py-2.5 rounded-xl text-accent font-medium hover:bg-accent/10 transition flex items-center justify-between"
                                        >
                                            <span>Super Admin Console</span>
                                            <span>⛨</span>
                                        </button>
                                    )}
                                    <div className="my-1 border-t border-edge" />
                                    <button
                                        onClick={logout}
                                        className="cursor-pointer w-full text-left px-3 py-2.5 rounded-xl text-red-600 hover:bg-red-500/10 transition font-medium"
                                    >
                                        Log out
                                    </button>
                                </div>
                            )}
                        </div>
                    ) : (
                        <button
                            type="button"
                            onClick={onLoginClick}
                            className="cursor-pointer min-h-[44px] px-5 rounded-full text-xs font-semibold bg-accent text-accent-fg hover:bg-accent-hover transition-all duration-200 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink"
                        >
                            Sign in
                        </button>
                    )}
                </div>
            </div>
        </header>
    )
}

export default Navbar
