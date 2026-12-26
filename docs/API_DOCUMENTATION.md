# SyncSpace API Documentation

All new organizational intelligence endpoints return standardized JSON envelopes:
- **Success**: `{ "success": true, "data": <payload>, "message": "<summary>" }`
- **Error**: `{ "success": false, "message": "<error>", "code": "<ERROR_CODE>" }`

All endpoints below require `Authorization: Bearer <jwt_token>` and enforce workspace membership (`loadAuthorizedWorkspace`).

## 1. AI Team Memory Graph (`/api/graph`)
| Method | Endpoint | Purpose |
| :--- | :--- | :--- |
| `GET` | `/api/graph/:workspaceId` | Retrieve workspace knowledge graph (`entityType`, `memberId`, `status`, `search`, `startDate`, `endDate` filters) |
| `POST` | `/api/graph/:workspaceId/sync` | Rebuild/sync `KnowledgeNode` and `KnowledgeEdge` records from Notes, Decisions, Tasks, Blockers, Meetings, Members |
| `GET` | `/api/graph/:workspaceId/nodes/:nodeKey` | Inspect a single graph node, its provenance, connected edges, and neighbor nodes |

## 2. Personalized Briefings (`/api/briefings`)
| Method | Endpoint | Purpose |
| :--- | :--- | :--- |
| `GET` | `/api/briefings/:workspaceId` | Get personalized "What Changed Since You Were Away?" briefing (`filter`: `all`, `my_tasks`, `decisions`, `blockers`, `discussions`) |
| `POST` | `/api/briefings/:workspaceId/read` | Mark specific `activityIds` as read or `{ "markAll": true }` to advance `lastVisitedAt` |

## 3. Decision Impact Simulator (`/api/simulations`)
| Method | Endpoint | Purpose |
| :--- | :--- | :--- |
| `GET` | `/api/simulations/:workspaceId` | List saved What-If decision impact simulations |
| `POST` | `/api/simulations/:workspaceId` | Run a What-If simulation (`scenarioPrompt`, optional `baselineDecisionId`, `save`) separating facts, inferences, assumptions, unknowns (rate-limited: 40 req/15 min) |
| `POST` | `/api/simulations/:workspaceId/:simulationId/convert` | Convert a saved simulation into a human-reviewed `proposed` Decision & optional `pending_review` tasks |

## 4. Meeting-to-Execution Intelligence (`/api/meetings`)
| Method | Endpoint | Purpose |
| :--- | :--- | :--- |
| `GET` | `/api/meetings/:workspaceId` | List processed meetings & review status |
| `POST` | `/api/meetings/:workspaceId` | Upload `.txt`, `.md`, `.pdf` (magic-byte validated, 10 MB max, 100k chars max), audio with companion transcript, or pasted `transcript` (rate-limited: 40 req/15 min). *Note: raw audio transcription without a companion transcript is not supported.* |
| `POST` | `/api/meetings/:workspaceId/:meetingId/review` | Human Approve/Edit/Reject extracted action items, decisions, and insights; creates linked records & updates Memory Graph |

## 5. AI Project Health Radar (`/api/project-health`)
| Method | Endpoint | Purpose |
| :--- | :--- | :--- |
| `GET` | `/api/project-health/:workspaceId` | Compute transparent weighted health score (0–100), breakdown, workload, 7-day trend, recommendations (`?snapshot=true` saves history) |
| `POST` | `/api/project-health/:workspaceId/snapshot` | Save a `ProjectHealthSnapshot` and broadcast `project-health:updated` via Socket.io |

## 6. Core Existing Endpoints (Preserved)
- `/api/auth`: `POST /register`, `POST /login`, `GET /me`, `GET /google`, `GET /google/callback`
- `/api/notes`: `GET /`, `POST /`, `POST /join`, `GET /:roomId`, `PUT /:roomId`, `DELETE /:roomId`
- `/api/workspaces`: `GET /domains`, `GET /`, `POST /`, `POST /join`, `GET /:workspaceId`, `PUT /:workspaceId`, `GET /:workspaceId/dashboard`
- `/api/intelligence`: Tasks, Decisions, Blockers/Risks/Conflicts, RAG Knowledge Search, Workspace AI Assistant
- `/api/ai`: Note-level Summarize, Rewrite, Smart Titles, Ask AI
- `/health`: Server, MongoDB, AI operating mode, uptime
