import test from 'node:test'
import assert from 'node:assert/strict'
import Database from 'better-sqlite3'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { Wallet } from 'ethers'
import { createApp } from './app.js'
import { isValidCnpj, isValidCpf } from './validation.js'

function openMemoryDatabase() {
  const db = new Database(':memory:')
  const dir = path.dirname(fileURLToPath(import.meta.url))
  db.exec(fs.readFileSync(path.join(dir, 'db', 'schema.sql'), 'utf8'))
  return db
}

test('CORS permite a origem configurada e nega outras origens', async () => {
  const previousOrigin = process.env.FRONTEND_ORIGIN
  const frontendOrigin = 'https://frontend.healthmap.test'
  process.env.FRONTEND_ORIGIN = frontendOrigin

  const db = openMemoryDatabase()
  const app = createApp({ db })
  const server = app.listen(0)
  await new Promise((resolve) => server.once('listening', resolve))
  const port = server.address().port

  try {
    const allowedResponse = await fetch(`http://127.0.0.1:${port}/api/health`, {
      headers: { Origin: frontendOrigin },
    })
    assert.equal(
      allowedResponse.headers.get('access-control-allow-origin'),
      frontendOrigin,
    )

    const deniedResponse = await fetch(`http://127.0.0.1:${port}/api/health`, {
      headers: { Origin: 'https://untrusted.healthmap.test' },
    })
    assert.equal(deniedResponse.headers.get('access-control-allow-origin'), null)
  } finally {
    await new Promise((resolve) => server.close(resolve))
    db.close()
    if (previousOrigin === undefined) {
      delete process.env.FRONTEND_ORIGIN
    } else {
      process.env.FRONTEND_ORIGIN = previousOrigin
    }
  }
})

test('valida documentos brasileiros reais', () => {
  assert.equal(isValidCpf('529.982.247-25'), true)
  assert.equal(isValidCpf('111.111.111-11'), false)
  assert.equal(isValidCnpj('11.222.333/0001-81'), true)
  assert.equal(isValidCnpj('11.111.111/1111-11'), false)
})

test('endpoint de cadastro persiste usuario apos identidade valida', async () => {
  const db = openMemoryDatabase()
  const address = '0x1111111111111111111111111111111111111111'
  const registry = {
    getIdentity: async () => ({
      registeredAt: 100n,
      role: 1n,
    }),
  }
  const app = createApp({ db, registry })

  const server = app.listen(0)
  await new Promise((resolve) => server.once('listening', resolve))
  const port = server.address().port

  try {
    const response = await fetch(`http://127.0.0.1:${port}/api/users`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        address,
        role: 'patient',
        name: 'Paciente Teste',
        email: 'paciente@example.com',
        document: '529.982.247-25',
      }),
    })

    assert.equal(response.status, 201)
    const body = await response.json()
    assert.equal(body.address, address)

    const user = db.prepare('SELECT * FROM users WHERE address = ?').get(address)
    assert.equal(user.name, 'Paciente Teste')
  } finally {
    await new Promise((resolve) => server.close(resolve))
    db.close()
  }
})

test('endpoint rejeita documento invalido', async () => {
  const db = openMemoryDatabase()
  const app = createApp({
    db,
    registry: {
      getIdentity: async () => ({ registeredAt: 100n, role: 1n }),
    },
  })
  const server = app.listen(0)
  await new Promise((resolve) => server.once('listening', resolve))
  const port = server.address().port

  try {
    const response = await fetch(`http://127.0.0.1:${port}/api/users`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        address: '0x1111111111111111111111111111111111111111',
        role: 'patient',
        name: 'Paciente',
        email: 'paciente@example.com',
        document: '111.111.111-11',
      }),
    })
    assert.equal(response.status, 400)
  } finally {
    await new Promise((resolve) => server.close(resolve))
    db.close()
  }
})

