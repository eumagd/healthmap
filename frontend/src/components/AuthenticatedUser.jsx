import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { getStoredSession, logoutSession } from '../services/auth.js'
import './AuthenticatedUser.css'

function initials(name = '') {
  return name
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((part) => part[0])
    .join('')
    .toUpperCase()
}

function profileDetail(session) {
  if (session.role === 'admin') return 'Administrador'
  if (session.role === 'doctor' && session.crm) return `CRM ${session.crm}`
  if (session.role === 'lab' && session.cnpj) return `CNPJ ${session.cnpj}`
  if (session.role === 'patient') return 'Paciente'
  if (session.role === 'doctor') return 'Médico'
  return 'Laboratório'
}

export default function AuthenticatedUser({ className, avatarClassName }) {
  const [error, setError] = useState('')
  const navigate = useNavigate()
  const session = getStoredSession()
  const name = session?.name || 'Usuário'

  async function handleLogout() {
    setError('')
    try {
      await logoutSession()
      navigate('/login', { replace: true })
    } catch (logoutError) {
      setError(logoutError.message)
    }
  }

  return (
    <div className={className}>
      <span aria-hidden="true" className={avatarClassName}>
        {initials(name) || 'U'}
      </span>
      <span className="authenticated-user-details">
        {name}
        <small>{session ? profileDetail(session) : 'Sessão não encontrada'}</small>
        {error && <small role="alert">{error}</small>}
        <button
          className="authenticated-user-logout"
          onClick={handleLogout}
          type="button"
        >
          Sair
        </button>
      </span>
    </div>
  )
}
