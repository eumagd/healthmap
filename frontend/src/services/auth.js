const SESSION_KEY = 'healthmap.session'

export function getStoredSession() {
  const raw =
    sessionStorage.getItem(SESSION_KEY) || localStorage.getItem(SESSION_KEY)

  if (!raw) return null

  try {
    const session = JSON.parse(raw)
    if (!session.token || !session.role || session.expiresAt <= Date.now()) {
      clearStoredSession()
      return null
    }
    return session
  } catch {
    clearStoredSession()
    return null
  }
}

export function storeSession(session, remember) {
  clearStoredSession()
  const value = {
    ...session,
    expiresAt: session.expiresAt || Date.now() + 8 * 60 * 60 * 1000,
  }
  const storage = remember ? localStorage : sessionStorage
  storage.setItem(SESSION_KEY, JSON.stringify(value))
  return value
}

export function updateStoredSession(profile) {
  const session = getStoredSession()
  if (!session) return null

  return storeSession({ ...session, ...profile }, Boolean(localStorage.getItem(SESSION_KEY)))
}

export function clearStoredSession() {
  sessionStorage.removeItem(SESSION_KEY)
  localStorage.removeItem(SESSION_KEY)
}

export async function logoutSession() {
  const session = getStoredSession()
  if (!session?.token) {
    clearStoredSession()
    return
  }

  try {
    const response = await fetch('http://localhost:3001/api/auth/logout', {
      method: 'POST',
      headers: { Authorization: `Bearer ${session.token}` },
    })
    if (!response.ok && response.status !== 401) {
      throw new Error('Não foi possível encerrar a sessão no servidor.')
    }
    clearStoredSession()
  } catch (error) {
    throw new Error(error.message || 'Não foi possível conectar ao servidor para sair.')
  }
}
