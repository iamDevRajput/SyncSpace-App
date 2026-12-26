import { useState, useEffect, useCallback } from 'react'
import { useNavigate } from 'react-router-dom'
import {
    listDecisionSimulations,
    runDecisionSimulation,
    convertSimulationToProposal
} from '../api/platform'

export default function DecisionSimulatorView({ workspaceId, decisions = [] }) {
    const navigate = useNavigate()
    const [scenarioPrompt, setScenarioPrompt] = useState('')
    const [baselineDecisionId, setBaselineDecisionId] = useState('')
    const [running, setRunning] = useState(false)
    const [converting, setConverting] = useState(false)
    const [error, setError] = useState('')
    const [activeSim, setActiveSim] = useState(null)
    const [history, setHistory] = useState([])
    const [successMsg, setSuccessMsg] = useState('')

    const loadHistory = useCallback(async () => {
        if (!workspaceId) return
        try {
            const res = await listDecisionSimulations(workspaceId)
            const list = res.data?.data || []
            setHistory(list)
            if (list.length > 0 && !activeSim) {
                setActiveSim(list[0])
            }
        } catch {
            // ignore initial load errors
        }
    }, [workspaceId, activeSim])

    useEffect(() => {
        loadHistory()
    }, [loadHistory])

    const handleRun = async (e) => {
        e.preventDefault()
        if (!scenarioPrompt.trim()) return
        setRunning(true)
        setError('')
        setSuccessMsg('')
        try {
            const res = await runDecisionSimulation(workspaceId, {
                scenarioPrompt: scenarioPrompt.trim(),
                baselineDecisionId: baselineDecisionId || null,
                save: true
            })
            const created = res.data?.data
            setActiveSim(created)
            setScenarioPrompt('')
            await loadHistory()
        } catch (err) {
            setError(err?.response?.data?.message || 'Failed to run simulation')
        } finally {
            setRunning(false)
        }
    }

    const handleConvert = async () => {
        if (!activeSim?._id) return
        setConverting(true)
        setError('')
        setSuccessMsg('')
        try {
            await convertSimulationToProposal(workspaceId, activeSim._id, {
                createTasks: true
            })
            setSuccessMsg('Converted to a Proposed Decision & pending tasks (human approval still required).')
            await loadHistory()
        } catch (err) {
            setError(err?.response?.data?.message || 'Failed to convert simulation')
        } finally {
            setConverting(false)
        }
    }

    return (
        <div className="space-y-4">
            <form onSubmit={handleRun} className="rounded-2xl border border-edge bg-surface-2 p-5 space-y-3">
                <div>
                    <h2 className="text-base font-bold text-ink">Decision Impact Simulator (What-If Engine)</h2>
                    <p className="text-xs text-ink-2 mt-0.5">
                        Simulate architectural, operational, or project changes against historical decisions, tasks, blockers, and RAG evidence. Never auto-overwrites approved decisions.
                    </p>
                </div>
                <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                    <input
                        type="text"
                        value={scenarioPrompt}
                        onChange={(e) => setScenarioPrompt(e.target.value)}
                        placeholder="e.g., What if we migrate from MongoDB to PostgreSQL?"
                        className="md:col-span-2 px-3.5 py-2 text-xs rounded-xl bg-surface border border-edge text-ink focus:outline-none focus:border-accent"
                    />
                    <select
                        value={baselineDecisionId}
                        onChange={(e) => setBaselineDecisionId(e.target.value)}
                        className="px-3 py-2 text-xs rounded-xl bg-surface border border-edge text-ink focus:outline-none focus:border-accent"
                    >
                        <option value="">Optional: Baseline Decision...</option>
                        {decisions.map((d) => (
                            <option key={d._id} value={d._id}>{d.title}</option>
                        ))}
                    </select>
                </div>
                <div className="flex justify-end">
                    <button
                        type="submit"
                        disabled={running || !scenarioPrompt.trim()}
                        className="px-4 py-2 text-xs font-semibold rounded-xl bg-accent text-accent-fg hover:opacity-90 disabled:opacity-50"
                    >
                        {running ? 'Simulating Impact...' : 'Run What-If Simulation'}
                    </button>
                </div>
            </form>

            {error && <div className="p-3 rounded-xl bg-red-500/10 border border-red-500/30 text-xs text-red-700">{error}</div>}
            {successMsg && <div className="p-3 rounded-xl bg-emerald-500/10 border border-emerald-500/30 text-xs text-emerald-800">{successMsg}</div>}

            <div className="grid grid-cols-1 lg:grid-cols-4 gap-4">
                <div className="rounded-2xl border border-edge bg-surface-2 p-3 space-y-2 max-h-[560px] overflow-y-auto">
                    <div className="text-xs font-bold text-ink px-1">Saved Simulations ({history.length})</div>
                    {history.length === 0 ? (
                        <p className="text-xs text-ink-2 px-1">No simulations run yet.</p>
                    ) : history.map((sim) => (
                        <button
                            key={sim._id}
                            onClick={() => setActiveSim(sim)}
                            className={`w-full text-left p-2.5 rounded-xl border text-xs transition ${
                                activeSim?._id === sim._id
                                    ? 'bg-accent/10 border-accent text-ink'
                                    : 'bg-surface border-edge text-ink-2 hover:text-ink'
                            }`}
                        >
                            <div className="font-semibold line-clamp-2">{sim.scenarioPrompt}</div>
                            <div className="text-[10px] mt-1 uppercase">
                                Risk: {sim.overallRiskLevel} • {sim.analysisMode}
                            </div>
                        </button>
                    ))}
                </div>

                <div className="lg:col-span-3 space-y-4">
                    {!activeSim ? (
                        <div className="p-8 rounded-2xl border border-edge bg-surface-2 text-center text-xs text-ink-2">
                            Run a What-If scenario above to inspect facts, inferences, assumptions, unknowns, and risks.
                        </div>
                    ) : (
                        <div className="rounded-2xl border border-edge bg-surface-2 p-5 space-y-4">
                            <div className="flex flex-wrap items-start justify-between gap-3">
                                <div>
                                    <div className="flex items-center gap-2">
                                        <span className="px-2.5 py-0.5 rounded-full text-[10px] font-bold uppercase bg-amber-500/15 text-amber-800">
                                            Risk: {activeSim.overallRiskLevel}
                                        </span>
                                        <span className="px-2.5 py-0.5 rounded-full text-[10px] font-semibold uppercase bg-surface-3 text-ink">
                                            Complexity: {activeSim.estimatedComplexity?.level || 'medium'}
                                        </span>
                                        <span className="px-2.5 py-0.5 rounded-full text-[10px] font-semibold uppercase bg-accent/15 text-accent">
                                            {activeSim.analysisMode}
                                        </span>
                                    </div>
                                    <h3 className="text-base font-bold text-ink mt-2">{activeSim.scenarioPrompt}</h3>
                                    <p className="text-xs text-ink-2 mt-1">{activeSim.summary}</p>
                                    {activeSim.estimatedComplexity?.uncertaintyNote && (
                                        <p className="text-[11px] text-ink-3 mt-1 italic">
                                            Uncertainty: {activeSim.estimatedComplexity.uncertaintyNote}
                                        </p>
                                    )}
                                </div>
                                <button
                                    onClick={handleConvert}
                                    disabled={converting || Boolean(activeSim.convertedToProposal?.createdDecisionId)}
                                    className="px-3.5 py-2 text-xs font-semibold rounded-xl bg-accent text-accent-fg hover:opacity-90 disabled:opacity-50"
                                >
                                    {activeSim.convertedToProposal?.createdDecisionId
                                        ? 'Converted to Proposal'
                                        : converting
                                            ? 'Converting...'
                                            : 'Convert to Proposed Decision'}
                                </button>
                            </div>

                            <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs">
                                <div className="p-3.5 rounded-xl bg-surface border border-emerald-600/30">
                                    <div className="font-bold text-emerald-800 mb-1.5">Verified Facts (Evidence-Backed)</div>
                                    <ul className="list-disc pl-4 space-y-1 text-ink">
                                        {(activeSim.verifiedFacts || []).map((f, idx) => <li key={idx}>{f}</li>)}
                                    </ul>
                                </div>
                                <div className="p-3.5 rounded-xl bg-surface border border-accent/30">
                                    <div className="font-bold text-accent mb-1.5">AI Inferences</div>
                                    <ul className="list-disc pl-4 space-y-1 text-ink">
                                        {(activeSim.inferences || []).map((f, idx) => <li key={idx}>{f}</li>)}
                                    </ul>
                                </div>
                                <div className="p-3.5 rounded-xl bg-surface border border-edge">
                                    <div className="font-bold text-ink mb-1.5">Assumptions</div>
                                    <ul className="list-disc pl-4 space-y-1 text-ink-2">
                                        {(activeSim.assumptions || []).map((f, idx) => <li key={idx}>{f}</li>)}
                                    </ul>
                                </div>
                                <div className="p-3.5 rounded-xl bg-surface border border-amber-500/30">
                                    <div className="font-bold text-amber-800 mb-1.5">Unknowns & Gaps</div>
                                    <ul className="list-disc pl-4 space-y-1 text-ink-2">
                                        {(activeSim.unknowns || []).map((f, idx) => <li key={idx}>{f}</li>)}
                                    </ul>
                                </div>
                            </div>

                            {activeSim.alternativeScenarios?.length > 0 && (
                                <div className="space-y-2">
                                    <div className="text-xs font-bold text-ink">Alternative Scenarios</div>
                                    <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5 text-xs">
                                        {activeSim.alternativeScenarios.map((alt, i) => (
                                            <div key={i} className="p-3 rounded-xl bg-surface border border-edge">
                                                <div className="font-semibold text-ink">{alt.name}</div>
                                                <div className="text-emerald-800 mt-1">+ {alt.pros}</div>
                                                <div className="text-red-700 mt-0.5">- {alt.cons}</div>
                                            </div>
                                        ))}
                                    </div>
                                </div>
                            )}

                            {activeSim.citations?.length > 0 && (
                                <div className="space-y-1.5">
                                    <div className="text-xs font-bold text-ink">Evidence Citations</div>
                                    <div className="space-y-1.5">
                                        {activeSim.citations.map((c, i) => (
                                            <div key={i} className="p-2.5 rounded-xl bg-surface border border-edge text-xs flex items-center justify-between gap-2">
                                                <div>
                                                    <div className="font-semibold text-ink">{c.title}</div>
                                                    <div className="text-ink-2 italic">&ldquo;{c.excerpt}&rdquo;</div>
                                                </div>
                                                {c.roomId && (
                                                    <button
                                                        onClick={() => navigate(`/editor/${c.roomId}`)}
                                                        className="px-2.5 py-1 rounded-lg border border-edge hover:border-accent text-[11px] shrink-0"
                                                    >
                                                        Open {c.roomId}
                                                    </button>
                                                )}
                                            </div>
                                        ))}
                                    </div>
                                </div>
                            )}
                        </div>
                    )}
                </div>
            </div>
        </div>
    )
}
