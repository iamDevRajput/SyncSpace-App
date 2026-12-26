# SyncSpace High-Level Design (HLD)

## 1. System Overview

SyncSpace is an **AI-Powered Organizational Intelligence Platform** that converts everyday team collaboration (notes, meetings, discussions) into a connected, auditable memory of **decisions, accountable tasks, blockers/conflicts, impact simulations, personalized briefings, and deterministic project health**.

## 2. Architecture Style

SyncSpace uses a **Modular Monolith** architecture inside `backend/` with strict module boundaries:
- **Authentication & Workspace Module**: JWT auth, Google OAuth 2.0, multi-domain workspace isolation.
- **Collaboration & Notes Module**: Real-time Socket.io rooms, auto-save, Markdown persistence.
- **AI Intelligence & Retrieval Module**: Gemini REST client, `gemini-embedding-2` vectors, hybrid RAG, conflict detection.
- **Team Memory Graph Module**: Provenance-backed `KnowledgeNode` & `KnowledgeEdge` synchronization and graph traversal.
- **Briefing & Activity Module**: Incremental `WorkspaceActivity` feed + per-user `UserWorkspaceActivity` watermarks.
- **Decision Simulator Module**: Graph + RAG what-if impact analysis with human-gated conversion to proposals.
- **Meeting Intelligence Module**: Secure TXT/MD/PDF/audio ingestion, async job pipeline, human review queue.
- **Project Health Radar Module**: Transparent deterministic scoring + historical `ProjectHealthSnapshot` trends + AI recommendations.

*When microservices would be justified:* Only if heavy media transcription/PDF OCR workloads or high-volume vector indexing saturate the Express event loop — at which point the Background Job Worker can be extracted into a dedicated worker process sharing MongoDB + Redis.

## 3. System Architecture Diagram

```mermaid
flowchart TB
    User["User Browser (React 19 + Vite + React Flow)"]
    User -- "HTTPS REST + JWT" --> API["Express 5 Modular Monolith"]
    User -- "JWT WebSocket" --> IO["Socket.io Real-Time Hub"]

    subgraph BackendModules["Backend Modules"]
        Auth["Auth & Workspace Guards"]
        Notes["Notes & Collaboration"]
        Graph["Memory Graph Service"]
        Brief["Briefing & Activity Service"]
        Sim["Decision Simulator Service"]
        Meet["Meeting Pipeline & Jobs"]
        Health["Project Health Radar"]
        AI["AI Core (Gemini + RAG + Usage)"]
    end

    API --> Auth
    IO --> Auth
    Auth --> Notes & Graph & Brief & Sim & Meet & Health & AI
    AI <-- "Generation & Embeddings" --> Gemini["Google Gemini API (or Fallback)"]
    Notes & Graph & Brief & Sim & Meet & Health & AI <--> DB[("MongoDB Atlas / Mongoose")]
    Health & Brief -. "Optional TTL Cache" .-> Cache["Workspace Cache (In-Memory / Optional Redis)"]
```

## 4. Core Feature Data Flows

```mermaid
flowchart LR
    Activity["Team Activity / Notes / Meetings"] --> Extract["Knowledge Extraction + Validation"]
    Extract --> Store["MongoDB Evidence Store"]
    Store --> Graph["AI Team Memory Graph (Nodes + Provenance Edges)"]
    Graph --> Sim["Decision Impact Simulator"]
    Store --> Brief["Personalized Briefings (Since Last Visit)"]
    Store --> Health["Project Health Radar (Deterministic Score + Snapshots)"]
    Graph & Store --> Human["Human Verification & Auditable Actions"]
```

## 5. Infrastructure Architecture

- **Frontend**: Vercel (`frontend/`, SPA routing via `vercel.json`).
- **Backend + Socket.io**: Render (`backend/`, `render.yaml`, persistent Node WebSocket server).
- **Database & Vector Search**: MongoDB Atlas (`knowledgechunks.embedding`, `768` dims, cosine).
- **AI Provider**: Google Gemini API (`gemini-3.5-flash-lite`, `gemini-embedding-2`) with deterministic fallback.
- **Background Jobs & Caching**: In-process async job runner backed by `AIJob` persistence in MongoDB + workspace-scoped cache abstraction (Redis-compatible via `REDIS_URL` if provisioned).

## 6. Scalability & Reliability

- **Stateless REST API**: All auth is JWT-based; horizontal scaling requires Redis adapter for Socket.io (`@socket.io/redis-adapter`) and Redis for rate limiting/cache.
- **Database Indexing**: Compound indexes on `{ workspace, status }`, `{ workspace, createdAt }`, unique graph edge constraints, and TTL indexes on read notifications/ephemeral activity if configured.
- **Retries, Timeouts & Idempotency**: Gemini client retries `429`/`5xx` with exponential backoff (`25s` timeout), fails fast on `401`/`403`, uses SHA-256 content hashes to skip duplicate work, and gracefully degrades to deterministic fallbacks when Gemini is unreachable.
