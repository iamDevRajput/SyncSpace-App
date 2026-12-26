# SyncSpace Deployment Guide

## Hosting Architecture
- **Frontend**: Vercel (`frontend/`, SPA routing via `frontend/vercel.json`)
- **Backend + Socket.io**: Render (`backend/`, blueprint in `render.yaml`) — *persistent WebSockets require a long-running Node host rather than Vercel serverless functions.*
- **Database**: MongoDB Atlas (with optional Atlas Vector Search index on `knowledgechunks.embedding`)

## Required Environment Variables

### Backend (Render)
| Variable | Required | Description |
| :--- | :--- | :--- |
| `MONGO_URI` | Yes | MongoDB Atlas connection string |
| `JWT_SECRET` | Yes | Strong secret for signing 7-day JWTs |
| `CLIENT_URL` | Yes | Frontend origin for CORS & OAuth redirects (e.g. `https://syncspace-app-three.vercel.app`) |
| `TRUST_PROXY_HOPS` | Optional | Reverse proxy hop count for `express-rate-limit` (defaults to `1` for Render) |
| `PORT` | Auto | Provided by Render (`process.env.PORT \|\| 3000`) |
| `GEMINI_API_KEY` | Optional | Enables live Gemini LLM extraction, Q&A & embeddings (graceful fallback if omitted) |
| `GEMINI_MODEL` | Optional | Defaults to `gemini-3.5-flash-lite` (stable low-cost model) |
| `GEMINI_EMBEDDING_MODEL` | Optional | Defaults to `gemini-embedding-2` |
| `GEMINI_EMBEDDING_DIMENSIONS` | Optional | Defaults to `768` (native `gemini-embedding-2` default is `3072`) |
| `ATLAS_VECTOR_INDEX` | Optional | Atlas Vector Search index name on `knowledgechunks` collection |
| `GOOGLE_CLIENT_ID` | Optional | Google OAuth 2.0 client ID |
| `GOOGLE_CLIENT_SECRET` | Optional | Google OAuth 2.0 client secret |
| `GOOGLE_CALLBACK_URL` | Optional | `https://<render-url>/api/auth/google/callback` |

### Frontend (Vercel)
| Variable | Required | Description |
| :--- | :--- | :--- |
| `VITE_API_URL` | Yes | `https://<render-url>/api` |
| `VITE_SOCKET_URL` | Yes | `https://<render-url>` |

## MongoDB Atlas Vector Search Setup (Optional)

Create a Vector Search index on the `knowledgechunks` collection (matching `GEMINI_EMBEDDING_MODEL=gemini-embedding-2`, `GEMINI_EMBEDDING_DIMENSIONS=768`):

```json
{
  "fields": [
    {
      "type": "vector",
      "path": "embedding",
      "numDimensions": 768,
      "similarity": "cosine"
    },
    {
      "type": "filter",
      "path": "workspace"
    },
    {
      "type": "filter",
      "path": "embeddingModel"
    },
    {
      "type": "filter",
      "path": "embeddingDimensions"
    }
  ]
}
```

When migrating existing `KnowledgeChunk` records to a new embedding model or dimension:
```bash
cd backend
node scripts/reindex_knowledge.js --dry-run
node scripts/reindex_knowledge.js
```

Set `ATLAS_VECTOR_INDEX` in Render to the created index name.

## Health Check & Graceful Shutdown
- `GET /` — Returns `Backend server is running now` (configured as Render health check path).
- `GET /health` — Returns `{ status, db, aiMode, uptimeSeconds }` (`200` when MongoDB connected, `503` otherwise).
- `SIGTERM` / `SIGINT` handlers close Socket.io, HTTP server, and Mongoose connections cleanly.

## Manual Deployment Steps (When Ready to Release)

1. Push approved local commits to GitHub:
   ```bash
   git push origin main
   ```
2. **Render** automatically builds and deploys `backend/` (`npm install` → `npm start`). Add optional `GEMINI_API_KEY` (and `ATLAS_VECTOR_INDEX` if configured) under Render → Environment.
3. **Vercel** (refresh CLI auth if expired):
   ```bash
   vercel login
   cd frontend
   vercel --prod
   ```
4. Verify live endpoints:
   - `GET https://<render-url>/health` returns `status: "ok"` and `db: "connected"`.
   - Test Sign In, Workspace creation, Extraction, and real-time sync across two browser tabs.

## Backward-Compatible Data Migration
Existing `notes` documents without a `workspace` field (`workspace: null`) remain fully accessible as **Personal** notes on the dashboard. No destructive migration is required.