test('nonce autentica assinatura e cria sessao de perfil', async () => {
  const db = openMemoryDatabase()
  const wallet = Wallet.createRandom()
  const address = wallet.address.toLowerCase()

  db.prepare(`
    INSERT INTO users (address, role, name, email, cpf)
    VALUES (?, 'patient', 'Paciente Assinado', 'assinado@example.com', ?)
  `).run(address, '52998224725')

  const registry = {
    getIdentity: async () => ({
      registeredAt: 100n,
      status: 2n,
      role: 1n,
    }),
  }
  const app = createApp({ db, registry })
  const server = app.listen(0)
  await new Promise((resolve) => server.once('listening', resolve))
  const port = server.address().port

  try {
    const nonceResponse = await fetch(`http://127.0.0.1:${port}/api/auth/nonce`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ address }),
    })
    assert.equal(nonceResponse.status, 200)
    const nonceData = await nonceResponse.json()

    const signature = await wallet.signMessage(nonceData.message)
    const verifyResponse = await fetch(`http://127.0.0.1:${port}/api/auth/verify`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        address,
        nonce: nonceData.nonce,
        signature,
        role: 'patient',
      }),
    })
    assert.equal(verifyResponse.status, 200)
    const session = await verifyResponse.json()
    assert.equal(session.role, 'patient')
    assert.ok(session.token)

    const meResponse = await fetch(`http://127.0.0.1:${port}/api/auth/me`, {
      headers: { Authorization: `Bearer ${session.token}` },
    })
    assert.equal(meResponse.status, 200)
    const me = await meResponse.json()
    assert.equal(me.address, address)
    assert.equal(me.name, 'Paciente Assinado')
    assert.ok(me.expiresAt > Date.now())

    const ownUserResponse = await fetch(
      `http://127.0.0.1:${port}/api/users/${address}`,
      { headers: { Authorization: `Bearer ${session.token}` } },
    )
    assert.equal(ownUserResponse.status, 200)

    const otherUserResponse = await fetch(
      `http://127.0.0.1:${port}/api/users/0x1111111111111111111111111111111111111111`,
      { headers: { Authorization: `Bearer ${session.token}` } },
    )
    assert.equal(otherUserResponse.status, 403)

    const replayResponse = await fetch(`http://127.0.0.1:${port}/api/auth/verify`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        address,
        nonce: nonceData.nonce,
        signature,
        role: 'patient',
      }),
    })
    assert.equal(replayResponse.status, 401)

    const logoutResponse = await fetch(`http://127.0.0.1:${port}/api/auth/logout`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${session.token}` },
    })
    assert.equal(logoutResponse.status, 204)

    const loggedOutResponse = await fetch(`http://127.0.0.1:${port}/api/auth/me`, {
      headers: { Authorization: `Bearer ${session.token}` },
    })
    assert.equal(loggedOutResponse.status, 401)
  } finally {
    await new Promise((resolve) => server.close(resolve))
    db.close()
  }
})

test('permite que medico pendente autentique e informa seu status no perfil', async () => {
  const db = openMemoryDatabase()
  const wallet = Wallet.createRandom()
  const address = wallet.address.toLowerCase()

  db.prepare(`
    INSERT INTO users (address, role, name, email, cpf, crm, specialty)
    VALUES (?, 'doctor', 'Médica Pendente', 'medica@example.com', ?, '12345-AL', 'Cardiologia')
  `).run(address, '52998224725')

  const app = createApp({
    db,
    registry: {
      getIdentity: async () => ({
        registeredAt: 100n,
        status: 1n,
        role: 2n,
      }),
    },
  })
  const server = app.listen(0)
  await new Promise((resolve) => server.once('listening', resolve))
  const port = server.address().port

  try {
    const nonceResponse = await fetch(`http://127.0.0.1:${port}/api/auth/nonce`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ address }),
    })
    const nonceData = await nonceResponse.json()
    const signature = await wallet.signMessage(nonceData.message)

    const verifyResponse = await fetch(`http://127.0.0.1:${port}/api/auth/verify`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        address,
        nonce: nonceData.nonce,
        signature,
        role: 'doctor',
      }),
    })
    assert.equal(verifyResponse.status, 200)
    const session = await verifyResponse.json()
    assert.equal(session.identityStatus, 'pending')

    const meResponse = await fetch(`http://127.0.0.1:${port}/api/auth/me`, {
      headers: { Authorization: `Bearer ${session.token}` },
    })
    assert.equal(meResponse.status, 200)
    const profile = await meResponse.json()
    assert.equal(profile.identityStatus, 'pending')
  } finally {
    await new Promise((resolve) => server.close(resolve))
    db.close()
  }
})

