import assert from 'node:assert/strict'
import { createRequire } from 'node:module'

const require = createRequire('/Users/devrajput/Projects/SyncSpace/SyncSpace/frontend/package.json')
const { io } = require('socket.io-client')

const BASE = 'http://localhost:3000'
const ts = Date.now()
const ownerUser = { name: 'Workspace Owner', email: `ws.owner.${ts}@example.com`, password: 'Password123!' }
const memberUser = { name: 'Workspace Member', email: `ws.member.${ts}@example.com`, password: 'Password123!' }
const outsiderUser = { name: 'Outside User', email: `ws.outsider.${ts}@example.com`, password: 'Password123!' }

const req = async (path, { method = 'GET', token, body } = {}) => {
    const res = await fetch(`${BASE}${path}`, {
        method,
        headers: {
            'Content-Type': 'application/json',
            ...(token ? { Authorization: `Bearer ${token}` } : {})
        },
        ...(body !== undefined ? { body: JSON.stringify(body) } : {})
    })
    const text = await res.text()
    let data
    try { data = JSON.parse(text) } catch { data = text }
    return { status: res.status, data }
}

const connectSocket = (token) =>
    new Promise((resolve, reject) => {
        const s = io(BASE, { autoConnect: true, reconnection: false, auth: { token } })
        s.once('connect', () => resolve(s))
        s.once('connect_error', (err) => { s.close(); reject(err) })
    })

