import { useState, useEffect, useCallback } from 'react'
import { useNavigate, useSearchParams } from 'react-router-dom'
import Navbar from '../components/Navbar'
import Footer from '../components/Footer'
import { AmbientBackground } from '../components/ui/DesignSystem'
import {
    getMyProfile,
    updateMyProfile,
    changeMyPassword,
    revokeOtherSessions
} from '../api/profile'
import {
    checkUsername,
    suggestUsername,
    updateUsername,
    updatePrivacySettings
} from '../api/comm'

const getInitials = (name = '') => {
    const parts = String(name || 'U').trim().split(/\s+/).filter(Boolean)
    if (parts.length === 0) return 'U'
    if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase()
    return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase()
}

const compressImageFile = (file) =>
    new Promise((resolve, reject) => {
        const reader = new FileReader()
        reader.onload = () => {
            const img = new Image()
            img.onload = () => {
                const maxDim = 256
                const scale = Math.min(1, maxDim / Math.max(img.width, img.height))
                const canvas = document.createElement('canvas')
                canvas.width = Math.max(1, Math.round(img.width * scale))
                canvas.height = Math.max(1, Math.round(img.height * scale))
                const ctx = canvas.getContext('2d')
                ctx.drawImage(img, 0, 0, canvas.width, canvas.height)
                resolve(canvas.toDataURL('image/jpeg', 0.82))
            }
            img.onerror = () => reject(new Error('Invalid image file'))
            img.src = reader.result
        }
        reader.onerror = () => reject(new Error('Unable to read file'))
        reader.readAsDataURL(file)
    })

