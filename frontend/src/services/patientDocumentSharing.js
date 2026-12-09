import { shareDocumentKey } from './api.js'
import { unwrapKey, wrapKey } from './crypto.js'

export async function shareDocumentKeys({
  documents,
  grantId,
  patientPrivateKey,
  patientAddress,
  recipientAddress,
  recipientPublicKey,
  token,
  onProgress,
}) {
  const sharedRecordIds = []
  const failedShares = []

  for (let index = 0; index < documents.length; index += 1) {
    const document = documents[index]
    let dek
    try {
      onProgress?.(index, documents.length)
      dek = await unwrapKey({
        wrapped: document.wrappedKey,
        recipientPrivateKey: patientPrivateKey,
        recipientAddress: patientAddress,
        contentHash: document.contentHash,
      })
      const recipientWrappedKey = await wrapKey({
        dek,
        recipientPublicKey,
        recipientAddress,
        contentHash: document.contentHash,
      })
      await shareDocumentKey({
        token,
        recordId: document.recordId,
        grantId,
        wrappedKey: recipientWrappedKey,
      })
      sharedRecordIds.push(document.recordId)
    } catch (error) {
      failedShares.push({
        recordId: document.recordId,
        message: error.message || 'Falha ao compartilhar esta chave.',
      })
    } finally {
      dek?.fill(0)
    }
  }

  return { sharedRecordIds, failedShares }
}
