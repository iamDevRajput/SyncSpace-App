import { useState, useEffect, useCallback, useMemo, lazy, Suspense } from 'react'
import { useNavigate } from 'react-router-dom'
import {
    ReactFlow,
    Background,
    Controls,
    MiniMap,
    MarkerType
} from '@xyflow/react'
import '@xyflow/react/dist/style.css'
import { getMemoryGraph, syncMemoryGraph, inspectGraphNode } from '../api/platform'

const MemoryGraph3D = lazy(() => import('./MemoryGraph3D'))

const ENTITY_COLORS = {
    Workspace: '#c2570d',
    Note: '#2563eb',
    Decision: '#7c3aed',
    Task: '#059669',
    TeamMember: '#0f766e',
    Blocker: '#dc2626',
    Risk: '#d97706',
    Meeting: '#4f46e5',
    Project: '#0284c7',
    KnowledgeChunk: '#57534e'
}

const ENTITY_TYPES = ['all', 'Note', 'Decision', 'Task', 'Blocker', 'Risk', 'Meeting', 'TeamMember']

export default function MemoryGraphView({ workspaceId }) {
    const navigate = useNavigate()
    const [graphData, setGraphData] = useState({ nodes: [], edges: [], disconnectedNodes: [], stats: {} })
    const [loading, setLoading] = useState(true)
    const [syncing, setSyncing] = useState(false)
    const [error, setError] = useState('')
    const [entityType, setEntityType] = useState('all')
    const [search, setSearch] = useState('')
    const [selectedNode, setSelectedNode] = useState(null)
    const [nodeDetails, setNodeDetails] = useState(null)
    const [viewMode, setViewMode] = useState(() =>
        typeof window !== 'undefined' && window.innerWidth < 768 ? '2d' : '3d'
    )

    const loadGraph = useCallback(async () => {
        if (!workspaceId) return
        setLoading(true)
        setError('')
        try {
            const res = await getMemoryGraph(workspaceId, {
                entityType: entityType === 'all' ? undefined : entityType,
                search: search.trim() || undefined
            })
            setGraphData(res.data?.data || { nodes: [], edges: [], disconnectedNodes: [], stats: {} })
        } catch (err) {
            setError(err?.response?.data?.message || 'Failed to load Memory Graph')
        } finally {
            setLoading(false)
        }
    }, [workspaceId, entityType, search])

    useEffect(() => {
        loadGraph()
    }, [loadGraph])

    const handleSync = async () => {
        setSyncing(true)
        setError('')
        try {
            const res = await syncMemoryGraph(workspaceId)
            setGraphData(res.data?.data || { nodes: [], edges: [], disconnectedNodes: [], stats: {} })
        } catch (err) {
            setError(err?.response?.data?.message || 'Failed to synchronize Memory Graph')
        } finally {
            setSyncing(false)
        }
    }

    const inspectRawNode = useCallback(async (rawNode) => {
        if (!rawNode) return
        setSelectedNode(rawNode)
        setNodeDetails(null)
        try {
            const res = await inspectGraphNode(workspaceId, rawNode._id)
            setNodeDetails(res.data?.data || null)
        } catch {
            // Keep basic node info
        }
    }, [workspaceId])

    const handleNodeClick = async (_, flowNode) => {
        await inspectRawNode(flowNode.data?.raw || null)
    }

    const { flowNodes, flowEdges } = useMemo(() => {
        const rawNodes = graphData.nodes || []
        const rawEdges = graphData.edges || []

        // Group nodes in concentric / tiered columns by entityType for clean layout
        const tiers = {}
        rawNodes.forEach((n) => {
            if (!tiers[n.entityType]) tiers[n.entityType] = []
            tiers[n.entityType].push(n)
        })

        const order = ['Workspace', 'TeamMember', 'Meeting', 'Note', 'Decision', 'Task', 'Blocker', 'Risk']
        const activeTypes = order.filter((t) => tiers[t]?.length).concat(
            Object.keys(tiers).filter((t) => !order.includes(t))
        )

        const nodes = []
        activeTypes.forEach((type, colIdx) => {
            tiers[type].forEach((n, rowIdx) => {
                const color = ENTITY_COLORS[n.entityType] || '#57534e'
                nodes.push({
                    id: n.nodeKey,
                    position: { x: colIdx * 260, y: rowIdx * 115 },
                    data: {
                        label: (
                            <div className="text-left">
                                <div className="text-[10px] font-semibold uppercase tracking-wider" style={{ color }}>
                                    {n.entityType} {n.isOrphan ? '• Orphan' : ''}
                                </div>
                                <div className="text-xs font-medium text-stone-900 truncate max-w-[180px]">
                                    {n.label}
                                </div>
                                <div className="text-[10px] text-stone-500 mt-0.5">
                                    {n.status} • {n.verificationStatus === 'verified' ? 'Verified' : 'AI Inferred'}
                                </div>
                            </div>
                        ),
                        raw: n
                    },
                    style: {
                        background: '#fefcf9',
                        border: `2px solid ${color}`,
                        borderRadius: '12px',
                        padding: '8px 10px',
                        width: 210,
                        boxShadow: '0 2px 6px rgba(0,0,0,0.06)'
                    }
                })
            })
        })

        const edges = rawEdges.map((e) => ({
            id: e.edgeKey,
            source: e.sourceNodeKey,
            target: e.targetNodeKey,
            label: e.relationshipType,
            animated: e.relationshipType === 'CONTRADICTS' || e.relationshipType === 'BLOCKED_BY',
            markerEnd: { type: MarkerType.ArrowClosed },
            style: {
                stroke: e.relationshipType === 'CONTRADICTS'
                    ? '#dc2626'
                    : e.relationshipType === 'BLOCKED_BY'
                        ? '#d97706'
                        : '#78716c',
                strokeDasharray: e.verificationStatus === 'inferred' ? '5 4' : undefined
            },
            labelStyle: { fontSize: 10, fill: '#44403c', fontWeight: 600 }
        }))

        return { flowNodes: nodes, flowEdges: edges }
    }, [graphData])

    return (
        <div className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3 bg-surface-2 border border-edge rounded-2xl p-4">
                <div>
                    <h2 className="text-base font-bold text-ink">AI Team Memory Graph</h2>
                    <p className="text-xs text-ink-2">
                        Visual knowledge network linking notes, decisions, tasks, blockers, meetings, and members with provenance.
                    </p>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                    <input
                        type="text"
                        value={search}
                        onChange={(e) => setSearch(e.target.value)}
                        placeholder="Search graph entities..."
                        className="px-3 py-1.5 text-xs rounded-xl bg-surface border border-edge text-ink focus:outline-none focus:border-accent"
                    />
                    <select
                        value={entityType}
                        onChange={(e) => setEntityType(e.target.value)}
                        className="px-3 py-1.5 text-xs rounded-xl bg-surface border border-edge text-ink focus:outline-none focus:border-accent"
                    >
                        {ENTITY_TYPES.map((t) => (
                            <option key={t} value={t}>{t === 'all' ? 'All Entities' : t}</option>
                        ))}
                    </select>
                    <div className="flex p-0.5 rounded-xl border border-edge bg-surface">
                        <button
                            type="button"
                            onClick={() => setViewMode('3d')}
                            className={`cursor-pointer px-2.5 py-1 rounded-lg text-[11px] font-medium ${viewMode === '3d' ? 'bg-accent text-accent-fg' : 'text-ink-2 hover:text-ink'}`}
                        >
                            3D Space
                        </button>
                        <button
                            type="button"
                            onClick={() => setViewMode('2d')}
                            className={`cursor-pointer px-2.5 py-1 rounded-lg text-[11px] font-medium ${viewMode === '2d' ? 'bg-accent text-accent-fg' : 'text-ink-2 hover:text-ink'}`}
                        >
                            2D Fallback
                        </button>
                    </div>
                    <button
                        onClick={handleSync}
                        disabled={syncing}
                        className="px-3.5 py-1.5 text-xs font-semibold rounded-xl bg-accent text-accent-fg hover:opacity-90 disabled:opacity-50"
                    >
                        {syncing ? 'Syncing...' : 'Sync Graph'}
                    </button>
                </div>
            </div>

            {error && (
                <div className="p-3 rounded-xl bg-red-500/10 border border-red-500/30 text-xs text-red-700">
                    {error}
                </div>
            )}

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                <div className="p-3 rounded-xl bg-surface-2 border border-edge">
                    <div className="text-[11px] text-ink-2">Total Nodes</div>
                    <div className="text-lg font-bold text-ink">{graphData.stats?.totalNodes ?? 0}</div>
                </div>
                <div className="p-3 rounded-xl bg-surface-2 border border-edge">
                    <div className="text-[11px] text-ink-2">Provenance Edges</div>
                    <div className="text-lg font-bold text-ink">{graphData.stats?.totalEdges ?? 0}</div>
                </div>
                <div className="p-3 rounded-xl bg-surface-2 border border-edge">
                    <div className="text-[11px] text-ink-2">Disconnected / Orphan</div>
                    <div className="text-lg font-bold text-amber-700">{graphData.stats?.orphanCount ?? 0}</div>
                </div>
                <div className="p-3 rounded-xl bg-surface-2 border border-edge">
                    <div className="text-[11px] text-ink-2">Outdated (&gt;30d / Superseded)</div>
                    <div className="text-lg font-bold text-ink">{graphData.stats?.outdatedCount ?? 0}</div>
                </div>
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
                <div className="lg:col-span-2 h-[520px] rounded-2xl border border-edge bg-surface overflow-hidden">
                    {loading ? (
                        <div className="h-full flex items-center justify-center text-xs text-ink-2">Loading Memory Graph...</div>
                    ) : flowNodes.length === 0 ? (
                        <div className="h-full flex flex-col items-center justify-center text-center p-6">
                            <p className="text-sm font-medium text-ink">No graph entities yet</p>
                            <p className="text-xs text-ink-2 mt-1">Create notes, run intelligence extraction, or click Sync Graph.</p>
                        </div>
                    ) : viewMode === '3d' ? (
                        <Suspense fallback={<div className="h-full flex items-center justify-center text-xs text-ink-2">Loading 3D Memory Graph...</div>}>
                            <MemoryGraph3D
                                nodes={graphData.nodes || []}
                                edges={graphData.edges || []}
                                selectedNodeId={selectedNode?._id || null}
                                onSelectNode={inspectRawNode}
                                onWebGLUnavailable={() => setViewMode('2d')}
                            />
                        </Suspense>
                    ) : (
                        <ReactFlow
                            nodes={flowNodes}
                            edges={flowEdges}
                            onNodeClick={handleNodeClick}
                            fitView
                        >
                            <Background gap={18} size={1} />
                            <Controls />
                            <MiniMap pannable zoomable />
                        </ReactFlow>
                    )}
                </div>

                <div className="rounded-2xl border border-edge bg-surface-2 p-4 space-y-3 max-h-[520px] overflow-y-auto">
                    <h3 className="text-sm font-bold text-ink">Entity Inspector</h3>
                    {!selectedNode ? (
                        <p className="text-xs text-ink-2">
                            Click any node in the graph to inspect its provenance, confidence, source note, and connected relationships.
                        </p>
                    ) : (
                        <div className="space-y-3 text-xs">
                            <div>
                                <span className="inline-block px-2 py-0.5 rounded-full text-[10px] font-semibold bg-accent/15 text-accent">
                                    {selectedNode.entityType}
                                </span>
                                <h4 className="text-sm font-bold text-ink mt-1.5">{selectedNode.label}</h4>
                                {selectedNode.summary && (
                                    <p className="text-ink-2 mt-1 whitespace-pre-wrap">{selectedNode.summary}</p>
                                )}
                            </div>
                            <div className="grid grid-cols-2 gap-2 p-2.5 rounded-xl bg-surface border border-edge">
                                <div>
                                    <div className="text-[10px] text-ink-3">Status</div>
                                    <div className="font-semibold text-ink">{selectedNode.status}</div>
                                </div>
                                <div>
                                    <div className="text-[10px] text-ink-3">Verification</div>
                                    <div className="font-semibold text-ink">{selectedNode.verificationStatus}</div>
                                </div>
                                <div>
                                    <div className="text-[10px] text-ink-3">Confidence</div>
                                    <div className="font-semibold text-ink">{Math.round((selectedNode.confidence ?? 1) * 100)}%</div>
                                </div>
                                <div>
                                    <div className="text-[10px] text-ink-3">Room ID</div>
                                    <div className="font-semibold text-ink">{selectedNode.sourceRoomId || '—'}</div>
                                </div>
                            </div>
                            {selectedNode.sourceRoomId && (
                                <button
                                    onClick={() => navigate(`/editor/${selectedNode.sourceRoomId}`)}
                                    className="w-full py-1.5 px-3 rounded-xl bg-accent text-accent-fg font-semibold hover:opacity-90"
                                >
                                    Open Source Note ({selectedNode.sourceRoomId})
                                </button>
                            )}
                            {nodeDetails?.edges?.length > 0 && (
                                <div>
                                    <div className="text-[11px] font-semibold text-ink mb-1.5">
                                        Connected Edges ({nodeDetails.edges.length})
                                    </div>
                                    <div className="space-y-1.5">
                                        {nodeDetails.edges.map((edge) => (
                                            <div key={edge.edgeKey} className="p-2 rounded-lg bg-surface border border-edge">
                                                <div className="font-semibold text-accent">{edge.relationshipType}</div>
                                                <div className="text-[11px] text-ink-2 truncate">
                                                    {edge.sourceNodeKey} → {edge.targetNodeKey}
                                                </div>
                                                {edge.evidence && (
                                                    <div className="text-[10px] text-ink-3 mt-0.5 italic">&ldquo;{edge.evidence}&rdquo;</div>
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
