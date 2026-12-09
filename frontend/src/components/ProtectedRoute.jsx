import { useEffect, useState } from 'react'
import { Navigate, useLocation } from 'react-router-dom'
import {
  clearStoredSession,
  getStoredSession,
  updateStoredSession,
} from '../services/auth.js'

const profileRoutes = {
  patient: '/paciente',
  doctor: '/medico',
  lab: '/laboratorio',
  admin: '/admin',
}

export function ProfileRedirect() {
  const session = getStoredSession()
  if (!session) return <Navigate to="/login" replace />
  return <Navigate to={profileRoutes[session.role] || '/login'} replace />
}

export default function ProtectedRoute({ allowedRole, children }) {
  const location = useLocation()
  const session = getStoredSession()
  const [attempt, setAttempt] = useState(0)
  const [result, setResult] = useState({ status: 'checking' })

  useEffect(() => {
    if (!session?.token) {
      setResult({ status: 'unauthenticated' })
      return undefined
    }

    const controller = new AbortController()
    setResult({ status: 'checking' })

    fetch('http://localhost:3001/api/auth/me', {
      headers: { Authorization: `Bearer ${session.token}` },
      signal: controller.signal,
    })
      .then(async (response) => {
        const profile = await response.json()
        if (!response.ok) {
          if ([401, 403, 404].includes(response.status)) {
            clearStoredSession()
            setResult({ status: 'unauthenticated' })
            return
          }
          throw new Error(profile.error || 'Não foi possível validar a sessão.')
        }

        updateStoredSession(profile)
        setResult({
          status: 'authenticated',
          role: profile.role,
          identityStatus: profile.identityStatus,
        })
      })
      .catch((error) => {
        if (error.name !== 'AbortError') {
          setResult({
            status: 'error',
            message: error.message || 'Não foi possível validar a sessão.',
          })
        }
      })

    return () => controller.abort()
  }, [attempt, allowedRole, session?.token])

  if (!session) return <Navigate to="/login" replace state={{ from: location.pathname }} />

  if (result.status === 'checking') {
    return (
      <main className="session-validation" aria-live="polite">
        Validando sessão...
      </main>
    )
  }

  if (result.status === 'error') {
    return (
      <main className="session-validation" role="alert">
        <p>{result.message}</p>
        <button type="button" onClick={() => setAttempt((value) => value + 1)}>
          Tentar novamente
        </button>
      </main>
    )
  }

  if (result.status === 'unauthenticated') {
    return <Navigate to="/login" replace state={{ from: location.pathname }} />
  }

  if (result.identityStatus === 'pending') {
    return (
      <main className="session-validation" aria-live="polite">
        <h1>Cadastro aguardando validação</h1>
        <p>
          Sua identidade profissional foi registrada. Você poderá acessar o
          HealthMap depois que o administrador validar seu cadastro.
        </p>
      </main>
    )
  }

  if (result.role !== allowedRole) {
    return <Navigate to={profileRoutes[result.role] || '/login'} replace />
  }

  return children
}
