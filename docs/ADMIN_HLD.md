# SyncSpace Global Super Admin — High-Level Design (HLD)

## Separation of Concerns
Global platform administration (`platformRole: 'super_admin'`) is strictly isolated from workspace-level permissions (`owner`, `admin`, `member`). A Workspace Owner cannot access `/api/admin/*` or `/admin`.

```mermaid
flowchart LR
    SA["Super Admin Browser (/admin)"] -->|JWT + tokenVersion| API["Express /api/admin"]
    API --> MW["requireAuth (DB lookup) + requireSuperAdmin"]
    MW --> SVC["adminService + platformSettingsService"]
    SVC --> DB[("MongoDB: User, Workspace, AIUsage, AIJob, AdminAuditLog, PlatformSetting")]
```

## Key Subsystems
- **Global Roles & Revocation**: `User.platformRole`, `User.accountStatus`, `User.tokenVersion` enforced on every REST and Socket.io request.
- **Bootstrap CLI**: `npm run admin:bootstrap` reads `BOOTSTRAP_SUPER_ADMIN_EMAIL` (no auto-promotion on startup, no hardcoded credentials).
- **Platform Settings**: Singleton `PlatformSetting` enforced by `requireFeatureFlag` middleware and maintenance mode gate.
- **Immutable Audit Trail**: `AdminAuditLog` records every sensitive admin mutation without logging secrets or private note content.
