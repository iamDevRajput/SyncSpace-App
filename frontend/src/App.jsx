import { lazy, Suspense } from 'react'
import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom'
import Dashboard from './pages/Dashboard'
import Editor from './pages/Editor'
import OAuthSuccess from './pages/OAuthSuccess'
import IntelligenceHub from './pages/IntelligenceHub'
import OfflineBanner from './components/OfflineBanner'

const AdminLayout = lazy(() => import('./admin/AdminLayout'))
const ProfileSettings = lazy(() => import('./pages/ProfileSettings'))
const InboxPage = lazy(() => import('./pages/InboxPage'))
const CommunitiesPage = lazy(() => import('./pages/CommunitiesPage'))

const PrivateRoute = ({ children }) => {
  const token = localStorage.getItem('token')
  if (!token) {
    localStorage.setItem('redirectAfterLogin', window.location.pathname)
    return <Navigate to="/" replace />
  }
  return children
}

function App() {
  return (
    <BrowserRouter>
      <OfflineBanner />
      <Routes>
        <Route path="/" element={<Dashboard />} />
        <Route path="/oauth-success" element={<OAuthSuccess />} />
        <Route
          path="/editor/:roomId"
          element={
            <PrivateRoute>
              <Editor />
            </PrivateRoute>
          }
        />
        <Route
          path="/workspace/:workspaceId/intelligence"
          element={
            <PrivateRoute>
              <IntelligenceHub />
            </PrivateRoute>
          }
        />
        <Route
          path="/settings/profile"
          element={
            <PrivateRoute>
              <Suspense fallback={<div className="min-h-screen bg-surface text-ink-2 flex items-center justify-center text-xs">Loading Profile…</div>}>
                <ProfileSettings />
              </Suspense>
            </PrivateRoute>
          }
        />
        <Route
          path="/inbox"
          element={
            <PrivateRoute>
              <Suspense fallback={<div className="min-h-screen bg-surface text-ink-2 flex items-center justify-center text-xs">Loading Inbox…</div>}>
                <InboxPage />
              </Suspense>
            </PrivateRoute>
          }
        />
        <Route
          path="/messages/requests"
          element={
            <PrivateRoute>
              <Suspense fallback={<div className="min-h-screen bg-surface text-ink-2 flex items-center justify-center text-xs">Loading Requests…</div>}>
                <InboxPage mode="requests" />
              </Suspense>
            </PrivateRoute>
          }
        />
        <Route
          path="/messages/:conversationId"
          element={
            <PrivateRoute>
              <Suspense fallback={<div className="min-h-screen bg-surface text-ink-2 flex items-center justify-center text-xs">Loading Chat…</div>}>
                <InboxPage />
              </Suspense>
            </PrivateRoute>
          }
        />
        <Route
          path="/workspaces/:workspaceId/chat"
          element={
            <PrivateRoute>
              <Suspense fallback={<div className="min-h-screen bg-surface text-ink-2 flex items-center justify-center text-xs">Loading Workspace Chat…</div>}>
                <InboxPage />
              </Suspense>
            </PrivateRoute>
          }
        />
        <Route
          path="/meetings/:meetingId/chat"
          element={
            <PrivateRoute>
              <Suspense fallback={<div className="min-h-screen bg-surface text-ink-2 flex items-center justify-center text-xs">Loading Meeting Chat…</div>}>
                <InboxPage />
              </Suspense>
            </PrivateRoute>
          }
        />
        <Route
          path="/communities"
          element={
            <PrivateRoute>
              <Suspense fallback={<div className="min-h-screen bg-surface text-ink-2 flex items-center justify-center text-xs">Loading Communities…</div>}>
                <CommunitiesPage />
              </Suspense>
            </PrivateRoute>
          }
        />
        <Route
          path="/communities/:communityId"
          element={
            <PrivateRoute>
              <Suspense fallback={<div className="min-h-screen bg-surface text-ink-2 flex items-center justify-center text-xs">Loading Community…</div>}>
                <CommunitiesPage />
              </Suspense>
            </PrivateRoute>
          }
        />
        <Route
          path="/admin"
          element={
            <Suspense fallback={<div className="min-h-screen bg-zinc-950 text-zinc-400 flex items-center justify-center text-xs">Loading Control Center…</div>}>
              <AdminLayout />
            </Suspense>
          }
        />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </BrowserRouter>
  )
}

export default App
