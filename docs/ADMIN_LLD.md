# SyncSpace Global Super Admin — Low-Level Design (LLD)

## Middleware Stack
1. `adminLimiter` (`300 req / 15 min` per trusted client IP)
2. `requireAuth` (verifies JWT signature, fetches DB `User`, checks `accountStatus !== 'suspended'`, checks `decoded.tokenVersion === user.tokenVersion`, enforces `maintenanceMode` for non-admins)
3. `requireSuperAdmin` (asserts `req.user.platformRole === 'super_admin'`, else `403 SUPER_ADMIN_REQUIRED`)

## Suspension & Token Revocation Flow
```mermaid
sequenceDiagram
    participant Admin as Super Admin UI
    participant API as /api/admin/users/:id/status
    participant DB as MongoDB User
    participant User as Suspended User
    Admin->>API: PATCH { accountStatus: "suspended" }
    API->>DB: Verify not last active super_admin
    API->>DB: Set accountStatus="suspended", tokenVersion += 1
    API->>DB: Write AdminAuditLog("user_suspended")
    User->>API: Any REST / Socket.io request with old JWT
    API-->>User: 403 ACCOUNT_SUSPENDED / Socket connect_error
```
