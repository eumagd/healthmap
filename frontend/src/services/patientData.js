import { BrowserProvider, Contract, getAddress, getBytes } from 'ethers'
import { getStoredSession } from './auth.js'
import {
  bytesToHex,
  decryptBlob,
  deriveKeyPair,
  unwrapKey,
} from './crypto.js'
import {
  getDocumentBlob,
  getDocumentKey,
  getPatientAudit,
  getUserProfile,
} from './api.js'
import AccessGrantsArtifact from '../contracts/AccessGrants.json'
import HealthRegistryArtifact from '../contracts/HealthRegistry.json'
import MedicalRecordsArtifact from '../contracts/MedicalRecords.json'
import contractAddresses from '../contracts/addresses.json'

const categorySlugs = ['exam', 'diagnosis', 'prescription']
const categoryLabels = ['Exame', 'Diagnóstico', 'Prescrição']

function getPatientSession() {
  const session = getStoredSession()
  if (!session?.token || session.role !== 'patient' || !session.address) {
    throw new Error('Entre na conta de paciente para consultar o histórico.')
  }
  return session
}

async function getPatientContext({ requestAccounts = false } = {}) {
  const session = getPatientSession()
  if (!window.ethereum) {
    throw new Error('MetaMask não encontrada.')
  }

  const provider = new BrowserProvider(window.ethereum)
  const network = await provider.getNetwork()
  if (network.chainId !== BigInt(contractAddresses.chainId)) {
    throw new Error('Conecte sua carteira à rede local HealthMap (chainId 31337).')
  }

  let signer
  const patientAddress = getAddress(session.address)
  if (requestAccounts) {
    await provider.send('eth_requestAccounts', [])
    signer = await provider.getSigner()
    if (getAddress(await signer.getAddress()) !== patientAddress) {
      throw new Error('A carteira conectada não corresponde à sessão do paciente.')
    }
  }

  return {
    patientAddress,
    provider,
    session,
    signer,
    healthRegistry: new Contract(
      contractAddresses.HealthRegistry,
      HealthRegistryArtifact.abi,
      provider,
    ),
    medicalRecords: new Contract(
      contractAddresses.MedicalRecords,
      MedicalRecordsArtifact.abi,
      provider,
    ),
    accessGrants: new Contract(
      contractAddresses.AccessGrants,
      AccessGrantsArtifact.abi,
      provider,
    ),
  }
}

async function loadRecordEvents(context) {
  const latestBlock = await context.provider.getBlockNumber()
  const events = await context.medicalRecords.queryFilter(
    context.medicalRecords.filters.RecordAdded(
      null,
      context.patientAddress,
      null,
    ),
    0,
    latestBlock,
  )
  return new Map(
    events.map((event) => [
      event.args.id.toString(),
      {
        transactionHash: event.transactionHash,
        blockNumber: event.blockNumber,
      },
    ]),
  )
}

export async function loadPatientRecords() {
  const context = await getPatientContext()
  const [recordIds, eventDetails] = await Promise.all([
    context.medicalRecords.getPatientRecordIds(context.patientAddress),
    loadRecordEvents(context),
  ])
  const records = await Promise.all(
    recordIds.map(async (recordId) => {
      const record = await context.medicalRecords.getRecord(recordId)
      const category = Number(record.category)
      if (!categorySlugs[category]) {
        throw new Error(`O registro #${recordId.toString()} possui categoria inválida.`)
      }

      const [documentKey, author] = await Promise.all([
        getDocumentKey({
          token: context.session.token,
          recordId,
        }),
        getUserProfile({
          token: context.session.token,
          address: record.author,
        }),
      ])
      if (
        documentKey &&
        (documentKey.category !== categorySlugs[category] ||
          documentKey.contentHash.toLowerCase() !== record.contentHash.toLowerCase())
      ) {
        throw new Error(
          `Os metadados do documento #${recordId.toString()} não correspondem à blockchain.`,
        )
      }

      const details = eventDetails.get(recordId.toString())
      return {
        id: recordId.toString(),
        category,
        type: categoryLabels[category],
        description: `${categoryLabels[category]} #${recordId.toString()}`,
        date: new Date(Number(record.createdAt) * 1000).toLocaleDateString('pt-BR'),
        createdAt: Number(record.createdAt),
        responsible: author.name,
        author: getAddress(record.author),
        hash: record.contentHash,
        transactionHash: details?.transactionHash || '',
        blockNumber: details?.blockNumber ?? null,
        replaces: record.replaces.toString(),
        superseded: record.superseded,
        status: documentKey ? 'confirmed' : 'pending',
      }
    }),
  )
  return records.sort((left, right) => right.createdAt - left.createdAt)
}

