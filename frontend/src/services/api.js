const API_BASE_URL = 'http://localhost:3001'

async function readJson(response) {
  try {
    return await response.json()
  } catch {
    return {}
  }
}

export async function uploadDocument({
  token,
  patient,
  category,
  contentHash,
  blob,
}) {
  const response = await fetch(`${API_BASE_URL}/api/documents`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/octet-stream',
      'X-Patient': patient,
      'X-Category': category,
      'X-Content-Hash': contentHash,
    },
    body: blob,
  })
  const result = await readJson(response)
  if (!response.ok) {
    throw new Error(result.error || 'Não foi possível enviar o exame.')
  }
  return result
}

export async function confirmDocument({ token, documentId, recordId, wrappedKey }) {
  const response = await fetch(`${API_BASE_URL}/api/documents/${documentId}/confirm`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ recordId: recordId.toString(), wrappedKey }),
  })
  const result = await readJson(response)
  if (!response.ok) {
    throw new Error(result.error || 'Não foi possível confirmar o exame.')
  }
  return result
}
