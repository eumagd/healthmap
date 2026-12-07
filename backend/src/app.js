import express from 'express'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { Contract, JsonRpcProvider, getAddress } from 'ethers'
import { openDatabase } from './db/database.js'
import { isValidCnpj, isValidCpf, isValidEmail, normalizeDigits } from './validation.js'

const currentDir = path.dirname(fileURLToPath(import.meta.url))

const roleMap = {
  patient: 1,
  doctor: 2,
  lab: 3,
}

export function createApp({ db = openDatabase(), chainProvider, registry: registryOverride } = {}) {
  const app = express()
  app.use(express.json({ limit: '100kb' }))
  app.use((req, res, next) => {
    res.setHeader('Access-Control-Allow-Origin', '*')
    res.setHeader('Access-Control-Allow-Headers', 'Content-Type')
    res.setHeader('Access-Control-Allow-Methods', 'GET,POST,OPTIONS')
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

  app.post('/api/users', async (req, res) => {
    const { address, role, name, email, document, crm, specialty } = req.body

    if (!registry) {
      res.status(503).json({ error: 'A blockchain local não está configurada.' })
      return
    }

    let normalizedAddress
    try {
      normalizedAddress = getAddress(address).toLowerCase()
    } catch {
      res.status(400).json({ error: 'Endereço de carteira inválido.' })
      return
    }

    if (!roleMap[role]) {
      res.status(400).json({ error: 'Perfil inválido.' })
      return
    }

    if (!String(name || '').trim()) {
      res.status(400).json({ error: 'Nome obrigatório.' })
      return
    }
    if (!isValidEmail(email)) {
      res.status(400).json({ error: 'E-mail inválido.' })
      return
    }

    const digits = normalizeDigits(document)
    let cpf = null
    let cnpj = null
    if (role === 'lab') {
      if (!isValidCnpj(digits)) {
        res.status(400).json({ error: 'CNPJ inválido.' })
        return
      }
      cnpj = digits
    } else {
      if (!isValidCpf(digits)) {
        res.status(400).json({ error: 'CPF inválido.' })
        return
      }
      cpf = digits
    }

    if (role === 'doctor' && (!String(crm || '').trim() || !String(specialty || '').trim())) {
      res.status(400).json({ error: 'CRM e especialidade são obrigatórios para médicos.' })
      return
    }

    try {
      const identity = await registry.getIdentity(normalizedAddress)
      if (identity.registeredAt === 0n) {
        res.status(400).json({ error: 'A identidade ainda não foi criada na blockchain.' })
        return
      }
      if (identity.role !== BigInt(roleMap[role])) {
        res.status(409).json({ error: 'O perfil da carteira não corresponde ao cadastro.' })
        return
      }

      const insert = db.prepare(`
        INSERT INTO users (
          address, role, name, email, cpf, cnpj, crm, specialty
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)
      `)

      insert.run(
        normalizedAddress,
        role,
        String(name).trim(),
        String(email).trim(),
        cpf,
        cnpj,
        role === 'doctor' ? String(crm).trim() : null,
        role === 'doctor' ? String(specialty).trim() : null,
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
      address: normalizedAddress,
      role,
      name: String(name).trim(),
      email: String(email).trim(),
    })
  })

  app.get('/api/users/:address', (req, res) => {
    let address
    try {
      address = getAddress(req.params.address).toLowerCase()
    } catch {
      res.status(400).json({ error: 'Endereço de carteira inválido.' })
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
