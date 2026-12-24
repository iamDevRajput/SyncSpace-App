import { useEffect } from 'react'
import { useNavigate, useSearchParams } from 'react-router-dom'
import API from '../api/axios'

function OAuthSuccess() {
  const [params] = useSearchParams()
  const navigate = useNavigate()

  useEffect(() => {
    const handleAuth = async () => {
      const token = params.get('token')
      if (!token) {
        navigate('/', { replace: true })
        return
      }

      localStorage.setItem('token', token)
      const pendingRoomId = localStorage.getItem('pendingRoomId')
      if (pendingRoomId) {
        localStorage.removeItem('pendingRoomId')
        try {
          const res = await API.post('/notes/join', { roomId: pendingRoomId })
          navigate(`/editor/${res.data.roomId || pendingRoomId}`, { replace: true })
          return
        } catch {
          // Fall back to dashboard if room join fails
        }
      }

      navigate('/', { replace: true })
    }

    handleAuth()
  }, [navigate, params])

  return (
    <div className="min-h-screen flex items-center justify-center bg-surface text-ink-2 text-sm">
      Logging you in…
    </div>
  )
}

export default OAuthSuccess
