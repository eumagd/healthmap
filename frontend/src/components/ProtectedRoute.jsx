import { Navigate, useLocation } from 'react-router-dom'
import { getStoredSession } from '../services/auth.js'

const profileRoutes = {
  patient: '/paciente',
  doctor: '/medico',
  lab: '/laboratorio',
}

export function ProfileRedirect() {
  const session = getStoredSession()
  if (!session) return <Navigate to="/login" replace />
  return <Navigate to={profileRoutes[session.role]} replace />
}

export default function ProtectedRoute({ allowedRole, children }) {
  const location = useLocation()
  const session = getStoredSession()

  if (!session) {
    return <Navigate to="/login" replace state={{ from: location.pathname }} />
  }

  if (session.role !== allowedRole) {
    return <Navigate to={profileRoutes[session.role]} replace />
  }

  return children
}
