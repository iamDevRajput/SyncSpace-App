import assert from 'node:assert/strict'
import { execSync } from 'node:child_process'
import { createRequire } from 'node:module'

const require = createRequire(new URL('../../frontend/package.json', import.meta.url))
const { io: ioClient } = require('socket.io-client')

const BASE_URL = process.env.TEST_API_URL || 'http://127.0.0.1:3000/api'
const SOCKET_URL = process.env.TEST_SOCKET_URL || 'http://127.0.0.1:3000'
const runTag = `${Date.now()}_${Math.random().toString(36).slice(2, 6)}`

const api = async (path, { method = 'GET', token = '', body = null } = {}) => {
    const headers = {}
    if (token) headers.Authorization = `Bearer ${token}`
    if (body) headers['Content-Type'] = 'application/json'
    const res = await fetch(`${BASE_URL}${path}`, {
        method,
        headers,
        body: body ? JSON.stringify(body) : undefined
    })
    const text = await res.text()
    let data = null
    try { data = JSON.parse(text) } catch { data = text }
    return { status: res.status, data }
}

console.log('1. Testing public registration cannot self-promote to super_admin...')
const adminEmail = `superadmin_${runTag}@example.com`
const userEmail = `normal_${runTag}@example.com`

const regAdmin = await api('/auth/register', {
    method: 'POST',
    body: {
        name: 'Platform Admin Test',
        email: adminEmail,
        password: 'Password123!',
        platformRole: 'super_admin' // malicious self-promotion attempt
    }
})
assert.equal(regAdmin.status, 201)
assert.equal(regAdmin.data.user.platformRole, 'user', 'Public registration must NEVER grant super_admin!')

const regUser = await api('/auth/register', {
    method: 'POST',
    body: { name: 'Normal User Test', email: userEmail, password: 'Password123!' }
})
assert.equal(regUser.status, 201)
const userToken = regUser.data.token
const userId = regUser.data.user.id

console.log('2. Testing workspace owner/normal user gets 403 on /api/admin/*...')
const wsRes = await api('/workspaces', {
    method: 'POST',
    token: userToken,
    body: { name: `User WS ${runTag}`, primaryMode: 'software_dev' }
})
assert.equal(wsRes.status, 201)
const wsId = wsRes.data.workspace._id

const deniedAdmin = await api('/admin/overview', { token: userToken })
assert.equal(deniedAdmin.status, 403)
const deniedUnauth = await api('/admin/overview')
assert.equal(deniedUnauth.status, 401)

console.log('3. Promoting existing test account via secure bootstrap script...')
execSync(
    `cd backend && BOOTSTRAP_SUPER_ADMIN_EMAIL="${adminEmail}" npm run admin:bootstrap`,
    { stdio: 'pipe' }
)
// Re-run to verify idempotency
execSync(
    `cd backend && BOOTSTRAP_SUPER_ADMIN_EMAIL="${adminEmail}" npm run admin:bootstrap`,
    { stdio: 'pipe' }
)

// Refuses unknown account
let unknownFailed = false
try {
    execSync(`cd backend && BOOTSTRAP_SUPER_ADMIN_EMAIL="nonexistent_${runTag}@example.com" npm run admin:bootstrap`, { stdio: 'pipe' })
} catch {
    unknownFailed = true
}
assert.equal(unknownFailed, true, 'Bootstrap script must refuse unknown accounts')

const loginAdmin = await api('/auth/login', {
    method: 'POST',
    body: { email: adminEmail, password: 'Password123!' }
})
assert.equal(loginAdmin.status, 200)
assert.equal(loginAdmin.data.user.platformRole, 'super_admin')
const adminToken = loginAdmin.data.token
const adminId = loginAdmin.data.user.id

