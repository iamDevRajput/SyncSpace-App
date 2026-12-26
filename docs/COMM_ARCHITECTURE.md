# SyncSpace Communication Ecosystem — Architecture

## Overview
SyncSpace extends its existing MERN + Socket.IO platform with a unified communication layer connecting **Personal DMs**, **Workspace/Project Channels**, **Meeting Chats**, and **Public/Private Communities** directly into the existing **AI Intelligence** pipeline (`Conversation → Knowledge → Decision → Action → Execution`).

## Reused Infrastructure
- **Auth & Security**: `requireAuth` (DB-backed `accountStatus`, `tokenVersion`), `loadAuthorizedWorkspace`, `rateLimit`.
- **Real-Time**: Existing Socket.IO server (`backend/socket/socketHandler.js`) + `createPresenceTracker()`.
- **AI & Voice**: `aiService.callGemini`, `transcriptionService` (`gemini-transcribe-1`), `ActionItem`, `Decision`, `Note`, `Meeting`.

## Encryption & Privacy Model
- Transport is encrypted via HTTPS/WSS in production (Vercel + Render).
- Private messages, attachments, and private communities enforce server-side membership checks on every REST call, file download, and Socket.IO room join.
- End-to-End Encryption (E2EE) is **not** claimed; all persisted messages use MongoDB Atlas storage-at-rest encryption so authorized AI intelligence features (when explicitly requested by users) can operate server-side.

## Future Multi-Instance Scaling Notes
- Current Render Free tier runs a single Node.js instance (`WEB_CONCURRENCY=1`). Horizontal scaling across multiple instances will require `@socket.io/redis-adapter`, Redis-backed `express-rate-limit`, S3/R2 object storage for attachments, and a durable job queue (BullMQ).
