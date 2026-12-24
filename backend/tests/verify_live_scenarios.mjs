import assert from 'node:assert/strict'

const BASE = 'http://localhost:3000'
const ts = Date.now()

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

async function main() {
    const health = await req('/health')
    assert.equal(health.status, 200)
    assert.equal(health.data.aiMode, 'gemini', 'Expected live Gemini mode to be active')
    console.log('✓ Health:', health.data)

    const userA = { name: 'Live Tester', email: `live.ai.${ts}@example.com`, password: 'Password123!' }
    const regA = await req('/api/auth/register', { method: 'POST', body: userA })
    assert.equal(regA.status, 201)
    const token = regA.data.token

    const scenarios = [
        {
            name: 'Scenario 1: Software Dev Auth Bug',
            domain: 'software_dev',
            title: 'Auth Bug Triage',
            content: 'Users with expired Google OAuth tokens get stuck in a redirect loop on /oauth-success. @Kiran will patch the Axios 401 interceptor and add token cleanup by 2027-01-08. Blocked: staging QA cannot verify until the callback URL is updated.'
        },
        {
            name: 'Scenario 2: College Final-Year Project',
            domain: 'college_project',
            title: 'Capstone Planning',
            content: 'Priya will complete the literature review chapter by 2027-01-10. Rohan is responsible for the React UI demo slides before Friday. Agreed to use Tailwind CSS instead of Bootstrap for faster styling.'
        },
        {
            name: 'Scenario 3: Small Business Delayed Delivery',
            domain: 'small_business',
            title: 'Acme Delivery Review',
            content: 'Follow up with Acme customer regarding their delayed shipment from Tuesday. Last quarter a minor rain delay did not affect SLA. Operational blocker: warehouse dispatch cannot proceed until the supplier invoice is approved.'
        },
        {
            name: 'Scenario 4: Research Competing Methodologies',
            domain: 'research',
            title: 'Methodology Sync',
            content: 'Proposed comparing dense Gemini embeddings against BM25 lexical baseline. Confirmed finding: chunk overlap of 120 characters improved citation recall in our pilot run. Unresolved question: does 768 vs 3072 dimensions change top-1 precision?'
        }
    ]

    const createdWsIds = []
    for (const sc of scenarios) {
        const wsRes = await req('/api/workspaces', {
            method: 'POST',
            token,
            body: { name: `${sc.domain} ${ts}`, primaryDomain: sc.domain }
        })
        assert.equal(wsRes.status, 201)
        const ws = wsRes.data.workspace
        createdWsIds.push(ws._id)

        const noteRes = await req('/api/notes', {
            method: 'POST',
            token,
            body: { workspaceId: ws._id, title: sc.title, content: sc.content }
        })
        assert.equal(noteRes.status, 201)

        const extRes = await req(`/api/ai/workspace/${ws._id}/extract`, {
            method: 'POST',
            token,
            body: { roomId: noteRes.data.note.roomId, force: true }
        })
        assert.equal(extRes.status, 200)
        assert.equal(extRes.data.mode, 'gemini', `Expected live gemini extraction for ${sc.name}`)
        console.log(`✓ ${sc.name}:`, JSON.stringify(extRes.data.totals), 'mode=', extRes.data.mode)
    }

    // Scenario 5: Multi-document RAG with citations inside a dedicated workspace
    const ragWsRes = await req('/api/workspaces', {
        method: 'POST',
        token,
        body: { name: `RAG MultiDoc ${ts}`, primaryDomain: 'software_dev' }
    })
    const ragWs = ragWsRes.data.workspace
    createdWsIds.push(ragWs._id)

    const doc1 = await req('/api/notes', {
        method: 'POST',
        token,
        body: {
            workspaceId: ragWs._id,
            title: 'Database Architecture',
            content: 'Decided to use MongoDB Atlas with gemini-embedding-2 (768 dimensions) for workspace KnowledgeChunk storage.'
        }
    })
    const doc2 = await req('/api/notes', {
        method: 'POST',
        token,
        body: {
            workspaceId: ragWs._id,
            title: 'Auth & Security Decisions',
            content: 'Decided to authenticate Socket.io connections with JWT handshakes and enforce per-workspace rate limits.'
        }
    })
    await req(`/api/ai/workspace/${ragWs._id}/extract`, { method: 'POST', token, body: { force: true } })

    const askRes = await req(`/api/ai/workspace/${ragWs._id}/ask`, {
        method: 'POST',
        token,
        body: { question: 'How do we store knowledge embeddings and how are Socket.io connections authenticated?' }
    })
    assert.equal(askRes.status, 200)
    assert.equal(askRes.data.mode, 'gemini')
    assert.ok(askRes.data.citations.length >= 2, 'Expected citations from multiple documents')
    console.log('✓ Scenario 5 (Multi-Doc RAG): mode=', askRes.data.mode, 'citations=', askRes.data.citations.map((c) => c.roomId))

    const usageRes = await req(`/api/ai/workspace/${ragWs._id}/usage`, { token })
    assert.equal(usageRes.status, 200)
    assert.ok(usageRes.data.summary.totalCalls >= 1)
    console.log('✓ AI Usage Tracking:', usageRes.data.summary)

    console.log(`LIVE_SCENARIO_CLEANUP_TS=${ts}`)
    console.log(`DOC_ROOMS=${doc1.data.note.roomId},${doc2.data.note.roomId}`)
}

main().catch((err) => {
    console.error(err)
    process.exit(1)
})