test('validacao do cadastro rejeita carteira duplicada e perfil incompativel', async () => {
  const db = openMemoryDatabase()
  const address = '0x2222222222222222222222222222222222222222'

  db.prepare(`
    INSERT INTO users (address, role, name, email, cpf)
    VALUES (?, 'patient', 'Paciente Existente', 'existente@example.com', ?)
  `).run(address, '52998224725')

  const app = createApp({
    db,
    registry: {
      getIdentity: async () => ({
        registeredAt: 100n,
        status: 2n,
        role: 1n,
      }),
    },
  })
  const server = app.listen(0)
  await new Promise((resolve) => server.once('listening', resolve))
  const port = server.address().port

  try {
    const duplicateResponse = await fetch(`http://127.0.0.1:${port}/api/users/validate`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        address,
        role: 'patient',
        name: 'Paciente Novo',
        email: 'novo@example.com',
        document: '529.982.247-25',
      }),
    })
    assert.equal(duplicateResponse.status, 409)

    db.prepare('DELETE FROM users WHERE address = ?').run(address)

    const mismatchApp = createApp({
      db,
      registry: {
        getIdentity: async () => ({
          registeredAt: 100n,
          status: 2n,
          role: 1n,
        }),
      },
    })
    const mismatchServer = mismatchApp.listen(0)
    await new Promise((resolve) => mismatchServer.once('listening', resolve))
    const mismatchPort = mismatchServer.address().port

    try {
      const mismatchResponse = await fetch(
        `http://127.0.0.1:${mismatchPort}/api/users/validate`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            address,
            role: 'doctor',
            name: 'Medico',
            email: 'medico@example.com',
            document: '529.982.247-25',
            crm: '12345-AL',
            specialty: 'Cardiologia',
          }),
        },
      )
      assert.equal(mismatchResponse.status, 409)
    } finally {
      await new Promise((resolve) => mismatchServer.close(resolve))
    }
  } finally {
    await new Promise((resolve) => server.close(resolve))
    db.close()
  }
})

test('validacao rejeita identidade suspensa', async () => {
  const db = openMemoryDatabase()
  const app = createApp({
    db,
    registry: {
      getIdentity: async () => ({
        registeredAt: 100n,
        status: 3n,
        role: 1n,
      }),
    },
  })
  const server = app.listen(0)
  await new Promise((resolve) => server.once('listening', resolve))
  const port = server.address().port

  try {
    const response = await fetch(`http://127.0.0.1:${port}/api/users/validate`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        address: '0x3333333333333333333333333333333333333333',
        role: 'patient',
        name: 'Paciente Suspenso',
        email: 'suspenso@example.com',
        document: '529.982.247-25',
      }),
    })
    assert.equal(response.status, 403)
  } finally {
    await new Promise((resolve) => server.close(resolve))
    db.close()
  }
})

test('rejeita assinatura de outra carteira e perfil incompativel', async () => {
  const db = openMemoryDatabase()
  const wallet = Wallet.createRandom()
  const otherWallet = Wallet.createRandom()
  const address = wallet.address.toLowerCase()

  db.prepare(`
    INSERT INTO users (address, role, name, email, cpf)
    VALUES (?, 'patient', 'Paciente', 'paciente@example.com', ?)
  `).run(address, '52998224725')

  const app = createApp({
    db,
    registry: {
      getIdentity: async () => ({
        registeredAt: 100n,
        status: 2n,
        role: 1n,
      }),
    },
  })
  const server = app.listen(0)
  await new Promise((resolve) => server.once('listening', resolve))
  const port = server.address().port

  try {
    const nonceResponse = await fetch(`http://127.0.0.1:${port}/api/auth/nonce`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ address }),
    })
    const nonceData = await nonceResponse.json()
    const wrongSignature = await otherWallet.signMessage(nonceData.message)

    const wrongSignerResponse = await fetch(`http://127.0.0.1:${port}/api/auth/verify`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        address,
        nonce: nonceData.nonce,
        signature: wrongSignature,
        role: 'patient',
      }),
    })
    assert.equal(wrongSignerResponse.status, 401)

    const wrongRoleSignature = await wallet.signMessage(nonceData.message)
    const wrongRoleResponse = await fetch(`http://127.0.0.1:${port}/api/auth/verify`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        address,
        nonce: nonceData.nonce,
        signature: wrongRoleSignature,
        role: 'doctor',
      }),
    })
    assert.equal(wrongRoleResponse.status, 403)
  } finally {
    await new Promise((resolve) => server.close(resolve))
    db.close()
  }
})

