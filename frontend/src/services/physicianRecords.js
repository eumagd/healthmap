import { BrowserProvider, Contract, getAddress, getBytes, isAddress } from 'ethers'
import { getStoredSession } from './auth.js'
import {
  bytesToHex,
  decryptBlob,
  deriveKeyPair,
  encryptBlob,
  generateDek,
  unwrapKey,
  wrapKey,
} from './crypto.js'
import {
  confirmDocument,
  getDocumentBlob,
  getDocumentKey,
  uploadDocument,
} from './api.js'
import AccessGrantsArtifact from '../contracts/AccessGrants.json'
import HealthRegistryArtifact from '../contracts/HealthRegistry.json'
import MedicalRecordsArtifact from '../contracts/MedicalRecords.json'
import contractAddresses from '../contracts/addresses.json'

const READ = 1
const WRITE = 2
const categoryLabels = ['Exame', 'Diagnóstico', 'Prescrição']
const categoryNames = ['Exames', 'Diagnósticos', 'Prescrições']
const categorySlugs = ['exam', 'diagnosis', 'prescription']

function getDoctorSession() {
  const session = getStoredSession()
  if (!session?.token || session.role !== 'doctor' || !isAddress(session.address || '')) {
    throw new Error('Entre na conta de médico para consultar os registros.')
  }
  return session
}

async function getDoctorContext({ requestAccounts = false } = {}) {
  const session = getDoctorSession()
  if (!window.ethereum) {
    throw new Error('MetaMask não encontrada.')
  }

  const provider = new BrowserProvider(window.ethereum)
  const network = await provider.getNetwork()
  if (network.chainId !== BigInt(contractAddresses.chainId)) {
    throw new Error('Troque a MetaMask para a rede local HealthMap (chainId 31337).')
  }

  const doctorAddress = getAddress(session.address)
  let signer
  if (requestAccounts) {
    await provider.send('eth_requestAccounts', [])
    signer = await provider.getSigner()
    if (getAddress(await signer.getAddress()) !== doctorAddress) {
      throw new Error('A carteira conectada não corresponde à sessão do médico.')
    }
  }

  return {
    doctorAddress,
    provider,
    session,
    signer,
    accessGrants: new Contract(
      contractAddresses.AccessGrants,
      AccessGrantsArtifact.abi,
      provider,
    ),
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
  }
}

function normalizePatientAddress(patientAddress) {
  if (patientAddress === undefined) return null
  if (!isAddress(patientAddress)) {
    throw new Error('Endereço de paciente inválido.')
  }
  return getAddress(patientAddress)
}

async function loadActiveGrants(context, patientAddress) {
  const filter = context.accessGrants.filters.AccessGranted(
    null,
    patientAddress || null,
    context.doctorAddress,
  )
  const latestBlock = await context.provider.getBlockNumber()
  const events = await context.accessGrants.queryFilter(filter, 0, latestBlock)
  const grantIds = [...new Set(events.map((event) => event.args.grantId.toString()))]

  const grants = await Promise.all(
    grantIds.map(async (id) => {
      const grant = await context.accessGrants.getGrant(id)
      if (!(await context.accessGrants.isGrantActive(id))) return null
      const categoriesMask = Number(grant.categoriesMask)
      const permissions = Number(grant.permissions)
      return {
        id,
        patient: getAddress(grant.patient),
        categoriesMask,
        permissions,
        categoryNames: categoryNames.filter(
          (_name, category) => (categoriesMask & (1 << category)) !== 0,
        ),
        permissionNames: [
          ...(permissions & READ ? ['Leitura'] : []),
          ...(permissions & WRITE ? ['Escrita'] : []),
        ],
        expiresAt: Number(grant.expiresAt),
      }
    }),
  )

  return grants.filter(Boolean)
}

