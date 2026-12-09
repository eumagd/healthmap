import express from 'express'
import crypto from 'node:crypto'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { Contract, JsonRpcProvider, getAddress, verifyMessage } from 'ethers'
import { openDatabase } from './db/database.js'
import { LocalStorageProvider } from './storage/local-storage-provider.js'
import { isValidCnpj, isValidCpf, isValidEmail, normalizeDigits } from './validation.js'

const currentDir = path.dirname(fileURLToPath(import.meta.url))
const DEFAULT_MAX_BLOB_BYTES = 26 * 1024 * 1024

const roleMap = {
  patient: 1,
  doctor: 2,
  lab: 3,
}

const categoryMap = {
  exam: 0n,
  diagnosis: 1n,
  prescription: 2n,
}

const uuidV4Pattern =
  /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i

function isUuidV4(value) {
  return typeof value === 'string' && uuidV4Pattern.test(value)
}

function decodeBase64(value, expectedLength) {
  if (
    typeof value !== 'string' ||
    !/^(?:[A-Za-z0-9+/]{4})*(?:[A-Za-z0-9+/]{2}==|[A-Za-z0-9+/]{3}=)?$/.test(value)
  ) {
    return null
  }
  const decoded = Buffer.from(value, 'base64')
  if (decoded.length !== expectedLength || decoded.toString('base64') !== value) {
    return null
  }
  return value
}

function isUint256Id(value) {
  return (
    typeof value === 'string' &&
    /^[1-9]\d*$/.test(value) &&
    value.length <= 78 &&
    BigInt(value) <= (1n << 256n) - 1n
  )
}

function isValidWrappedKey(wrappedKey) {
  return (
    wrappedKey &&
    typeof wrappedKey === 'object' &&
    !Array.isArray(wrappedKey) &&
    wrappedKey.v === 1 &&
    decodeBase64(wrappedKey.ephemeralPub, 32) &&
    decodeBase64(wrappedKey.iv, 12) &&
    decodeBase64(wrappedKey.wrappedKey, 48)
  )
}

