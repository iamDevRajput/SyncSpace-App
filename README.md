<div align="center">

# SyncSpace

### Turn Team Conversations into Decisions, Actions, and Intelligence.

An AI-powered team intelligence and real-time collaborative workspace that transforms unstructured discussions into human-verified tasks, searchable decisions, conflict alerts, and cited institutional knowledge.

[![Live Demo](https://img.shields.io/badge/Live_Demo-Vercel-000000?style=flat-square&logo=vercel&logoColor=white)](https://syncspace-app-three.vercel.app)
[![Backend Status](https://img.shields.io/badge/API-Render-46E3B7?style=flat-square&logo=render&logoColor=black)](https://syncspace-app-s36b.onrender.com/health)
[![React](https://img.shields.io/badge/React-19.2-61DAFB?style=flat-square&logo=react&logoColor=black)](https://react.dev/)
[![Node.js](https://img.shields.io/badge/Express-5.2-339933?style=flat-square&logo=nodedotjs&logoColor=white)](https://expressjs.com/)
[![MongoDB](https://img.shields.io/badge/MongoDB-Mongoose_9-47A248?style=flat-square&logo=mongodb&logoColor=white)](https://www.mongodb.com/)
[![Google Gemini](https://img.shields.io/badge/AI-Gemini_3.5_%26_Embedding_2-8E75B2?style=flat-square&logo=googlegemini&logoColor=white)](https://ai.google.dev/)
[![License: MIT](https://img.shields.io/badge/License-MIT-c2570d?style=flat-square)](./backend/LICENSE)

[Live Application](https://syncspace-app-three.vercel.app) · [Repository](https://github.com/iamDevRajput/SyncSpace-App) · [Architecture](./docs/ARCHITECTURE.md) · [Security](./docs/SECURITY.md)

<br />

<img src="docs/assets/dashboard.png" alt="SyncSpace Workspace Dashboard showing multi-domain workspace switcher, live intelligence metrics, search, and note cards" width="100%" />

</div>

---

## Table of Contents

- [Product Overview](#product-overview)
- [Application Screenshots](#application-screenshots)
- [Key Features](#key-features)
- [Technology Stack](#technology-stack)
- [System Architecture](#system-architecture)
- [How SyncSpace Works](#how-syncspace-works)
- [Project Structure](#project-structure)
- [Installation and Local Setup](#installation-and-local-setup)
- [API Documentation](#api-documentation)
- [Security and Engineering](#security-and-engineering)
- [Testing](#testing)
- [Deployment](#deployment)
- [Roadmap](#roadmap)
- [Contributing and License](#contributing-and-license)

---

## Product Overview

Teams collaborate in notes and meetings every day, yet critical outputs routinely slip through the cracks:

- **Action items** lose owners and deadlines once the meeting ends.
- **Decisions** lose their reasoning and rejected alternatives weeks later.
- **Contradictions** between new proposals and past architectural choices go unnoticed.
- **Institutional knowledge** fragments across disconnected documents.

**SyncSpace** bridges real-time collaborative note-taking with structured **Team Intelligence**. Instead of adding a generic chatbot on top of plain text, SyncSpace organizes teams into domain-configured workspaces (**Software Development**, **College Projects**, **Small Businesses**, and **Research Teams**), extracts evidence-backed records with mandatory human confirmation, checks new proposals against historical decisions, and indexes workspace knowledge for permission-aware Retrieval-Augmented Generation (RAG) with clickable source citations.

---

## Application Screenshots

<table>
  <tr>
    <td width="50%" valign="top">
      <h4>1. Multi-Domain Workspace &amp; Dashboard</h4>
      <p>Switch between Personal notes and isolated team workspaces, inspect live database-backed metrics, filter by ownership, and export notes as Markdown.</p>
      <img src="docs/assets/dashboard.png" alt="SyncSpace workspace dashboard with domain metrics, search bar, and note cards" width="100%" />
    </td>
    <td width="50%" valign="top">
      <h4>2. Domain Profile &amp; Module Configuration</h4>
      <p>Configure primary and secondary domain profiles, toggle the four intelligence modules, set AI extraction strictness, or join via invite code.</p>
      <img src="docs/assets/workspace.png" alt="Create or join workspace modal showing domain profiles and intelligence module toggles" width="100%" />
    </td>
  </tr>
  <tr>
    <td width="50%" valign="top">
      <h4>3. Collaborative Markdown Editor</h4>
      <p>Distraction-free editor with Write/Preview toggle, GitHub-Flavored Markdown rendering (task lists, code blocks, tables), and 2-second debounced auto-save.</p>
      <img src="docs/assets/editor.png" alt="SyncSpace Markdown preview editor rendering headings, task checklists, and inline code" width="100%" />
    </td>
    <td width="50%" valign="top">
      <h4>4. Note-Scoped SyncSpace AI Assistant</h4>
      <p>Ask questions grounded in the active note, generate structured summaries with action items, rewrite text across 5 tones, or suggest titles without overwriting.</p>
      <img src="docs/assets/ai-assistant.png" alt="SyncSpace AI sidebar answering questions about the active note using Gemini" width="100%" />
    </td>
  </tr>
  <tr>
    <td width="50%" valign="top">
      <h4>5. Real-Time Multi-User Collaboration</h4>
      <p>JWT-authenticated Socket.io rooms synchronize edits instantaneously, track live online collaborator counts, and display active typing indicators.</p>
      <img src="docs/assets/collaboration.png" alt="Live collaboration showing two online users and Maya Lin typing indicator in the editor" width="100%" />
    </td>
    <td width="50%" valign="top">
      <h4>6. Team Intelligence Hub</h4>
      <p>Domain-adapted overview displaying real-time workspace metrics, recent decisions, analysis jobs, and one-click workspace extraction.</p>
      <img src="docs/assets/intelligence-hub.png" alt="Team Intelligence Hub overview showing pending tasks, decisions awaiting review, blockers, conflicts, and indexed chunks" width="100%" />
    </td>
  </tr>
  <tr>
    <td width="50%" valign="top">
      <h4>7. Task &amp; Decision Intelligence</h4>
      <p>Human-in-the-loop review queue displaying verbatim supporting quotes, explicit assignee mentions, deadlines, and Approve/Reject controls.</p>
      <img src="docs/assets/tasks-decisions.png" alt="Task intelligence view with human confirmation controls, supporting quotes, and source note links" width="100%" />
    </td>
    <td width="50%" valign="top">
      <h4>8. Knowledge Search &amp; Cited RAG Assistant</h4>
      <p>Permission-aware semantic search and workspace Q&amp;A returning grounded answers with clickable <code>[S1]</code>, <code>[S2]</code> citations linking to original notes.</p>
      <img src="docs/assets/knowledge-search.png" alt="Workspace knowledge search and AI assistant displaying hybrid embedding results and source citations" width="100%" />
    </td>
  </tr>
  <tr>
    <td colspan="2" align="center">
      <h4>9. Authentication</h4>
      <p>Dual Email/Password JWT authentication and Google OAuth 2.0 modal with graceful fallback when OAuth credentials are not configured.</p>
      <img src="docs/assets/authentication.png" alt="SyncSpace sign in and create account modal" width="60%" />
    </td>
  </tr>
</table>

---

## Key Features

### Implemented
- **Multi-Domain Workspaces**: Create and manage multiple isolated workspaces across `software_dev`, `college_project`, `small_business`, and `research` profiles, with configurable module toggles (`tasks`, `decisions`, `conflicts`, `knowledge`), custom terminology, and invite codes.
- **Task & Accountability Intelligence**: Extracts actionable tasks, explicit assignee mentions (never guessed), explicit deadlines, dependencies, and verbatim supporting quotes; enforces human confirmation (`pending_review` → `approved`/`rejected`) and maintains status history.
- **Decision Intelligence**: Extracts proposed and confirmed decisions with reasoning, considered/rejected alternatives, and supporting evidence; provides a searchable Decision History (`proposed`, `confirmed`, `under_review`, `superseded`, `rejected`).
- **Blocker & Conflict Intelligence**: Flags operational/technical/academic blockers, risks, dependencies, and potential contradictions against historical workspace decisions for human review (`open`, `acknowledged`, `resolved`, `dismissed`).
- **Knowledge Intelligence & RAG**: Chunks notes with SHA-256 content-hash deduplication, embeds with `gemini-embedding-2` (`768` dimensions), supports optional MongoDB Atlas `$vectorSearch` plus in-process cosine and lexical fallbacks, and generates cited workspace answers (`[S1]`, `[S2]`).
- **AI Team Memory Graph**: Interactive React Flow (`@xyflow/react`) knowledge graph (`KnowledgeNode`, `KnowledgeEdge`) linking notes, decisions, tasks, blockers, meetings, and members with provenance, confidence, and orphan/outdated detection (`/api/graph`).
- **Personalized Briefings ("What Changed Since You Were Away?")**: Incremental, deduplicated workspace activity feed (`WorkspaceActivity`, `UserWorkspaceActivity`) with priority scoring, category filters, and mark-read state (`/api/briefings`).
- **Decision Impact Simulator**: What-If analysis engine (`/api/simulations`) combining historical decisions, tasks, blockers, Memory Graph edges, and RAG citations, explicitly separating verified facts, inferences, assumptions, and unknowns with human-gated conversion to proposed decisions.
- **Meeting-to-Execution Intelligence**: Ingests pasted transcripts or `.txt`, `.md`, `.pdf`, and audio+transcript uploads (`/api/meetings`) to extract participants, decisions, tasks, explicit owners/deadlines, blockers, and unresolved questions with Approve/Reject review queues.
- **AI Project Health Radar**: Transparent 100-point weighted health score (`Task Execution 35`, `Blocker Control 30`, `Decision Clarity 20`, `Ownership Coverage 15`), 7-day activity trends, member workload distribution, and historical snapshots (`/api/project-health`).
- **Real-Time Collaborative Editor**: JWT-authenticated Socket.io rooms, unique-user (`roomId → userId → Set<socketId>`) online presence counts across multiple tabs, debounced `user-typing` indicators, ~2s debounced auto-save with stale-request protection, and GFM Markdown preview.
- **Note-Level AI Assistant**: `Ask AI`, `Summarize` (with Insert at Top/Bottom), `Rewrite` (5 modes), and non-destructive `Suggest title`.
- **Dashboard & Export**: Workspace switcher, instant search, `All / My Notes / Shared with Me` filters, invitation links (`/?join=ROOMID`), and `.md` download.
- **Graceful AI Fallback**: Automatically switches to deterministic local extraction and lexical retrieval when `GEMINI_API_KEY` is unavailable.

### Environment-Dependent / Optional
- **Live Gemini Synthesis & Embeddings**: Active whenever `GEMINI_API_KEY` is configured on the backend; falls back to local deterministic mode otherwise.
- **MongoDB Atlas Vector Search (`$vectorSearch`)**: Code path implemented and model/dimension-filtered (`workspace`, `embeddingModel`, `embeddingDimensions`); requires creating the vector index on Atlas and setting `ATLAS_VECTOR_INDEX`.
- **Google OAuth 2.0**: Gracefully disabled when `GOOGLE_CLIENT_ID` and `GOOGLE_CLIENT_SECRET` are omitted.

---

## Technology Stack

| Category | Technologies & Verified Versions |
| :--- | :--- |
| **Frontend** | React `19.2.4`, Vite `8.0.4`, Tailwind CSS `4.2.2`, React Router `7.14.0`, Axios `1.15.0`, `react-markdown` `10.1.0`, `remark-gfm` `4.0.1`, `react-icons` `5.6.0` |
| **Backend** | Node.js, Express `5.2.1`, `dotenv` `17.4.1`, `cors` `2.8.6` |
| **Database** | MongoDB, Mongoose `9.4.1` |
| **Real-Time** | Socket.io `4.8.3` & Socket.io Client `4.8.3` |
| **Artificial Intelligence** | Google Gemini API (`gemini-3.5-flash-lite` generation, `gemini-embedding-2` @ `768` dims), MongoDB Atlas Vector Search (optional), deterministic local fallbacks |
| **Auth & Security** | `jsonwebtoken` `9.0.3`, `bcryptjs` `3.0.3`, Passport `0.7.0`, `passport-google-oauth20` `2.0.0`, `express-rate-limit` `8.7.6` |
| **Deployment** | Vercel (frontend SPA via `frontend/vercel.json`), Render (backend Web Service via `render.yaml`), MongoDB Atlas |
| **Tooling & Testing** | ESLint `9.39.4`, `node:assert`, Node E2E & evaluation scripts (`backend/tests/`) |

---

## System Architecture

```mermaid
flowchart LR
    User["User Browser (React + Vite)"] <-- "REST + JWT (Axios)" --> API["Express 5 API"]
    User <-- "JWT WebSocket" --> Socket["Socket.io Server"]
    API --> Auth["Auth & Workspace Access Control"]
    Socket --> Auth
    Auth <--> DB[("MongoDB / Mongoose")]
    API --> AI["Modular AI Services (backend/ai/)"]
    AI <-- "Extraction, Q&A & Embeddings" --> Gemini["Google Gemini API (or Fallback)"]
    AI <-- "Permission-Scoped Retrieval" --> Chunks[("KnowledgeChunk Collection / Atlas Vector Search")]
```

---

## How SyncSpace Works

1. **Create or Join a Workspace**: A user creates a workspace with a primary domain profile (e.g., Software Development) and toggles intelligence modules, or joins a teammate's workspace via its unique `inviteCode`.
2. **Collaborate in Real Time**: Team members create notes inside the workspace and co-edit live over JWT-authenticated Socket.io rooms with typing indicators and debounced auto-save.
3. **Extract Structured Intelligence**: On demand (via **Analyze Notes** or **Extract Intelligence**), the backend checks SHA-256 content hashes to avoid duplicate processing, extracts tasks, decisions, blockers, and conflicts, and stores them with verbatim supporting quotes.
4. **Human-in-the-Loop Confirmation**: AI-extracted tasks and decisions enter as `pending_review`; team members approve, reject, assign, or resolve conflicts without silent overwrites.
5. **Search & Ask with Citations**: Notes are chunked and indexed in `KnowledgeChunk`. Team members run semantic/hybrid searches or ask the Workspace AI Assistant questions and jump straight to referenced notes via `[S1]`, `[S2]` citations.

---

## Project Structure

```text
SyncSpace/
├── backend/
│   ├── ai/
│   │   ├── prompts/              # Domain-aware & prompt-injection-guarded prompt templates
│   │   ├── services/             # extraction, embedding, retrieval, conflict detection, RAG & usage logging
│   │   ├── validators/           # Runtime validation, confidence clamping & SHA-256 fingerprints
│   │   ├── aiController.js       # Note-level & workspace-level AI HTTP handlers
│   │   ├── aiRoutes.js           # /api/ai/* routes with rate limiting
│   │   ├── aiService.js          # Gemini REST client with retries, timeouts & local fallbacks
│   │   └── promptTemplates.js    # Note assistant prompt builders
│   ├── config/                   # MongoDB connection & Passport Google OAuth strategy
│   ├── controllers/              # Auth, Notes, Workspaces & Intelligence CRUD controllers
│   ├── middleware/               # requireAuth & optionalAuth JWT guards
│   ├── models/                   # User, Workspace, Note, ActionItem, Decision, WorkspaceInsight, KnowledgeChunk, AIConversation, AIJob, AIUsage
│   ├── routes/                   # authRoutes, noteRoutes, workspaceRoutes, intelligenceRoutes
│   ├── scripts/                  # reindex_knowledge.js safe embedding migration script
│   ├── socket/                   # JWT-authenticated Socket.io room & collaboration handler
│   ├── tests/                    # Unit, E2E platform & ML evaluation scripts/datasets
│   ├── utils/                    # domainConfig, workspaceAccess & noteAccess helpers
│   ├── .env.example
│   ├── index.js                  # Express + Socket.io entrypoint, /health & graceful shutdown
│   └── package.json
├── frontend/
│   ├── public/                   # SVG favicon & visual assets
│   ├── src/
│   │   ├── api/                  # Axios client (JWT + 401 cleanup), AI & Intelligence API wrappers
│   │   ├── components/           # Navbar, Footer, ActionBar, NoteCard, LoginModal, WorkspaceModal, AiSidebar, MarkdownPreview, OnlineUsers
│   │   ├── pages/                # Dashboard, Editor, IntelligenceHub, OAuthSuccess
│   │   ├── socket/               # JWT-authenticated Socket.io client
│   │   ├── App.jsx
│   │   └── index.css
│   ├── .env.example
│   ├── vercel.json
│   └── package.json
├── docs/
│   ├── assets/                   # Real application screenshots
│   ├── AI_EVALUATION.md
│   ├── ARCHITECTURE.md
│   ├── DEPLOYMENT.md
│   └── SECURITY.md
├── render.yaml
└── README.md
```

---

## Installation and Local Setup

### Prerequisites
- **Node.js** `18+` (tested on Node `20.20.1`)
- **npm**
- **MongoDB** running locally (`mongodb://127.0.0.1:27017`) or a **MongoDB Atlas** URI

### 1. Clone the Repository
```bash
git clone https://github.com/iamDevRajput/SyncSpace-App.git
cd SyncSpace-App
```

### 2. Configure Backend Environment
```bash
cd backend
npm install
cp .env.example .env
```

Edit `backend/.env`:
```env
MONGO_URI=mongodb://127.0.0.1:27017/syncspace
JWT_SECRET=replace_with_a_strong_random_secret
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

### 3. Configure Frontend Environment
```bash
cd ../frontend
npm install
cp .env.example .env
```

Edit `frontend/.env`:
```env
VITE_API_URL=http://localhost:3000/api
VITE_SOCKET_URL=http://localhost:3000
```

### 4. Start Development Servers
```bash
# Terminal 1 — Backend (http://localhost:3000)
cd backend && npm run dev

# Terminal 2 — Frontend (http://localhost:5173)
cd frontend && npm run dev
```

---

## API Documentation

### Authentication & User (`/api/auth`)
| Method | Endpoint | Auth | Purpose |
| :--- | :--- | :--- | :--- |
| `POST` | `/api/auth/register` | Public | Register account and issue 7-day JWT |
| `POST` | `/api/auth/login` | Public | Authenticate with email and password |
| `GET` | `/api/auth/me` | JWT | Fetch authenticated user profile |
| `GET` | `/api/auth/google` | Public | Initiate Google OAuth 2.0 flow |
| `GET` | `/api/auth/google/callback` | Public | Handle OAuth callback and redirect with JWT |

### Notes (`/api/notes`)
| Method | Endpoint | Auth | Purpose |
| :--- | :--- | :--- | :--- |
| `POST` | `/api/notes` | Optional JWT | Create personal or workspace note with 6-char `roomId` |
| `GET` | `/api/notes` | JWT | List authorized notes (`?workspaceId=personal\|<id>`) |
| `GET` | `/api/notes/:roomId` | JWT | Fetch note (enforces owner, collaborator, or workspace access) |
| `PUT` | `/api/notes/:roomId` | JWT | Update title, content, or workspace link |
| `DELETE` | `/api/notes/:roomId` | JWT | Delete note (owner only) |
| `POST` | `/api/notes/join` | JWT | Join note room by `roomId` |

### Workspaces (`/api/workspaces`)
| Method | Endpoint | Auth | Purpose |
| :--- | :--- | :--- | :--- |
| `GET` | `/api/workspaces/domains` | JWT | List all 4 domain profiles and terminology |
| `GET` | `/api/workspaces` | JWT | List workspaces where user is owner or member |
| `POST` | `/api/workspaces` | JWT | Create domain-configured workspace |
| `POST` | `/api/workspaces/join` | JWT | Join workspace via `inviteCode` |
| `GET` | `/api/workspaces/:workspaceId` | JWT | Fetch workspace details and member role |
| `PUT` | `/api/workspaces/:workspaceId` | JWT | Update domain, modules, or AI settings (owner/admin) |
| `GET` | `/api/workspaces/:workspaceId/dashboard` | JWT | Real MongoDB-aggregated workspace metrics |
| `GET` | `/api/workspaces/:workspaceId/notes` | JWT | List active notes in workspace |

### Intelligence Modules (`/api/intelligence`)
| Method | Endpoint | Auth | Purpose |
| :--- | :--- | :--- | :--- |
| `GET` | `/api/intelligence/:workspaceId/tasks` | JWT | List tasks with status, approval & unassigned filters |
| `POST` | `/api/intelligence/:workspaceId/tasks` | JWT | Create manual task (validates workspace assignee) |
| `PATCH` | `/api/intelligence/:workspaceId/tasks/:taskId` | JWT | Approve/reject AI suggestion, update status or assignee |
| `GET` | `/api/intelligence/:workspaceId/decisions` | JWT | Searchable decision history |
| `POST` | `/api/intelligence/:workspaceId/decisions` | JWT | Log manual decision |
| `PATCH` | `/api/intelligence/:workspaceId/decisions/:decisionId` | JWT | Update status, reasoning, or `supersededBy` link |
| `GET` | `/api/intelligence/:workspaceId/insights` | JWT | List blockers, risks, dependencies & conflicts |
| `PATCH` | `/api/intelligence/:workspaceId/insights/:insightId` | JWT | Confirm, resolve, or dismiss insight |

### AI & Knowledge RAG (`/api/ai`)
| Method | Endpoint | Auth | Purpose |
| :--- | :--- | :--- | :--- |
| `GET` | `/api/ai/status` | JWT | Check active AI mode (`gemini` vs `fallback`) |
| `POST` | `/api/ai/summarize` | JWT | Summarize note, takeaways & action items |
| `POST` | `/api/ai/assist` | JWT | Rewrite note (`polish`, `grammar`, `professional`, `meeting-notes`, `bullets`) |
| `POST` | `/api/ai/titles` | JWT | Suggest 3–5 non-destructive titles |
| `POST` | `/api/ai/chat` | JWT | Note-scoped Q&A conversation |
| `POST` | `/api/ai/workspace/:workspaceId/extract` | JWT | Run idempotent extraction & knowledge indexing |
| `GET` | `/api/ai/workspace/:workspaceId/search` | JWT | Permission-scoped hybrid/lexical knowledge search |
| `POST` | `/api/ai/workspace/:workspaceId/ask` | JWT | Workspace RAG Q&A with persisted history & citations |
| `GET` | `/api/ai/workspace/:workspaceId/conversation` | JWT | Load workspace assistant conversation history |
| `GET` | `/api/ai/workspace/:workspaceId/jobs` | JWT | Inspect recent extraction jobs |
| `GET` | `/api/ai/workspace/:workspaceId/usage` | JWT | Per-workspace AI token, latency & error telemetry |

### Socket.io Events
- Handshake requires a valid JWT (`socket.handshake.auth.token`); unauthenticated connections are rejected.
- `join-room` validates note/workspace membership in MongoDB before subscribing (`room-error` emitted on denial).
- `note-change`, `user-typing`, `leave-room`, and `room-users` operate strictly within authorized rooms.

---

## Security and Engineering

- **Authentication & Passwords**: `bcryptjs` password hashing (10 salt rounds) and stateless 7-day JWT bearer auth; Axios clears stale tokens on `401` responses.
- **Workspace & Cross-Record Isolation**: All workspace, intelligence, and RAG endpoints run `loadAuthorizedWorkspace`; task assignees and decision `supersededBy` references are validated to belong to the same workspace.
- **Socket.io Security**: JWT verification at handshake (`io.use`) and MongoDB membership validation on `join-room`; typing indicators use server-verified `socket.user.name`.
- **Prompt-Injection Defenses & Payload Limits**: Untrusted note content is delimited inside `<NOTE_CONTENT>` / `<WORKSPACE_EVIDENCE>` blocks, JSON payloads are capped at `100kb`, AI content at `25,000` chars, and questions at `1,000` chars.
- **Rate Limiting & Headers**: `express-rate-limit` protects `/api/auth` (`100` req / 15 min) and `/api/ai` (`30` req / min); responses set `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, and `Referrer-Policy: strict-origin-when-cross-origin`.
- **Safe AI Telemetry**: `AIUsage` logs operation type, model IDs, token counts, and latency without recording API keys or raw prompt text.

---

## Testing

```bash
# Frontend lint and production build
cd frontend && npm run lint && npm run build

# Backend AI client, presence & foundation unit tests
cd backend && node tests/test_ai_client.js && node tests/test_phase_features.js && node tests/test_presence.js && node tests/test_trust_proxy.js

# Fallback extraction regression benchmark (88 cases)
cd backend && node tests/run_eval.js

# Unseen held-out evaluation (Fallback vs Live Gemini)
cd backend && node tests/run_heldout_eval.js

# Full local platform & organizational intelligence E2E suites (requires local MongoDB & backend running)
cd backend && node tests/verify_new_features.mjs && node tests/verify_platform.mjs
```

Architecture and design documentation: [HLD](./docs/HLD.md) · [LLD](./docs/LLD.md) · [API Documentation](./docs/API_DOCUMENTATION.md) · [Database Design](./docs/DATABASE_DESIGN.md) · [System Design Decisions](./docs/SYSTEM_DESIGN_DECISIONS.md) · [AI Evaluation](./docs/AI_EVALUATION.md).

---

## Deployment

- **Frontend (Vercel)**: https://syncspace-app-three.vercel.app (configured via [frontend/vercel.json](./frontend/vercel.json) with `VITE_API_URL` and `VITE_SOCKET_URL`).
- **Backend (Render)**: https://syncspace-app-s36b.onrender.com (configured via [render.yaml](./render.yaml) with `rootDir: backend`, `npm start`, and `/health` check).
- **Important Deployment Notes**:
  - Render currently operates in verified **fallback** AI mode (`"aiMode": "fallback"` on `/health`) until `GEMINI_API_KEY`, `GEMINI_MODEL=gemini-3.5-flash-lite`, `GEMINI_EMBEDDING_MODEL=gemini-embedding-2`, and `GEMINI_EMBEDDING_DIMENSIONS=768` are added in Render Environment.
  - MongoDB Atlas Vector Search activates once the `knowledgechunks` vector index (`768` dims, cosine, filters on `workspace`, `embeddingModel`, `embeddingDimensions`) is `READY` and `ATLAS_VECTOR_INDEX` is set. See [docs/DEPLOYMENT.md](./docs/DEPLOYMENT.md) for full setup and re-indexing instructions.

---

## Roadmap

### Completed
- Multi-domain workspaces (`software_dev`, `college_project`, `small_business`, `research`) and module configuration
- Task, Decision, Blocker/Conflict, and Knowledge RAG intelligence modules with human approval workflows
- Gemini `gemini-3.5-flash-lite` and `gemini-embedding-2` (`768` dims) integration with graceful deterministic fallback
- JWT-authenticated Socket.io collaboration, typing indicators, auto-save, and GFM Markdown preview
- Security hardening, rate limiting, `AIUsage` telemetry, and `0`-vulnerability dependency audit

### Optional / Configuration Pending
- Live `GEMINI_API_KEY` configuration in Render Environment
- MongoDB Atlas `$vectorSearch` index creation (`ATLAS_VECTOR_INDEX`)

### Future Improvements
- Character-level CRDT (Yjs) conflict resolution for simultaneous edits on the same line
- PDF export and automated GitHub Actions CI test pipeline
- Redis-backed rate limiter store for multi-instance horizontal scaling

---

## Contributing and License

Contributions, bug reports, and feature requests are welcome:

1. Fork the repository and create a feature branch (`git checkout -b feat/your-feature`).
2. Keep changes focused, run `cd frontend && npm run lint && npm run build` and `cd backend && node tests/test_ai_client.js`.
3. Open a Pull Request describing the problem solved and verification steps.
4. For bugs or feature ideas, open a GitHub Issue with reproduction steps or use-case details.

Licensed under the [MIT License](./backend/LICENSE).

---

<div align="center">

**Built with dedication by [Dev Rajput](https://github.com/iamDevRajput)**

[GitHub Profile](https://github.com/iamDevRajput) · [SyncSpace Repository](https://github.com/iamDevRajput/SyncSpace-App)

</div>
