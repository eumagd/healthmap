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
    expiresAt: Date.now() + 8 * 60 * 60 * 1000,
  }
  const storage = remember ? localStorage : sessionStorage
  storage.setItem(SESSION_KEY, JSON.stringify(value))
  return value
}

export function clearStoredSession() {
  sessionStorage.removeItem(SESSION_KEY)
  localStorage.removeItem(SESSION_KEY)
}

export async function logoutSession() {
  const session = getStoredSession()
  clearStoredSession()

  if (!session?.token) return

  try {
    await fetch('http://localhost:3001/api/auth/logout', {
      method: 'POST',
      headers: { Authorization: `Bearer ${session.token}` },
    })
  } catch {
    // The local session is already closed; the API will expire its token later.
  }
}
