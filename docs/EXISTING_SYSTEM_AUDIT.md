# SyncSpace Existing System Audit

**Audited Commit:** `c7d7400` (`main`)  
**Repository:** `https://github.com/iamDevRajput/SyncSpace-App`

---

## 1. Existing Architecture

SyncSpace is a **modular monolith** built on the MERN + Socket.io stack:
- **Frontend (`frontend/`)**: React 19 + Vite 8 + Tailwind CSS 4 + React Router 7 + Axios + Socket.io Client 4 + `react-markdown` / `remark-gfm`.
- **Backend (`backend/`)**: Node.js + Express 5 + Socket.io 4 + Mongoose 9 + Passport.js + `express-rate-limit`.
- **Database**: MongoDB (`User`, `Workspace`, `Note`, `ActionItem`, `Decision`, `WorkspaceInsight`, `KnowledgeChunk`, `AIConversation`, `AIJob`, `AIUsage`).
- **AI Layer (`backend/ai/`)**: Google Gemini REST API (`gemini-3.5-flash-lite` generation, `gemini-embedding-2` @ `768` dimensions) with deterministic local fallbacks when `GEMINI_API_KEY` is absent.

## 2. Existing Features

- **Authentication**: Email/Password (`bcryptjs` + 7-day JWT), `GET /api/auth/me`, optional Google OAuth 2.0 (`session: false`).
- **Workspaces**: Multi-domain workspaces (`software_dev`, `college_project`, `small_business`, `research`), additional domains, configurable module toggles, `inviteCode` joining, owner/admin/member roles.
- **Notes & Real-Time Collaboration**: Room-code notes (`6`-char uppercase `roomId`), JWT-authenticated Socket.io rooms (`join-room`, `leave-room`, `note-change`, `user-typing`, `room-users`, `room-error`), debounced ~2s auto-save with stale-request protection, GFM Markdown preview, `.md` export, invite links.
- **Intelligence Modules (v1)**:
  - Note-level AI Sidebar (`Ask AI`, `Summarize`, `Rewrite` across 5 modes, `Suggest title`).
  - Workspace-level idempotent extraction (`ActionItem`, `Decision`, `WorkspaceInsight`) with `pending_review` human confirmation.
  - Heuristic & Gemini conflict detection against historical workspace decisions.
  - Permission-aware RAG (`KnowledgeChunk` + optional Atlas `$vectorSearch` + hybrid cosine + lexical fallback) with `[S1]`/`[S2]` citations.

## 3. Existing API Endpoints

- `/api/auth`: `POST /register`, `POST /login`, `GET /me`, `GET /google`, `GET /google/callback`
- `/api/notes`: `POST /`, `GET /`, `GET /:roomId`, `PUT /:roomId`, `DELETE /:roomId`, `POST /join`
- `/api/workspaces`: `GET /domains`, `GET /`, `POST /`, `POST /join`, `GET /:workspaceId`, `PUT /:workspaceId`, `GET /:workspaceId/dashboard`, `GET /:workspaceId/notes`
- `/api/intelligence`: `GET/POST /:workspaceId/tasks`, `PATCH /:workspaceId/tasks/:taskId`, `GET/POST /:workspaceId/decisions`, `PATCH /:workspaceId/decisions/:decisionId`, `GET /:workspaceId/insights`, `PATCH /:workspaceId/insights/:insightId`
- `/api/ai`: `GET /status`, `POST /summarize`, `POST /assist`, `POST /titles`, `POST /chat`, `POST /workspace/:workspaceId/extract`, `GET /workspace/:workspaceId/search`, `POST /workspace/:workspaceId/ask`, `GET /workspace/:workspaceId/conversation`, `GET /workspace/:workspaceId/jobs`, `GET /workspace/:workspaceId/usage`
- Health: `GET /`, `GET /health`

## 4. Existing Security Mechanisms

- `requireAuth` & `optionalAuth` JWT guards (`middleware/authMiddleware.js`).
- `hasNoteOrWorkspaceAccess` & `loadAuthorizedWorkspace` workspace isolation checks.
- Socket.io handshake JWT verification (`io.use`) and MongoDB membership validation on `join-room`.
- Assignee & `supersededBy` cross-workspace reference validation in `intelligenceController.js`.
- Rate limiting on `/api/auth` (`100` / 15m) and `/api/ai` (`30` / min), `100kb` JSON limit, prompt-injection delimiters, security headers (`nosniff`, `DENY`, `strict-origin-when-cross-origin`).

## 5. Identified Technical Debt & Missing Capabilities

1. **No Graph Relationship Model**: Relationships across notes, decisions, tasks, blockers, members, and chunks exist only as flat foreign keys — no unified traversable Memory Graph or provenance-tracked edges.
2. **No Incremental Activity / Briefing Tracking**: Returning users cannot see deduplicated changes since their last visit.
3. **No What-If Decision Impact Simulation**: Teams cannot simulate consequences of changing an architectural/operational decision before committing.
4. **No Dedicated Meeting Pipeline**: No structured file/transcript ingestion (TXT, MD, PDF, audio) with participant/topic/unresolved-question extraction and human review queue.
5. **No Deterministic Project Health Radar & Trend Snapshots**: Dashboard shows raw counts only — no transparent weighted health score, historical snapshots, workload breakdown, or delivery risk radar.
6. **Frontend Navigation & Code Splitting**: `IntelligenceHub.jsx` is tab-based and `dist` bundle is `581 kB` (>500 kB Vite warning); adding dedicated modular views with lazy route/tab loading will keep bundle size clean.

## 6. Proposed Modifications (Non-Breaking)

- Preserve all existing `/api/*` contracts, models, and Socket.io note events.
- Reuse `loadAuthorizedWorkspace`, `aiService.callGemini`, `retrievalService`, `extractionService`, `conflictDetectionService`, `aiValidators`, and `AIUsage` telemetry.
- Introduce standardized `{ success, data, message }` / `{ success: false, message, code }` wrappers on all new Phase 2–6 endpoints (`/api/graph`, `/api/briefings`, `/api/simulations`, `/api/meetings`, `/api/project-health`).
- Add `reactflow` (or `@xyflow/react`), `multer`, and `pdf-parse` only where needed, with strict MIME/size validation.
