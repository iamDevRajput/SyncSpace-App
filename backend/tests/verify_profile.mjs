import assert from 'node:assert/strict'

const BASE_URL = process.env.TEST_API_URL || 'http://127.0.0.1:3000/api'
const tag = `${Date.now()}_${Math.random().toString(36).slice(2, 6)}`

const api = async (path, { method = 'GET', token = '', body = null } = {}) => {
    const headers = {}
    if (token) headers.Authorization = `Bearer ${token}`
    if (body) headers['Content-Type'] = 'application/json'
    const res = await fetch(`${BASE_URL}${path}`, {
        method,
        headers,
        body: body ? JSON.stringify(body) : undefined
    })
    return { status: res.status, data: await res.json().catch(() => null) }
}

console.log('1. Registering users A and B...')
const regA = await api('/auth/register', {
    method: 'POST',
    body: { name: 'Profile User A', email: `prof_a_${tag}@example.com`, password: 'Password123!' }
})
assert.equal(regA.status, 201)
let tokenA = regA.data.token

const regB = await api('/auth/register', {
    method: 'POST',
    body: { name: 'Profile User B', email: `prof_b_${tag}@example.com`, password: 'Password123!' }
})
assert.equal(regB.status, 201)
const tokenB = regB.data.token

console.log('2. Testing GET /api/profile/me isolation and safe fields...')
const meA = await api('/profile/me', { token: tokenA })
assert.equal(meA.status, 200)
assert.equal(meA.data.data.profile.email, `prof_a_${tag}@example.com`)
assert.equal(meA.data.data.profile.password, undefined)

const meB = await api('/profile/me', { token: tokenB })
assert.equal(meB.status, 200)
assert.equal(meB.data.data.profile.email, `prof_b_${tag}@example.com`)

console.log('3. Testing PUT /api/profile/me updates and persistence...')
const updA = await api('/profile/me', {
    method: 'PUT',
    token: tokenA,
    body: {
        name: 'Dev Rajput Updated',
        displayName: 'Dev',
        designation: 'Principal Architect',
        bio: 'Building SyncSpace',
        location: 'India',
        avatarUrl: 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg=='
    }
})
assert.equal(updA.status, 200)
assert.equal(updA.data.data.profile.displayName, 'Dev')
assert.equal(updA.data.data.profile.profileCompletion, 100)

console.log('4. Testing protected fields & invalid avatar rejection...')
const badRole = await api('/profile/me', {
    method: 'PUT',
    token: tokenA,
    body: { platformRole: 'super_admin' }
})
assert.equal(badRole.status, 403)

const badAvatar = await api('/profile/me', {
    method: 'PUT',
    token: tokenA,
    body: { avatarUrl: 'javascript:alert(1)' }
})
assert.equal(badAvatar.status, 400)

console.log('5. Testing password change & session revocation...')
const oldToken = tokenA
const pwRes = await api('/profile/change-password', {
    method: 'POST',
    token: tokenA,
    body: { currentPassword: 'Password123!', newPassword: 'NewPassword456!' }
})
assert.equal(pwRes.status, 200)
tokenA = pwRes.data.data.token
assert.ok(tokenA)

const oldCheck = await api('/profile/me', { token: oldToken })
assert.equal(oldCheck.status, 401)

const newCheck = await api('/profile/me', { token: tokenA })
assert.equal(newCheck.status, 200)

console.log('✓ ALL PROFILE & SECURITY E2E TESTS PASSED!')
