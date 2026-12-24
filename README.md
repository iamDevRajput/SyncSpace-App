<div align="center">

# SyncSpace

**Write together, think smarter, see it live — an AI-powered real-time collaborative workspace.**

Built with React, Vite, Tailwind CSS, Node.js, Express, Socket.io, MongoDB, and Google Gemini AI.

**Made by [Dev Rajput](https://github.com/iamDevRajput)**

[![Live Demo](https://img.shields.io/badge/Live_Demo-Vercel-000000?style=flat-square&logo=vercel&logoColor=white)](https://syncspace-app-three.vercel.app)
[![React](https://img.shields.io/badge/React-19-61DAFB?style=flat-square&logo=react&logoColor=black)](https://react.dev/)
[![Vite](https://img.shields.io/badge/Vite-8-646CFF?style=flat-square&logo=vite&logoColor=white)](https://vitejs.dev/)
[![Tailwind CSS](https://img.shields.io/badge/Tailwind_CSS-4-06B6D4?style=flat-square&logo=tailwindcss&logoColor=white)](https://tailwindcss.com/)
[![Node.js](https://img.shields.io/badge/Node.js-Express_5-339933?style=flat-square&logo=nodedotjs&logoColor=white)](https://expressjs.com/)
[![Socket.io](https://img.shields.io/badge/Socket.io-4-010101?style=flat-square&logo=socketdotio&logoColor=white)](https://socket.io/)
[![MongoDB](https://img.shields.io/badge/MongoDB-Mongoose_9-47A248?style=flat-square&logo=mongodb&logoColor=white)](https://www.mongodb.com/)
[![Gemini AI](https://img.shields.io/badge/AI-Google_Gemini-8E75B2?style=flat-square&logo=googlegemini&logoColor=white)](https://ai.google.dev/)
[![License: MIT](https://img.shields.io/badge/License-MIT-amber?style=flat-square)](./backend/LICENSE)

</div>

---

## Overview

**SyncSpace** is a full-stack, real-time collaborative notes workspace enhanced with built-in Google Gemini AI assistance. Create a note, share its 6-character room code or one-click invite link, co-edit live over authenticated WebSockets, preview formatted Markdown, and use AI tools scoped strictly to your active note.

- **Live Demo:** [https://syncspace-app-three.vercel.app](https://syncspace-app-three.vercel.app)

![SyncSpace Workspace](docs/screenshot.png)

---

## Key Features

### Real-Time Collaboration & Editor
- **Live Sync & Typing Indicators** — Instant title and content synchronization across Socket.io rooms with collaborator typing indicators (`"<Name> is typing…"`), online presence count, and one-click room code copy.
- **Debounced Auto-Save** — Automatically saves edits ~2 seconds after typing stops with stale-request protection and clear `Editing…`, `Saving…`, `Saved`, and `Save failed` indicators alongside the manual Save button.
- **Markdown Write / Preview** — Toggle between raw editing and safe GitHub-Flavored Markdown preview (headings, lists, task checklists, tables, blockquotes, and code blocks) while keeping MongoDB content as plain text.

### SyncSpace AI Assistant (Google Gemini + Graceful Fallback)
- **AI Summarization** — Generates a concise summary, 3–5 key takeaways, and extracted action items/deadlines with one-click **Insert at Top** or **Insert at Bottom**.
- **AI Writing Assistant** — Rewrite or clean up notes in five modes: `Polish`, `Fix Grammar`, `Professional`, `Meeting Notes`, and `Bullet Points` with preview before applying.
- **Smart Title Generator** — Suggests 3–5 relevant titles based on note content without overwriting your existing title until selected.
- **Ask AI Sidebar** — Toggleable context-aware Q&A chat scoped strictly to the currently open note, maintaining conversation history.
- **Graceful Fallback** — Works cleanly without crashing even if `GEMINI_API_KEY` is omitted, switching automatically to local deterministic fallbacks.

### Dashboard, Sharing & Security
- **Search & Ownership Filters** — Instant search across titles, content, and room codes, plus `All`, `My Notes`, and `Shared with Me` filters.
- **Invite Links & Markdown Export** — One-click invitation links (`/?join=ROOMID`) and `.md` file download directly from note cards.
- **Security Hardening** — JWT authentication on Socket.io handshakes, MongoDB room-membership verification before joining rooms or running AI queries, owner-only deletion, Express rate limiting, and bounded AI payload limits.

### Planned
- CRDT / Operational Transformation (Yjs) conflict resolution for simultaneous multi-user edits on the exact same line.
- PDF export and automated CI test workflow.

---

## Architecture

```mermaid
flowchart LR
    ClientA["Browser A (React + Vite)"] <-- "REST + AI (Axios + JWT)" --> API["Express 5 API"]
    ClientA <-- "Authenticated WebSocket" --> Socket["Socket.io Server"]
    ClientB["Browser B (Collaborator)"] <-- "Authenticated WebSocket" --> Socket
    API <--> DB[("MongoDB (Mongoose)")]
    Socket -. "Room Membership Check" .-> DB
    API <-- "Scoped Note Context" --> Gemini["Google Gemini API (or Local Fallback)"]
    API <-- "OAuth 2.0" --> Google["Google Identity"]
```

---

## Tech Stack

| Layer | Technologies |
| :--- | :--- |
| **Frontend** | React 19, Vite 8, Tailwind CSS 4, React Router 7, Axios, Socket.io Client, `react-markdown`, `remark-gfm` |
| **Backend** | Node.js, Express 5, Socket.io 4, Mongoose 9, `jsonwebtoken`, `bcryptjs`, `express-rate-limit` |
| **AI** | Google Gemini API (`gemini-2.5-flash` via backend service) + deterministic local fallback |
| **Authentication** | Email/Password JWT + Passport.js (`passport-google-oauth20`) |
| **Database & Hosting** | MongoDB / MongoDB Atlas, Vercel (frontend), Render (backend) |

---

## Project Structure

```text
SyncSpace/
├── backend/
│   ├── ai/
│   │   ├── aiController.js       # Authorized AI request validation & payload limits
│   │   ├── aiRoutes.js           # /api/ai/* routes with rate limiting
│   │   ├── aiService.js          # Gemini REST integration + local fallbacks
│   │   └── promptTemplates.js    # Modular prompt builders
│   ├── config/
│   │   ├── db.js                 # MongoDB connection setup
│   │   └── passport.js           # Optional Google OAuth 2.0 strategy
│   ├── controllers/
│   │   ├── authController.js     # Register, login, and /me handlers
│   │   └── noteController.js     # Note CRUD & room-join logic
│   ├── middleware/
│   │   └── authMiddleware.js     # requireAuth & optionalAuth JWT guards
│   ├── models/
│   │   ├── Note.js               # Note schema (title, content, owner, collaborators, roomId)
│   │   └── User.js               # User schema (name, email, password)
│   ├── routes/
│   │   ├── auth.js               # Google OAuth initiation & JWT callback redirect
│   │   ├── authRoutes.js         # /api/auth/* routes
│   │   └── noteRoutes.js         # /api/notes/* routes
│   ├── socket/
│   │   └── socketHandler.js      # JWT-authenticated Socket.io rooms, sync & typing
│   ├── utils/
│   │   └── noteAccess.js         # Shared roomId normalization & access checks
│   ├── .env.example
│   ├── index.js
│   ├── LICENSE
│   └── package.json
├── frontend/
│   ├── public/
│   ├── src/
│   │   ├── api/
│   │   │   ├── ai.js             # AI endpoint client helpers
│   │   │   └── axios.js          # Axios instance with JWT & 401 handling
│   │   ├── components/
│   │   │   ├── ActionBar.jsx
│   │   │   ├── AiSidebar.jsx     # Ask AI, Summarize, Rewrite & Title Suggestions UI
│   │   │   ├── Footer.jsx
│   │   │   ├── LoginModal.jsx
│   │   │   ├── MarkdownPreview.jsx
│   │   │   ├── Navbar.jsx
│   │   │   ├── NoteCard.jsx      # Role badge, Invite link, .md download & delete
│   │   │   └── OnlineUsers.jsx
│   │   ├── pages/
│   │   │   ├── Dashboard.jsx     # Search, filters, invite join & workspace
│   │   │   ├── Editor.jsx        # Real-time editor, typing indicator, auto-save, preview & AI
│   │   │   └── OAuthSuccess.jsx
│   │   ├── socket/socket.js      # JWT-authenticated Socket.io client
│   │   ├── App.jsx
│   │   └── index.css
│   ├── .env.example
│   ├── vercel.json
│   └── package.json
├── docs/screenshot.png
└── render.yaml
```

---

## Getting Started (Local Development)

### 1. Clone the Repository

```bash
git clone https://github.com/iamDevRajput/SyncSpace-App.git
cd SyncSpace-App
```

### 2. Configure Environment Variables

Copy `backend/.env.example` to `backend/.env`:

```env
MONGO_URI=mongodb://127.0.0.1:27017/syncspace
JWT_SECRET=your_jwt_secret_key
CLIENT_URL=http://localhost:5173
GOOGLE_CLIENT_ID=
GOOGLE_CLIENT_SECRET=
GOOGLE_CALLBACK_URL=http://localhost:3000/api/auth/google/callback
GEMINI_API_KEY=
GEMINI_MODEL=gemini-2.5-flash
```

Copy `frontend/.env.example` to `frontend/.env`:

```env
VITE_API_URL=http://localhost:3000/api
VITE_SOCKET_URL=http://localhost:3000
```

> **Note:** `GEMINI_API_KEY` and `GOOGLE_CLIENT_ID` / `GOOGLE_CLIENT_SECRET` are optional locally. When omitted, SyncSpace runs cleanly with local AI fallbacks and Email/Password authentication.

### 3. Install & Run

```bash
# Terminal 1 — Backend (http://localhost:3000)
cd backend
npm install
npm run dev

# Terminal 2 — Frontend (http://localhost:5173)
cd frontend
npm install
npm run dev
```

---

## API & WebSocket Reference

### Auth & Notes Endpoints

| Method | Endpoint | Auth | Description |
| :--- | :--- | :--- | :--- |
| `POST` | `/api/auth/register` | Public | Register a new user and return a JWT |
| `POST` | `/api/auth/login` | Public | Authenticate user with email & password |
| `GET` | `/api/auth/me` | Required | Fetch current authenticated user's profile |
| `GET` | `/api/auth/google` | Public | Redirect to Google OAuth consent screen |
| `GET` | `/api/auth/google/callback` | Public | Handle OAuth callback and redirect with JWT |
| `POST` | `/api/notes` | Optional | Create a note with a generated 6-char `roomId` |
| `GET` | `/api/notes` | Required | List all notes owned by or shared with the user |
| `GET` | `/api/notes/:roomId` | Required | Fetch a note (owner or collaborator only) |
| `PUT` | `/api/notes/:roomId` | Required | Update title/content (owner or collaborator) |
| `DELETE` | `/api/notes/:roomId` | Required | Delete a note (owner only) |
| `POST` | `/api/notes/join` | Required | Join an existing room by `roomId` as collaborator |

### AI Endpoints (Authenticated & Rate-Limited)

| Method | Endpoint | Auth | Description |
| :--- | :--- | :--- | :--- |
| `GET` | `/api/ai/status` | Required | Check if Gemini AI is configured (`gemini` vs `fallback`) |
| `POST` | `/api/ai/summarize` | Required | Summarize note, extract 3–5 takeaways & action items |
| `POST` | `/api/ai/assist` | Required | Rewrite/polish note (`polish`, `grammar`, `professional`, `meeting-notes`, `bullets`) |
| `POST` | `/api/ai/titles` | Required | Generate 3–5 non-destructive title suggestions |
| `POST` | `/api/ai/chat` | Required | Context-scoped Q&A conversation for the authorized note |

### Socket.io Events (JWT Authenticated)

| Event | Direction | Payload | Purpose |
| :--- | :--- | :--- | :--- |
| `join-room` | Client → Server | `roomId` | Authorize membership & subscribe socket to room |
| `leave-room` | Client → Server | `roomId` | Leave room & broadcast updated presence count |
| `room-users` | Server → Room | `userCount` | Broadcast active collaborator count |
| `note-change` | Bidirectional | `{ roomId, content, title }` | Sync live edits across authorized room members |
| `user-typing` | Bidirectional | `{ roomId }` / `{ userId, userName }` | Broadcast collaborator typing status |
| `room-error` | Server → Client | `{ message }` | Notify client if room authorization fails |

---

## Testing & Known Limitations

### Verification
- Frontend code quality and build verified with `npm run lint` (0 errors, 0 warnings) and `npm run build`.
- Backend REST, authorization, Socket.io multi-client sync, and AI fallback endpoints verified against local Express + Socket.io + MongoDB.

### Known Limitations
- **Last-Write-Wins Sync**: Real-time edits broadcast full note payloads over Socket.io rather than character-level CRDT merges; concurrent edits to the exact same paragraph follow last-write-wins.
- **Gemini Key Required for Live LLM Output**: Without `GEMINI_API_KEY` set in the backend environment, AI endpoints return deterministic local fallbacks instead of live Gemini completions.
- **Rate Limiter Store**: Express rate limiting uses the default in-memory store (resets per server restart; fine for single-instance Render deployments).

---

## Author & License

Made by **[Dev Rajput](https://github.com/iamDevRajput)**

Licensed under the [MIT License](./backend/LICENSE).
