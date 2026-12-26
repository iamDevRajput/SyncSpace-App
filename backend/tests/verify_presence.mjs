import assert from 'node:assert/strict'
import { createRequire } from 'node:module'

const require = createRequire(new URL('../../frontend/package.json', import.meta.url))
const { io: ioClient } = require('socket.io-client')

const BASE_URL = process.env.TEST_API_URL || 'http://127.0.0.1:3000/api'
const SOCKET_URL = process.env.TEST_SOCKET_URL || 'http://127.0.0.1:3000'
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

const connectSocket = (token) =>
    new Promise((resolve, reject) => {
        const s = ioClient(SOCKET_URL, { auth: { token }, transports: ['websocket'] })
        const timer = setTimeout(() => { s.disconnect(); reject(new Error('Socket connect timeout')) }, 6000)
        s.on('connect', () => { clearTimeout(timer); resolve(s) })
        s.on('connect_error', (err) => { clearTimeout(timer); reject(err) })
    })

const waitForRoomCount = (socket, expected) =>
    new Promise((resolve, reject) => {
        const timer = setTimeout(() => {
            socket.off('room-users', handler)
            reject(new Error(`Timed out waiting for room-users=${expected}`))
        }, 5000)
        const handler = (count) => {
            if (count === expected) {
                clearTimeout(timer)
                socket.off('room-users', handler)
                resolve(count)
            }
        }
        socket.on('room-users', handler)
    })

const sockets = []
let tokenA = ''
const createdRoomIds = []

try {
    console.log('1. Creating synthetic users A, B, and outsider C...')
    const [regA, regB, regC] = await Promise.all([
        api('/auth/register', { method: 'POST', body: { name: 'Presence A', email: `pres_a_${tag}@example.com`, password: 'Password123!' } }),
        api('/auth/register', { method: 'POST', body: { name: 'Presence B', email: `pres_b_${tag}@example.com`, password: 'Password123!' } }),
        api('/auth/register', { method: 'POST', body: { name: 'Outsider C', email: `pres_c_${tag}@example.com`, password: 'Password123!' } })
    ])
    tokenA = regA.data.token
    const tokenB = regB.data.token
    const tokenC = regC.data.token

    const wsRes = await api('/workspaces', { method: 'POST', token: tokenA, body: { name: `Presence WS ${tag}`, primaryMode: 'software_dev' } })
    const inviteCode = wsRes.data.workspace.inviteCode
    await api('/workspaces/join', { method: 'POST', token: tokenB, body: { inviteCode } })

    const note1 = await api('/notes', { method: 'POST', token: tokenA, body: { title: 'Note 1', content: 'Hello', workspaceId: wsRes.data.workspace._id } })
    const note2 = await api('/notes', { method: 'POST', token: tokenA, body: { title: 'Note 2', content: 'World', workspaceId: wsRes.data.workspace._id } })
    const room1 = note1.data.note.roomId
    const room2 = note2.data.note.roomId
    createdRoomIds.push(room1, room2)

    console.log('2. Testing same user with 1, 2, and 3 sockets counts as 1...')
    const sA1 = await connectSocket(tokenA); sockets.push(sA1)
    let p = waitForRoomCount(sA1, 1)
    sA1.emit('join-room', room1)
    await p

    const sA2 = await connectSocket(tokenA); sockets.push(sA2)
    p = waitForRoomCount(sA2, 1)
    sA2.emit('join-room', room1)
    await p

    const sA3 = await connectSocket(tokenA); sockets.push(sA3)
    p = waitForRoomCount(sA3, 1)
    sA3.emit('join-room', room1)
    await p

    console.log('3. Testing second user joins -> count becomes 2...')
    const sB1 = await connectSocket(tokenB); sockets.push(sB1)
    p = waitForRoomCount(sA1, 2)
    sB1.emit('join-room', room1)
    await p

    console.log('4. Testing closing 1 of 3 tabs for User A keeps count at 2...')
    let countAfterClose = null
    sB1.once('room-users', (c) => { countAfterClose = c })
    sA3.disconnect()
    await new Promise((r) => setTimeout(r, 250))
    assert.equal(countAfterClose, 2)

    console.log('5. Testing unauthorized user C cannot join or affect presence...')
    const sC = await connectSocket(tokenC); sockets.push(sC)
    await new Promise((resolve, reject) => {
        const timer = setTimeout(() => reject(new Error('Expected room-error for outsider C')), 4000)
        sC.once('room-error', () => { clearTimeout(timer); resolve() })
        sC.emit('join-room', room1)
    })

    console.log('6. Testing closing remaining tabs for User A drops count to 1...')
    sA2.disconnect()
    await new Promise((r) => setTimeout(r, 150))
    p = waitForRoomCount(sB1, 1)
    sA1.disconnect()
    await p

    console.log('7. Testing reconnection restores count to 2...')
    const sA4 = await connectSocket(tokenA); sockets.push(sA4)
    p = waitForRoomCount(sB1, 2)
    sA4.emit('join-room', room1)
    await p

    console.log('8. Testing room switching cleans up room1 (count -> 1) and enters room2 (count -> 1)...')
    const pLeft = waitForRoomCount(sB1, 1)
    const pJoined = waitForRoomCount(sA4, 1)
    sA4.emit('leave-room', room1)
    sA4.emit('join-room', room2)
    await Promise.all([pLeft, pJoined])

    console.log('✓ ALL UNIQUE-USER SOCKET.IO PRESENCE E2E TESTS PASSED!')
} finally {
    for (const s of sockets) {
        try { s.disconnect() } catch { /* ignore */ }
    }
    if (tokenA) {
        for (const r of createdRoomIds) {
            await api(`/notes/${r}`, { method: 'DELETE', token: tokenA }).catch(() => {})
        }
    }
}
