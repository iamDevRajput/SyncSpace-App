<div align="center">

# SyncSpace

**Write together, see it live — a real-time collaborative notes workspace.**

Built with React, Node.js, Express, Socket.io, and MongoDB.

**Made by [Dev Rajput](https://github.com/iamDevRajput)**

[![Live Demo](https://img.shields.io/badge/Live_Demo-Vercel-000000?style=flat-square&logo=vercel&logoColor=white)](https://syncspace-app-three.vercel.app)
[![React](https://img.shields.io/badge/React-19-61DAFB?style=flat-square&logo=react&logoColor=black)](https://react.dev/)
[![Vite](https://img.shields.io/badge/Vite-8-646CFF?style=flat-square&logo=vite&logoColor=white)](https://vitejs.dev/)
[![Tailwind CSS](https://img.shields.io/badge/Tailwind_CSS-4-06B6D4?style=flat-square&logo=tailwindcss&logoColor=white)](https://tailwindcss.com/)
[![Node.js](https://img.shields.io/badge/Node.js-Express_5-339933?style=flat-square&logo=nodedotjs&logoColor=white)](https://expressjs.com/)
[![Socket.io](https://img.shields.io/badge/Socket.io-4-010101?style=flat-square&logo=socketdotio&logoColor=white)](https://socket.io/)
[![MongoDB](https://img.shields.io/badge/MongoDB-Mongoose_9-47A248?style=flat-square&logo=mongodb&logoColor=white)](https://www.mongodb.com/)
[![License: MIT](https://img.shields.io/badge/License-MIT-amber?style=flat-square)](./backend/LICENSE)

</div>

---

## Overview

**SyncSpace** is a full-stack, real-time collaborative notes application. Create a note, share its unique 6-character room code, and edit side-by-side with anyone — every keystroke syncs over WebSockets while your documents stay persisted in MongoDB.

- **Live Demo:** [https://syncspace-app-three.vercel.app](https://syncspace-app-three.vercel.app)

![SyncSpace Workspace](docs/screenshot.png)

---

## Key Features (Implemented vs Planned)

### Implemented
- **Real-Time Collaborative Editor** — Instant title and content synchronization across all connected clients via Socket.io rooms, complete with a live online user counter and one-click room code copy.
- **Room-Based Sharing** — Every note generates a unique 6-character room ID (`roomId`). Any signed-in user can join a session by pasting the room code and immediately become a collaborator.
- **Dual Authentication** — Supports standard Email & Password registration/login (`bcryptjs` + 7-day JWT) as well as one-click Google OAuth 2.0 via Passport.js (with graceful fallback when OAuth credentials are omitted in local dev).
- **Role-Aware Access Control** — Owners and joined collaborators can read and save note updates; only the note owner can delete a note.
- **Warm Minimalist UI** — Responsive dashboard and distraction-free full-bleed editor built with Tailwind CSS v4, custom CSS tokens, and smooth interactive modals.

### Planned
- CRDT / Operational Transformation (Yjs) conflict resolution for simultaneous multi-user edits on the same line.
- Automated Socket.io & REST API integration tests with CI.
- Export notes to Markdown / PDF.

---

## Architecture

```mermaid
flowchart LR
    ClientA["Browser A (React + Vite)"] <-- "REST (Axios + JWT)" --> API["Express 5 API (:3000)"]
    ClientA <-- "WebSocket (Socket.io)" --> Socket["Socket.io Server"]
    ClientB["Browser B (Collaborator)"] <-- "WebSocket (Socket.io)" --> Socket
    API <--> DB[("MongoDB (Mongoose)")]
    API <-- "OAuth 2.0" --> Google["Google Identity"]
```

---

## Tech Stack

| Layer | Technologies |
| :--- | :--- |
| **Frontend** | React 19, Vite 8, Tailwind CSS 4, React Router 7, Axios, Socket.io Client, React Icons |
| **Backend** | Node.js, Express 5, Socket.io 4, Mongoose 9, JSON Web Token (`jsonwebtoken`), `bcryptjs` |
| **Authentication** | Email/Password JWT + Passport.js (`passport-google-oauth20`) |
| **Database** | MongoDB |
| **Deployment** | Vercel SPA routing configured via `frontend/vercel.json` |

---

## Project Structure

```text
SyncSpace/
├── backend/
│   ├── config/
│   │   ├── db.js                 # MongoDB connection setup
│   │   └── passport.js           # Google OAuth 2.0 strategy configuration
│   ├── controllers/
│   │   ├── authController.js     # Email/password register & login handlers
│   │   └── noteController.js     # Note CRUD & room-join logic
│   ├── middleware/
│   │   └── authMiddleware.js     # requireAuth & optionalAuth JWT guards
│   ├── models/
│   │   ├── Note.js               # Note schema (title, content, owner, collaborators, roomId)
│   │   └── User.js               # User schema (name, email, password)
│   ├── routes/
│   │   ├── auth.js               # Google OAuth initiation & JWT callback redirect
│   │   ├── authRoutes.js         # /api/auth routes
│   │   └── noteRoutes.js         # /api/notes routes
│   ├── socket/
│   │   └── socketHandler.js      # Real-time room, note-change & presence events
│   ├── index.js                  # Express + HTTP + Socket.io server entry point
│   ├── LICENSE                   # MIT License
│   └── package.json
└── frontend/
    ├── public/                   # Favicon and static assets
    ├── src/
    │   ├── api/axios.js          # Axios instance with JWT Authorization header
    │   ├── components/           # Navbar, Footer, ActionBar, NoteCard, LoginModal, OnlineUsers
    │   ├── pages/                # Dashboard, Editor, OAuthSuccess
    │   ├── socket/socket.js      # Socket.io client instance
    │   ├── App.jsx               # Route definitions & PrivateRoute guard
    │   ├── index.css             # Tailwind v4 theme & design tokens
    │   └── main.jsx
    ├── index.html
    ├── vercel.json               # Vercel SPA rewrite rules
    ├── vite.config.js
    └── package.json
```

---

## Getting Started (Local Development)

### Prerequisites

- **Node.js** (v18+ recommended) & **npm**
- **MongoDB** running locally (e.g., `mongodb://127.0.0.1:27017/syncspace`) or a MongoDB Atlas connection string

### 1. Clone the Repository

```bash
git clone https://github.com/iamDevRajput/SyncSpace-App.git
cd SyncSpace-App
```

### 2. Configure Environment Variables

Create `backend/.env`:

```env
MONGO_URI=mongodb://127.0.0.1:27017/syncspace
JWT_SECRET=your_jwt_secret_key
CLIENT_URL=http://localhost:5173
GOOGLE_CLIENT_ID=
GOOGLE_CLIENT_SECRET=
GOOGLE_CALLBACK_URL=http://localhost:3000/api/auth/google/callback
```

> **Note:** `GOOGLE_CLIENT_ID` and `GOOGLE_CLIENT_SECRET` are optional for local development. When left empty, Email/Password authentication still works out of the box and Google Sign-In displays a helpful configuration notice.

Create `frontend/.env`:

```env
VITE_API_URL=http://localhost:3000/api
VITE_SOCKET_URL=http://localhost:3000
```

### 3. Install & Run Backend

```bash
cd backend
npm install
npm run dev
```

The API & Socket.io server starts on `http://localhost:3000`.

### 4. Install & Run Frontend

Open a second terminal:

```bash
cd frontend
npm install
npm run dev
```

The app will be available at `http://localhost:5173`.

---

## API & WebSocket Reference

### REST Endpoints

| Method | Endpoint | Auth | Description |
| :--- | :--- | :--- | :--- |
| `POST` | `/api/auth/register` | Public | Register a new user and return a JWT |
| `POST` | `/api/auth/login` | Public | Authenticate user with email & password |
| `GET` | `/api/auth/google` | Public | Redirect to Google OAuth consent screen |
| `GET` | `/api/auth/google/callback` | Public | Handle OAuth callback and redirect with JWT |
| `POST` | `/api/notes` | Optional | Create a note with a generated 6-char `roomId` |
| `GET` | `/api/notes` | Required | List all notes owned by or shared with the user |
| `GET` | `/api/notes/:roomId` | Required | Fetch a note by its `roomId` |
| `PUT` | `/api/notes/:roomId` | Required | Update title/content (owner or collaborator) |
| `DELETE` | `/api/notes/:roomId` | Required | Delete a note (owner only) |
| `POST` | `/api/notes/join` | Required | Join an existing room by `roomId` as collaborator |

### Socket.io Events

| Event | Direction | Payload | Purpose |
| :--- | :--- | :--- | :--- |
| `join-room` | Client → Server | `roomId` | Subscribe socket to a note's collaboration room |
| `room-users` | Server → Room | `userCount` | Broadcast active user count in the room |
| `note-change` | Bidirectional | `{ roomId, content, title }` | Sync live edits across collaborators |
| `user-typing` | Bidirectional | `{ roomId, userName }` | Broadcast typing activity in the room |

---

## Scripts

| Directory | Command | Description |
| :--- | :--- | :--- |
| `backend/` | `npm run dev` | Start Express + Socket.io server (`node index.js`) |
| `frontend/` | `npm run dev` | Start Vite development server |
| `frontend/` | `npm run build` | Build production bundle into `frontend/dist/` |
| `frontend/` | `npm run lint` | Run ESLint across frontend source files |

---

## Testing & Limitations

### Verification
- Verified production deployment on Vercel (`frontend`) + Render (`backend`) with live room creation, joining via 6-character `roomId`, Socket.io live sync, and Email/Google OAuth flows.
- Frontend code quality checked with `npm run lint` and production build via `npm run build`.

### Known Limitations
- **Last-Write-Wins Sync**: Real-time edits broadcast full note payloads over Socket.io rather than character-level CRDT merges; concurrent edits to the exact same paragraph follow last-write-wins.
- **Automated Test Coverage**: No automated Jest/Supertest or Playwright test suite is currently included in the repository.

---

## Author & License

Made by **[Dev Rajput](https://github.com/iamDevRajput)**