console.log('4. Testing super_admin access across all /api/admin endpoints...')
for (const ep of [
    '/admin/overview',
    '/admin/users',
    '/admin/workspaces',
    '/admin/analytics/ai',
    '/admin/activity',
    '/admin/jobs',
    '/admin/audit-logs',
    '/admin/settings',
    '/admin/system/health'
]) {
    const res = await api(ep, { token: adminToken })
    assert.equal(res.status, 200, `Expected 200 on ${ep}`)
    assert.equal(res.data.success, true)
}

console.log('5. Testing last super_admin protection...')
const suspendLast = await api(`/admin/users/${adminId}/status`, {
    method: 'PATCH',
    token: adminToken,
    body: { accountStatus: 'suspended' }
})
assert.equal(suspendLast.status, 400, 'Must protect the last active super_admin from suspension')

console.log('6. Testing user suspension blocks REST & Socket.io immediately...')
const suspendUser = await api(`/admin/users/${userId}/status`, {
    method: 'PATCH',
    token: adminToken,
    body: { accountStatus: 'suspended' }
})
assert.equal(suspendUser.status, 200)

const blockedRest = await api('/auth/me', { token: userToken })
assert.equal(blockedRest.status, 403)

await new Promise((resolve, reject) => {
    const sock = ioClient(SOCKET_URL, { auth: { token: userToken }, transports: ['websocket'] })
    const timer = setTimeout(() => { sock.disconnect(); reject(new Error('Socket suspend timeout')) }, 5000)
    sock.on('connect_error', (err) => {
        clearTimeout(timer)
        assert.ok(err.message.toLowerCase().includes('suspend'))
        sock.disconnect()
        resolve()
    })
    sock.on('connect', () => {
        clearTimeout(timer)
        sock.disconnect()
        reject(new Error('Suspended user must not connect to Socket.io!'))
    })
})

console.log('7. Testing user reactivation & session revocation...')
const reactivate = await api(`/admin/users/${userId}/status`, {
    method: 'PATCH',
    token: adminToken,
    body: { accountStatus: 'active' }
})
assert.equal(reactivate.status, 200)
// Old token from before suspension must STILL be revoked because tokenVersion incremented
const oldTokenCheck = await api('/auth/me', { token: userToken })
assert.equal(oldTokenCheck.status, 401)

const loginUser2 = await api('/auth/login', {
    method: 'POST',
    body: { email: userEmail, password: 'Password123!' }
})
assert.equal(loginUser2.status, 200)
const userToken2 = loginUser2.data.token

const revokeRes = await api(`/admin/users/${userId}/revoke-sessions`, {
    method: 'POST',
    token: adminToken
})
assert.equal(revokeRes.status, 200)
const revokedCheck = await api('/auth/me', { token: userToken2 })
assert.equal(revokedCheck.status, 401)

console.log('8. Testing global feature flag enforcement & audit log recording...')
const disableFlag = await api('/admin/settings', {
    method: 'PATCH',
    token: adminToken,
    body: { featureFlags: { memoryGraphEnabled: false } }
})
assert.equal(disableFlag.status, 200)

const loginUser3 = await api('/auth/login', {
    method: 'POST',
    body: { email: userEmail, password: 'Password123!' }
})
const graphBlocked = await api(`/graph/${wsId}`, { token: loginUser3.data.token })
assert.equal(graphBlocked.status, 403)

// Re-enable flag to keep system clean
await api('/admin/settings', {
    method: 'PATCH',
    token: adminToken,
    body: { featureFlags: { memoryGraphEnabled: true } }
})

const auditLogs = await api('/admin/audit-logs', { token: adminToken })
assert.equal(auditLogs.status, 200)
const actions = (auditLogs.data.data.items || []).map((a) => a.action)
assert.ok(actions.includes('user_suspended'))
assert.ok(actions.includes('user_reactivated'))
assert.ok(actions.includes('user_sessions_revoked'))
assert.ok(actions.includes('platform_settings_updated'))

console.log('✓ ALL GLOBAL SUPER ADMIN SECURITY & E2E TESTS PASSED!')
