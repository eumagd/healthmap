import express from 'express'
import crypto from 'node:crypto'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { Contract, JsonRpcProvider, getAddress, verifyMessage } from 'ethers'
import { openDatabase } from './db/database.js'
import { isValidCnpj, isValidCpf, isValidEmail, normalizeDigits } from './validation.js'

const currentDir = path.dirname(fileURLToPath(import.meta.url))

const roleMap = {
  patient: 1,
  doctor: 2,
  lab: 3,
}

export function createApp({
  db = openDatabase(),
  chainProvider,
  registry: registryOverride,
  now = () => Date.now(),
  nonceTtlSeconds = 600,
  sessionTtlMs = 8 * 60 * 60 * 1000,
} = {}) {
  const app = express()
  const sessions = new Map()
  const frontendOrigin = process.env.FRONTEND_ORIGIN || 'http://localhost:5173'
  app.use(express.json({ limit: '100kb' }))
  app.use((req, res, next) => {
    res.vary('Origin')
    if (req.get('Origin') === frontendOrigin) {
      res.setHeader('Access-Control-Allow-Origin', frontendOrigin)
      res.setHeader('Access-Control-Allow-Headers', 'Authorization, Content-Type')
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

  if (!registry) try {
    const addressesPath = path.join(currentDir, 'chain', 'addresses.json')
    const artifactPath = path.join(currentDir, 'chain', 'HealthRegistry.json')
    const addresses = JSON.parse(fs.readFileSync(addressesPath, 'utf8'))
    const artifact = JSON.parse(fs.readFileSync(artifactPath, 'utf8'))
    registry = new Contract(addresses.HealthRegistry, artifact.abi, provider)
  } catch {
    registry = null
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
    if (!roleMap[requestedRole]) {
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

  return app
}