async function main() {
    // 1. Auth
    const [rOwner, rMember, rOutsider] = await Promise.all([
        req('/api/auth/register', { method: 'POST', body: ownerUser }),
        req('/api/auth/register', { method: 'POST', body: memberUser }),
        req('/api/auth/register', { method: 'POST', body: outsiderUser })
    ])
    assert.equal(rOwner.status, 201)
    assert.equal(rMember.status, 201)
    assert.equal(rOutsider.status, 201)
    const tokenOwner = rOwner.data.token
    const tokenMember = rMember.data.token
    const tokenOutsider = rOutsider.data.token
    console.log('✓ 1. Auth registration passed')

    // 2. Domain profiles
    const domainsRes = await req('/api/workspaces/domains', { token: tokenOwner })
    assert.equal(domainsRes.status, 200)
    assert.equal(domainsRes.data.domains.length, 4)
    console.log('✓ 2. All 4 domain profiles available')

    // 3. Create workspace A (software_dev) and workspace B (research)
    const wsARes = await req('/api/workspaces', {
        method: 'POST',
        token: tokenOwner,
        body: {
            name: `Platform Eng ${ts}`,
            primaryDomain: 'software_dev',
            additionalDomains: ['small_business'],
            enabledModules: { tasks: true, decisions: true, conflicts: true, knowledge: true }
        }
    })
    assert.equal(wsARes.status, 201)
    const wsA = wsARes.data.workspace

    const wsBRes = await req('/api/workspaces', {
        method: 'POST',
        token: tokenOutsider,
        body: {
            name: `Research Lab ${ts}`,
            primaryDomain: 'research',
            enabledModules: { tasks: true, decisions: true, conflicts: true, knowledge: true }
        }
    })
    assert.equal(wsBRes.status, 201)
    const wsB = wsBRes.data.workspace
    console.log('✓ 3. Multi-workspace creation passed')

    // 4. Member joins workspace A via invite code; outsider blocked
    const joinRes = await req('/api/workspaces/join', {
        method: 'POST',
        token: tokenMember,
        body: { inviteCode: wsA.inviteCode.toLowerCase() }
    })
    assert.equal(joinRes.status, 200)

    const outsiderGetWs = await req(`/api/workspaces/${wsA._id}`, { token: tokenOutsider })
    assert.equal(outsiderGetWs.status, 403)

    const outsiderDash = await req(`/api/workspaces/${wsA._id}/dashboard`, { token: tokenOutsider })
    assert.equal(outsiderDash.status, 403)
    console.log('✓ 4. Workspace invite join & unauthorized access blocked (403)')

    // 5. Create two notes in workspace A (one sets MongoDB decision, second discusses PostgreSQL migration)
    const note1Res = await req('/api/notes', {
        method: 'POST',
        token: tokenOwner,
        body: {
            workspaceId: wsA._id,
            title: 'Architecture Spec',
            content: 'Decided to use MongoDB as the primary database because schema flexibility accelerates development.\nTODO: @Rahul implement JWT refresh tokens by 2026-12-30.\nBlocked: Staging deploy is stuck waiting on OAuth callback secret.'
        }
    })
    assert.equal(note1Res.status, 201)
    const note1 = note1Res.data.note

    // Member can read workspace note without separate room join
    const memberRead = await req(`/api/notes/${note1.roomId}`, { token: tokenMember })
    assert.equal(memberRead.status, 200)

    // Outsider cannot read workspace note
    const outsiderRead = await req(`/api/notes/${note1.roomId}`, { token: tokenOutsider })
    assert.equal(outsiderRead.status, 403)

    // First extraction pass
    const ext1 = await req(`/api/ai/workspace/${wsA._id}/extract`, {
        method: 'POST',
        token: tokenOwner,
        body: { roomId: note1.roomId }
    })
    assert.equal(ext1.status, 200)
    assert.ok(ext1.data.totals.tasksCreated >= 1)
    assert.ok(ext1.data.totals.decisionsCreated >= 1)
    assert.ok(ext1.data.totals.insightsCreated >= 1)
    assert.ok(ext1.data.totals.chunksIndexed >= 1)

    // Idempotency check: re-running without force should skip unchanged note
    const extSkip = await req(`/api/ai/workspace/${wsA._id}/extract`, {
        method: 'POST',
        token: tokenOwner,
        body: { roomId: note1.roomId }
    })
    assert.equal(extSkip.status, 200)
    assert.equal(extSkip.data.results[0].skipped, true)
    console.log('✓ 5. Intelligence extraction & idempotency passed')

    // 6. Second note triggers conflict detection vs MongoDB decision
    const note2Res = await req('/api/notes', {
        method: 'POST',
        token: tokenMember,
        body: {
            workspaceId: wsA._id,
            title: 'Reporting Proposal',
            content: 'Proposed migrating to PostgreSQL for reporting analytics instead of MongoDB.'
        }
    })
    assert.equal(note2Res.status, 201)
    const note2 = note2Res.data.note

    const ext2 = await req(`/api/ai/workspace/${wsA._id}/extract`, {
        method: 'POST',
        token: tokenMember,
        body: { roomId: note2.roomId }
    })
    assert.equal(ext2.status, 200)

    const insightsRes = await req(`/api/intelligence/${wsA._id}/insights?type=conflict`, { token: tokenOwner })
    assert.equal(insightsRes.status, 200)
    assert.ok(insightsRes.data.insights.length >= 1, 'Expected conflict insight between MongoDB and PostgreSQL')
    console.log('✓ 6. Conflict detection flagged MongoDB vs PostgreSQL tension')

    // 7. Task human approval & decision history search
    const tasksRes = await req(`/api/intelligence/${wsA._id}/tasks`, { token: tokenOwner })
    assert.equal(tasksRes.status, 200)
    const firstTask = tasksRes.data.tasks[0]
    assert.equal(firstTask.approvalStatus, 'pending_review')

    const approveTask = await req(`/api/intelligence/${wsA._id}/tasks/${firstTask._id}`, {
        method: 'PATCH',
        token: tokenOwner,
        body: { approvalStatus: 'approved', status: 'in_progress' }
    })
    assert.equal(approveTask.status, 200)
    assert.equal(approveTask.data.task.approvalStatus, 'approved')
    assert.equal(approveTask.data.task.status, 'in_progress')

    const decisionsSearch = await req(`/api/intelligence/${wsA._id}/decisions?q=MongoDB`, { token: tokenMember })
    assert.equal(decisionsSearch.status, 200)
    assert.ok(decisionsSearch.data.decisions.length >= 1)
    console.log('✓ 7. Human approval workflow & searchable decision history passed')

    // 8. Knowledge search & RAG Assistant + cross-workspace isolation
    const searchA = await req(`/api/ai/workspace/${wsA._id}/search?q=MongoDB+database`, { token: tokenMember })
    assert.equal(searchA.status, 200)
    assert.ok(searchA.data.results.length >= 1)
    assert.ok(searchA.data.results.some((r) => r.roomId === note1.roomId))

    const searchB = await req(`/api/ai/workspace/${wsB._id}/search?q=MongoDB+database`, { token: tokenOutsider })
    assert.equal(searchB.status, 200)
    assert.equal(searchB.data.results.length, 0, 'Workspace B must never see Workspace A knowledge')

    const askRes = await req(`/api/ai/workspace/${wsA._id}/ask`, {
        method: 'POST',
        token: tokenMember,
        body: { question: 'What are our current project blockers?' }
    })
    assert.equal(askRes.status, 200)
    assert.ok(askRes.data.answer)
    assert.ok(Array.isArray(askRes.data.citations))
    assert.ok(askRes.data.citations.length >= 1)

    const dashA = await req(`/api/workspaces/${wsA._id}/dashboard`, { token: tokenOwner })
    assert.equal(dashA.status, 200)
    assert.equal(dashA.data.metrics.totalNotes, 2)
    assert.ok(dashA.data.metrics.indexedChunks >= 2)
    assert.ok(dashA.data.metrics.potentialConflicts >= 1)
    console.log('✓ 8. Knowledge retrieval, citations, dashboard metrics & workspace isolation passed')

    // 9. Socket.io workspace-member real-time sync & outsider rejection
    const sockOwner = await connectSocket(tokenOwner)
    const sockMember = await connectSocket(tokenMember)
    const sockOutsider = await connectSocket(tokenOutsider)

    const errPromise = new Promise((res) => sockOutsider.once('room-error', res))
    sockOutsider.emit('join-room', note1.roomId)
    const err = await errPromise
    assert.match(err.message, /Access denied/)
    sockOutsider.close()

    const count2 = new Promise((res) => sockOwner.on('room-users', (c) => { if (c === 2) res(c) }))
    sockOwner.emit('join-room', note1.roomId)
    await new Promise((r) => setTimeout(r, 120))
    sockMember.emit('join-room', note1.roomId)
    assert.equal(await count2, 2)

    const typingEvt = new Promise((res) => sockOwner.once('user-typing', res))
    sockMember.emit('user-typing', { roomId: note1.roomId })
    assert.equal((await typingEvt).userName, memberUser.name)

    sockOwner.close()
    sockMember.close()
    console.log('✓ 9. Socket.io workspace access, typing indicator & rejection passed')

    console.log(`PLATFORM_CLEANUP_TS=${ts}`)
}

main().catch((err) => {
    console.error(err)
    process.exit(1)
})
