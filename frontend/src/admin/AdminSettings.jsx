import { useState, useEffect } from 'react'
import { getAdminSettings, updateAdminSettings } from '../api/admin'

const FLAG_LABELS = {
    registrationsEnabled: 'New User Registrations',
    meetingUploadsEnabled: 'Meeting Uploads & Extraction',
    simulationsEnabled: 'Decision Impact Simulator',
    memoryGraphEnabled: 'AI Team Memory Graph',
    briefingsEnabled: 'Personalized Briefings',
    projectHealthEnabled: 'AI Project Health Radar'
}

export default function AdminSettings({ notify }) {
    const [settings, setSettings] = useState(null)
    const [saving, setSaving] = useState(false)

    useEffect(() => {
        getAdminSettings().then((res) => setSettings(res.data?.data || null))
    }, [])

    const handleSave = async () => {
        if (!settings) return
        setSaving(true)
        try {
            const res = await updateAdminSettings({
                featureFlags: settings.featureFlags,
                usageLimits: settings.usageLimits,
                maintenanceMode: settings.maintenanceMode
            })
            setSettings(res.data?.data || settings)
            notify('Platform settings saved & audited')
        } catch (err) {
            notify(err?.response?.data?.message || 'Failed to save settings', 'error')
        } finally {
            setSaving(false)
        }
    }

    if (!settings) {
        return <div className="p-8 text-center text-xs text-zinc-500">Loading platform settings…</div>
    }

    return (
        <div className="space-y-5 max-w-3xl">
            <div>
                <h2 className="text-lg font-bold text-white">Global Platform Settings</h2>
                <p className="text-xs text-zinc-500">Enforced directly by backend middleware. Super Admin access is always preserved.</p>
            </div>

            <div className="rounded-2xl border border-zinc-800 bg-zinc-900 p-5 space-y-3">
                <div className="text-xs font-semibold text-zinc-200">Global Feature Flags</div>
                {Object.entries(FLAG_LABELS).map(([key, label]) => (
                    <label key={key} className="flex items-center justify-between py-2 border-b border-zinc-800/60 last:border-0 text-xs">
                        <span className="text-zinc-300">{label}</span>
                        <input
                            type="checkbox"
                            checked={Boolean(settings.featureFlags?.[key])}
                            onChange={(e) =>
                                setSettings((prev) => ({
                                    ...prev,
                                    featureFlags: { ...prev.featureFlags, [key]: e.target.checked }
                                }))
                            }
                            className="w-4 h-4 accent-orange-600 cursor-pointer"
                        />
                    </label>
                ))}
            </div>

            <div className="rounded-2xl border border-zinc-800 bg-zinc-900 p-5 space-y-3 text-xs">
                <div className="font-semibold text-zinc-200">AI Usage Limits (0 = Unlimited)</div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                        <label className="text-zinc-400 block mb-1">Per-User Daily AI Limit</label>
                        <input
                            type="number"
                            min={0}
                            value={settings.usageLimits?.perUserAiDailyLimit ?? 0}
                            onChange={(e) =>
                                setSettings((prev) => ({
                                    ...prev,
                                    usageLimits: { ...prev.usageLimits, perUserAiDailyLimit: Number(e.target.value) || 0 }
                                }))
                            }
                            className="w-full px-3 py-2 rounded-xl bg-zinc-950 border border-zinc-800 text-white"
                        />
                    </div>
                    <div>
                        <label className="text-zinc-400 block mb-1">Per-Workspace Daily AI Limit</label>
                        <input
                            type="number"
                            min={0}
                            value={settings.usageLimits?.perWorkspaceAiDailyLimit ?? 0}
                            onChange={(e) =>
                                setSettings((prev) => ({
                                    ...prev,
                                    usageLimits: { ...prev.usageLimits, perWorkspaceAiDailyLimit: Number(e.target.value) || 0 }
                                }))
                            }
                            className="w-full px-3 py-2 rounded-xl bg-zinc-950 border border-zinc-800 text-white"
                        />
                    </div>
                </div>
            </div>

            <div className="rounded-2xl border border-zinc-800 bg-zinc-900 p-5 space-y-3 text-xs">
                <label className="flex items-center justify-between">
                    <span className="font-semibold text-amber-400">Maintenance Mode</span>
                    <input
                        type="checkbox"
                        checked={Boolean(settings.maintenanceMode?.enabled)}
                        onChange={(e) =>
                            setSettings((prev) => ({
                                ...prev,
                                maintenanceMode: { ...prev.maintenanceMode, enabled: e.target.checked }
                            }))
                        }
                        className="w-4 h-4 accent-amber-500 cursor-pointer"
                    />
                </label>
                <textarea
                    rows={2}
                    value={settings.maintenanceMode?.message || ''}
                    onChange={(e) =>
                        setSettings((prev) => ({
                            ...prev,
                            maintenanceMode: { ...prev.maintenanceMode, message: e.target.value }
                        }))
                    }
                    className="w-full px-3 py-2 rounded-xl bg-zinc-950 border border-zinc-800 text-zinc-200"
                />
            </div>

            <button
                onClick={handleSave}
                disabled={saving}
                className="cursor-pointer px-5 py-2.5 rounded-xl bg-orange-600 hover:bg-orange-500 text-white text-xs font-semibold disabled:opacity-50"
            >
                {saving ? 'Saving…' : 'Save Platform Settings'}
            </button>
        </div>
    )
}
