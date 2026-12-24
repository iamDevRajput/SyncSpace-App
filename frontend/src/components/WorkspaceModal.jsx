import { useState, useEffect } from 'react'
import { createWorkspace, updateWorkspace, joinWorkspace } from '../api/intelligence'

const DOMAIN_OPTIONS = [
    {
        id: 'software_dev',
        label: 'Software Development',
        desc: 'Architecture, APIs, bugs, blockers & releases'
    },
    {
        id: 'college_project',
        label: 'College Project Team',
        desc: 'Member tasks, milestones, deadlines & viva prep'
    },
    {
        id: 'small_business',
        label: 'Small Business Team',
        desc: 'Operations, customer follow-ups & commitments'
    },
    {
        id: 'research',
        label: 'Research Team',
        desc: 'Hypotheses, methodology, findings & citations'
    }
]

const MODULE_OPTIONS = [
    { key: 'tasks', label: 'Tasks & Accountability', desc: 'Extract tasks, deadlines & require human confirmation' },
    { key: 'decisions', label: 'Decision Intelligence', desc: 'Track proposals, confirmed decisions & reasoning' },
    { key: 'conflicts', label: 'Blockers & Conflicts', desc: 'Flag blockers, risks & contradictions vs past decisions' },
    { key: 'knowledge', label: 'Knowledge & RAG Search', desc: 'Index notes for semantic search & cited Q&A' }
]

