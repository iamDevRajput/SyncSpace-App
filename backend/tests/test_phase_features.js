const assert = require('assert')
const { AppError, sendSuccess, sendError } = require('../utils/apiResponse')
const workspaceCache = require('../utils/workspaceCache')

console.log('Running unit tests for Phase 1–6 foundation & helpers...')

// 1. apiResponse tests
{
    const err = new AppError('Not authorized', 403, 'FORBIDDEN', { resource: 'graph' })
    assert.strictEqual(err.status, 403)
    assert.strictEqual(err.code, 'FORBIDDEN')
    assert.deepStrictEqual(err.details, { resource: 'graph' })

    let capturedStatus = null
    let capturedBody = null
    const mockRes = {
        status(code) {
            capturedStatus = code
            return this
        },
        json(body) {
            capturedBody = body
            return body
        }
    }

    sendSuccess(mockRes, { count: 5 }, 'Loaded', 201)
    assert.strictEqual(capturedStatus, 201)
    assert.deepStrictEqual(capturedBody, { success: true, data: { count: 5 }, message: 'Loaded' })

    sendError(mockRes, 'Bad input', 400, 'BAD_INPUT')
    assert.strictEqual(capturedStatus, 400)
    assert.deepStrictEqual(capturedBody, { success: false, message: 'Bad input', code: 'BAD_INPUT' })
}

// 2. workspaceCache tests
{
    workspaceCache.clear()
    workspaceCache.set('ws1', 'graph', { nodes: [1, 2] }, 5000)
    workspaceCache.set('ws1', 'briefings', { items: ['a'] }, 5000)
    workspaceCache.set('ws2', 'graph', { nodes: [3] }, 5000)

    assert.deepStrictEqual(workspaceCache.get('ws1', 'graph'), { nodes: [1, 2] })
    assert.deepStrictEqual(workspaceCache.get('ws2', 'graph'), { nodes: [3] })

    workspaceCache.invalidateWorkspace('ws1', ['graph'])
    assert.strictEqual(workspaceCache.get('ws1', 'graph'), null)
    assert.deepStrictEqual(workspaceCache.get('ws1', 'briefings'), { items: ['a'] })
    assert.deepStrictEqual(workspaceCache.get('ws2', 'graph'), { nodes: [3] })

    workspaceCache.invalidateWorkspace('ws1')
    assert.strictEqual(workspaceCache.get('ws1', 'briefings'), null)
    workspaceCache.clear()
}

console.log('✓ All unit tests in test_phase_features.js passed!')
