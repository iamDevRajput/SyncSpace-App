import { useState, useEffect, lazy, Suspense } from 'react'
import { useNavigate } from 'react-router-dom'
import { getCurrentUser } from '../api/admin'

const AdminOverview = lazy(() => import('./AdminOverview'))
const AdminUsers = lazy(() => import('./AdminUsers'))
const AdminWorkspaces = lazy(() => import('./AdminWorkspaces'))
const AdminAIAnalytics = lazy(() => import('./AdminAIAnalytics'))
const AdminActivity = lazy(() => import('./AdminActivity'))
const AdminJobs = lazy(() => import('./AdminJobs'))
const AdminAuditLogs = lazy(() => import('./AdminAuditLogs'))
const AdminSettings = lazy(() => import('./AdminSettings'))
const AdminSystemHealth = lazy(() => import('./AdminSystemHealth'))

const NAV_ITEMS = [
    { id: 'overview', label: 'Overview', icon: '◈' },
    { id: 'users', label: 'Users', icon: '◎' },
    { id: 'workspaces', label: 'Workspaces', icon: '◫' },
    { id: 'ai', label: 'AI Analytics', icon: '✦' },
    { id: 'activity', label: 'Activity Monitor', icon: '≡' },
    { id: 'jobs', label: 'Jobs Monitor', icon: '⟳' },
    { id: 'audit', label: 'Audit Logs', icon: '⛨' },
    { id: 'settings', label: 'Platform Settings', icon: '⚙' },
    { id: 'health', label: 'System Health', icon: '●' }
]