export async function loadPatientAuthorizations() {
  const context = await getPatientContext()
  const [latestBlock, events] = await Promise.all([
    context.provider.getBlock('latest'),
    context.accessGrants.queryFilter(
      context.accessGrants.filters.AccessGranted(null, context.patientAddress),
      0,
      'latest',
    ),
  ])
  if (!latestBlock) {
    throw new Error('Não foi possível obter o horário da blockchain.')
  }

  const grants = await Promise.all(
    events.map(async (event) => {
      const grantId = event.args.grantId
      const [grant, recordIds, doctor] = await Promise.all([
        context.accessGrants.getGrant(grantId),
        context.accessGrants.getGrantRecordIds(grantId),
        getUserProfile({
          token: context.session.token,
          address: event.args.grantee,
        }),
      ])
      const categoriesMask = Number(grant.categoriesMask)
      const permissionsMask = Number(grant.permissions)
      const status = grant.revoked
        ? 'revoked'
        : Number(grant.expiresAt) <= latestBlock.timestamp
          ? 'expired'
          : 'active'

      return {
        id: grant.id.toString(),
        professional: doctor.name,
        specialty: doctor.specialty || 'Médico',
        address: getAddress(grant.grantee),
        documents:
          recordIds.length === 0
            ? categoryLabels
                .filter((_label, category) => (categoriesMask & (1 << category)) !== 0)
                .join(', ')
            : `${recordIds.length} registro(s) selecionado(s)`,
        permissions: [
          ...(permissionsMask & 1 ? ['Visualizar'] : []),
          ...(permissionsMask & 2 ? ['Inserir e corrigir'] : []),
        ],
        expirationDate: new Date(
          Number(grant.expiresAt) * 1000,
        ).toLocaleDateString('pt-BR'),
        expiresAt: Number(grant.expiresAt),
        status,
        statusLabel: {
          active: 'Ativa',
          expired: 'Expirada',
          revoked: 'Revogada',
        }[status],
        statusTone: status === 'active' ? 'ok' : 'muted',
        createdAt: Number(grant.createdAt),
      }
    }),
  )
  return grants.sort((left, right) => right.createdAt - left.createdAt)
}

export async function loadPatientAuditEvents(knownRecords = null) {
  const context = await getPatientContext()
  const [entries, records] = await Promise.all([
    getPatientAudit({
      token: context.session.token,
      address: context.patientAddress,
    }),
    knownRecords ? Promise.resolve(knownRecords) : loadPatientRecords(),
  ])
  const recordsById = new Map(records.map((record) => [record.id, record]))
  const actorProfiles = new Map()

  for (const address of new Set(entries.map((entry) => entry.actor))) {
    actorProfiles.set(
      address,
      await getUserProfile({ token: context.session.token, address }),
    )
  }

  return entries.map((entry) => {
    const record = recordsById.get(entry.refId)
    const accessAction = entry.action === 'RecordAccessed'
      ? entry.allowed === 0
        ? 'Acesso negado'
        : 'Documento acessado'
      : {
          RecordAdded: 'Registro adicionado',
          RecordCorrected: 'Registro corrigido',
          AccessGranted: 'Acesso concedido',
          AccessRevoked: 'Acesso revogado',
        }[entry.action] || entry.action
    const resource =
      record?.description ||
      (entry.action.startsWith('Access') ? `Autorização #${entry.refId}` : `Registro #${entry.refId}`)
    const date = new Date(entry.timestamp * 1000)

    return {
      id: entry.id,
      timestamp: date,
      dateLabel: date.toLocaleString('pt-BR'),
      professional: actorProfiles.get(entry.actor)?.name || entry.actor,
      action: accessAction,
      resource,
      authorization: entry.grantId ? `Grant #${entry.grantId}` : '—',
      transaction: entry.transactionHash || '—',
      allowed: entry.allowed,
    }
  })
}

export async function decryptPatientRecord(recordId) {
  const context = await getPatientContext({ requestAccounts: true })
  const record = await context.medicalRecords.getRecord(BigInt(recordId))
  if (
    BigInt(record.id) !== BigInt(recordId) ||
    getAddress(record.patient) !== context.patientAddress
  ) {
    throw new Error('O registro não pertence ao paciente conectado.')
  }

  const category = Number(record.category)
  const categorySlug = categorySlugs[category]
  const patientIdentity = await context.healthRegistry.getIdentity(
    context.patientAddress,
  )
  if (
    patientIdentity.registeredAt === 0n ||
    BigInt(patientIdentity.role) !== 1n ||
    BigInt(patientIdentity.status) !== 2n
  ) {
    throw new Error('A carteira conectada não está validada como paciente.')
  }

  let keyPair
  let registeredPublicKey
  let dek
  let blob
  let document
  let returningDocument = false
  try {
    keyPair = await deriveKeyPair(context.signer)
    registeredPublicKey = getBytes(patientIdentity.encPublicKey)
    if (
      registeredPublicKey.length !== 32 ||
      registeredPublicKey.every((byte) => byte === 0) ||
      keyPair.publicKey.some((byte, index) => byte !== registeredPublicKey[index])
    ) {
      throw new Error('A chave desta carteira não corresponde à identidade cadastrada.')
    }

    const expectedHash = String(record.contentHash).toLowerCase()
    const [keyResult, downloadedBlob] = await Promise.all([
      getDocumentKey({ token: context.session.token, recordId }),
      getDocumentBlob({ token: context.session.token, recordId }),
    ])
    if (!keyResult) {
      throw new Error('O documento confirmado não foi encontrado na API.')
    }
    if (
      keyResult.category !== categorySlug ||
      keyResult.contentHash.toLowerCase() !== expectedHash
    ) {
      throw new Error('Os metadados do documento não correspondem à blockchain.')
    }

    blob = downloadedBlob
    const digest = new Uint8Array(await crypto.subtle.digest('SHA-256', blob))
    try {
      if (`0x${bytesToHex(digest)}` !== expectedHash) {
        throw new Error('O hash do documento baixado não corresponde à blockchain.')
      }
    } finally {
      digest.fill(0)
    }

    dek = await unwrapKey({
      wrapped: keyResult.wrappedKey,
      recipientPrivateKey: keyPair.privateKey,
      recipientAddress: context.patientAddress,
      contentHash: expectedHash,
    })
    document = await decryptBlob({
      dek,
      blob,
      patientAddress: context.patientAddress,
      category: categorySlug,
    })
    returningDocument = true
    return document
  } finally {
    keyPair?.privateKey.fill(0)
    keyPair?.publicKey.fill(0)
    registeredPublicKey?.fill(0)
    dek?.fill(0)
    blob?.fill(0)
    if (!returningDocument) document?.bytes.fill(0)
  }
}
