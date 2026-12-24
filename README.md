<div align="center">

# SyncSpace

**An AI-powered team intelligence platform that turns everyday discussions into structured knowledge, decisions, accountable actions, and measurable progress.**

Built with React, Vite, Tailwind CSS, Node.js, Express, Socket.io, MongoDB, and Google Gemini AI.

**Made by [Dev Rajput](https://github.com/iamDevRajput)** · **[Live Demo](https://syncspace-app-three.vercel.app)**

[![Live Demo](https://img.shields.io/badge/Live_Demo-Vercel-000000?style=flat-square&logo=vercel&logoColor=white)](https://syncspace-app-three.vercel.app)
[![React](https://img.shields.io/badge/React-19-61DAFB?style=flat-square&logo=react&logoColor=black)](https://react.dev/)
[![Vite](https://img.shields.io/badge/Vite-8-646CFF?style=flat-square&logo=vite&logoColor=white)](https://vitejs.dev/)
[![Tailwind CSS](https://img.shields.io/badge/Tailwind_CSS-4-06B6D4?style=flat-square&logo=tailwindcss&logoColor=white)](https://tailwindcss.com/)
[![Node.js](https://img.shields.io/badge/Node.js-Express_5-339933?style=flat-square&logo=nodedotjs&logoColor=white)](https://expressjs.com/)
[![Socket.io](https://img.shields.io/badge/Socket.io-4-010101?style=flat-square&logo=socketdotio&logoColor=white)](https://socket.io/)
[![MongoDB](https://img.shields.io/badge/MongoDB-Mongoose_9-47A248?style=flat-square&logo=mongodb&logoColor=white)](https://www.mongodb.com/)
[![Gemini AI](https://img.shields.io/badge/AI-Google_Gemini-8E75B2?style=flat-square&logo=googlegemini&logoColor=white)](https://ai.google.dev/)
[![License: MIT](https://img.shields.io/badge/License-MIT-amber?style=flat-square)](./backend/LICENSE)

</div>

---

## Overview

**SyncSpace** upgrades real-time collaborative notes into a multi-domain **Team Intelligence Platform**. Teams create domain-configured workspaces, collaborate live over JWT-authenticated WebSockets, and convert discussions into human-verified **Tasks**, **Decisions**, **Blockers & Conflicts**, and **Searchable Institutional Knowledge** with source citations.

![SyncSpace Workspace](docs/screenshot.png)

---

## Multi-Domain Workspace System

Every user can create or join multiple isolated workspaces and configure:
- **Primary Domain Profile** (plus optional additional domains):
  - **Software Development Teams** (`software_dev`) — architecture decisions, APIs, bugs, blockers & releases
  - **College Project Teams** (`college_project`) — member responsibilities, milestones, submissions & viva prep
  - **Small Business Teams** (`small_business`) — operational decisions, customer follow-ups, commitments & risks
  - **Research Teams** (`research`) — hypotheses, methodology decisions, findings, limitations & citations
- **Configurable Intelligence Modules**: Enable or disable Tasks, Decisions, Blockers & Conflicts, and Knowledge RAG independently per workspace.
- **Extraction Policy & Custom Terminology**: Choose `strict`, `balanced`, or `exploratory` extraction policies and workspace-specific vocabulary.

Existing personal/collaborator notes (`workspace: null`) remain completely backward compatible.

---

## Four Core Intelligence Modules

1. **Task & Accountability Intelligence (`ActionItem`)**
   - Extracts actionable tasks, explicit assignee mentions (never guessed), deadlines, dependencies, priority, confidence scores, and exact supporting quotes.
   - AI-extracted tasks start as `pending_review` and **require human confirmation** (`Approve` / `Reject`).
   - Full tracking for status (`pending`, `in_progress`, `completed`, `blocked`), overdue items, unassigned items, and audit history.
2. **Decision Intelligence (`Decision`)**
   - Captures decision titles, reasoning, alternatives considered, rejected alternatives, people involved, and verbatim evidence.
   - Supports `proposed`, `confirmed`, `rejected`, `superseded`, and `under_review` statuses with searchable Decision History and source note links.
3. **Blocker, Risk & Conflict Intelligence (`WorkspaceInsight`)**
   - Detects blockers, risks, and dependencies from discussions.
   - Compares newly extracted decisions against historical workspace decisions to flag potential contradictions (e.g., MongoDB vs. PostgreSQL) for human review.
4. **Knowledge Intelligence & RAG Assistant (`KnowledgeChunk`, `AIConversation`)**
   - Chunks and indexes workspace notes with SHA-256 content-hash deduplication to skip redundant re-embedding.
   - Permission-aware retrieval supporting optional **MongoDB Atlas Vector Search** (`ATLAS_VECTOR_INDEX`), hybrid Gemini embedding cosine similarity (`gemini-embedding-2`, `768` dims), and lexical token-overlap fallback.
   - Evidence-backed Workspace AI Assistant returning clickable `[S1]`, `[S2]` source citations linking straight to `/editor/:roomId`.

---

## Database Models & Key Indexes

| Model | Purpose | Key Indexes |
| :--- | :--- | :--- |
| `User` | Email/password & OAuth accounts | `email` (unique) |
| `Workspace` | Multi-domain config, modules, members, invite code | `inviteCode` (unique), `owner`, `{ 'members.user': 1, archived: 1 }` |
| `Note` | Collaborative notes (optional `workspace` ref) | `roomId` (unique), `{ workspace: 1, updatedAt: -1 }`, `{ owner: 1, updatedAt: -1 }` |
| `ActionItem` | Tasks with evidence, history & approval status | `{ workspace: 1, approvalStatus: 1, status: 1 }`, `{ workspace: 1, dueDate: 1 }`, `fingerprint` |
| `Decision` | Structured decision log & supersession links | `{ workspace: 1, status: 1, decisionDate: -1 }`, `fingerprint` |
| `WorkspaceInsight` | Blockers, risks, dependencies & conflicts | `{ workspace: 1, type: 1, status: 1 }`, `fingerprint` |
| `KnowledgeChunk` | Chunked note text, tokens & optional embeddings | `{ workspace: 1, sourceNote: 1, chunkIndex: 1 }` (unique), `{ workspace: 1, tokens: 1 }` |
| `AIConversation` | Per-user workspace RAG chat history | `workspace`, `user` |
| `AIJob` | Idempotent extraction/indexing job records | `{ workspace: 1, createdAt: -1 }`, `contentHash` |

---

## Key API Endpoints

### Auth & Notes (Existing Contracts Preserved)
- `POST /api/auth/register`, `POST /api/auth/login`, `GET /api/auth/me`, `GET /api/auth/google`, `GET /api/auth/google/callback`
- `POST /api/notes`, `GET /api/notes` (supports `?workspaceId=personal|<id>`), `GET /api/notes/:roomId`, `PUT /api/notes/:roomId`, `DELETE /api/notes/:roomId`, `POST /api/notes/join`

### Workspaces
- `GET /api/workspaces/domains` — List all 4 domain profiles
- `GET /api/workspaces`, `POST /api/workspaces`, `POST /api/workspaces/join`
- `GET /api/workspaces/:workspaceId`, `PUT /api/workspaces/:workspaceId`
- `GET /api/workspaces/:workspaceId/dashboard` — Real DB-backed dashboard metrics
- `GET /api/workspaces/:workspaceId/notes`

### Intelligence Modules
- `GET /api/intelligence/:workspaceId/tasks`, `POST .../tasks`, `PATCH .../tasks/:taskId`
- `GET /api/intelligence/:workspaceId/decisions`, `POST .../decisions`, `PATCH .../decisions/:decisionId`
- `GET /api/intelligence/:workspaceId/insights`, `PATCH .../insights/:insightId`

### AI & Knowledge (Authenticated & Rate-Limited)
- Note-scoped: `GET /api/ai/status`, `POST /api/ai/summarize`, `POST /api/ai/assist`, `POST /api/ai/titles`, `POST /api/ai/chat`
- Workspace-scoped: `POST /api/ai/workspace/:workspaceId/extract`, `GET /api/ai/workspace/:workspaceId/search?q=...`, `POST /api/ai/workspace/:workspaceId/ask`, `GET /api/ai/workspace/:workspaceId/conversation`, `GET /api/ai/workspace/:workspaceId/jobs`

---

## Environment Variables

Copy `backend/.env.example` → `backend/.env`:
```env
MONGO_URI=mongodb://127.0.0.1:27017/syncspace
JWT_SECRET=your_jwt_secret_key
CLIENT_URL=http://localhost:5173
GOOGLE_CLIENT_ID=
GOOGLE_CLIENT_SECRET=
GOOGLE_CALLBACK_URL=http://localhost:3000/api/auth/google/callback
GEMINI_API_KEY=
GEMINI_MODEL=gemini-3.5-flash-lite
GEMINI_EMBEDDING_MODEL=gemini-embedding-2
GEMINI_EMBEDDING_DIMENSIONS=768
ATLAS_VECTOR_INDEX=
```

Copy `frontend/.env.example` → `frontend/.env`:
```env
VITE_API_URL=http://localhost:3000/api
VITE_SOCKET_URL=http://localhost:3000
```

---

## Local Setup & Testing

```bash
# Backend
cd backend && npm install && npm run dev

# Frontend
cd frontend && npm install && npm run dev

# Automated Tests & Evaluation
cd backend
node tests/test_ai_client.js
node tests/run_eval.js
node tests/verify_platform.mjs

# Frontend Lint & Build
cd frontend && npm run lint && npm run build
```

## Documentation

- [Architecture Guide](./docs/ARCHITECTURE.md)
- [AI Evaluation Report](./docs/AI_EVALUATION.md)
- [Security Overview](./docs/SECURITY.md)
- [Deployment & Atlas Vector Search Guide](./docs/DEPLOYMENT.md)

---

## Known Limitations
- **Live LLM / Vector Search**: When `GEMINI_API_KEY` and `ATLAS_VECTOR_INDEX` are omitted, SyncSpace uses deterministic local extraction and lexical/token-overlap retrieval fallbacks. Live Gemini extraction accuracy and Atlas Vector Search performance require configuring those credentials.
- **In-Sample Fallback Metrics**: The 88-case evaluation report (`backend/tests/eval_report.json`) reflects deterministic fallback heuristics tuned after baseline error analysis, not live Gemini LLM accuracy on unseen production notes. All extracted items require human confirmation (`pending_review`).
- **Sync Conflict Model**: Real-time editor sync uses full-payload last-write-wins over Socket.io rather than CRDTs (Yjs).

---

## Migration & Deployment
- Existing MongoDB `notes` documents automatically continue working (`workspace: null`). To enable team intelligence features, create a workspace and create notes inside it (or update existing notes' `workspace` field via API).
- Existing **Render** (`render.yaml`) and **Vercel** (`frontend/vercel.json`) configurations remain intact. Add `GEMINI_API_KEY` (and optional `ATLAS_VECTOR_INDEX`) in Render Environment to enable live Gemini synthesis and embeddings.

---

## Author & License

Made by **[Dev Rajput](https://github.com/iamDevRajput)** · Licensed under the [MIT License](./backend/LICENSE).