export function createApp({
  db = openDatabase(),
  chainProvider,
  registry: registryOverride,
  medicalRecords: medicalRecordsOverride,
  accessGrants: accessGrantsOverride,
  storage = new LocalStorageProvider(),
  maxBlobBytes = Number(process.env.MAX_BLOB_BYTES || DEFAULT_MAX_BLOB_BYTES),
  now = () => Date.now(),
  nonceTtlSeconds = 600,
  sessionTtlMs = 8 * 60 * 60 * 1000,
} = {}) {
  if (!Number.isSafeInteger(maxBlobBytes) || maxBlobBytes <= 0) {
    throw new Error('MAX_BLOB_BYTES deve ser um inteiro positivo.')
  }

  const app = express()
  const sessions = new Map()
  const frontendOrigin = process.env.FRONTEND_ORIGIN || 'http://localhost:5173'
  app.use(express.json({ limit: '100kb' }))
  app.use((req, res, next) => {
    res.vary('Origin')
    if (req.get('Origin') === frontendOrigin) {
      res.setHeader('Access-Control-Allow-Origin', frontendOrigin)
      res.setHeader(
        'Access-Control-Allow-Headers',
        'Authorization, Content-Type, X-Patient, X-Category, X-Content-Hash',
      )
      res.setHeader('Access-Control-Allow-Methods', 'GET,POST,OPTIONS')
    }
    if (req.method === 'OPTIONS') {
      res.sendStatus(204)
      return
    }
    next()
  })

  const rpcUrl = process.env.HEALTHMAP_RPC_URL || 'http://127.0.0.1:8545'
  const provider = chainProvider || new JsonRpcProvider(rpcUrl)
  let registry = registryOverride || null
  let medicalRecords = medicalRecordsOverride || null
  let accessGrants = accessGrantsOverride || null

  if (!registry || !medicalRecords || !accessGrants) try {
    const addressesPath = path.join(currentDir, 'chain', 'addresses.json')
    const addresses = JSON.parse(fs.readFileSync(addressesPath, 'utf8'))
    if (!registry) {
      const artifact = JSON.parse(
        fs.readFileSync(path.join(currentDir, 'chain', 'HealthRegistry.json'), 'utf8'),
      )
      registry = new Contract(addresses.HealthRegistry, artifact.abi, provider)
    }
    if (!medicalRecords) {
      const artifact = JSON.parse(
        fs.readFileSync(path.join(currentDir, 'chain', 'MedicalRecords.json'), 'utf8'),
      )
      medicalRecords = new Contract(addresses.MedicalRecords, artifact.abi, provider)
    }
    if (!accessGrants) {
      const artifact = JSON.parse(
        fs.readFileSync(path.join(currentDir, 'chain', 'AccessGrants.json'), 'utf8'),
      )
      accessGrants = new Contract(addresses.AccessGrants, artifact.abi, provider)
    }
  } catch {
    if (!registryOverride) registry = null
    if (!medicalRecordsOverride) medicalRecords = null
    if (!accessGrantsOverride) accessGrants = null
  }

  app.get('/api/health', (_req, res) => {
    res.json({ status: 'ok', blockchainConfigured: registry !== null })
  })

  function normalizeAddress(address) {
    try {
      return getAddress(address).toLowerCase()
    } catch {
      return null
    }
  }

  function getBearerAddress(req) {
    const authorization = req.headers.authorization || ''
    if (!authorization.startsWith('Bearer ')) return null
    const session = sessions.get(authorization.slice(7))
    if (!session || session.expiresAt <= now()) {
      if (session) sessions.delete(authorization.slice(7))
      return null
    }
    return session
  }

  function requireSession(req, res, next) {
    const session = getBearerAddress(req)
    if (!session) {
      res.status(401).json({ error: 'Autenticação necessária.' })
      return
    }
    req.auth = session
    next()
  }

  function requireRoles(...roles) {
    return (req, res, next) => {
      if (!req.auth || !roles.includes(req.auth.role)) {
        res.status(403).json({ error: 'Perfil sem permissão para esta operação.' })
        return
      }
      next()
    }
  }

  app.post('/api/auth/nonce', (req, res) => {
    const address = normalizeAddress(req.body.address)
    if (!address) {
      res.status(400).json({ error: 'Endereço de carteira inválido.' })
      return
    }

    const nonce = crypto.randomBytes(32).toString('hex')
    const expiresAt = Math.floor(now() / 1000) + nonceTtlSeconds
    const message =
      `HealthMap login\nEndereco: ${address}\nNonce: ${nonce}\nExpira em: ${expiresAt}`

    db.prepare('DELETE FROM nonces WHERE expires_at <= ? OR used_at IS NOT NULL')
      .run(Math.floor(now() / 1000))

    db.prepare(`
      INSERT INTO nonces (nonce, address, message, expires_at)
      VALUES (?, ?, ?, ?)
    `).run(nonce, address, message, expiresAt)

    res.json({ nonce, message, expiresAt })
  })

  app.post('/api/auth/verify', async (req, res) => {
    const address = normalizeAddress(req.body.address)
    const nonce = String(req.body.nonce || '')
    const signature = String(req.body.signature || '')
    const requestedRole = req.body.role

    if (!address || !nonce || !signature) {
      res.status(400).json({ error: 'Carteira, nonce e assinatura são obrigatórios.' })
      return
    }
    if (requestedRole !== 'admin' && !roleMap[requestedRole]) {
      res.status(400).json({ error: 'Perfil inválido.' })
      return
    }
    if (!registry) {
      res.status(503).json({ error: 'A blockchain local não está configurada.' })
      return
    }

    const nonceRow = db.prepare(`
      SELECT nonce, address, message, expires_at, used_at
      FROM nonces
      WHERE nonce = ?
    `).get(nonce)

    if (
      !nonceRow ||
      nonceRow.address !== address ||
      nonceRow.used_at !== null ||
      nonceRow.expires_at <= Math.floor(now() / 1000)
    ) {
      res.status(401).json({ error: 'Nonce inválido, expirado ou já utilizado.' })
      return
    }

    try {
      const signer = verifyMessage(nonceRow.message, signature)
      if (signer.toLowerCase() !== address) {
        res.status(401).json({ error: 'A assinatura não pertence à carteira informada.' })
        return
      }

      if (requestedRole === 'admin') {
        const owner = await registry.owner()
        if (owner.toLowerCase() !== address) {
          res.status(403).json({ error: 'Esta carteira não é a conta administradora.' })
          return
        }

        db.prepare('UPDATE nonces SET used_at = ? WHERE nonce = ?')
          .run(Math.floor(now() / 1000), nonce)

        const token = crypto.randomBytes(32).toString('hex')
        sessions.set(token, {
          token,
          address,
          role: 'admin',
          expiresAt: now() + sessionTtlMs,
        })

        res.json({
          token,
          address,
          role: 'admin',
          identityStatus: 'validated',
          name: 'Administrador',
          expiresAt: sessions.get(token).expiresAt,
        })
        return
      }

      const identity = await registry.getIdentity(address)
      if (
        identity.registeredAt === 0n ||
        identity.role !== BigInt(roleMap[requestedRole]) ||
        ![1n, 2n].includes(identity.status) ||
        (identity.status === 1n && requestedRole === 'patient')
      ) {
        res.status(403).json({
          error: 'Identidade não validada ou perfil incompatível com a carteira.',
        })
        return
      }

      const identityStatus = identity.status === 1n ? 'pending' : 'validated'
      const user = db.prepare(`
        SELECT address, role, name, email, crm, specialty, cnpj
        FROM users
        WHERE address = ? AND role = ?
      `).get(address, requestedRole)

      if (!user) {
        res.status(404).json({ error: 'Usuário não cadastrado para este perfil.' })
        return
      }

      db.prepare('UPDATE nonces SET used_at = ? WHERE nonce = ?')
        .run(Math.floor(now() / 1000), nonce)

      const token = crypto.randomBytes(32).toString('hex')
      sessions.set(token, {
        token,
        address,
        role: requestedRole,
        expiresAt: now() + sessionTtlMs,
      })

      res.json({
        token,
        address,
        role: requestedRole,
        identityStatus,
        name: user.name,
        crm: user.crm,
        specialty: user.specialty,
        cnpj: user.cnpj,
        expiresAt: sessions.get(token).expiresAt,
      })
    } catch {
      res.status(401).json({ error: 'Assinatura inválida.' })
    }
  })

  app.get('/api/auth/me', requireSession, async (req, res) => {
    if (!registry) {
      res.status(503).json({ error: 'A blockchain local não está configurada.' })
      return
    }

    try {
      if (req.auth.role === 'admin') {
        const owner = await registry.owner()
        if (owner.toLowerCase() !== req.auth.address) {
          sessions.delete(req.auth.token)
          res.status(403).json({ error: 'A conta administradora foi alterada.' })
          return
        }
        res.json({
          address: req.auth.address,
          role: 'admin',
          name: 'Administrador',
          identityStatus: 'validated',
          expiresAt: req.auth.expiresAt,
        })
        return
      }

      const identity = await registry.getIdentity(req.auth.address)
      if (
        identity.registeredAt === 0n ||
        identity.role !== BigInt(roleMap[req.auth.role]) ||
        ![1n, 2n].includes(identity.status) ||
        (identity.status === 1n && req.auth.role === 'patient')
      ) {
        res.status(403).json({ error: 'A identidade não está mais autorizada.' })
        return
      }

      const identityStatus = identity.status === 1n ? 'pending' : 'validated'
      const user = db.prepare(`
        SELECT address, role, name, email, crm, specialty, cnpj
        FROM users
        WHERE address = ? AND role = ?
      `).get(req.auth.address, req.auth.role)

      if (!user) {
        sessions.delete(req.auth.token)
        res.status(404).json({ error: 'Usuário não encontrado.' })
        return
      }
      res.json({
        ...user,
        identityStatus,
        expiresAt: req.auth.expiresAt,
      })
    } catch {
      res.status(502).json({ error: 'Não foi possível validar a identidade na blockchain.' })
    }
  })

  app.post('/api/auth/logout', requireSession, (req, res) => {
    const authorization = req.headers.authorization || ''
    sessions.delete(authorization.slice(7))
    res.status(204).send()
  })

  async function getIdentity(address) {
    if (!registry) {
      return { error: 'A blockchain local não está configurada.', status: 503 }
    }
    try {
      return { identity: await registry.getIdentity(address) }
    } catch {
      return {
        error: 'Não foi possível validar a identidade na blockchain.',
        status: 502,
      }
    }
  }

  function isValidatedIdentity(identity, role) {
    return identity.registeredAt !== 0n &&
      identity.role === BigInt(roleMap[role]) &&
      identity.status === 2n
  }

  app.post(
    '/api/documents',
    requireSession,
    requireRoles('lab', 'doctor'),
    express.raw({
      type: 'application/octet-stream',
      limit: maxBlobBytes,
      inflate: false,
    }),
    async (req, res) => {
      if (!req.is('application/octet-stream') || !Buffer.isBuffer(req.body)) {
        res.status(400).json({ error: 'O corpo deve ser um blob application/octet-stream.' })
        return
      }

      const patient = normalizeAddress(req.get('X-Patient'))
      const category = req.get('X-Category')
      const suppliedHash = req.get('X-Content-Hash')
      if (!patient) {
        res.status(400).json({ error: 'Endereço do paciente inválido.' })
        return
      }
      if (!Object.hasOwn(categoryMap, category)) {
        res.status(400).json({ error: 'Categoria inválida.' })
        return
      }
      if (!/^0x[0-9a-fA-F]{64}$/.test(suppliedHash || '')) {
        res.status(400).json({ error: 'Hash do conteúdo inválido.' })
        return
      }
      if (
        (req.auth.role === 'lab' && category !== 'exam') ||
        (req.auth.role === 'doctor' && category === 'exam')
      ) {
        res.status(403).json({ error: 'Perfil sem permissão para esta categoria.' })
        return
      }
      if (req.body.length < 29 || req.body[0] !== 0x01) {
        res.status(400).json({ error: 'O blob cifrado possui formato ou versão inválida.' })
        return
      }

      const uploaderResult = await getIdentity(req.auth.address)
      if (uploaderResult.error) {
        res.status(uploaderResult.status).json({ error: uploaderResult.error })
        return
      }
      if (!isValidatedIdentity(uploaderResult.identity, req.auth.role)) {
        res.status(403).json({ error: 'A identidade do remetente não está validada.' })
        return
      }

      const patientResult = await getIdentity(patient)
      if (patientResult.error) {
        res.status(patientResult.status).json({ error: patientResult.error })
        return
      }
      if (patientResult.identity.registeredAt === 0n) {
        res.status(404).json({ error: 'Paciente não encontrado na blockchain.' })
        return
      }
      if (!isValidatedIdentity(patientResult.identity, 'patient')) {
        res.status(403).json({ error: 'O paciente não está validado na blockchain.' })
        return
      }

      if (req.auth.role === 'doctor') {
        if (!accessGrants) {
          res.status(503).json({ error: 'O contrato de permissões não está configurado.' })
          return
        }

        let hasWritePermission
        try {
          hasWritePermission = await accessGrants.hasPermission(
            patient,
            req.auth.address,
            categoryMap[category],
            2,
          )
        } catch {
          res.status(502).json({ error: 'Não foi possível validar a permissão do médico.' })
          return
        }
        if (!hasWritePermission) {
          res.status(403).json({ error: 'O médico não possui permissão de escrita para esta categoria.' })
          return
        }
      }

      const contentHash =
        `0x${crypto.createHash('sha256').update(req.body).digest('hex')}`
      if (contentHash !== suppliedHash.toLowerCase()) {
        res.status(400).json({ error: 'O hash declarado não corresponde ao blob.' })
        return
      }
      if (db.prepare('SELECT 1 FROM documents WHERE content_hash = ?').get(contentHash)) {
        res.status(409).json({ error: 'Já existe um documento com este hash.' })
        return
      }

      const id = crypto.randomUUID()
      let storageRef
      try {
        storageRef = await storage.put(id, req.body)
      } catch {
        res.status(500).json({ error: 'Não foi possível armazenar o blob cifrado.' })
        return
      }

      try {
        db.transaction(() => {
          if (db.prepare('SELECT 1 FROM documents WHERE content_hash = ?').get(contentHash)) {
            const error = new Error('Hash duplicado.')
            error.code = 'DOCUMENT_HASH_CONFLICT'
            throw error
          }
          db.prepare(`
            INSERT INTO documents (
              id, record_id, patient, uploader, category, storage_ref,
              content_hash, mime, size, status
            ) VALUES (?, NULL, ?, ?, ?, ?, ?, 'application/octet-stream', ?, 'pending')
          `).run(
            id,
            patient,
            req.auth.address,
            category,
            storageRef,
            contentHash,
            req.body.length,
          )
        }).immediate()
      } catch (error) {
        try {
          await storage.remove(storageRef)
        } catch {
          res.status(500).json({ error: 'Não foi possível concluir o armazenamento do documento.' })
          return
        }
        if (error?.code === 'DOCUMENT_HASH_CONFLICT') {
          res.status(409).json({ error: 'Já existe um documento com este hash.' })
          return
        }
        res.status(500).json({ error: 'Não foi possível registrar o documento.' })
        return
      }

      res.status(201).json({ id, storageRef, contentHash, size: req.body.length })
    },
  )

  app.post('/api/documents/:id/confirm', requireSession, async (req, res) => {
    if (!isUuidV4(req.params.id)) {
      res.status(400).json({ error: 'Identificador de documento inválido.' })
      return
    }

    const { recordId, wrappedKey } = req.body || {}
    if (!isUint256Id(recordId)) {
      res.status(400).json({ error: 'Identificador do registro on-chain inválido.' })
      return
    }
    if (!isValidWrappedKey(wrappedKey)) {
      res.status(400).json({ error: 'Chave embrulhada inválida.' })
      return
    }

    const document = db.prepare(`
      SELECT id, record_id, patient, uploader, category, storage_ref, content_hash, status
      FROM documents
      WHERE id = ?
    `).get(req.params.id)
    if (!document) {
      res.status(404).json({ error: 'Documento não encontrado.' })
      return
    }
    if (document.uploader !== req.auth.address) {
      res.status(403).json({ error: 'Somente o remetente pode confirmar o documento.' })
      return
    }
    if (document.status === 'confirmed') {
      if (document.record_id === BigInt(recordId).toString()) {
        res.status(200).json({
          id: document.id,
          recordId: document.record_id,
          status: document.status,
        })
      } else {
        res.status(409).json({ error: 'O documento já foi confirmado com outro registro.' })
      }
      return
    }
    if (document.status !== 'pending') {
      res.status(409).json({ error: 'O documento não está pendente de confirmação.' })
      return
    }

    const uploaderResult = await getIdentity(req.auth.address)
    if (uploaderResult.error) {
      res.status(uploaderResult.status).json({ error: uploaderResult.error })
      return
    }
    if (!isValidatedIdentity(uploaderResult.identity, req.auth.role)) {
      res.status(403).json({ error: 'A identidade do remetente não está validada.' })
      return
    }
    if (!medicalRecords) {
      res.status(503).json({ error: 'O contrato de registros médicos não está configurado.' })
      return
    }

    let record
    try {
      record = await medicalRecords.getRecord(recordId)
    } catch {
      res.status(502).json({ error: 'Não foi possível consultar o registro na blockchain.' })
      return
    }
    if (!record || BigInt(record.id) === 0n) {
      res.status(404).json({ error: 'Registro não encontrado na blockchain.' })
      return
    }
    if (
      normalizeAddress(record.author) !== document.uploader ||
      normalizeAddress(record.patient) !== document.patient ||
      BigInt(record.category) !== categoryMap[document.category] ||
      String(record.contentHash).toLowerCase() !== document.content_hash ||
      String(record.storageRef) !== document.storage_ref
    ) {
      res.status(400).json({ error: 'O registro on-chain não corresponde ao documento.' })
      return
    }

    try {
      db.transaction(() => {
        const currentDocument = db.prepare(`
          SELECT record_id, status
          FROM documents
          WHERE id = ?
        `).get(document.id)
        if (currentDocument.status === 'confirmed') {
          if (currentDocument.record_id === BigInt(recordId).toString()) return
          const error = new Error('Registro divergente.')
          error.code = 'DOCUMENT_ALREADY_CONFIRMED'
          throw error
        }

        db.prepare(`
          INSERT INTO wrapped_keys (
            document_id, recipient, ephemeral_pub, iv, wrapped_key, grant_id
          ) VALUES (?, ?, ?, ?, ?, NULL)
        `).run(
          document.id,
          document.patient,
          wrappedKey.ephemeralPub,
          wrappedKey.iv,
          wrappedKey.wrappedKey,
        )
        db.prepare(`
          UPDATE documents
          SET record_id = ?, status = 'confirmed', confirmed_at = unixepoch()
          WHERE id = ? AND status = 'pending'
        `).run(BigInt(recordId).toString(), document.id)
      }).immediate()
    } catch (error) {
      if (
        error?.code === 'SQLITE_CONSTRAINT_UNIQUE' ||
        error?.code === 'SQLITE_CONSTRAINT_PRIMARYKEY'
      ) {
        res.status(409).json({ error: 'Este registro já está associado a outro documento.' })
        return
      }
      if (error?.code === 'DOCUMENT_ALREADY_CONFIRMED') {
        res.status(409).json({ error: 'O documento já foi confirmado com outro registro.' })
        return
      }
      res.status(500).json({ error: 'Não foi possível confirmar o documento.' })
      return
    }

    res.status(200).json({
      id: document.id,
      recordId: BigInt(recordId).toString(),
      status: 'confirmed',
    })
  })

  async function loadConfirmedDocument(recordId, res) {
    if (!isUint256Id(recordId)) {
      res.status(400).json({ error: 'Identificador do registro on-chain inválido.' })
      return null
    }

    const document = db.prepare(`
      SELECT id, record_id, patient, category, storage_ref, content_hash, status
      FROM documents
      WHERE record_id = ? AND status = 'confirmed'
    `).get(BigInt(recordId).toString())
    if (!document) {
      res.status(404).json({
        code: 'DOCUMENT_NOT_FOUND',
        error: 'Documento confirmado não encontrado.',
      })
      return null
    }
    if (!medicalRecords) {
      res.status(503).json({ error: 'O contrato de registros médicos não está configurado.' })
      return null
    }

    let record
    try {
      record = await medicalRecords.getRecord(recordId)
    } catch {
      res.status(502).json({ error: 'Não foi possível consultar o registro na blockchain.' })
      return null
    }
    if (
      !record ||
      BigInt(record.id) !== BigInt(recordId) ||
      normalizeAddress(record.patient) !== document.patient ||
      BigInt(record.category) !== categoryMap[document.category] ||
      String(record.contentHash).toLowerCase() !== document.content_hash ||
      String(record.storageRef) !== document.storage_ref
    ) {
      res.status(409).json({ error: 'O documento não corresponde ao registro da blockchain.' })
      return null
    }

    return { document, record }
  }

  async function validatePatientDocumentOwner(address, document, res) {
    if (address !== document.patient) {
      res.status(403).json({ error: 'Somente o paciente pode acessar a chave original.' })
      return false
    }
    const result = await getIdentity(address)
    if (result.error) {
      res.status(result.status).json({ error: result.error })
      return false
    }
    if (!isValidatedIdentity(result.identity, 'patient')) {
      res.status(403).json({ error: 'A identidade do paciente não está validada.' })
      return false
    }
    return true
  }

  async function getActiveReadGrant(document, record, doctorAddress, res) {
    if (!accessGrants) {
      res.status(503).json({ error: 'O contrato de permissões não está configurado.' })
      return null
    }

    let events
    try {
      const filter = accessGrants.filters.AccessGranted(
        null,
        document.patient,
        doctorAddress,
      )
      const latestBlock = await provider.getBlockNumber()
      events = await accessGrants.queryFilter(filter, 0, latestBlock)
    } catch {
      res.status(502).json({ error: 'Não foi possível consultar as autorizações na blockchain.' })
      return null
    }

    try {
      for (const event of events) {
        const grantId = event.args.grantId
        if (!(await accessGrants.isGrantActive(grantId))) continue
        const allowed = await accessGrants.checkAccess(
          grantId,
          doctorAddress,
          record.id,
          record.category,
          1,
        )
        if (allowed) return grantId.toString()
      }
    } catch {
      res.status(502).json({ error: 'Não foi possível validar a permissão de leitura.' })
      return null
    }

    res.status(403).json({ error: 'Não há permissão de leitura ativa para este registro.' })
    return null
  }

  async function authorizeDocumentRead(req, document, record, res) {
    if (req.auth.role === 'patient') {
      const isOwner = await validatePatientDocumentOwner(
        req.auth.address,
        document,
        res,
      )
      return isOwner ? { recipient: req.auth.address, grantId: null } : null
    }
    if (req.auth.role !== 'doctor') {
      res.status(403).json({ error: 'Perfil sem permissão para acessar documentos.' })
      return null
    }

    const grantId = await getActiveReadGrant(
      document,
      record,
      req.auth.address,
      res,
    )
    return grantId ? { recipient: req.auth.address, grantId } : null
  }

  app.get(
    '/api/documents/:recordId/key',
    requireSession,
    requireRoles('patient', 'doctor'),
    async (req, res) => {
      const loaded = await loadConfirmedDocument(req.params.recordId, res)
      if (!loaded) return
      const access = await authorizeDocumentRead(
        req,
        loaded.document,
        loaded.record,
        res,
      )
      if (!access) return

      const key = db.prepare(`
        SELECT ephemeral_pub, iv, wrapped_key
        FROM wrapped_keys
        WHERE document_id = ? AND recipient = ?
      `).get(loaded.document.id, access.recipient)
      if (!key) {
        res.status(404).json({
          code: 'DOCUMENT_KEY_NOT_SHARED',
          error: 'A chave deste documento ainda não foi compartilhada com esta carteira.',
        })
        return
      }

      res.setHeader('Cache-Control', 'no-store')
      res.json({
        recordId: loaded.document.record_id,
        category: loaded.document.category,
        contentHash: loaded.document.content_hash,
        wrappedKey: {
          v: 1,
          ephemeralPub: key.ephemeral_pub,
          iv: key.iv,
          wrappedKey: key.wrapped_key,
        },
      })
    },
  )

  app.get(
    '/api/documents/:recordId/blob',
    requireSession,
    requireRoles('patient', 'doctor'),
    async (req, res) => {
      const loaded = await loadConfirmedDocument(req.params.recordId, res)
      if (!loaded) return
      const access = await authorizeDocumentRead(
        req,
        loaded.document,
        loaded.record,
        res,
      )
      if (!access) return

      const hasWrappedKey = db.prepare(`
        SELECT 1
        FROM wrapped_keys
        WHERE document_id = ? AND recipient = ?
      `).get(loaded.document.id, access.recipient)
      if (!hasWrappedKey) {
        res.status(404).json({
          code: 'DOCUMENT_KEY_NOT_SHARED',
          error: 'A chave deste documento ainda não foi compartilhada com esta carteira.',
        })
        return
      }

      let blob
      try {
        blob = await storage.get(loaded.document.storage_ref)
      } catch {
        res.status(500).json({ error: 'Não foi possível recuperar o documento cifrado.' })
        return
      }
      if (!Buffer.isBuffer(blob)) {
        res.status(404).json({ error: 'O arquivo cifrado não foi encontrado.' })
        return
      }

      res.setHeader('Cache-Control', 'no-store')
      res.setHeader('Content-Type', 'application/octet-stream')
      res.setHeader('X-Content-Hash', loaded.document.content_hash)
      res.send(blob)
    },
  )

  app.post(
    '/api/documents/:recordId/share',
    requireSession,
    requireRoles('patient'),
    async (req, res) => {
      const loaded = await loadConfirmedDocument(req.params.recordId, res)
      if (!loaded) return
      const { grantId, wrappedKey } = req.body || {}
      if (!isUint256Id(grantId)) {
        res.status(400).json({ error: 'Identificador da autorização inválido.' })
        return
      }
      if (!isValidWrappedKey(wrappedKey)) {
        res.status(400).json({ error: 'Chave embrulhada inválida.' })
        return
      }
      if (
        !(await validatePatientDocumentOwner(
          req.auth.address,
          loaded.document,
          res,
        ))
      ) {
        return
      }
      if (!accessGrants) {
        res.status(503).json({ error: 'O contrato de permissões não está configurado.' })
        return
      }

      let grant
      let isGrantActive
      try {
        isGrantActive = await accessGrants.isGrantActive(grantId)
      } catch {
        res.status(502).json({ error: 'Não foi possível consultar a autorização na blockchain.' })
        return
      }
      if (!isGrantActive) {
        res.status(403).json({ error: 'A autorização não está ativa.' })
        return
      }
      try {
        grant = await accessGrants.getGrant(grantId)
      } catch {
        res.status(502).json({ error: 'Não foi possível consultar a autorização na blockchain.' })
        return
      }
      const recipient = normalizeAddress(grant?.grantee)
      if (!grant || normalizeAddress(grant.patient) !== loaded.document.patient || !recipient) {
        res.status(403).json({ error: 'A autorização não pertence a este paciente.' })
        return
      }

      let hasReadAccess
      try {
        hasReadAccess = await accessGrants.checkAccess(
          grantId,
          recipient,
          loaded.record.id,
          loaded.record.category,
          1,
        )
      } catch {
        res.status(502).json({ error: 'Não foi possível validar o escopo da autorização.' })
        return
      }
      if (!hasReadAccess) {
        res.status(403).json({ error: 'A autorização não permite ler este registro.' })
        return
      }

      try {
        db.prepare(`
          INSERT INTO wrapped_keys (
            document_id, recipient, ephemeral_pub, iv, wrapped_key, grant_id
          ) VALUES (?, ?, ?, ?, ?, ?)
          ON CONFLICT(document_id, recipient) DO UPDATE SET
            ephemeral_pub = excluded.ephemeral_pub,
            iv = excluded.iv,
            wrapped_key = excluded.wrapped_key,
            grant_id = excluded.grant_id,
            created_at = unixepoch()
        `).run(
          loaded.document.id,
          recipient,
          wrappedKey.ephemeralPub,
          wrappedKey.iv,
          wrappedKey.wrappedKey,
          BigInt(grantId).toString(),
        )
      } catch {
        res.status(500).json({ error: 'Não foi possível compartilhar a chave do documento.' })
        return
      }

      res.status(201).json({
        recordId: loaded.document.record_id,
        grantId: BigInt(grantId).toString(),
        recipient,
        status: 'shared',
      })
    },
  )

  function parseUserPayload(req, res) {
    const { address, role, name, email, document, crm, specialty } = req.body

    if (!registry) {
      res.status(503).json({ error: 'A blockchain local não está configurada.' })
      return null
    }

    let normalizedAddress
    try {
      normalizedAddress = getAddress(address).toLowerCase()
    } catch {
      res.status(400).json({ error: 'Endereço de carteira inválido.' })
      return null
    }

    if (!roleMap[role]) {
      res.status(400).json({ error: 'Perfil inválido.' })
      return null
    }
    if (!String(name || '').trim()) {
      res.status(400).json({ error: 'Nome obrigatório.' })
      return null
    }
    if (!isValidEmail(email)) {
      res.status(400).json({ error: 'E-mail inválido.' })
      return null
    }

    const digits = normalizeDigits(document)
    let cpf = null
    let cnpj = null
    if (role === 'lab') {
      if (!isValidCnpj(digits)) {
        res.status(400).json({ error: 'CNPJ inválido.' })
        return null
      }
      cnpj = digits
    } else {
      if (!isValidCpf(digits)) {
        res.status(400).json({ error: 'CPF inválido.' })
        return null
      }
      cpf = digits
    }

    if (role === 'doctor' && (!String(crm || '').trim() || !String(specialty || '').trim())) {
      res.status(400).json({ error: 'CRM e especialidade são obrigatórios para médicos.' })
      return null
    }

    return {
      address: normalizedAddress,
      role,
      name: String(name).trim(),
      email: String(email).trim(),
      cpf,
      cnpj,
      crm: role === 'doctor' ? String(crm).trim() : null,
      specialty: role === 'doctor' ? String(specialty).trim() : null,
    }
  }

  app.post('/api/users/validate', async (req, res) => {
    const payload = parseUserPayload(req, res)
    if (!payload) return

    const existingUser = db.prepare(`
      SELECT address, role
      FROM users
      WHERE address = ? OR cpf = ? OR cnpj = ?
    `).get(payload.address, payload.cpf, payload.cnpj)

    if (existingUser) {
      res.status(409).json({
        error: existingUser.address === payload.address
          ? 'Esta carteira já possui um cadastro.'
          : 'CPF ou CNPJ já cadastrado.',
      })
      return
    }

    try {
      const identity = await registry.getIdentity(payload.address)
      if (identity.registeredAt !== 0n) {
        if (identity.status === 3n) {
          res.status(403).json({ error: 'A identidade desta carteira está suspensa.' })
          return
        }
        if (identity.role !== BigInt(roleMap[payload.role])) {
          res.status(409).json({ error: 'O perfil da carteira não corresponde ao cadastro.' })
          return
        }
      }

      res.json({
        valid: true,
        identityExists: identity.registeredAt !== 0n,
        address: payload.address,
        role: payload.role,
      })
    } catch {
      res.status(502).json({ error: 'Não foi possível consultar a identidade na blockchain.' })
    }
  })

  app.post('/api/users', async (req, res) => {
    const payload = parseUserPayload(req, res)
    if (!payload) return

    const existingUser = db.prepare(`
      SELECT address, role
      FROM users
      WHERE address = ? OR cpf = ? OR cnpj = ?
    `).get(payload.address, payload.cpf, payload.cnpj)
    if (existingUser) {
      res.status(409).json({
        error: existingUser.address === payload.address
          ? 'Esta carteira já possui um cadastro.'
          : 'CPF ou CNPJ já cadastrado.',
      })
      return
    }

    try {
      const identity = await registry.getIdentity(payload.address)
      if (identity.registeredAt === 0n) {
        res.status(400).json({ error: 'A identidade ainda não foi criada na blockchain.' })
        return
      }
      if (identity.status === 3n) {
        res.status(403).json({ error: 'A identidade desta carteira está suspensa.' })
        return
      }
      if (identity.role !== BigInt(roleMap[payload.role])) {
        res.status(409).json({ error: 'O perfil da carteira não corresponde ao cadastro.' })
        return
      }

      const insert = db.prepare(`
        INSERT INTO users (
          address, role, name, email, cpf, cnpj, crm, specialty
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)
      `)

      insert.run(
        payload.address,
        payload.role,
        payload.name,
        payload.email,
        payload.cpf,
        payload.cnpj,
        payload.crm,
        payload.specialty,
      )
    } catch (error) {
      if (error?.code === 'SQLITE_CONSTRAINT_UNIQUE' || error?.code === 'SQLITE_CONSTRAINT_PRIMARYKEY') {
        res.status(409).json({ error: 'Usuário ou documento já cadastrado.' })
        return
      }
      res.status(502).json({ error: 'Não foi possível validar ou cadastrar a identidade.' })
      return
    }

    res.status(201).json({
      address: payload.address,
      role: payload.role,
      name: payload.name,
      email: payload.email,
    })
  })

  app.get('/api/users/pending', requireSession, requireRoles('admin'), async (req, res) => {
    if (!registry) {
      res.status(503).json({ error: 'A blockchain local não está configurada.' })
      return
    }

    try {
      const owner = await registry.owner()
      if (owner.toLowerCase() !== req.auth.address) {
        sessions.delete(req.auth.token)
        res.status(403).json({ error: 'A conta administradora foi alterada.' })
        return
      }
    } catch {
      res.status(502).json({ error: 'Não foi possível validar a conta administradora.' })
      return
    }

    const users = db.prepare(`
      SELECT address, role, name, email, cpf, cnpj, crm, specialty, created_at
      FROM users
      WHERE role IN ('doctor', 'lab')
      ORDER BY created_at DESC
    `).all()

    const pending = []
    for (const user of users) {
      try {
        const identity = await registry.getIdentity(user.address)
        if (identity.registeredAt !== 0n && identity.status === 1n) {
          pending.push(user)
        }
      } catch {
        res.status(502).json({ error: 'Não foi possível consultar os cadastros pendentes.' })
        return
      }
    }

    res.json({ users: pending })
  })

  app.get('/api/users/:address', requireSession, (req, res) => {
    if (req.auth.role !== 'patient') {
      res.status(403).json({ error: 'Este recurso exige perfil de paciente.' })
      return
    }

    let address
    try {
      address = getAddress(req.params.address).toLowerCase()
    } catch {
      res.status(400).json({ error: 'Endereço de carteira inválido.' })
      return
    }
    if (address !== req.auth.address) {
      res.status(403).json({ error: 'É permitido consultar apenas os dados da própria carteira.' })
      return
    }

    const user = db.prepare(`
      SELECT address, role, name, email, cpf, cnpj, crm, specialty, created_at
      FROM users
      WHERE address = ?
    `).get(address)

    if (!user) {
      res.status(404).json({ error: 'Usuário não encontrado.' })
      return
    }

    res.json(user)
  })

  app.use((error, _req, res, next) => {
    if (error?.type === 'entity.too.large' || error?.status === 413) {
      res.status(413).json({ error: 'O blob excede o limite permitido.' })
      return
    }
    next(error)
  })

  return app
}
