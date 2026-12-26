import { useState, useEffect, useCallback } from 'react'
import { useParams, useNavigate } from 'react-router-dom'
import Navbar from '../components/Navbar'
import Footer from '../components/Footer'
import {
    listCommunities,
    createCommunity,
    getCommunity,
    joinCommunity,
    leaveCommunity
} from '../api/comm'

const CATEGORIES = ['all', 'engineering', 'dsa_placement', 'mern', 'ai_ml', 'college', 'general']

export default function CommunitiesPage() {
    const { communityId } = useParams()
    const navigate = useNavigate()
    const [communities, setCommunities] = useState([])
    const [detail, setDetail] = useState(null)
    const [search, setSearch] = useState('')
    const [category, setCategory] = useState('all')
    const [showCreate, setShowCreate] = useState(false)
    const [form, setForm] = useState({ name: '', description: '', category: 'engineering', visibility: 'public' })
    const [error, setError] = useState('')

    const loadList = useCallback(async () => {
        try {
            const res = await listCommunities({ search: search.trim(), category })
            setCommunities(res.data?.data || [])
        } catch (err) {
            if (err.response?.status === 401) navigate('/', { replace: true })
        }
    }, [search, category, navigate])

    const loadDetail = useCallback(async (id) => {
        if (!id) { setDetail(null); return }
        try {
            const res = await getCommunity(id)
            setDetail(res.data?.data || null)
        } catch (err) {
            setError(err.response?.data?.message || 'Unable to load community')
        }
    }, [])

    useEffect(() => {
        let active = true
        listCommunities({ search: search.trim(), category })
            .then((res) => {
                if (active) setCommunities(res.data?.data || [])
            })
            .catch((err) => {
                if (active && err.response?.status === 401) navigate('/', { replace: true })
            })
        return () => { active = false }
    }, [search, category, navigate])

    useEffect(() => {
        if (!communityId) return undefined
        let active = true
        getCommunity(communityId)
            .then((res) => {
                if (active) setDetail(res.data?.data || null)
            })
            .catch((err) => {
                if (active) setError(err.response?.data?.message || 'Unable to load community')
            })
        return () => { active = false }
    }, [communityId])

    const handleCreate = async (e) => {
        e.preventDefault()
        setError('')
        try {
            const res = await createCommunity(form)
            setShowCreate(false)
            setForm({ name: '', description: '', category: 'engineering', visibility: 'public' })
            await loadList()
            const newId = res.data?.data?.community?._id
            if (newId) navigate(`/communities/${newId}`)
        } catch (err) {
            setError(err.response?.data?.message || 'Failed to create community')
        }
    }

    return (
        <div className="min-h-screen bg-surface text-ink flex flex-col">
            <Navbar />

            <main className="flex-1 max-w-6xl mx-auto w-full px-4 sm:px-6 py-6 sm:py-8 space-y-6">
                <div className="flex flex-wrap items-center justify-between gap-3">
                    <div>
                        <h1 className="text-xl sm:text-2xl font-bold tracking-tight text-ink">SyncSpace Communities</h1>
                        <p className="text-xs text-ink-2">Public &amp; private developer, DSA, college, and engineering communities.</p>
                    </div>
                    <button onClick={() => setShowCreate(true)} className="cursor-pointer h-10 px-4 rounded-xl bg-accent text-accent-fg text-xs font-semibold">
                        + Create Community
                    </button>
                </div>

                {error && <div className="p-3 rounded-xl bg-red-500/10 border border-red-500/30 text-xs text-red-600">{error}</div>}

                {detail ? (
                    <div className="rounded-2xl border border-edge bg-surface-2 p-5 space-y-4">
                        <div className="flex flex-wrap items-start justify-between gap-3">
                            <div>
                                <button onClick={() => navigate('/communities')} className="cursor-pointer text-xs text-ink-2 hover:text-ink mb-1">← All Communities</button>
                                <h2 className="text-lg font-bold text-ink">{detail.community.name}</h2>
                                <p className="text-xs text-ink-2 mt-0.5">{detail.community.description}</p>
                            </div>
                            <div className="flex gap-2">
                                {!detail.myMember ? (
                                    <button onClick={() => joinCommunity(detail.community._id).then(() => loadDetail(detail.community._id))} className="cursor-pointer h-9 px-4 rounded-xl bg-accent text-accent-fg text-xs font-semibold">
                                        {detail.community.visibility === 'private' ? 'Request to Join' : 'Join Community'}
                                    </button>
                                ) : detail.myMember.role !== 'owner' && (
                                    <button onClick={() => leaveCommunity(detail.community._id).then(() => loadDetail(detail.community._id))} className="cursor-pointer h-9 px-4 rounded-xl border border-edge text-xs">
                                        Leave
                                    </button>
                                )}
                            </div>
                        </div>

                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                            {(detail.channels || []).map((ch) => (
                                <button
                                    key={ch._id}
                                    onClick={() => navigate(`/messages/${ch._id}`)}
                                    className="cursor-pointer p-3.5 rounded-xl bg-surface border border-edge hover:border-accent text-left"
                                >
                                    <div className="font-bold text-ink"># {ch.title}</div>
                                    <div className="text-ink-2 mt-0.5">{ch.description || 'Open channel chat'}</div>
                                </button>
                            ))}
                        </div>
                    </div>
                ) : (
                    <>
                        <div className="flex flex-wrap items-center justify-between gap-3">
                            <input
                                type="text"
                                value={search}
                                onChange={(e) => setSearch(e.target.value)}
                                placeholder="Search communities…"
                                className="w-full sm:w-72 h-10 px-3.5 rounded-xl bg-surface-2 border border-edge text-xs text-ink"
                            />
                            <div className="flex gap-1.5 overflow-x-auto">
                                {CATEGORIES.map((c) => (
                                    <button
                                        key={c}
                                        onClick={() => setCategory(c)}
                                        className={`cursor-pointer shrink-0 px-3 py-1.5 rounded-xl text-xs border ${
                                            category === c ? 'bg-accent text-accent-fg border-accent' : 'bg-surface-2 border-edge text-ink-2'
                                        }`}
                                    >
                                        {c.replace('_', ' ')}
                                    </button>
                                ))}
                            </div>
                        </div>

                        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                            {communities.map((c) => (
                                <div key={c._id} className="rounded-2xl border border-edge bg-surface-2 p-4 flex flex-col justify-between gap-3 text-xs">
                                    <div>
                                        <div className="flex items-center justify-between gap-2">
                                            <h3 className="text-sm font-bold text-ink truncate">{c.name}</h3>
                                            <span className="px-2 py-0.5 rounded-full text-[10px] uppercase bg-surface border border-edge text-ink-2">{c.visibility}</span>
                                        </div>
                                        <p className="text-ink-2 mt-1 line-clamp-2">{c.description || 'Community discussions'}</p>
                                        <div className="text-[11px] text-ink-3 mt-2">{c.memberCount} member(s) · {c.category.replace('_', ' ')}</div>
                                    </div>
                                    <button onClick={() => navigate(`/communities/${c._id}`)} className="cursor-pointer h-9 px-3 rounded-xl bg-surface border border-edge hover:border-accent font-medium text-ink">
                                        Open Community →
                                    </button>
                                </div>
                            ))}
                        </div>
                    </>
                )}
            </main>

            <Footer />

            {showCreate && (
                <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4" onClick={() => setShowCreate(false)}>
                    <form onSubmit={handleCreate} className="w-full max-w-md rounded-2xl bg-surface border border-edge p-5 space-y-3 text-xs" onClick={(e) => e.stopPropagation()}>
                        <h3 className="text-sm font-bold text-ink">Create Community</h3>
                        <input type="text" required value={form.name} onChange={(e) => setForm((p) => ({ ...p, name: e.target.value }))} placeholder="Community name" className="w-full h-10 px-3 rounded-xl bg-surface-2 border border-edge text-ink" />
                        <textarea rows={3} value={form.description} onChange={(e) => setForm((p) => ({ ...p, description: e.target.value }))} placeholder="Description" className="w-full p-2.5 rounded-xl bg-surface-2 border border-edge text-ink" />
                        <div className="grid grid-cols-2 gap-2">
                            <select value={form.category} onChange={(e) => setForm((p) => ({ ...p, category: e.target.value }))} className="h-10 px-2.5 rounded-xl bg-surface-2 border border-edge">
                                {CATEGORIES.filter((x) => x !== 'all').map((c) => <option key={c} value={c}>{c.replace('_', ' ')}</option>)}
                            </select>
                            <select value={form.visibility} onChange={(e) => setForm((p) => ({ ...p, visibility: e.target.value }))} className="h-10 px-2.5 rounded-xl bg-surface-2 border border-edge">
                                <option value="public">Public</option>
                                <option value="private">Private</option>
                            </select>
                        </div>
                        <button type="submit" className="cursor-pointer w-full h-10 rounded-xl bg-accent text-accent-fg font-semibold">Create</button>
                    </form>
                </div>
            )}
        </div>
    )
}