function WorkspaceModal({ isOpen, onClose, onSaved, editingWorkspace = null }) {
    const [tab, setTab] = useState('create') // 'create' | 'join'
    const [name, setName] = useState('')
    const [description, setDescription] = useState('')
    const [primaryDomain, setPrimaryDomain] = useState('software_dev')
    const [additionalDomains, setAdditionalDomains] = useState([])
    const [enabledModules, setEnabledModules] = useState({
        tasks: true,
        decisions: true,
        conflicts: true,
        knowledge: true
    })
    const [strictness, setStrictness] = useState('balanced')
    const [customTerms, setCustomTerms] = useState('')
    const [inviteCode, setInviteCode] = useState('')
    const [saving, setSaving] = useState(false)
    const [error, setError] = useState('')

    useEffect(() => {
        if (!isOpen) return
        setError('')
        if (editingWorkspace) {
            setTab('create')
            setName(editingWorkspace.name || '')
            setDescription(editingWorkspace.description || '')
            setPrimaryDomain(editingWorkspace.primaryDomain || 'software_dev')
            setAdditionalDomains(editingWorkspace.additionalDomains || [])
            setEnabledModules(editingWorkspace.enabledModules || {
                tasks: true, decisions: true, conflicts: true, knowledge: true
            })
            setStrictness(editingWorkspace.aiConfig?.extractionStrictness || 'balanced')
            setCustomTerms((editingWorkspace.aiConfig?.customTerminology || []).join(', '))
        } else {
            setTab('create')
            setName('')
            setDescription('')
            setPrimaryDomain('software_dev')
            setAdditionalDomains([])
            setEnabledModules({ tasks: true, decisions: true, conflicts: true, knowledge: true })
            setStrictness('balanced')
            setCustomTerms('')
            setInviteCode('')
        }
    }, [isOpen, editingWorkspace])

    if (!isOpen) return null

    const toggleAdditionalDomain = (id) => {
        if (id === primaryDomain) return
        setAdditionalDomains((prev) =>
            prev.includes(id) ? prev.filter((d) => d !== id) : [...prev, id]
        )
    }

    const handleSubmit = async (e) => {
        e.preventDefault()
        setError('')
        setSaving(true)

        try {
            if (tab === 'join' && !editingWorkspace) {
                if (!inviteCode.trim()) {
                    setError('Please enter a workspace invite code')
                    setSaving(false)
                    return
                }
                const res = await joinWorkspace(inviteCode.trim().toUpperCase())
                onSaved?.(res.data.workspace)
                onClose()
                return
            }

            if (!name.trim()) {
                setError('Workspace name is required')
                setSaving(false)
                return
            }

            const payload = {
                name: name.trim(),
                description: description.trim(),
                primaryDomain,
                additionalDomains: additionalDomains.filter((d) => d !== primaryDomain),
                enabledModules,
                aiConfig: {
                    extractionStrictness: strictness,
                    customTerminology: customTerms
                        .split(',')
                        .map((t) => t.trim())
                        .filter(Boolean)
                }
            }

            const res = editingWorkspace
                ? await updateWorkspace(editingWorkspace._id, payload)
                : await createWorkspace(payload)

            onSaved?.(res.data.workspace)
            onClose()
        } catch (err) {
            setError(err.response?.data?.message || 'Unable to save workspace')
        } finally {
            setSaving(false)
        }
    }

    return (
        <div
            className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-ink/[0.35] backdrop-blur-sm overflow-y-auto"
            onClick={(e) => { if (e.target === e.currentTarget) onClose() }}
        >
            <div className="w-full max-w-lg bg-surface border border-edge rounded-2xl p-6 shadow-2xl my-8">
                <div className="flex items-start justify-between mb-4">
                    <div>
                        <h2 className="text-base font-semibold text-ink">
                            {editingWorkspace ? 'Workspace Settings' : 'Create or Join Workspace'}
                        </h2>
                        <p className="text-xs text-ink-2 mt-0.5">
                            Configure your team domain profile and AI intelligence modules.
                        </p>
                    </div>
                    <button
                        onClick={onClose}
                        className="cursor-pointer text-ink-2 hover:text-ink text-lg leading-none"
                    >
                        ✕
                    </button>
                </div>

                {!editingWorkspace && (
                    <div className="flex p-0.5 bg-surface-3 border border-edge rounded-xl mb-5">
                        <button
                            type="button"
                            onClick={() => { setTab('create'); setError('') }}
                            className={`cursor-pointer flex-1 py-2 rounded-[10px] text-xs font-medium transition-all ${
                                tab === 'create' ? 'bg-surface text-ink shadow-xs' : 'text-ink-2 hover:text-ink'
                            }`}
                        >
                            Create Workspace
                        </button>
                        <button
                            type="button"
                            onClick={() => { setTab('join'); setError('') }}
                            className={`cursor-pointer flex-1 py-2 rounded-[10px] text-xs font-medium transition-all ${
                                tab === 'join' ? 'bg-surface text-ink shadow-xs' : 'text-ink-2 hover:text-ink'
                            }`}
                        >
                            Join by Code
                        </button>
                    </div>
                )}

                {error && (
                    <div className="mb-4 px-3 py-2 rounded-xl bg-red-500/10 border border-red-500/20 text-red-500 text-xs">
                        {error}
                    </div>
                )}

                <form onSubmit={handleSubmit} className="space-y-4">
                    {tab === 'join' && !editingWorkspace ? (
                        <div>
                            <label className="block text-xs font-medium text-ink mb-1.5">
                                Workspace Invite Code
                            </label>
                            <input
                                type="text"
                                value={inviteCode}
                                onChange={(e) => setInviteCode(e.target.value)}
                                placeholder="e.g. AB12CD34"
                                autoFocus
                                className="w-full bg-surface-2 border border-edge text-ink font-mono rounded-xl px-3.5 py-2.5 text-sm outline-none focus:border-accent"
                            />
                        </div>
                    ) : (
                        <>
                            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                                <div>
                                    <label className="block text-xs font-medium text-ink mb-1">Workspace Name</label>
                                    <input
                                        type="text"
                                        value={name}
                                        onChange={(e) => setName(e.target.value)}
                                        placeholder="e.g. Platform Team"
                                        className="w-full bg-surface-2 border border-edge text-ink rounded-xl px-3 py-2 text-xs outline-none focus:border-accent"
                                    />
                                </div>
                                <div>
                                    <label className="block text-xs font-medium text-ink mb-1">AI Strictness</label>
                                    <select
                                        value={strictness}
                                        onChange={(e) => setStrictness(e.target.value)}
                                        className="w-full bg-surface-2 border border-edge text-ink rounded-xl px-3 py-2 text-xs outline-none focus:border-accent"
                                    >
                                        <option value="balanced">Balanced (Recommended)</option>
                                        <option value="strict">Strict (Explicit evidence only)</option>
                                        <option value="exploratory">Exploratory (Surface emerging risks)</option>
                                    </select>
                                </div>
                            </div>

                            <div>
                                <label className="block text-xs font-medium text-ink mb-1">Description (optional)</label>
                                <input
                                    type="text"
                                    value={description}
                                    onChange={(e) => setDescription(e.target.value)}
                                    placeholder="Short purpose for this team workspace"
                                    className="w-full bg-surface-2 border border-edge text-ink rounded-xl px-3 py-2 text-xs outline-none focus:border-accent"
                                />
                            </div>

                            <div>
                                <label className="block text-xs font-medium text-ink mb-1.5">Primary Domain Profile</label>
                                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                                    {DOMAIN_OPTIONS.map((opt) => (
                                        <button
                                            key={opt.id}
                                            type="button"
                                            onClick={() => setPrimaryDomain(opt.id)}
                                            className={`cursor-pointer text-left p-2.5 rounded-xl border transition-colors ${
                                                primaryDomain === opt.id
                                                    ? 'bg-accent/10 border-accent text-ink'
                                                    : 'bg-surface-2 border-edge text-ink-2 hover:text-ink'
                                            }`}
                                        >
                                            <div className="text-xs font-semibold text-ink">{opt.label}</div>
                                            <div className="text-[10px] text-ink-2 mt-0.5">{opt.desc}</div>
                                        </button>
                                    ))}
                                </div>
                            </div>

                            <div>
                                <label className="block text-xs font-medium text-ink mb-1.5">
                                    Additional Domain Profiles (optional)
                                </label>
                                <div className="flex flex-wrap gap-1.5">
                                    {DOMAIN_OPTIONS.filter((d) => d.id !== primaryDomain).map((opt) => (
                                        <button
                                            key={opt.id}
                                            type="button"
                                            onClick={() => toggleAdditionalDomain(opt.id)}
                                            className={`cursor-pointer px-2.5 py-1 rounded-full text-[11px] border transition-colors ${
                                                additionalDomains.includes(opt.id)
                                                    ? 'bg-accent text-accent-fg border-accent'
                                                    : 'bg-surface-2 border-edge text-ink-2 hover:text-ink'
                                            }`}
                                        >
                                            {opt.label}
                                        </button>
                                    ))}
                                </div>
                            </div>

                            <div>
                                <label className="block text-xs font-medium text-ink mb-1.5">Intelligence Modules</label>
                                <div className="space-y-1.5">
                                    {MODULE_OPTIONS.map((mod) => (
                                        <label
                                            key={mod.key}
                                            className="flex items-start gap-2.5 p-2 rounded-xl bg-surface-2 border border-edge cursor-pointer hover:border-ink-3"
                                        >
                                            <input
                                                type="checkbox"
                                                checked={Boolean(enabledModules[mod.key])}
                                                onChange={(e) =>
                                                    setEnabledModules((prev) => ({
                                                        ...prev,
                                                        [mod.key]: e.target.checked
                                                    }))
                                                }
                                                className="mt-0.5 accent-[var(--color-accent)]"
                                            />
                                            <div>
                                                <div className="text-xs font-medium text-ink">{mod.label}</div>
                                                <div className="text-[10px] text-ink-2">{mod.desc}</div>
                                            </div>
                                        </label>
                                    ))}
                                </div>
                            </div>

                            <div>
                                <label className="block text-xs font-medium text-ink mb-1">
                                    Custom Domain Terms (comma separated, optional)
                                </label>
                                <input
                                    type="text"
                                    value={customTerms}
                                    onChange={(e) => setCustomTerms(e.target.value)}
                                    placeholder="e.g. SLA, sprint, thesis, ablation"
                                    className="w-full bg-surface-2 border border-edge text-ink rounded-xl px-3 py-2 text-xs outline-none focus:border-accent"
                                />
                            </div>
                        </>
                    )}

                    <div className="flex justify-end gap-2 pt-2">
                        <button
                            type="button"
                            onClick={onClose}
                            className="cursor-pointer h-9 px-4 rounded-full text-xs text-ink-2 hover:text-ink"
                        >
                            Cancel
                        </button>
                        <button
                            type="submit"
                            disabled={saving}
                            className="cursor-pointer h-9 px-5 rounded-full text-xs font-semibold bg-accent text-accent-fg hover:bg-accent-hover disabled:opacity-40"
                        >
                            {saving ? 'Saving…' : tab === 'join' ? 'Join Workspace' : editingWorkspace ? 'Save Changes' : 'Create Workspace'}
                        </button>
                    </div>
                </form>
            </div>
        </div>
    )
}

export default WorkspaceModal
