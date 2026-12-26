# SyncSpace Global Super Admin — Security & Privacy

1. **Least Privilege**: Public `/api/auth/register` always sets `platformRole: 'user'`, `accountStatus: 'active'`, `tokenVersion: 0`.
2. **Database-Backed Authorization**: Roles and suspension status are never trusted solely from JWT claims or frontend state.
3. **Last Super Admin Protection**: `updateUserStatus` rejects suspending the last active `super_admin` (`400`).
4. **Immediate Session Revocation**: Incrementing `tokenVersion` invalidates all previously issued JWTs across REST and Socket.io.
5. **Privacy By Default**: Admin APIs never return `password`, JWTs, API keys, private note bodies, meeting transcripts, or AI prompts.
6. **Immutable Auditing**: `AdminAuditLog` has no edit/delete endpoints.
