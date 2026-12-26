import assert from 'node:assert/strict'
import { createRequire } from 'node:module'

const require = createRequire(new URL('../../frontend/package.json', import.meta.url))
const { io: ioClient } = require('socket.io-client')

const BASE_URL = process.env.TEST_API_URL || 'http://127.0.0.1:3000/api'
const SOCKET_URL = process.env.TEST_SOCKET_URL || 'http://127.0.0.1:3000'
const tag = `${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 5)}`

const api = async (path, { method = 'GET', token = '', body = null } = {}) => {
    const headers = {}
    if (token) headers.Authorization = `Bearer ${token}`
    if (body && !(body instanceof FormData)) headers['Content-Type'] = 'application/json'
    const res = await fetch(`${BASE_URL}${path}`, {
        method,
        headers,
        body: body ? (body instanceof FormData ? body : JSON.stringify(body)) : undefined
    })
    return { status: res.status, data: await res.json().catch(() => null) }
}

console.log('1. Registering users A, B, and outsider C...')
const [regA, regB, regC] = await Promise.all([
    api('/auth/register', { method: 'POST', body: { name: 'Comm Alpha', email: `ca_${tag}@example.com`, password: 'Password123!' } }),
    api('/auth/register', { method: 'POST', body: { name: 'Comm Beta', email: `cb_${tag}@example.com`, password: 'Password123!' } }),
    api('/auth/register', { method: 'POST', body: { name: 'Comm Gamma', email: `cc_${tag}@example.com`, password: 'Password123!' } })
])
const tokenA = regA.data.token
const tokenB = regB.data.token
const tokenC = regC.data.token

console.log('2. Testing @username uniqueness, reserved names, and email-safe discovery...')
const reserved = await api('/users/username', { method: 'PUT', token: tokenA, body: { username: 'admin' } })
assert.equal(reserved.status, 400)

const uA = `alpha_${tag}`
const uB = `beta_${tag}`
assert.equal((await api('/users/username', { method: 'PUT', token: tokenA, body: { username: uA } })).status, 200)
assert.equal((await api('/users/username', { method: 'PUT', token: tokenB, body: { username: uB } })).status, 200)

const searchRes = await api(`/users/search?q=${uB}`, { token: tokenA })
assert.equal(searchRes.status, 200)
assert.equal(searchRes.data.data[0].username, uB)
assert.equal(searchRes.data.data[0].email, undefined, 'Discovery API must NEVER expose email!')

console.log('3. Testing Message Request -> Accept -> DM -> Idempotency -> Reactions -> Delete...')
const reqSend = await api('/chat/requests', { method: 'POST', token: tokenA, body: { to: uB, message: 'Hey Beta, let us sync!' } })
assert.equal(reqSend.status, 201)
const reqId = reqSend.data.data.request._id

const reqList = await api('/chat/requests', { token: tokenB })
assert.ok(reqList.data.data.incoming.some((r) => r._id === reqId))

const acceptRes = await api(`/chat/requests/${reqId}/respond`, { method: 'POST', token: tokenB, body: { action: 'accept' } })
assert.equal(acceptRes.status, 200)
const dmId = acceptRes.data.data.conversation._id

const idemKey = `msg_${tag}`
const m1 = await api(`/chat/conversations/${dmId}/messages`, { method: 'POST', token: tokenA, body: { content: 'Rahul will finish backend auth by Friday.', idempotencyKey: idemKey } })
assert.equal(m1.status, 201)
const m1Dup = await api(`/chat/conversations/${dmId}/messages`, { method: 'POST', token: tokenA, body: { content: 'Rahul will finish backend auth by Friday.', idempotencyKey: idemKey } })
assert.equal(m1Dup.status, 200)
assert.equal(m1Dup.data.data.deduplicated, true)

// Multiple messages without idempotencyKey must not collide on null index
const mNoKey1 = await api(`/chat/conversations/${dmId}/messages`, { method: 'POST', token: tokenA, body: { content: 'Second message without key' } })
assert.equal(mNoKey1.status, 201)
const mNoKey2 = await api(`/chat/conversations/${dmId}/messages`, { method: 'POST', token: tokenB, body: { content: 'Third message without key' } })
assert.equal(mNoKey2.status, 201)

const msgId = m1.data.data.message._id
assert.equal((await api(`/chat/messages/${msgId}/react`, { method: 'POST', token: tokenB, body: { emoji: '👍' } })).status, 200)

// Outsider C cannot read DM
assert.equal((await api(`/chat/conversations/${dmId}/messages`, { token: tokenC })).status, 403)

console.log('4. Testing Private Attachment Upload & Authorized Download...')
const pngBytes = Buffer.from('89504e470d0a1a0a0000000d49484452000000010000000108060000001f15c4890000000a49444154789c63000100000500010d0a2db40000000049454e44ae426082', 'hex')
const attForm = new FormData()
attForm.append('file', new Blob([pngBytes], { type: 'image/png' }), 'tiny.png')
const attUp = await api(`/chat/conversations/${dmId}/attachments`, { method: 'POST', token: tokenA, body: attForm })
assert.equal(attUp.status, 201)
const attId = attUp.data.data._id
assert.equal((await api(`/chat/attachments/${attId}/download`, { token: tokenC })).status, 403)