function groupGrantsByPatient(grants) {
  const patientsByAddress = new Map()
  for (const grant of grants) {
    const key = grant.patient.toLowerCase()
    if (!patientsByAddress.has(key)) {
      patientsByAddress.set(key, {
        address: grant.patient,
        grants: [],
        categories: new Set(),
        permissions: new Set(),
        canWriteCategories: new Set(),
        records: [],
      })
    }
    const patient = patientsByAddress.get(key)
    patient.grants.push(grant)

    for (let category = 0; category < categoryLabels.length; category += 1) {
      if ((grant.categoriesMask & (1 << category)) === 0) continue
      patient.categories.add(categoryNames[category])
      if ((grant.permissions & READ) !== 0) patient.permissions.add('Leitura')
      if ((grant.permissions & WRITE) !== 0) {
        patient.permissions.add('Escrita')
        patient.canWriteCategories.add(category)
      }
    }
  }

  return [...patientsByAddress.values()].map((patient) => ({
    ...patient,
    categories: [...patient.categories],
    permissions: [...patient.permissions],
    canWriteCategories: [...patient.canWriteCategories],
  }))
}

async function loadReadableRecords(context, patient) {
  const recordIds = await context.medicalRecords.getPatientRecordIds(patient.address)
  const records = await Promise.all(
    recordIds.map(async (recordId) => {
      const record = await context.medicalRecords.getRecord(recordId)
      const category = Number(record.category)
      let hasReadAccess = false
      for (const grant of patient.grants) {
        if (
          (grant.permissions & READ) === 0 ||
          (grant.categoriesMask & (1 << category)) === 0
        ) {
          continue
        }
        hasReadAccess = await context.accessGrants.checkAccess(
          grant.id,
          context.doctorAddress,
          recordId,
          category,
          READ,
        )
        if (hasReadAccess) break
      }
      if (!hasReadAccess) return null

      return {
        id: recordId.toString(),
        category,
        description: categoryLabels[category] || 'Registro',
        date: new Date(Number(record.createdAt) * 1000).toLocaleDateString('pt-BR'),
        createdAt: Number(record.createdAt),
        author: getAddress(record.author),
        contentHash: record.contentHash,
        superseded: record.superseded,
      }
    }),
  )

  return records.filter(Boolean).sort((a, b) => b.createdAt - a.createdAt)
}

export async function loadPhysicianWorkspace(
  patientAddress,
  { includeRecords = true } = {},
) {
  const normalizedPatient = normalizePatientAddress(patientAddress)
  const context = await getDoctorContext()
  const grants = await loadActiveGrants(context, normalizedPatient)
  const patients = groupGrantsByPatient(grants)

  if (includeRecords) {
    for (const patient of patients) {
      patient.records = await loadReadableRecords(context, patient)
    }
  }

  return patients
}

