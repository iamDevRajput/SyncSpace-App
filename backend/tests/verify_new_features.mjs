import assert from 'node:assert/strict'
import { createRequire } from 'node:module'

const require = createRequire(new URL('../../frontend/package.json', import.meta.url))
const { io: ioClient } = require('socket.io-client')

const BASE_URL = process.env.TEST_API_URL || 'http://127.0.0.1:3000/api'
const SOCKET_URL = process.env.TEST_SOCKET_URL || 'http://127.0.0.1:3000'
const runTag = `${Date.now()}_${Math.random().toString(36).slice(2, 6)}`

const api = async (path, { method = 'GET', token = '', body = null } = {}) => {
    const headers = {}
    if (token) headers.Authorization = `Bearer ${token}`
    if (body && !(body instanceof FormData)) {
        headers['Content-Type'] = 'application/json'
    }
    const res = await fetch(`${BASE_URL}${path}`, {
        method,
        headers,
        body: body ? (body instanceof FormData ? body : JSON.stringify(body)) : undefined
    })
    const text = await res.text()
    let data = null
    try { data = JSON.parse(text) } catch { data = text }
    return { status: res.status, data }
}

const cleanup = {
    tokenA: '',
    workspaceId: '',
    roomIds: []
}

try {
    console.log('1. Registering synthetic test users A and B...')
    const regA = await api('/auth/register', {
        method: 'POST',
        body: { name: 'Dev Test A', email: `phase_a_${runTag}@example.com`, password: 'Password123!' }
    })
    assert.equal(regA.status, 201)
    cleanup.tokenA = regA.data.token

    const regB = await api('/auth/register', {
        method: 'POST',
        body: { name: 'Intruder Test B', email: `phase_b_${runTag}@example.com`, password: 'Password123!' }
    })
    assert.equal(regB.status, 201)
    const tokenB = regB.data.token

    console.log('2. Creating workspace and collaborative note...')
    const wsRes = await api('/workspaces', {
        method: 'POST',
        token: cleanup.tokenA,
        body: { name: `Phase6 Verify ${runTag}`, primaryMode: 'software_dev' }
    })
    assert.equal(wsRes.status, 201)
    cleanup.workspaceId = wsRes.data.workspace._id

    const noteRes = await api('/notes', {
        method: 'POST',
        token: cleanup.tokenA,
        body: {
            title: 'Database Architecture Note',
            content: 'We decided to use MongoDB as our primary database for flexible schemas. Blocker: staging replica set credentials are pending.',
            workspaceId: cleanup.workspaceId
        }
    })
    assert.equal(noteRes.status, 201)
    cleanup.roomIds.push(noteRes.data.note.roomId)

    console.log('3. Logging a Task & Decision...')
    const taskRes = await api(`/intelligence/${cleanup.workspaceId}/tasks`, {
        method: 'POST',
        token: cleanup.tokenA,
        body: {
            title: 'Configure MongoDB connection pooling',
            sourceRoomId: noteRes.data.note.roomId,
            priority: 'high'
        }
    })
    assert.equal(taskRes.status, 201)

    const decRes = await api(`/intelligence/${cleanup.workspaceId}/decisions`, {
        method: 'POST',
        token: cleanup.tokenA,
        body: {
            title: 'Use MongoDB as primary database',
            reasoning: 'Supports document schema evolution and Atlas Vector Search.',
            status: 'confirmed',
            sourceRoomId: noteRes.data.note.roomId
        }
    })
    assert.equal(decRes.status, 201)

    console.log('4. Testing Feature 1: AI Team Memory Graph...')
    const graphSync = await api(`/graph/${cleanup.workspaceId}/sync`, {
        method: 'POST',
        token: cleanup.tokenA
    })
    assert.equal(graphSync.status, 200)
    assert.equal(graphSync.data.success, true)
    assert.ok(graphSync.data.data.nodes.length >= 4)
    assert.ok(graphSync.data.data.edges.length >= 3)

    const firstNodeKey = graphSync.data.data.nodes[0].nodeKey
    const nodeInspect = await api(`/graph/${cleanup.workspaceId}/nodes/${encodeURIComponent(firstNodeKey)}`, {
        token: cleanup.tokenA
    })
    assert.equal(nodeInspect.status, 200)
    assert.equal(nodeInspect.data.success, true)

    console.log('5. Testing Feature 2: Personalized Briefings...')
    const briefingRes = await api(`/briefings/${cleanup.workspaceId}`, { token: cleanup.tokenA })
    assert.equal(briefingRes.status, 200)
    assert.equal(briefingRes.data.success, true)
    assert.ok(briefingRes.data.data.totalSinceVisit >= 1)

    const markRes = await api(`/briefings/${cleanup.workspaceId}/read`, {
        method: 'POST',
        token: cleanup.tokenA,
        body: { markAll: true }
    })
    assert.equal(markRes.status, 200)

    console.log('6. Testing Feature 3: Decision Impact Simulator...')
    const simRes = await api(`/simulations/${cleanup.workspaceId}`, {
        method: 'POST',
        token: cleanup.tokenA,
        body: {
            scenarioPrompt: 'What if we migrate from MongoDB to PostgreSQL?',
            baselineDecisionId: decRes.data.decision._id
        }
    })
    assert.equal(simRes.status, 201)
    assert.equal(simRes.data.success, true)
    assert.ok(Array.isArray(simRes.data.data.verifiedFacts))
    assert.ok(Array.isArray(simRes.data.data.inferences))
    assert.ok(Array.isArray(simRes.data.data.assumptions))
    assert.ok(Array.isArray(simRes.data.data.unknowns))

    const convertRes = await api(`/simulations/${cleanup.workspaceId}/${simRes.data.data._id}/convert`, {
        method: 'POST',
        token: cleanup.tokenA,
        body: { createTasks: true }
    })
    assert.equal(convertRes.status, 200)
    assert.equal(convertRes.data.data.decision.status, 'proposed')

    console.log('7. Testing Feature 4: Meeting-to-Execution Intelligence...')
    const meetingRes = await api(`/meetings/${cleanup.workspaceId}`, {
        method: 'POST',
        token: cleanup.tokenA,
        body: {
            title: 'Sprint Architecture Sync',
            transcript: 'Alice: We agreed to enable Redis rate limiting next sprint.\nBob will benchmark Redis memory usage by Friday.\nBlocker: Waiting on DevOps VPC peering approval.'
        }
    })
    assert.equal(meetingRes.status, 201)
    const meeting = meetingRes.data.data.meeting
    cleanup.roomIds.push(meeting.sourceRoomId)
    assert.equal(meeting.status, 'ready_for_review')

    const reviewRes = await api(`/meetings/${cleanup.workspaceId}/${meeting._id}/review`, {
        method: 'POST',
        token: cleanup.tokenA,
        body: {
            actionItems: meeting.extractedActionItems.map((a) => ({ itemId: a._id, status: 'approved' })),
            decisions: meeting.extractedDecisions.map((d) => ({ itemId: d._id, status: 'approved' })),
            insights: meeting.extractedInsights.map((i) => ({ itemId: i._id, status: 'approved' }))
        }
    })
    assert.equal(reviewRes.status, 200)
    assert.equal(reviewRes.data.data.meeting.status, 'reviewed')

    console.log('8. Testing Feature 5: AI Project Health Radar...')
    const healthRes = await api(`/project-health/${cleanup.workspaceId}?snapshot=true`, {
        token: cleanup.tokenA
    })
    assert.equal(healthRes.status, 200)
    assert.equal(healthRes.data.success, true)
    assert.ok(healthRes.data.data.score >= 0 && healthRes.data.data.score <= 100)
    assert.ok(healthRes.data.data.breakdown.taskExecution !== undefined)

    console.log('9. Testing Cross-Workspace Authorization (User B must be denied 403)...')
    const deniedEndpoints = [
        `/graph/${cleanup.workspaceId}`,
        `/briefings/${cleanup.workspaceId}`,
        `/simulations/${cleanup.workspaceId}`,
        `/meetings/${cleanup.workspaceId}`,
        `/project-health/${cleanup.workspaceId}`
    ]
    for (const ep of deniedEndpoints) {
        const denied = await api(ep, { token: tokenB })
        assert.equal(denied.status, 403, `Expected 403 on ${ep} for unauthorized user`)
    }

    console.log('10. Testing Edge Cases: Duplicate Meeting Approval, SHA-256 Dedupe, Invalid PDF, Empty Health, Graph Idempotency & Socket Isolation...')
    // 10a. Duplicate meeting approval must not create duplicate records
    const dupReviewRes = await api(`/meetings/${cleanup.workspaceId}/${meeting._id}/review`, {
        method: 'POST',
        token: cleanup.tokenA,
        body: {
            actionItems: meeting.extractedActionItems.map((a) => ({ itemId: a._id, status: 'approved' })),
            decisions: meeting.extractedDecisions.map((d) => ({ itemId: d._id, status: 'approved' }))
        }
    })
    assert.equal(dupReviewRes.status, 200)
    assert.equal(dupReviewRes.data.data.createdCounts.tasks, 0)
    assert.equal(dupReviewRes.data.data.createdCounts.decisions, 0)

    // 10b. Duplicate meeting transcript deduplication
    const dupMeetingRes = await api(`/meetings/${cleanup.workspaceId}`, {
        method: 'POST',
        token: cleanup.tokenA,
        body: {
            title: 'Sprint Architecture Sync',
            transcript: 'Alice: We agreed to enable Redis rate limiting next sprint.\nBob will benchmark Redis memory usage by Friday.\nBlocker: Waiting on DevOps VPC peering approval.'
        }
    })
    assert.equal(dupMeetingRes.status, 200)
    assert.equal(dupMeetingRes.data.data.deduplicated, true)

    // 10c. Invalid PDF signature rejection
    const badPdfForm = new FormData()
    badPdfForm.append('title', 'Spoofed PDF')
    badPdfForm.append('file', new Blob(['NOT_A_REAL_PDF_EXE'], { type: 'application/pdf' }), 'spoof.pdf')
    const badPdfRes = await api(`/meetings/${cleanup.workspaceId}`, {
        method: 'POST',
        token: cleanup.tokenA,
        body: badPdfForm
    })
    assert.equal(badPdfRes.status, 400)

    // 10d. Graph sync idempotency
    const graphSync2 = await api(`/graph/${cleanup.workspaceId}/sync`, { method: 'POST', token: cleanup.tokenA })
    assert.equal(graphSync2.status, 200)
    const graphSync3 = await api(`/graph/${cleanup.workspaceId}/sync`, { method: 'POST', token: cleanup.tokenA })
    assert.equal(graphSync3.status, 200)
    assert.equal(graphSync2.data.data.nodes.length, graphSync3.data.data.nodes.length)
    assert.equal(graphSync2.data.data.edges.length, graphSync3.data.data.edges.length)

    // 10e. Empty workspace health scoring
    const emptyWsRes = await api('/workspaces', {
        method: 'POST',
        token: cleanup.tokenA,
        body: { name: `Empty Health ${runTag}`, primaryMode: 'research' }
    })
    assert.equal(emptyWsRes.status, 201)
    const emptyHealthRes = await api(`/project-health/${emptyWsRes.data.workspace._id}`, { token: cleanup.tokenA })
    assert.equal(emptyHealthRes.status, 200)
    assert.equal(emptyHealthRes.data.data.score, 100)
    assert.equal(emptyHealthRes.data.data.breakdown.taskExecution, 35)
    assert.equal(emptyHealthRes.data.data.breakdown.blockerControl, 30)
    assert.equal(emptyHealthRes.data.data.breakdown.decisionClarity, 20)
    assert.equal(emptyHealthRes.data.data.breakdown.ownershipCoverage, 15)

    // 10f. Unauthorized Socket.io join-workspace rejection
    await new Promise((resolve, reject) => {
        const sock = ioClient(SOCKET_URL, { auth: { token: tokenB }, transports: ['websocket'] })
        const timer = setTimeout(() => { sock.disconnect(); reject(new Error('Socket test timeout')) }, 5000)
        sock.on('connect', () => sock.emit('join-workspace', cleanup.workspaceId))
        sock.on('workspace-error', (err) => {
            clearTimeout(timer)
            assert.ok(err?.message)
            sock.disconnect()
            resolve()
        })
        sock.on('workspace-joined', () => {
            clearTimeout(timer)
            sock.disconnect()
            reject(new Error('Unauthorized user joined workspace socket!'))
        })
    })

    console.log('✓ ALL 10 NEW FEATURE E2E & EDGE-CASE SECURITY CHECKS PASSED!')
} finally {
    if (cleanup.tokenA && cleanup.roomIds.length > 0) {
        for (const roomId of cleanup.roomIds) {
            await api(`/notes/${roomId}`, { method: 'DELETE', token: cleanup.tokenA }).catch(() => {})
        }
    }
}
