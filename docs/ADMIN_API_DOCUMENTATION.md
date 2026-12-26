# SyncSpace Global Super Admin API Documentation

All endpoints are mounted at `/api/admin` and require `requireAuth` + `requireSuperAdmin`.

| Method | Endpoint | Purpose |
| :--- | :--- | :--- |
| `GET` | `/api/admin/overview` | Platform KPIs & trends (`?range=today\|7d\|30d\|90d\|custom`) |
| `GET` | `/api/admin/users` | Paginated searchable users (`?search=&filter=all\|active\|suspended\|super_admin\|recent&page=&limit=`) |
| `GET` | `/api/admin/users/:userId` | User profile, memberships, AI usage, activity, audit events |
| `PATCH` | `/api/admin/users/:userId` | Safely update basic account name |
| `PATCH` | `/api/admin/users/:userId/status` | Suspend or reactivate user (`{ accountStatus: "active" \| "suspended" }`) |
| `POST` | `/api/admin/users/:userId/revoke-sessions` | Increment `tokenVersion` to invalidate all active JWTs |
| `GET` | `/api/admin/workspaces` | Paginated workspaces with owner, members, counts, AI usage |
| `GET` | `/api/admin/workspaces/:workspaceId` | Workspace metadata, members, activity, health summary |
| `PATCH` | `/api/admin/workspaces/:workspaceId/archive` | Archive workspace |
| `PATCH` | `/api/admin/workspaces/:workspaceId/restore` | Restore archived workspace |
| `GET` | `/api/admin/analytics/ai` | Aggregated `AIUsage` by operation, model, user, workspace |
| `GET` | `/api/admin/activity` | Platform-wide `WorkspaceActivity` feed |
| `GET` | `/api/admin/jobs` | `AIJob` queue/status monitor |
| `POST` | `/api/admin/jobs/:jobId/retry` | Re-queue a failed job |
| `GET` | `/api/admin/audit-logs` | Immutable `AdminAuditLog` entries |
| `GET` | `/api/admin/settings` | Read singleton `PlatformSetting` |
| `PATCH` | `/api/admin/settings` | Update global feature flags, usage limits, maintenance mode |
| `GET` | `/api/admin/system/health` | Runtime, MongoDB, Gemini, vector search, OAuth configured/not-configured status |