export async function decryptPhysicianRecord({ patientAddress, recordId }) {
  const normalizedPatient = normalizePatientAddress(patientAddress)
  const context = await getDoctorContext({ requestAccounts: true })
  const record = await context.medicalRecords.getRecord(recordId)
  if (getAddress(record.patient) !== normalizedPatient) {
    throw new Error('O registro não pertence ao paciente selecionado.')
  }

  const category = Number(record.category)
  const categorySlug = categorySlugs[category]
  if (!categorySlug) {
    throw new Error('A categoria deste registro não é válida.')
  }

  const grants = await loadActiveGrants(context, normalizedPatient)
  let hasReadAccess = false
  for (const grant of grants) {
    if (
      (grant.permissions & READ) === 0 ||
      (grant.categoriesMask & (1 << category)) === 0
    ) {
      continue
    }
    hasReadAccess = await context.accessGrants.checkAccess(
      grant.id,
      context.doctorAddress,
      recordId,
      category,
      READ,
    )
    if (hasReadAccess) break
  }
  if (!hasReadAccess) {
    throw new Error('Não há uma permissão de leitura ativa para este registro.')
  }

  const doctorIdentity = await context.healthRegistry.getIdentity(context.doctorAddress)
  if (
    doctorIdentity.registeredAt === 0n ||
    BigInt(doctorIdentity.role) !== 2n ||
    BigInt(doctorIdentity.status) !== 2n
  ) {
    throw new Error('A carteira conectada não está validada como médico.')
  }

  let keyPair
  let registeredPublicKey
  let dek
  let encryptedBlob
  let decryptedDocument
  let returningDocument = false
  try {
    keyPair = await deriveKeyPair(context.signer)
    registeredPublicKey = getBytes(doctorIdentity.encPublicKey)
    if (
      registeredPublicKey.length !== 32 ||
      registeredPublicKey.every((byte) => byte === 0) ||
      keyPair.publicKey.some((byte, index) => byte !== registeredPublicKey[index])
    ) {
      throw new Error(
        'A chave de criptografia desta carteira não corresponde à chave cadastrada para o médico.',
      )
    }

    const expectedHash = String(record.contentHash).toLowerCase()
    const [documentKey, downloadedBlob] = await Promise.all([
      getDocumentKey({
        token: context.session.token,
        recordId,
      }),
      getDocumentBlob({
        token: context.session.token,
        recordId,
      }),
    ])
    if (!documentKey) {
      throw new Error('O documento cifrado correspondente não foi encontrado.')
    }
    if (
      documentKey.recordId !== recordId.toString() ||
      documentKey.category !== categorySlug ||
      documentKey.contentHash.toLowerCase() !== expectedHash
    ) {
      throw new Error('Os metadados do documento não correspondem à blockchain.')
    }

    encryptedBlob = downloadedBlob
    const digest = new Uint8Array(await crypto.subtle.digest('SHA-256', encryptedBlob))
    try {
      if (`0x${bytesToHex(digest)}` !== expectedHash) {
        throw new Error('O hash do documento baixado não corresponde à blockchain.')
      }
    } finally {
      digest.fill(0)
    }

    dek = await unwrapKey({
      wrapped: documentKey.wrappedKey,
      recipientPrivateKey: keyPair.privateKey,
      recipientAddress: context.doctorAddress,
      contentHash: expectedHash,
    })
    decryptedDocument = await decryptBlob({
      dek,
      blob: encryptedBlob,
      patientAddress: normalizedPatient,
      category: categorySlug,
    })
    returningDocument = true
    return decryptedDocument
  } finally {
    keyPair?.privateKey.fill(0)
    keyPair?.publicKey.fill(0)
    registeredPublicKey?.fill(0)
    dek?.fill(0)
    encryptedBlob?.fill(0)
    if (!returningDocument) {
      decryptedDocument?.bytes.fill(0)
    }
  }
}

