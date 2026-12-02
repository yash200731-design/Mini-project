import { Navigate, useLocation } from 'react-router-dom'
import { useAuth } from '../context/useAuth'

export default function ProtectedRoute({ children }) {
  const { user, session, loading } = useAuth()
  const location = useLocation()

  if (loading) {
    return (
      <div className="min-h-screen bg-[var(--pm-bg)] flex items-center justify-center p-6">
        <div className="pm-card px-8 py-7 flex flex-col items-center gap-3">
          <div className="h-7 w-7 animate-spin rounded-full border-3 border-[var(--pm-primary)] border-t-transparent" />
          <p className="text-sm font-medium text-[var(--pm-text-muted)]">
            Verifying your session...
          </p>
        </div>
      </div>
    )
  }

  if (!session || !user) {
    return <Navigate to="/login" replace state={{ from: location }} />
  }

  return children
}
