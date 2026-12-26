const assert = require('assert')
const http = require('http')
const express = require('express')
const { rateLimit } = require('express-rate-limit')

const runTrustProxyTests = async () => {
    console.log('Running Express trust proxy & rate-limit security tests...')

    const originalConsoleError = console.error
    const loggedErrors = []
    console.error = (...args) => {
        loggedErrors.push(args.map(String).join(' '))
    }

    const app = express()
    // Same configuration as backend/index.js: trust exactly 1 reverse proxy hop
    app.set('trust proxy', 1)

    const limiter = rateLimit({
        windowMs: 60 * 1000,
        max: 2,
        standardHeaders: true,
        legacyHeaders: false,
        message: { message: 'Rate limit exceeded' }
    })

    app.get('/ping', limiter, (req, res) => {
        res.json({ ip: req.ip, ips: req.ips })
    })

    const server = http.createServer(app)
    await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve))
    const { port } = server.address()
    const baseUrl = `http://127.0.0.1:${port}`

    try {
        // 1. Real client IP behind 1 proxy hop
        const r1 = await fetch(`${baseUrl}/ping`, {
            headers: { 'X-Forwarded-For': '203.0.113.50' }
        })
        assert.strictEqual(r1.status, 200)
        const d1 = await r1.json()
        assert.strictEqual(d1.ip, '203.0.113.50')

        // 2. Spoofed leftmost X-Forwarded-For must NOT bypass rate limit for 203.0.113.50
        const r2 = await fetch(`${baseUrl}/ping`, {
            headers: { 'X-Forwarded-For': '198.51.100.99, 203.0.113.50' }
        })
        assert.strictEqual(r2.status, 200)
        const d2 = await r2.json()
        assert.strictEqual(d2.ip, '203.0.113.50', 'Must resolve rightmost trusted client IP, ignoring spoofed prefix')

        // 3. Third request from same real client IP (even with another spoofed prefix) must hit 429
        const r3 = await fetch(`${baseUrl}/ping`, {
            headers: { 'X-Forwarded-For': '192.0.2.77, 203.0.113.50' }
        })
        assert.strictEqual(r3.status, 429, 'Expected 429 when same client exceeds max=2 despite spoofed header')

        // 4. Different real client IP gets its own independent rate-limit bucket
        const r4 = await fetch(`${baseUrl}/ping`, {
            headers: { 'X-Forwarded-For': '203.0.113.88' }
        })
        assert.strictEqual(r4.status, 200)
        const d4 = await r4.json()
        assert.strictEqual(d4.ip, '203.0.113.88')

        // 5. Verify express-rate-limit emitted zero validation warnings
        const erlWarnings = loggedErrors.filter((msg) => msg.includes('ERR_ERL_'))
        assert.strictEqual(erlWarnings.length, 0, `Unexpected express-rate-limit warnings: ${erlWarnings.join('; ')}`)

        console.log('✓ All Express trust proxy & spoofed X-Forwarded-For tests passed!')
    } finally {
        console.error = originalConsoleError
        await new Promise((resolve) => server.close(resolve))
    }
}

runTrustProxyTests().catch((err) => {
    console.error(err)
    process.exit(1)
})