export async function submitPhysicianRecord({
  patientAddress,
  category,
  title,
  description,
}) {
  const normalizedPatient = normalizePatientAddress(patientAddress)
  const categoryId = Number(category)
  if (![1, 2].includes(categoryId)) {
    throw new Error('Selecione um diagnóstico ou uma prescrição.')
  }
  const cleanTitle = title.trim()
  const cleanDescription = description.trim()
  if (!cleanTitle || !cleanDescription) {
    throw new Error('Preencha o título e a descrição do registro.')
  }

  const context = await getDoctorContext({ requestAccounts: true })
  const hasWritePermission = await context.accessGrants.hasPermission(
    normalizedPatient,
    context.doctorAddress,
    categoryId,
    WRITE,
  )
  if (!hasWritePermission) {
    throw new Error('O paciente não concedeu permissão de escrita para esta categoria.')
  }

  const identity = await context.healthRegistry.getIdentity(normalizedPatient)
  if (identity.registeredAt === 0n || BigInt(identity.role) !== 1n) {
    throw new Error('Esta carteira não pertence a um paciente cadastrado.')
  }
  if (BigInt(identity.status) !== 2n) {
    throw new Error('O paciente ainda não está validado.')
  }

  let dek
  let patientPublicKey
  let clinicalBytes
  try {
    patientPublicKey = getBytes(identity.encPublicKey)
    if (patientPublicKey.length !== 32 || patientPublicKey.every((byte) => byte === 0)) {
      throw new Error('O paciente não possui uma chave de criptografia válida.')
    }

    const categoryName = categoryId === 1 ? 'diagnosis' : 'prescription'
    dek = generateDek()
    clinicalBytes = new TextEncoder().encode(cleanDescription)
    const { blob, contentHash } = await encryptBlob({
      dek,
      data: clinicalBytes,
      header: {
        documentType: categoryName,
        title: cleanTitle,
        createdAt: new Date().toISOString(),
        mimeType: 'text/plain',
      },
      patientAddress: normalizedPatient,
      category: categoryName,
    })
    clinicalBytes.fill(0)

    const wrappedKey = await wrapKey({
      dek,
      recipientPublicKey: patientPublicKey,
      recipientAddress: normalizedPatient,
      contentHash,
    })
    const uploaded = await uploadDocument({
      token: context.session.token,
      patient: normalizedPatient.toLowerCase(),
      category: categoryName,
      contentHash,
      blob,
    })

    const medicalRecords = context.medicalRecords.connect(context.signer)
    const transaction = await medicalRecords.addRecord(
      normalizedPatient,
      categoryId,
      contentHash,
      uploaded.storageRef,
    )
    const receipt = await transaction.wait()
    let recordId
    for (const log of receipt.logs) {
      try {
        const parsed = medicalRecords.interface.parseLog(log)
        if (parsed?.name === 'RecordAdded') {
          recordId = parsed.args.id
          break
        }
      } catch {
        continue
      }
    }

    if (recordId === undefined) {
      throw new Error('O registro foi confirmado, mas seu identificador não foi encontrado.')
    }

    try {
      await confirmDocument({
        token: context.session.token,
        documentId: uploaded.id,
        recordId,
        wrappedKey,
      })
    } catch (error) {
      throw new Error(
        `O registro #${recordId.toString()} foi gravado na blockchain, mas o documento não foi confirmado pela API: ${error.message}`,
      )
    }

    return recordId.toString()
  } finally {
    dek?.fill(0)
    patientPublicKey?.fill(0)
    clinicalBytes?.fill(0)
  }
}

async function getCorrectionRecord(context, patientAddress, recordId) {
  if (!/^[1-9]\d*$/.test(String(recordId))) {
    throw new Error('Identificador do registro inválido.')
  }
  const record = await context.medicalRecords.getRecord(BigInt(recordId))
  if (
    BigInt(record.id) !== BigInt(recordId) ||
    getAddress(record.patient) !== patientAddress
  ) {
    throw new Error('O registro original não pertence ao paciente selecionado.')
  }
  if (getAddress(record.author) !== context.doctorAddress) {
    throw new Error('Somente o autor original pode corrigir este registro.')
  }
  if (record.superseded) {
    throw new Error('Este registro já foi corrigido.')
  }

  const category = Number(record.category)
  if (![1, 2].includes(category)) {
    throw new Error('Somente diagnósticos e prescrições podem ser corrigidos.')
  }
  if (
    !(await context.accessGrants.hasPermission(
      patientAddress,
      context.doctorAddress,
      category,
      WRITE,
    ))
  ) {
    throw new Error('O paciente não concedeu permissão de escrita para esta categoria.')
  }
  return record
}

export async function loadPhysicianCorrection({ patientAddress, recordId }) {
  const normalizedPatient = normalizePatientAddress(patientAddress)
  const context = await getDoctorContext()
  const record = await getCorrectionRecord(context, normalizedPatient, recordId)
  return {
    id: record.id.toString(),
    category: Number(record.category),
    contentHash: record.contentHash,
    createdAt: Number(record.createdAt),
    replaces: record.replaces.toString(),
  }
}

