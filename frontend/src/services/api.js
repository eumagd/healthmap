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

export async function getLaboratoryDocuments({ token }) {
  const response = await fetch(`${API_BASE_URL}/api/documents`, {
    headers: { Authorization: `Bearer ${token}` },
  })
  const result = await readJson(response)
  if (!response.ok) {
    throw new Error(result.error || 'Não foi possível carregar os exames confirmados.')
  }
  return result
}

export async function searchDoctors({ token, query }) {
  const response = await fetch(
    `${API_BASE_URL}/api/users/search?q=${encodeURIComponent(query)}`,
    { headers: { Authorization: `Bearer ${token}` } },
  )
  const result = await readJson(response)
  if (!response.ok) {
    throw new Error(result.error || 'Não foi possível buscar médicos.')
  }
  return result.users
}

export async function getUserProfile({ token, address }) {
  const response = await fetch(
    `${API_BASE_URL}/api/users/${encodeURIComponent(address)}`,
    { headers: { Authorization: `Bearer ${token}` } },
  )
  const result = await readJson(response)
  if (!response.ok) {
    throw new Error(result.error || 'Não foi possível carregar o perfil do usuário.')
  }
  return result
}

export async function getPatientAudit({ token, address }) {
  const response = await fetch(
    `${API_BASE_URL}/api/audit/${encodeURIComponent(address)}`,
    { headers: { Authorization: `Bearer ${token}` } },
  )
  const result = await readJson(response)
  if (!response.ok) {
    throw new Error(result.error || 'Não foi possível carregar a auditoria.')
  }
  return result.entries
}

export async function getDocumentKey({ token, recordId }) {
  const response = await fetch(
    `${API_BASE_URL}/api/documents/${encodeURIComponent(recordId.toString())}/key`,
    {
      headers: { Authorization: `Bearer ${token}` },
    },
  )
  const result = await readJson(response)
  if (response.status === 404 && result.code === 'DOCUMENT_NOT_FOUND') {
    return null
  }
  if (!response.ok) {
    throw new Error(result.error || 'Não foi possível consultar a chave do documento.')
  }
  return result
}

export async function getDocumentBlob({ token, recordId }) {
  const response = await fetch(
    `${API_BASE_URL}/api/documents/${encodeURIComponent(recordId.toString())}/blob`,
    {
      headers: { Authorization: `Bearer ${token}` },
    },
  )
  if (!response.ok) {
    const result = await readJson(response)
    throw new Error(result.error || 'Não foi possível baixar o documento cifrado.')
  }
  return new Uint8Array(await response.arrayBuffer())
}

export async function shareDocumentKey({
  token,
  recordId,
  grantId,
  wrappedKey,
}) {
  const response = await fetch(
    `${API_BASE_URL}/api/documents/${encodeURIComponent(recordId.toString())}/share`,
    {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${token}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ grantId: grantId.toString(), wrappedKey }),
    },
  )
  const result = await readJson(response)
  if (!response.ok) {
    throw new Error(result.error || 'Não foi possível compartilhar a chave do documento.')
  }
  return result
}
