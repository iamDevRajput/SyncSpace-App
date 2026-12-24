# SyncSpace Architecture

## System Overview

SyncSpace is a multi-domain **AI-Powered Team Intelligence Platform** built on the existing MERN + Socket.io stack:

```mermaid
flowchart LR
    Client["React 19 + Vite + Tailwind CSS 4"] <-- "REST + JWT (Axios)" --> API["Express 5 API (:3000 / :10000)"]
    Client <-- "JWT WebSocket" --> IO["Socket.io Server"]
    API <--> DB[("MongoDB / Mongoose 9")]
    IO -. "Room Membership Check" .-> DB
    API <-- "Scoped Extraction & RAG" --> Gemini["Google Gemini API (or Fallback)"]
    API <-- "Optional Atlas Vector Search" --> Vector["knowledgechunks.embedding"]
    API <-- "OAuth 2.0" --> Google["Google Identity"]
```

## Multi-Domain Workspace System

Workspaces isolate teams across four configurable domain profiles (`backend/utils/domainConfig.js`):
- `software_dev` — Architecture decisions, APIs, bugs, blockers & releases
- `college_project` — Member responsibilities, milestones, submissions & viva prep
- `small_business` — Operations, customer follow-ups, commitments & risks
- `research` — Hypotheses, methodology decisions, findings & limitations

Each workspace configures `primaryDomain`, optional `additionalDomains`, `enabledModules` (`tasks`, `decisions`, `conflicts`, `knowledge`), `aiConfig.extractionStrictness` (`strict` | `balanced` | `exploratory`), and `aiConfig.customTerminology`.

Existing personal/collaborator notes (`workspace: null`) remain fully supported.

## Backend Layering (`backend/`)

- `models/` — `User`, `Workspace`, `Note`, `ActionItem`, `Decision`, `WorkspaceInsight`, `KnowledgeChunk`, `AIConversation`, `AIJob`
- `utils/` — `noteAccess.js`, `workspaceAccess.js`, `domainConfig.js`
- `controllers/` & `routes/` — Auth, Notes, Workspaces, Intelligence (Tasks, Decisions, Insights)
- `socket/socketHandler.js` — JWT-authenticated Socket.io rooms with MongoDB membership verification, server-verified `user-typing`, and `disconnecting` presence updates
- `ai/` — Modular AI service layer:
  - `aiService.js` — Google Gemini REST client with timeout, controlled retries on `429`/`5xx`, JSON fence stripping, and deterministic fallbacks
  - `prompts/` — `domainPrompts.js`, `extractionPrompts.js` (with prompt-injection guards)
  - `validators/aiValidators.js` — Runtime validation, confidence clamping, explicit date parsing, SHA-256 fingerprinting
  - `services/` — `embeddingService.js` (with bounded 200-entry SHA-256 cache), `retrievalService.js` (chunking + Atlas Vector Search optional path + hybrid/lexical fallback), `extractionService.js` (idempotent `AIJob`-tracked extraction), `conflictDetectionService.js`, `workspaceAssistantService.js`

## RAG & Indexing Pipeline

1. Note text is chunked (`900` chars max, `120` char overlap, capped at `40` chunks/note).
2. SHA-256 `contentHash` (`title + content`) prevents redundant re-indexing and re-embedding when content has not changed.
3. When `GEMINI_API_KEY` is configured, `gemini-embedding-2` (default `768` dimensions, configurable via `GEMINI_EMBEDDING_DIMENSIONS`; API native default is `3072`) generates vector embeddings cached in memory and stored on `KnowledgeChunk.embedding` alongside `embeddingModel` and `embeddingDimensions`.
4. Vector search never mixes embeddings from different models or dimensions. Run `node backend/scripts/reindex_knowledge.js` when changing embedding models.
4. Queries run strictly scoped to `workspace`:
   - Uses `$vectorSearch` when `ATLAS_VECTOR_INDEX` is configured and query embeddings exist.
   - Falls back to hybrid in-process cosine similarity (`0.7 * semantic + 0.3 * lexical`) when stored embeddings exist.
   - Falls back to deterministic lexical/token overlap similarity when offline.
5. Every assistant answer attaches verifiable `[S1]`, `[S2]` source citations linking directly to `/editor/:roomId`.

## Real-Time Collaboration Flow

- Clients authenticate Socket.io connections via `socket.handshake.auth.token` (JWT).
- `join-room` checks `hasNoteOrWorkspaceAccess(note, socket.user.id)` against MongoDB before joining and tracking authorized rooms in `socket.data.authorizedRooms`.
- `Editor.jsx` uses debounced ~2s auto-save with monotonic `saveSeqRef` stale-request protection and manual Save override.