export default function AdminLayout() {
    const navigate = useNavigate()
    const [activeSection, setActiveSection] = useState('overview')
    const [user, setUser] = useState(null)
    const [authState, setAuthState] = useState(() => (localStorage.getItem('token') ? 'loading' : 'unauthenticated')) // loading | authorized | forbidden | unauthenticated
    const [toast, setToast] = useState(null)
    const [sidebarOpen, setSidebarOpen] = useState(false)

    const notify = (message, type = 'success') => {
        setToast({ message, type })
        setTimeout(() => setToast(null), 3200)
    }

    useEffect(() => {
        const token = localStorage.getItem('token')
        if (!token) return
        getCurrentUser()
            .then((res) => {
                const me = res.data?.user
                setUser(me)
                if (me?.platformRole === 'super_admin' && me?.accountStatus !== 'suspended') {
                    setAuthState('authorized')
                } else {
                    setAuthState('forbidden')
                }
            })
            .catch(() => {
                setAuthState('unauthenticated')
            })
    }, [])

    if (authState === 'loading') {
        return (
            <div className="min-h-screen bg-zinc-950 text-zinc-200 flex items-center justify-center">
                <div className="text-sm text-zinc-400 animate-pulse">Verifying Super Admin credentials…</div>
            </div>
        )
    }

    if (authState === 'unauthenticated' || authState === 'forbidden') {
        return (
            <div className="min-h-screen bg-zinc-950 text-zinc-100 flex items-center justify-center p-6">
                <div className="max-w-md w-full rounded-2xl border border-zinc-800 bg-zinc-900 p-8 text-center space-y-4">
                    <div className="w-12 h-12 rounded-xl bg-red-500/15 border border-red-500/30 text-red-400 flex items-center justify-center mx-auto text-xl">
                        ⛨
                    </div>
                    <h1 className="text-xl font-bold tracking-tight">
                        {authState === 'unauthenticated' ? 'Authentication Required' : 'Access Denied (403)'}
                    </h1>
                    <p className="text-sm text-zinc-400">
                        {authState === 'unauthenticated'
                            ? 'Please sign in with a bootstrapped Super Admin account to access the SyncSpace Control Center.'
                            : 'This account does not have global platform Super Admin privileges.'}
                    </p>
                    <button
                        onClick={() => navigate('/')}
                        className="cursor-pointer px-4 py-2 rounded-xl bg-orange-600 hover:bg-orange-500 text-white text-sm font-semibold transition"
                    >
                        Return to SyncSpace
                    </button>
                </div>
            </div>
        )
    }

    return (
        <div className="min-h-screen bg-zinc-950 text-zinc-100 flex">
            {/* Mobile Overlay */}
            {sidebarOpen && (
                <div
                    className="fixed inset-0 bg-black/60 z-30 lg:hidden"
                    onClick={() => setSidebarOpen(false)}
                />
            )}

            {/* Sidebar */}
            <aside
                className={`fixed lg:sticky top-0 left-0 z-40 h-screen w-64 bg-zinc-900 border-r border-zinc-800 flex flex-col transition-transform ${
                    sidebarOpen ? 'translate-x-0' : '-translate-x-full lg:translate-x-0'
                }`}
            >
                <div className="p-5 border-b border-zinc-800 flex items-center justify-between">
                    <div>
                        <div className="text-base font-bold tracking-tight text-white flex items-center gap-2">
                            <span className="w-2.5 h-2.5 rounded-full bg-orange-500" />
                            SyncSpace
                        </div>
                        <div className="text-[11px] uppercase tracking-wider text-orange-400 font-semibold mt-0.5">
                            Super Admin Center
                        </div>
                    </div>
                    <button
                        onClick={() => setSidebarOpen(false)}
                        className="lg:hidden text-zinc-400 hover:text-white text-sm"
                    >
                        ✕
                    </button>
                </div>

                <nav className="flex-1 p-3 space-y-1 overflow-y-auto">
                    {NAV_ITEMS.map((item) => (
                        <button
                            key={item.id}
                            onClick={() => {
                                setActiveSection(item.id)
                                setSidebarOpen(false)
                            }}
                            className={`cursor-pointer w-full flex items-center gap-3 px-3 py-2.5 rounded-xl text-xs font-medium transition ${
                                activeSection === item.id
                                    ? 'bg-orange-600/15 text-orange-400 border border-orange-500/30'
                                    : 'text-zinc-400 hover:text-zinc-100 hover:bg-zinc-800/70 border border-transparent'
                            }`}
                        >
                            <span className="text-sm w-4 text-center">{item.icon}</span>
                            {item.label}
                        </button>
                    ))}
                </nav>

                <div className="p-4 border-t border-zinc-800 space-y-3">
                    <div className="text-xs">
                        <div className="font-semibold text-zinc-200 truncate">{user?.name}</div>
                        <div className="text-zinc-500 truncate">{user?.email}</div>
                    </div>
                    <button
                        onClick={() => navigate('/')}
                        className="cursor-pointer w-full py-2 px-3 rounded-xl border border-zinc-700 text-xs text-zinc-300 hover:bg-zinc-800 transition"
                    >
                        ← Back to App
                    </button>
                </div>
            </aside>

            {/* Main Content */}
            <div className="flex-1 min-w-0 flex flex-col">
                <header className="sticky top-0 z-20 h-14 px-5 bg-zinc-950/80 backdrop-blur border-b border-zinc-800 flex items-center justify-between">
                    <div className="flex items-center gap-3">
                        <button
                            onClick={() => setSidebarOpen(true)}
                            className="lg:hidden px-2 py-1 rounded-lg border border-zinc-700 text-xs text-zinc-300"
                        >
                            ☰
                        </button>
                        <h1 className="text-sm font-semibold text-zinc-100">
                            {NAV_ITEMS.find((n) => n.id === activeSection)?.label || 'Overview'}
                        </h1>
                    </div>
                    <div className="flex items-center gap-2 text-[11px] text-emerald-400">
                        <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse" />
                        super_admin
                    </div>
                </header>

                {toast && (
                    <div className="fixed bottom-5 right-5 z-50 px-4 py-2.5 rounded-xl text-xs font-semibold shadow-lg border bg-zinc-900 border-zinc-700 text-zinc-100">
                        <span className={toast.type === 'error' ? 'text-red-400' : 'text-emerald-400'}>
                            {toast.type === 'error' ? '● ' : '● '}
                        </span>
                        {toast.message}
                    </div>
                )}

                <main className="flex-1 p-5 lg:p-6 max-w-7xl w-full mx-auto">
                    <Suspense
                        fallback={
                            <div className="p-10 text-center text-xs text-zinc-500">Loading module…</div>
                        }
                    >
                        {activeSection === 'overview' && <AdminOverview />}
                        {activeSection === 'users' && <AdminUsers notify={notify} />}
                        {activeSection === 'workspaces' && <AdminWorkspaces notify={notify} />}
                        {activeSection === 'ai' && <AdminAIAnalytics />}
                        {activeSection === 'activity' && <AdminActivity />}
                        {activeSection === 'jobs' && <AdminJobs notify={notify} />}
                        {activeSection === 'audit' && <AdminAuditLogs />}
                        {activeSection === 'settings' && <AdminSettings notify={notify} />}
                        {activeSection === 'health' && <AdminSystemHealth />}
                    </Suspense>
                </main>
            </div>
        </div>
    )
}