console.log('5. Testing Workspace Channels, Announcement Rules & AI Message-to-Task Approval...')
const wsRes = await api('/workspaces', { method: 'POST', token: tokenA, body: { name: `Comm WS ${tag}`, primaryMode: 'software_dev' } })
const wsId = wsRes.data.workspace._id
await api('/workspaces/join', { method: 'POST', token: tokenB, body: { inviteCode: wsRes.data.workspace.inviteCode } })

const chList = await api(`/chat/workspaces/${wsId}/channels`, { token: tokenA })
assert.equal(chList.status, 200)
const generalCh = chList.data.data.find((c) => c.channelSlug === 'general')
const announceCh = chList.data.data.find((c) => c.channelSlug === 'announcements')

// Member B cannot post in Announcements (owner/admin only)
assert.equal((await api(`/chat/conversations/${announceCh._id}/messages`, { method: 'POST', token: tokenB, body: { content: 'Unauthorized announcement' } })).status, 403)
// Outsider C cannot access General
assert.equal((await api(`/chat/conversations/${generalCh._id}/messages`, { token: tokenC })).status, 403)

// AI Task Suggestion & Approval on Workspace Channel
assert.equal((await api(`/chat/conversations/${generalCh._id}/messages`, { method: 'POST', token: tokenA, body: { content: 'Alice will finish database indexing by Friday.' } })).status, 201)
const suggestRes = await api(`/chat/conversations/${generalCh._id}/ai/tasks`, { method: 'POST', token: tokenA, body: {} })
assert.equal(suggestRes.status, 200)
const approveTask = await api(`/chat/conversations/${generalCh._id}/ai/tasks/approve`, {
    method: 'POST',
    token: tokenA,
    body: { title: 'Finish database indexing', dueDateText: 'Friday' }
})
assert.equal(approveTask.status, 201)

const saveNoteRes = await api(`/chat/conversations/${generalCh._id}/ai/save-note`, {
    method: 'POST',
    token: tokenA,
    body: { title: 'Chat Summary Note' }
})
assert.equal(saveNoteRes.status, 201)

console.log('6. Testing Private Community Join, Moderation & Channel Isolation...')
const commRes = await api('/communities', { method: 'POST', token: tokenA, body: { name: `Private Eng ${tag}`, category: 'engineering', visibility: 'private' } })
assert.equal(commRes.status, 201)
const commId = commRes.data.data.community._id
const commChId = commRes.data.data.channels[0]._id

// Non-member C cannot read private community channel
assert.equal((await api(`/chat/conversations/${commChId}/messages`, { token: tokenC })).status, 403)
// Member B requests to join -> still 403 until approved
assert.equal((await api(`/communities/${commId}/join`, { method: 'POST', token: tokenB })).status, 200)
assert.equal((await api(`/chat/conversations/${commChId}/messages`, { token: tokenB })).status, 403)
// Owner A approves B -> B now has access (200)
assert.equal((await api(`/communities/${commId}/members/${regB.data.user.id}/moderate`, { method: 'POST', token: tokenA, body: { action: 'approve' } })).status, 200)
assert.equal((await api(`/chat/conversations/${commChId}/messages`, { token: tokenB })).status, 200)

console.log('7. Testing Real-Time Socket.IO conversation:join Isolation & Delivery...')
await new Promise((resolve, reject) => {
    const sC = ioClient(SOCKET_URL, { auth: { token: tokenC }, transports: ['websocket'] })
    const timer = setTimeout(() => { sC.disconnect(); reject(new Error('Socket timeout')) }, 5000)
    sC.on('connect', () => sC.emit('conversation:join', dmId))
    sC.on('conversation:error', () => { clearTimeout(timer); sC.disconnect(); resolve() })
    sC.on('conversation:joined', () => { clearTimeout(timer); sC.disconnect(); reject(new Error('Outsider C joined private DM socket!')) })
})

console.log('8. Testing Case-Insensitive Reporting & Duplicate/Invalid Target Protection...')
assert.equal((await api('/users/report', { method: 'POST', token: tokenB, body: { targetType: 'user', targetId: regA.data.user.id, reason: 'Lowercase type test' } })).status, 201)
assert.equal((await api('/users/report', { method: 'POST', token: tokenB, body: { targetType: 'User', targetId: regA.data.user.id, reason: 'Duplicate open report' } })).status, 409)
assert.equal((await api('/users/report', { method: 'POST', token: tokenB, body: { targetType: 'MESSAGE', targetId: msgId, reason: 'Uppercase message report' } })).status, 201)
assert.equal((await api('/users/report', { method: 'POST', token: tokenB, body: { targetType: 'Community', targetId: commId, reason: 'Community report' } })).status, 201)
assert.equal((await api('/users/report', { method: 'POST', token: tokenB, body: { targetType: 'workspace', targetId: wsId, reason: 'Unsupported type' } })).status, 400)
assert.equal((await api('/users/report', { method: 'POST', token: tokenB, body: { targetType: 'user', targetId: 'not-an-id', reason: 'Invalid ID' } })).status, 400)
assert.equal((await api('/users/report', { method: 'POST', token: tokenB, body: { targetType: 'user', targetId: '000000000000000000000000', reason: 'Missing target' } })).status, 404)
assert.equal((await api('/users/report', { method: 'POST', token: tokenB, body: { targetType: 'user', targetId: regB.data.user.id, reason: 'Self report' } })).status, 400)

console.log('✓ ALL COMMUNICATION ECOSYSTEM E2E & SECURITY TESTS PASSED!')