test('rejeita nonce expirada e elimina nonce usada', async () => {
  const db = openMemoryDatabase()
  const wallet = Wallet.createRandom()
  const address = wallet.address.toLowerCase()
  let currentTime = Date.now()

  db.prepare(`
    INSERT INTO users (address, role, name, email, cpf)
    VALUES (?, 'patient', 'Paciente', 'paciente@example.com', ?)
  `).run(address, '52998224725')

  const app = createApp({
    db,
    now: () => currentTime,
    nonceTtlSeconds: 60,
    registry: {
      getIdentity: async () => ({
        registeredAt: 100n,
        status: 2n,
        role: 1n,
      }),
    },
  })
  const server = app.listen(0)
  await new Promise((resolve) => server.once('listening', resolve))
  const port = server.address().port

  try {
    const nonceResponse = await fetch(`http://127.0.0.1:${port}/api/auth/nonce`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ address }),
    })
    const nonceData = await nonceResponse.json()

    db.prepare('UPDATE nonces SET expires_at = ? WHERE nonce = ?')
      .run(Math.floor(currentTime / 1000) - 1, nonceData.nonce)

    const signature = await wallet.signMessage(nonceData.message)
    const expiredResponse = await fetch(`http://127.0.0.1:${port}/api/auth/verify`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        address,
        nonce: nonceData.nonce,
        signature,
        role: 'patient',
      }),
    })
    assert.equal(expiredResponse.status, 401)

    const cleanupResponse = await fetch(`http://127.0.0.1:${port}/api/auth/nonce`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ address }),
    })
    assert.equal(cleanupResponse.status, 200)

    const expiredCount = db.prepare(`
      SELECT COUNT(*) AS count
      FROM nonces
      WHERE nonce = ? OR expires_at <= ?
    `).get(nonceData.nonce, Math.floor(currentTime / 1000))
    assert.equal(expiredCount.count, 0)
  } finally {
    await new Promise((resolve) => server.close(resolve))
    db.close()
  }
})

test('rejeita acesso protegido depois da expiracao da sessao', async () => {
  const db = openMemoryDatabase()
  const wallet = Wallet.createRandom()
  const address = wallet.address.toLowerCase()
  let currentTime = Date.now()

  db.prepare(`
    INSERT INTO users (address, role, name, email, cpf)
    VALUES (?, 'patient', 'Paciente', 'paciente@example.com', ?)
  `).run(address, '52998224725')

  const app = createApp({
    db,
    now: () => currentTime,
    sessionTtlMs: 1000,
    registry: {
      getIdentity: async () => ({
        registeredAt: 100n,
        status: 2n,
        role: 1n,
      }),
    },
  })
  const server = app.listen(0)
  await new Promise((resolve) => server.once('listening', resolve))
  const port = server.address().port

  try {
    const nonceResponse = await fetch(`http://127.0.0.1:${port}/api/auth/nonce`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ address }),
    })
    const nonceData = await nonceResponse.json()
    const signature = await wallet.signMessage(nonceData.message)

    const verifyResponse = await fetch(`http://127.0.0.1:${port}/api/auth/verify`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        address,
        nonce: nonceData.nonce,
        signature,
        role: 'patient',
      }),
    })
    const session = await verifyResponse.json()

    currentTime += 1001

    const meResponse = await fetch(`http://127.0.0.1:${port}/api/auth/me`, {
      headers: { Authorization: `Bearer ${session.token}` },
    })
    assert.equal(meResponse.status, 401)
  } finally {
    await new Promise((resolve) => server.close(resolve))
    db.close()
  }
})

test('revoga acesso da sessao quando identidade deixa de estar validada', async () => {
  const db = openMemoryDatabase()
  const wallet = Wallet.createRandom()
  const address = wallet.address.toLowerCase()
  let identityStatus = 2n

  db.prepare(`
    INSERT INTO users (address, role, name, email, cpf)
    VALUES (?, 'patient', 'Paciente', 'paciente@example.com', ?)
  `).run(address, '52998224725')

  const app = createApp({
    db,
    registry: {
      getIdentity: async () => ({
        registeredAt: 100n,
        status: identityStatus,
        role: 1n,
      }),
    },
  })
  const server = app.listen(0)
  await new Promise((resolve) => server.once('listening', resolve))
  const port = server.address().port

  try {
    const nonceResponse = await fetch(`http://127.0.0.1:${port}/api/auth/nonce`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ address }),
    })
    const nonceData = await nonceResponse.json()
    const signature = await wallet.signMessage(nonceData.message)
    const verifyResponse = await fetch(`http://127.0.0.1:${port}/api/auth/verify`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        address,
        nonce: nonceData.nonce,
        signature,
        role: 'patient',
      }),
    })
    const session = await verifyResponse.json()
    assert.equal(verifyResponse.status, 200)

    identityStatus = 3n
    const meResponse = await fetch(`http://127.0.0.1:${port}/api/auth/me`, {
      headers: { Authorization: `Bearer ${session.token}` },
    })
    assert.equal(meResponse.status, 403)
  } finally {
    await new Promise((resolve) => server.close(resolve))
    db.close()
  }
})
