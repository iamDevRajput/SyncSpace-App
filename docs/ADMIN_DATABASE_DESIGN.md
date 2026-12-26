# SyncSpace Global Super Admin — Database Design

## Extended `users` Collection
- `platformRole`: `'user' | 'super_admin'` (default `'user'`, indexed)
- `accountStatus`: `'active' | 'suspended'` (default `'active'`, indexed)
- `lastLoginAt`: `Date | null`
- `lastSeenAt`: `Date | null`
- `tokenVersion`: `Number` (default `0`)

## New `adminauditlogs` Collection
- Fields: `actor` (ref `User`), `actorEmail`, `action`, `targetType`, `targetId`, `ipAddress`, `metadata`, `timestamps`
- Indexes: `{ createdAt: -1 }`, `{ action: 1, createdAt: -1 }`, `{ targetId: 1, createdAt: -1 }`

## New `platformsettings` Collection
- Singleton document (`key: 'global'`, unique, immutable)
- Fields: `featureFlags` (6 booleans), `usageLimits` (`perUserAiDailyLimit`, `perWorkspaceAiDailyLimit`), `maintenanceMode` (`enabled`, `message`), `updatedBy`