export default function ProfileSettings() {
    const navigate = useNavigate()
    const [searchParams, setSearchParams] = useSearchParams()
    const initialTab = searchParams.get('tab') === 'security' ? 'security' : 'profile'

    const [activeTab, setActiveTab] = useState(initialTab) // profile | workspaces | security
    const [profile, setProfile] = useState(null)
    const [workspaces, setWorkspaces] = useState([])
    const [loading, setLoading] = useState(true)
    const [editing, setEditing] = useState(false)
    const [saving, setSaving] = useState(false)
    const [error, setError] = useState('')
    const [success, setSuccess] = useState('')

    const [form, setForm] = useState({
        name: '',
        displayName: '',
        designation: '',
        bio: '',
        location: '',
        avatarUrl: ''
    })

    const [pwForm, setPwForm] = useState({ currentPassword: '', newPassword: '', confirmPassword: '' })
    const [pwSaving, setPwSaving] = useState(false)

    const [usernameInput, setUsernameInput] = useState('')
    const [usernameStatus, setUsernameStatus] = useState(null)
    const [privacy, setPrivacy] = useState({
        profileVisibility: 'public',
        showInSearch: true,
        showLastSeen: true
    })
    const [savingHandle, setSavingHandle] = useState(false)
    const [savingPrivacy, setSavingPrivacy] = useState(false)

    const loadProfile = useCallback(async () => {
        setLoading(true)
        setError('')
        try {
            const res = await getMyProfile()
            const p = res.data?.data?.profile
            setProfile(p)
            setWorkspaces(res.data?.data?.workspaces || [])
            if (p) {
                setForm({
                    name: p.name || '',
                    displayName: p.displayName || '',
                    designation: p.designation || '',
                    bio: p.bio || '',
                    location: p.location || '',
                    avatarUrl: p.avatarUrl || ''
                })
                setUsernameInput(p.username || '')
                setPrivacy({
                    profileVisibility: p.profileVisibility || 'public',
                    showInSearch: p.showInSearch !== false,
                    showLastSeen: p.showLastSeen !== false
                })
            }
        } catch (err) {
            if (err.response?.status === 401) {
                navigate('/', { replace: true })
                return
            }
            setError(err.response?.data?.message || 'Unable to load profile')
        } finally {
            setLoading(false)
        }
    }, [navigate])

    useEffect(() => {
        loadProfile()
    }, [loadProfile])

    const handleAvatarSelect = async (e) => {
        const file = e.target.files?.[0]
        if (!file) return
        setError('')
        try {
            const compressed = await compressImageFile(file)
            setForm((prev) => ({ ...prev, avatarUrl: compressed }))
            setEditing(true)
        } catch (err) {
            setError(err.message || 'Unable to process image')
        }
    }

    const handleSaveProfile = async (e) => {
        e.preventDefault()
        setSaving(true)
        setError('')
        setSuccess('')
        try {
            const res = await updateMyProfile(form)
            const updated = res.data?.data?.profile
            setProfile(updated)
            setEditing(false)
            setSuccess('Profile saved successfully.')
        } catch (err) {
            setError(err.response?.data?.message || 'Failed to save profile')
        } finally {
            setSaving(false)
        }
    }

    const handleCancelEdit = () => {
        if (profile) {
            setForm({
                name: profile.name || '',
                displayName: profile.displayName || '',
                designation: profile.designation || '',
                bio: profile.bio || '',
                location: profile.location || '',
                avatarUrl: profile.avatarUrl || ''
            })
        }
        setEditing(false)
        setError('')
    }

    const handleChangePassword = async (e) => {
        e.preventDefault()
        setError('')
        setSuccess('')
        if (pwForm.newPassword !== pwForm.confirmPassword) {
            setError('New password and confirmation do not match.')
            return
        }
        setPwSaving(true)
        try {
            const res = await changeMyPassword({
                currentPassword: pwForm.currentPassword,
                newPassword: pwForm.newPassword
            })
            if (res.data?.data?.token) {
                localStorage.setItem('token', res.data.data.token)
            }
            setPwForm({ currentPassword: '', newPassword: '', confirmPassword: '' })
            setSuccess('Password updated. Other sessions have been signed out.')
        } catch (err) {
            setError(err.response?.data?.message || 'Unable to update password')
        } finally {
            setPwSaving(false)
        }
    }

    const handleRevokeOther = async () => {
        setError('')
        setSuccess('')
        try {
            const res = await revokeOtherSessions()
            if (res.data?.data?.token) {
                localStorage.setItem('token', res.data.data.token)
            }
            setSuccess('All other active sessions have been signed out.')
        } catch (err) {
            setError(err.response?.data?.message || 'Failed to revoke other sessions')
        }
    }

    const logout = () => {
        localStorage.removeItem('token')
        navigate('/', { replace: true })
        window.location.reload()
    }

    const switchTab = (tab) => {
        setActiveTab(tab)
        setSearchParams(tab === 'profile' ? {} : { tab })
    }

    const handleCheckUsername = async (val) => {
        const cleaned = val.trim().replace(/^@/, '').toLowerCase()
        setUsernameInput(cleaned)
        if (cleaned.length < 3) {
            setUsernameStatus(null)
            return
        }
        try {
            const res = await checkUsername(cleaned)
            setUsernameStatus(res.data?.data || null)
        } catch (err) {
            setUsernameStatus({ available: false, reason: err.response?.data?.message || 'Unable to check' })
        }
    }

    const handleSuggestUsername = async () => {
        setError('')
        try {
            const res = await suggestUsername()
            const suggested = res.data?.data?.username
            if (suggested) {
                setUsernameInput(suggested)
                setUsernameStatus({ available: true, username: suggested })
            }
        } catch (err) {
            setError(err.response?.data?.message || 'Unable to suggest username')
        }
    }

    const handleSaveUsername = async (e) => {
        e.preventDefault()
        setError('')
        setSuccess('')
        setSavingHandle(true)
        try {
            const res = await updateUsername(usernameInput)
            const updated = res.data?.data?.username
            setProfile((p) => (p ? { ...p, username: updated } : p))
            setUsernameInput(updated || usernameInput)
            setUsernameStatus(null)
            setSuccess(`Handle updated to @${updated}`)
        } catch (err) {
            setError(err.response?.data?.message || 'Unable to update @username')
        } finally {
            setSavingHandle(false)
        }
    }

    const handleSavePrivacy = async (nextPrivacy) => {
        setError('')
        setSuccess('')
        setSavingPrivacy(true)
        try {
            const res = await updatePrivacySettings(nextPrivacy)
            const data = res.data?.data || nextPrivacy
            setPrivacy({
                profileVisibility: data.profileVisibility || 'public',
                showInSearch: data.showInSearch !== false,
                showLastSeen: data.showLastSeen !== false
            })
            setSuccess('Discovery privacy settings saved.')
        } catch (err) {
            setError(err.response?.data?.message || 'Unable to update privacy settings')
        } finally {
            setSavingPrivacy(false)
        }
    }

    return (
        <div className="min-h-screen bg-surface text-ink flex flex-col">
            <AmbientBackground />
            <Navbar user={profile} />

            <main className="flex-1 max-w-5xl mx-auto w-full px-4 sm:px-6 py-6 sm:py-8 space-y-6">
                <div className="flex flex-wrap items-center justify-between gap-3">
                    <div>
                        <button
                            onClick={() => navigate('/')}
                            className="cursor-pointer text-xs text-ink-2 hover:text-ink mb-1.5 inline-flex items-center gap-1 min-h-[36px]"
                        >
                            ← Back to Dashboard
                        </button>
                        <h1 className="text-xl sm:text-2xl font-bold tracking-tight text-ink">Profile &amp; Account Settings</h1>
                    </div>
                    {profile?.platformRole === 'super_admin' && (
                        <button
                            onClick={() => navigate('/admin')}
                            className="cursor-pointer h-10 px-4 rounded-xl bg-accent text-accent-fg text-xs font-semibold hover:bg-accent-hover transition"
                        >
                            Open Super Admin Console
                        </button>
                    )}
                </div>

                {error && <div className="p-3.5 rounded-xl bg-red-500/10 border border-red-500/30 text-xs text-red-600">{error}</div>}
                {success && <div className="p-3.5 rounded-xl bg-emerald-500/10 border border-emerald-500/30 text-xs text-emerald-700">{success}</div>}

                {loading ? (
                    <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                        <div className="h-56 rounded-2xl bg-surface-2 border border-edge animate-pulse" />
                        <div className="md:col-span-2 h-56 rounded-2xl bg-surface-2 border border-edge animate-pulse" />
                    </div>
                ) : (
                    <>
                        {/* Profile Overview Banner */}
                        <section className="rounded-2xl border border-edge bg-surface-2 sync-depth-card p-5 sm:p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-5">
                            <div className="flex items-center gap-4">
                                <div className="relative shrink-0">
                                    {form.avatarUrl ? (
                                        <img
                                            src={form.avatarUrl}
                                            alt={profile?.name}
                                            className="w-16 h-16 sm:w-20 sm:h-20 rounded-2xl object-cover border border-edge"
                                        />
                                    ) : (
                                        <div className="w-16 h-16 sm:w-20 sm:h-20 rounded-2xl bg-accent text-accent-fg text-xl font-bold flex items-center justify-center">
                                            {getInitials(profile?.displayName || profile?.name)}
                                        </div>
                                    )}
                                </div>
                                <div className="min-w-0">
                                    <div className="flex flex-wrap items-center gap-2">
                                        <h2 className="text-lg font-bold text-ink truncate">{profile?.displayName || profile?.name}</h2>
                                        {profile?.username && (
                                            <span className="text-xs font-medium text-ink-2">@{profile.username}</span>
                                        )}
                                        <span className="px-2.5 py-0.5 rounded-full text-[10px] font-semibold bg-accent/15 text-accent">
                                            {profile?.platformRole === 'super_admin' ? 'Super Admin' : 'User'}
                                        </span>
                                    </div>
                                    {profile?.designation && <div className="text-xs text-ink-2 mt-0.5">{profile.designation}</div>}
                                    <div className="text-xs text-ink-3 truncate mt-0.5">{profile?.email}</div>
                                    <div className="mt-2.5 flex items-center gap-2 max-w-xs">
                                        <div className="flex-1 h-1.5 rounded-full bg-surface-3 overflow-hidden">
                                            <div className="h-full bg-accent rounded-full" style={{ width: `${profile?.profileCompletion ?? 0}%` }} />
                                        </div>
                                        <span className="text-[11px] text-ink-2 font-medium">{profile?.profileCompletion ?? 0}% complete</span>
                                    </div>
                                </div>
                            </div>

                            <div className="flex flex-wrap gap-2">
                                <label className="cursor-pointer h-10 px-4 rounded-xl border border-edge bg-surface hover:border-ink-3 text-xs font-medium text-ink inline-flex items-center justify-center">
                                    Upload Photo
                                    <input type="file" accept="image/*" onChange={handleAvatarSelect} className="hidden" />
                                </label>
                                {!editing && (
                                    <button
                                        onClick={() => { switchTab('profile'); setEditing(true) }}
                                        className="cursor-pointer h-10 px-4 rounded-xl bg-accent text-accent-fg text-xs font-semibold hover:bg-accent-hover transition"
                                    >
                                        Edit Profile
                                    </button>
                                )}
                            </div>
                        </section>

                        {/* Section Tabs */}
                        <div className="flex gap-2 overflow-x-auto pb-1">
                            {[
                                { id: 'profile', label: 'Personal & Account Info' },
                                { id: 'workspaces', label: `Workspaces (${workspaces.length})` },
                                { id: 'security', label: 'Account & Security' }
                            ].map((t) => (
                                <button
                                    key={t.id}
                                    onClick={() => switchTab(t.id)}
                                    className={`cursor-pointer shrink-0 h-10 px-4 rounded-xl text-xs font-semibold border transition ${
                                        activeTab === t.id
                                            ? 'bg-accent text-accent-fg border-accent'
                                            : 'bg-surface-2 text-ink-2 border-edge hover:text-ink'
                                    }`}
                                >
                                    {t.label}
                                </button>
                            ))}
                        </div>

                        {activeTab === 'profile' && (
                            <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
                                <form onSubmit={handleSaveProfile} className="lg:col-span-2 rounded-2xl border border-edge bg-surface-2 p-5 space-y-4">
                                    <div className="flex items-center justify-between">
                                        <h3 className="text-sm font-bold text-ink">Personal Information</h3>
                                        {editing && <span className="text-[11px] text-accent font-medium">Editing mode</span>}
                                    </div>

                                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                                        <div>
                                            <label className="text-ink-2 block mb-1">Full Name *</label>
                                            <input
                                                type="text"
                                                required
                                                disabled={!editing}
                                                value={form.name}
                                                onChange={(e) => setForm((p) => ({ ...p, name: e.target.value }))}
                                                className="w-full h-10 px-3 rounded-xl bg-surface border border-edge text-ink disabled:opacity-70 focus:outline-none focus:border-accent"
                                            />
                                        </div>
                                        <div>
                                            <label className="text-ink-2 block mb-1">Display Name</label>
                                            <input
                                                type="text"
                                                disabled={!editing}
                                                value={form.displayName}
                                                onChange={(e) => setForm((p) => ({ ...p, displayName: e.target.value }))}
                                                placeholder="Optional short name"
                                                className="w-full h-10 px-3 rounded-xl bg-surface border border-edge text-ink disabled:opacity-70 focus:outline-none focus:border-accent"
                                            />
                                        </div>
                                        <div>
                                            <label className="text-ink-2 block mb-1">Designation / Title</label>
                                            <input
                                                type="text"
                                                disabled={!editing}
                                                value={form.designation}
                                                onChange={(e) => setForm((p) => ({ ...p, designation: e.target.value }))}
                                                placeholder="e.g., Full-Stack Engineer"
                                                className="w-full h-10 px-3 rounded-xl bg-surface border border-edge text-ink disabled:opacity-70 focus:outline-none focus:border-accent"
                                            />
                                        </div>
                                        <div>
                                            <label className="text-ink-2 block mb-1">Location</label>
                                            <input
                                                type="text"
                                                disabled={!editing}
                                                value={form.location}
                                                onChange={(e) => setForm((p) => ({ ...p, location: e.target.value }))}
                                                placeholder="e.g., India"
                                                className="w-full h-10 px-3 rounded-xl bg-surface border border-edge text-ink disabled:opacity-70 focus:outline-none focus:border-accent"
                                            />
                                        </div>
                                    </div>

                                    <div className="text-xs">
                                        <label className="text-ink-2 block mb-1">Bio / About Me</label>
                                        <textarea
                                            rows={3}
                                            disabled={!editing}
                                            value={form.bio}
                                            onChange={(e) => setForm((p) => ({ ...p, bio: e.target.value }))}
                                            placeholder="Tell your team what you work on…"
                                            className="w-full p-3 rounded-xl bg-surface border border-edge text-ink disabled:opacity-70 focus:outline-none focus:border-accent"
                                        />
                                    </div>

                                    {editing && (
                                        <div className="flex flex-wrap gap-2 pt-1">
                                            <button
                                                type="submit"
                                                disabled={saving}
                                                className="cursor-pointer h-10 px-5 rounded-xl bg-accent text-accent-fg text-xs font-semibold hover:bg-accent-hover disabled:opacity-50"
                                            >
                                                {saving ? 'Saving…' : 'Save Changes'}
                                            </button>
                                            <button
                                                type="button"
                                                onClick={handleCancelEdit}
                                                className="cursor-pointer h-10 px-4 rounded-xl border border-edge bg-surface text-xs text-ink-2 hover:text-ink"
                                            >
                                                Cancel
                                            </button>
                                        </div>
                                    )}
                                </form>

                                <div className="rounded-2xl border border-edge bg-surface-2 p-5 space-y-3 text-xs h-fit">
                                    <h3 className="text-sm font-bold text-ink">Account Information</h3>
                                    <div className="space-y-2.5">
                                        <div className="p-3 rounded-xl bg-surface border border-edge">
                                            <div className="text-[11px] text-ink-3">Registered Email</div>
                                            <div className="font-medium text-ink break-all mt-0.5">{profile?.email}</div>
                                        </div>
                                        <div className="p-3 rounded-xl bg-surface border border-edge flex justify-between">
                                            <span className="text-ink-2">Platform Role</span>
                                            <span className="font-semibold text-accent">{profile?.platformRole === 'super_admin' ? 'Super Admin' : 'User'}</span>
                                        </div>
                                        <div className="p-3 rounded-xl bg-surface border border-edge flex justify-between">
                                            <span className="text-ink-2">Account Status</span>
                                            <span className="font-semibold text-emerald-700 capitalize">{profile?.accountStatus || 'active'}</span>
                                        </div>
                                        <div className="p-3 rounded-xl bg-surface border border-edge flex justify-between">
                                            <span className="text-ink-2">Member Since</span>
                                            <span className="text-ink">{profile?.createdAt ? new Date(profile.createdAt).toLocaleDateString() : '—'}</span>
                                        </div>
                                        <div className="p-3 rounded-xl bg-surface border border-edge flex justify-between">
                                            <span className="text-ink-2">Last Login</span>
                                            <span className="text-ink">{profile?.lastLoginAt ? new Date(profile.lastLoginAt).toLocaleString() : '—'}</span>
                                        </div>
                                    </div>
                                </div>
                            </div>
                        )}

                        {activeTab === 'workspaces' && (
                            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                                {workspaces.length === 0 ? (
                                    <div className="col-span-full p-8 text-center rounded-2xl border border-edge bg-surface-2 text-xs text-ink-2">
                                        You are not a member of any workspaces yet.
                                    </div>
                                ) : workspaces.map((ws) => (
                                    <div key={ws._id} className="rounded-2xl border border-edge bg-surface-2 p-4 flex flex-col justify-between gap-3">
                                        <div>
                                            <div className="flex items-center justify-between gap-2">
                                                <h4 className="text-sm font-bold text-ink truncate">{ws.name}</h4>
                                                <span className="px-2 py-0.5 rounded-full text-[10px] font-semibold uppercase bg-accent/15 text-accent">
                                                    {ws.role}
                                                </span>
                                            </div>
                                            <div className="text-xs text-ink-2 mt-1">
                                                Domain: {ws.primaryMode?.replace('_', ' ')} · {ws.memberCount} member(s)
                                            </div>
                                        </div>
                                        <button
                                            onClick={() => navigate(`/workspace/${ws._id}/intelligence`)}
                                            className="cursor-pointer h-9 px-3 rounded-xl border border-edge bg-surface hover:border-accent text-xs font-medium text-ink"
                                        >
                                            Open Intelligence Hub →
                                        </button>
                                    </div>
                                ))}
                            </div>
                        )}

                        {activeTab === 'security' && (
                            <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
                                <form onSubmit={handleChangePassword} className="rounded-2xl border border-edge bg-surface-2 p-5 space-y-3 text-xs">
                                    <h3 className="text-sm font-bold text-ink">
                                        {profile?.hasPassword ? 'Change Password' : 'Set Account Password'}
                                    </h3>
                                    {profile?.hasPassword && (
                                        <div>
                                            <label className="text-ink-2 block mb-1">Current Password</label>
                                            <input
                                                type="password"
                                                required
                                                value={pwForm.currentPassword}
                                                onChange={(e) => setPwForm((p) => ({ ...p, currentPassword: e.target.value }))}
                                                className="w-full h-10 px-3 rounded-xl bg-surface border border-edge text-ink focus:outline-none focus:border-accent"
                                            />
                                        </div>
                                    )}
                                    <div>
                                        <label className="text-ink-2 block mb-1">New Password (min 6 chars)</label>
                                        <input
                                            type="password"
                                            required
                                            minLength={6}
                                            value={pwForm.newPassword}
                                            onChange={(e) => setPwForm((p) => ({ ...p, newPassword: e.target.value }))}
                                            className="w-full h-10 px-3 rounded-xl bg-surface border border-edge text-ink focus:outline-none focus:border-accent"
                                        />
                                    </div>
                                    <div>
                                        <label className="text-ink-2 block mb-1">Confirm New Password</label>
                                        <input
                                            type="password"
                                            required
                                            minLength={6}
                                            value={pwForm.confirmPassword}
                                            onChange={(e) => setPwForm((p) => ({ ...p, confirmPassword: e.target.value }))}
                                            className="w-full h-10 px-3 rounded-xl bg-surface border border-edge text-ink focus:outline-none focus:border-accent"
                                        />
                                    </div>
                                    <button
                                        type="submit"
                                        disabled={pwSaving}
                                        className="cursor-pointer h-10 px-5 rounded-xl bg-accent text-accent-fg font-semibold hover:bg-accent-hover disabled:opacity-50"
                                    >
                                        {pwSaving ? 'Updating…' : 'Update Password'}
                                    </button>
                                </form>

                                <div className="rounded-2xl border border-edge bg-surface-2 p-5 space-y-4 text-xs h-fit">
                                    <h3 className="text-sm font-bold text-ink">Sessions &amp; Access</h3>
                                    <p className="text-ink-2">
                                        If you signed in on a shared device, you can immediately invalidate all other active JWT sessions while keeping this browser signed in.
                                    </p>
                                    <div className="flex flex-wrap gap-2.5">
                                        <button
                                            onClick={handleRevokeOther}
                                            className="cursor-pointer h-10 px-4 rounded-xl border border-edge bg-surface hover:border-ink-3 font-semibold text-ink"
                                        >
                                            Sign Out Other Devices
                                        </button>
                                        <button
                                            onClick={logout}
                                            className="cursor-pointer h-10 px-4 rounded-xl bg-red-600/15 border border-red-500/30 text-red-600 font-semibold hover:bg-red-600/20"
                                        >
                                            Log Out This Device
                                        </button>
                                    </div>
                                </div>

                                <form onSubmit={handleSaveUsername} className="rounded-2xl border border-edge bg-surface-2 p-5 space-y-3 text-xs">
                                    <div className="flex items-center justify-between">
                                        <h3 className="text-sm font-bold text-ink">Public @username Handle</h3>
                                        <button
                                            type="button"
                                            onClick={handleSuggestUsername}
                                            className="cursor-pointer text-[11px] text-accent font-medium hover:underline"
                                        >
                                            Suggest handle
                                        </button>
                                    </div>
                                    <p className="text-ink-2">
                                        People can find and message you by your @username without ever seeing your email address.
                                    </p>
                                    <div className="flex gap-2">
                                        <div className="relative flex-1">
                                            <span className="absolute left-3 top-1/2 -translate-y-1/2 text-ink-3">@</span>
                                            <input
                                                type="text"
                                                value={usernameInput}
                                                onChange={(e) => handleCheckUsername(e.target.value)}
                                                placeholder="your_handle"
                                                minLength={3}
                                                maxLength={24}
                                                className="w-full h-10 pl-7 pr-3 rounded-xl bg-surface border border-edge text-ink focus:outline-none focus:border-accent"
                                            />
                                        </div>
                                        <button
                                            type="submit"
                                            disabled={savingHandle || !usernameInput || usernameStatus?.available === false}
                                            className="cursor-pointer h-10 px-4 rounded-xl bg-accent text-accent-fg font-semibold hover:bg-accent-hover disabled:opacity-50"
                                        >
                                            {savingHandle ? 'Saving…' : 'Save Handle'}
                                        </button>
                                    </div>
                                    {usernameStatus && (
                                        <p className={usernameStatus.available ? 'text-emerald-600' : 'text-red-500'}>
                                            {usernameStatus.available
                                                ? `@${usernameInput} is available`
                                                : usernameStatus.reason || 'Handle is already taken'}
                                        </p>
                                    )}
                                </form>

                                <div className="rounded-2xl border border-edge bg-surface-2 p-5 space-y-3 text-xs h-fit">
                                    <h3 className="text-sm font-bold text-ink">Discovery &amp; Presence Privacy</h3>
                                    <div>
                                        <label className="text-ink-2 block mb-1">Profile Visibility</label>
                                        <select
                                            disabled={savingPrivacy}
                                            value={privacy.profileVisibility}
                                            onChange={(e) => {
                                                const next = { ...privacy, profileVisibility: e.target.value }
                                                setPrivacy(next)
                                                handleSavePrivacy(next)
                                            }}
                                            className="w-full h-10 px-3 rounded-xl bg-surface border border-edge text-ink"
                                        >
                                            <option value="public">Public (anyone can view profile)</option>
                                            <option value="workspaces">Workspace Members Only</option>
                                            <option value="private">Private</option>
                                        </select>
                                    </div>
                                    <label className="flex items-center justify-between gap-3 pt-1 cursor-pointer">
                                        <span className="text-ink">Appear in @username search</span>
                                        <input
                                            type="checkbox"
                                            disabled={savingPrivacy}
                                            checked={privacy.showInSearch}
                                            onChange={(e) => {
                                                const next = { ...privacy, showInSearch: e.target.checked }
                                                setPrivacy(next)
                                                handleSavePrivacy(next)
                                            }}
                                            className="w-4 h-4 accent-accent"
                                        />
                                    </label>
                                    <label className="flex items-center justify-between gap-3 cursor-pointer">
                                        <span className="text-ink">Show online / last seen status</span>
                                        <input
                                            type="checkbox"
                                            disabled={savingPrivacy}
                                            checked={privacy.showLastSeen}
                                            onChange={(e) => {
                                                const next = { ...privacy, showLastSeen: e.target.checked }
                                                setPrivacy(next)
                                                handleSavePrivacy(next)
                                            }}
                                            className="w-4 h-4 accent-accent"
                                        />
                                    </label>
                                </div>
                            </div>
                        )}
                    </>
                )}
            </main>

            <Footer />
        </div>
    )
}