export async function submitPhysicianCorrection({
  patientAddress,
  recordId,
  reason,
  correctedText,
}) {
  const normalizedPatient = normalizePatientAddress(patientAddress)
  const cleanReason = reason.trim()
  const cleanText = correctedText.trim()
  if (!cleanReason || !cleanText) {
    throw new Error('Informe o motivo e o conteúdo corrigido.')
  }

  const context = await getDoctorContext({ requestAccounts: true })
  const original = await getCorrectionRecord(context, normalizedPatient, recordId)
  const patientIdentity = await context.healthRegistry.getIdentity(normalizedPatient)
  if (
    patientIdentity.registeredAt === 0n ||
    BigInt(patientIdentity.role) !== 1n ||
    BigInt(patientIdentity.status) !== 2n
  ) {
    throw new Error('O paciente não está validado na blockchain.')
  }

  const patientPublicKey = getBytes(patientIdentity.encPublicKey)
  if (patientPublicKey.length !== 32 || patientPublicKey.every((byte) => byte === 0)) {
    patientPublicKey.fill(0)
    throw new Error('O paciente não possui uma chave de criptografia válida.')
  }

  const categoryName = categorySlugs[Number(original.category)]
  let dek
  let clinicalBytes
  try {
    dek = generateDek()
    clinicalBytes = new TextEncoder().encode(cleanText)
    const { blob, contentHash } = await encryptBlob({
      dek,
      data: clinicalBytes,
      header: {
        documentType: categoryName,
        title: `Correção do registro #${recordId}`,
        reason: cleanReason,
        replaces: String(recordId),
        createdAt: new Date().toISOString(),
        mimeType: 'text/plain',
      },
      patientAddress: normalizedPatient,
      category: categoryName,
    })
    clinicalBytes.fill(0)

    const wrappedKey = await wrapKey({
      dek,
      recipientPublicKey: patientPublicKey,
      recipientAddress: normalizedPatient,
      contentHash,
    })
    const uploaded = await uploadDocument({
      token: context.session.token,
      patient: normalizedPatient.toLowerCase(),
      category: categoryName,
      contentHash,
      blob,
    })
    const medicalRecords = context.medicalRecords.connect(context.signer)
    const transaction = await medicalRecords.correctRecord(
      BigInt(recordId),
      contentHash,
      uploaded.storageRef,
    )
    const receipt = await transaction.wait()
    if (!receipt || receipt.status !== 1) {
      throw new Error('A transação de correção não foi confirmada na blockchain.')
    }

    let correctionId
    for (const log of receipt.logs) {
      try {
        const parsed = medicalRecords.interface.parseLog(log)
        if (
          parsed?.name === 'RecordAdded' &&
          BigInt(parsed.args.replaces) === BigInt(recordId)
        ) {
          correctionId = parsed.args.id
          break
        }
      } catch {
        continue
      }
    }
    if (correctionId === undefined) {
      throw new Error('A correção foi gravada, mas seu identificador não foi encontrado.')
    }

    try {
      await confirmDocument({
        token: context.session.token,
        documentId: uploaded.id,
        recordId: correctionId,
        wrappedKey,
      })
    } catch (error) {
      throw new Error(
        `A correção #${correctionId.toString()} foi gravada na blockchain, mas o documento não foi confirmado pela API: ${error.message}`,
      )
    }
    return correctionId.toString()
  } finally {
    dek?.fill(0)
    patientPublicKey.fill(0)
    clinicalBytes?.fill(0)
  }
}

export async function hasPhysicianReadAccess({ patientAddress, recordId }) {
  const normalizedPatient = normalizePatientAddress(patientAddress)
  const context = await getDoctorContext()
  const record = await context.medicalRecords.getRecord(BigInt(recordId))
  if (
    BigInt(record.id) !== BigInt(recordId) ||
    getAddress(record.patient) !== normalizedPatient
  ) {
    return false
  }
  const grants = await loadActiveGrants(context, normalizedPatient)
  for (const grant of grants) {
    if ((grant.permissions & READ) === 0) continue
    if (
      await context.accessGrants.checkAccess(
        grant.id,
        context.doctorAddress,
        BigInt(recordId),
        record.category,
        READ,
      )
    ) {
      return true
    }
  }
  return false
}
