# SyncSpace Security Overview

## Implemented Controls

### Authentication & Sessions
- Password hashing via `bcryptjs` (salt rounds: `10`).
- Stateless 7-day JWT authentication (`requireAuth` middleware) across REST endpoints.
- Unused `express-session` / `MemoryStore` and hardcoded secret were removed.
- Google OAuth 2.0 via Passport (`session: false`), gracefully disabled when OAuth credentials are unset.
- Axios response interceptor clears expired/invalid JWTs on `401` responses.

### Authorization & Workspace Isolation
- **Notes**: `GET`, `PUT`, and room joins verify `hasNoteOrWorkspaceAccess(note, req.user.id)`. Deletion is restricted to `note.owner`.
- **Workspaces**: Every workspace endpoint runs `loadAuthorizedWorkspace(workspaceId, req.user.id)` and rejects non-members with `403`. Settings updates require `owner` or `admin` role.
- **Task Assignee & Decision Supersession Integrity**:
  - `createTask` / `updateTask` validate that `assignedTo` (when provided) belongs to the same workspace.
  - `updateDecision` validates that `supersededBy` references a decision within the same workspace.
- **Socket.io**:
  - Handshake JWT verification (`io.use`) rejects unauthenticated sockets.
  - `join-room` checks MongoDB note/workspace membership before joining.
  - `note-change` and `user-typing` only broadcast for rooms in `socket.data.authorizedRooms`.
  - `user-typing` uses the server-verified `socket.user.name` (prevents spoofing).
- **AI & RAG Isolation**:
  - All `/api/ai/*` endpoints require JWT authentication.
  - Note-scoped AI verifies `hasNoteOrWorkspaceAccess` before calling Gemini.
  - Workspace RAG (`searchWorkspaceKnowledge` and `askWorkspaceAssistant`) filters every MongoDB query and `$vectorSearch` pipeline strictly by `workspace: workspaceId`.

### Prompt-Injection & Abuse Protection
- Extraction and RAG prompts wrap untrusted document content inside `<NOTE_CONTENT>` / `<WORKSPACE_EVIDENCE>` blocks with explicit rules to ignore embedded instructions.
- Structured JSON responses pass through `backend/ai/validators/aiValidators.js` (enum whitelisting, length caps, confidence clamping `[0, 1]`, safe date parsing).
- API keys (`GEMINI_API_KEY`, `JWT_SECRET`, `MONGO_URI`) live exclusively in backend environment variables and are never sent to the frontend.
- Rate limiting via `express-rate-limit` on `/api/auth` (`100` req / 15m) and `/api/ai` (`30` req / min).
- JSON payload limit set to `100kb`; AI note content capped at `25,000` chars and questions at `1,000` chars.
- Lightweight HTTP security headers set on all Express responses (`X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, `Referrer-Policy: strict-origin-when-cross-origin`).

## Remaining Production Hardening Recommendations
- Rotate MongoDB Atlas credentials if previously shared outside secret stores.
- Use a shared Redis store for `express-rate-limit` if scaling beyond a single Render instance.
- Enable Atlas Network Access restrictions once static egress IPs are available.
