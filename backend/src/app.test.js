import test from 'node:test'
import assert from 'node:assert/strict'
import Database from 'better-sqlite3'
import { createHash, randomUUID } from 'node:crypto'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { Wallet } from 'ethers'
import { createApp } from './app.js'
import { LocalStorageProvider } from './storage/local-storage-provider.js'
import { isValidCnpj, isValidCpf } from './validation.js'

function openMemoryDatabase() {
  const db = new Database(':memory:')
  const dir = path.dirname(fileURLToPath(import.meta.url))
  db.exec(fs.readFileSync(path.join(dir, 'db', 'schema.sql'), 'utf8'))
  return db
}

async function loginWallet(baseUrl, wallet, role) {
  const nonceResponse = await fetch(`${baseUrl}/api/auth/nonce`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ address: wallet.address }),
  })
  const nonce = await nonceResponse.json()
  const signature = await wallet.signMessage(nonce.message)
  const verifyResponse = await fetch(`${baseUrl}/api/auth/verify`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      address: wallet.address,
      nonce: nonce.nonce,
      signature,
      role,
    }),
  })
  return verifyResponse
}

async function createRegistrationChallenge(baseUrl, wallet, role) {
  const response = await fetch(`${baseUrl}/api/users/nonce`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ address: wallet.address, role }),
  })
  assert.equal(response.status, 200)
  return response.json()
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

test('cadastro exige assinatura do titular e consome nonce uma unica vez', async () => {
  const db = openMemoryDatabase()
  const wallet = Wallet.createRandom()
  const attacker = Wallet.createRandom()
  const address = wallet.address.toLowerCase()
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
  const baseUrl = `http://127.0.0.1:${port}`
  const payload = {
    address,
    role: 'patient',
    name: 'Paciente Teste',
    email: 'paciente@example.com',
    document: '529.982.247-25',
  }

  try {
    const challenge = await createRegistrationChallenge(baseUrl, wallet, 'patient')
    const signature = await wallet.signMessage(challenge.message)
    const submit = (body) => fetch(`${baseUrl}/api/users`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    })

    const loginReuseResponse = await fetch(`${baseUrl}/api/auth/verify`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        address,
        nonce: challenge.nonce,
        signature,
        role: 'patient',
      }),
    })
    assert.equal(loginReuseResponse.status, 401)
    assert.equal((await submit(payload)).status, 401)
    assert.equal((await submit({
      ...payload,
      nonce: challenge.nonce,
      signature: await attacker.signMessage(challenge.message),
    })).status, 401)
    assert.equal(db.prepare('SELECT COUNT(*) AS count FROM users').get().count, 0)

    const response = await submit({ ...payload, nonce: challenge.nonce, signature })
    assert.equal(response.status, 201)
    const body = await response.json()
    assert.equal(body.address, address)

    const user = db.prepare('SELECT * FROM users WHERE address = ?').get(address)
    assert.equal(user.name, 'Paciente Teste')

    db.prepare('DELETE FROM users WHERE address = ?').run(address)
    assert.equal((await submit({ ...payload, nonce: challenge.nonce, signature })).status, 401)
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
  const otherWallet = Wallet.createRandom()
  const address = wallet.address.toLowerCase()

  db.prepare(`
    INSERT INTO users (address, role, name, email, cpf)
    VALUES (?, 'patient', 'Paciente Assinado', 'assinado@example.com', ?)
  `).run(address, '52998224725')
  db.prepare(`
    INSERT INTO users (address, role, name, email, cpf, crm, specialty)
    VALUES (?, 'doctor', 'Médica Pública', 'medica@example.com', '11144477735', '12345-AL', 'Cardiologia')
  `).run(otherWallet.address.toLowerCase())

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
    assert.match(session.token, /^[^.]+\.[^.]+\.[^.]+$/)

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

    const restartedApp = createApp({ db, registry })
    const restartedServer = restartedApp.listen(0)
    await new Promise((resolve) => restartedServer.once('listening', resolve))
    try {
      const restartedResponse = await fetch(
        `http://127.0.0.1:${restartedServer.address().port}/api/auth/me`,
        { headers: { Authorization: `Bearer ${session.token}` } },
      )
      assert.equal(restartedResponse.status, 401)
    } finally {
      await new Promise((resolve) => restartedServer.close(resolve))
    }

    const ownUser = await ownUserResponse.json()
    assert.equal(ownUser.cpf, '52998224725')
    assert.equal(ownUser.email, 'assinado@example.com')

    const otherUserResponse = await fetch(
      `http://127.0.0.1:${port}/api/users/${otherWallet.address}`,
      { headers: { Authorization: `Bearer ${session.token}` } },
    )
    assert.equal(otherUserResponse.status, 200)
    assert.deepEqual(await otherUserResponse.json(), {
      role: 'doctor',
      name: 'Médica Pública',
      status: 'validated',
      specialty: 'Cardiologia',
    })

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

test('admin autentica pelo owner e lista apenas profissionais pendentes', async () => {
  const db = openMemoryDatabase()
  const owner = Wallet.createRandom()
  const stranger = Wallet.createRandom()
  const doctor = Wallet.createRandom()

  db.prepare(`
    INSERT INTO users (address, role, name, email, cpf, crm, specialty)
    VALUES (?, 'doctor', 'Médica Pendente', 'medica@example.com', '52998224725', '12345-AL', 'Cardiologia')
  `).run(doctor.address.toLowerCase())

  const app = createApp({
    db,
    registry: {
      owner: async () => owner.address,
      getIdentity: async (address) => address.toLowerCase() === doctor.address.toLowerCase()
        ? { registeredAt: 100n, status: 1n, role: 2n }
        : { registeredAt: 0n, status: 0n, role: 0n },
    },
  })
  const server = app.listen(0)
  await new Promise((resolve) => server.once('listening', resolve))
  const port = server.address().port

  async function loginAs(wallet, role) {
    const address = wallet.address.toLowerCase()
    const nonceResponse = await fetch(`http://127.0.0.1:${port}/api/auth/nonce`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ address }),
    })
    const nonceData = await nonceResponse.json()
    const signature = await wallet.signMessage(nonceData.message)
    const response = await fetch(`http://127.0.0.1:${port}/api/auth/verify`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        address,
        nonce: nonceData.nonce,
        signature,
        role,
      }),
    })
    return response
  }

  try {
    const adminResponse = await loginAs(owner, 'admin')
    assert.equal(adminResponse.status, 200)
    const adminSession = await adminResponse.json()

    const pendingResponse = await fetch(`http://127.0.0.1:${port}/api/users/pending`, {
      headers: { Authorization: `Bearer ${adminSession.token}` },
    })
    assert.equal(pendingResponse.status, 200)
    const pending = await pendingResponse.json()
    assert.equal(pending.users.length, 1)
    assert.equal(pending.users[0].address, doctor.address.toLowerCase())

    const strangerResponse = await loginAs(stranger, 'admin')
    assert.equal(strangerResponse.status, 403)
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
      owner: async () => owner.address,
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
  const owner = Wallet.createRandom()

  db.prepare(`
    INSERT INTO users (address, role, name, email, cpf)
    VALUES (?, 'patient', 'Paciente Existente', 'existente@example.com', ?)
  `).run(address, '52998224725')

  const app = createApp({
    db,
    registry: {
      owner: async () => owner.address,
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
    const adminResponse = await loginWallet(`http://127.0.0.1:${port}`, owner, 'admin')
    assert.equal(adminResponse.status, 200)
    const adminSession = await adminResponse.json()
    const duplicateResponse = await fetch(`http://127.0.0.1:${port}/api/users/validate`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${adminSession.token}`,
      },
      body: JSON.stringify({
        address,
        role: 'patient',
        name: 'Paciente Novo',
        email: 'novo@example.com',
        document: '529.982.247-25',
      }),
    })
    assert.equal(duplicateResponse.status, 409)

    const clientStatusResponse = await fetch(`http://127.0.0.1:${port}/api/users/validate`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${adminSession.token}`,
      },
      body: JSON.stringify({
        address: '0x4444444444444444444444444444444444444444',
        role: 'patient',
        name: 'Outro Paciente',
        email: 'outro@example.com',
        document: '111.444.777-35',
        status: 'suspended',
      }),
    })
    assert.equal(clientStatusResponse.status, 200)
    const clientStatusBody = await clientStatusResponse.json()
    assert.equal(clientStatusBody.identityStatus, 'validated')

    db.prepare('DELETE FROM users WHERE address = ?').run(address)

    const mismatchApp = createApp({
      db,
      registry: {
        owner: async () => owner.address,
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
      const mismatchAdminResponse = await loginWallet(
        `http://127.0.0.1:${mismatchPort}`,
        owner,
        'admin',
      )
      const mismatchAdmin = await mismatchAdminResponse.json()
      const mismatchResponse = await fetch(
        `http://127.0.0.1:${mismatchPort}/api/users/validate`,
        {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${mismatchAdmin.token}`,
          },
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
  const owner = Wallet.createRandom()
  const app = createApp({
    db,
    registry: {
      owner: async () => owner.address,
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
    const adminResponse = await loginWallet(`http://127.0.0.1:${port}`, owner, 'admin')
    const adminSession = await adminResponse.json()
    const response = await fetch(`http://127.0.0.1:${port}/api/users/validate`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${adminSession.token}`,
      },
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

function createBlob(version = 1, size = 29) {
  const blob = Buffer.alloc(size, 7)
  blob[0] = version
  return blob
}

function hashBlob(blob) {
  return `0x${createHash('sha256').update(blob).digest('hex')}`
}

function createWrappedKey() {
  return {
    v: 1,
    ephemeralPub: Buffer.alloc(32, 1).toString('base64'),
    iv: Buffer.alloc(12, 2).toString('base64'),
    wrappedKey: Buffer.alloc(48, 3).toString('base64'),
  }
}

async function createDocumentFixture({
  maxBlobBytes,
  accessGrants: accessGrantsOverride,
  failAccessLog = false,
} = {}) {
  const db = openMemoryDatabase()
  const adminWallet = Wallet.createRandom()
  const wallets = {
    patient: Wallet.createRandom(),
    doctor: Wallet.createRandom(),
    lab: Wallet.createRandom(),
  }
  const addresses = Object.fromEntries(
    Object.entries(wallets).map(([role, wallet]) => [role, wallet.address.toLowerCase()]),
  )

  db.prepare(`
    INSERT INTO users (address, role, name, email, cpf)
    VALUES (?, 'patient', 'Paciente de teste', 'patient@example.com', '52998224725')
  `).run(addresses.patient)
  db.prepare(`
    INSERT INTO users (address, role, name, email, cpf, crm, specialty)
    VALUES (?, 'doctor', 'Médica de teste', 'doctor@example.com', '11144477735', '12345-AL', 'Clínica')
  `).run(addresses.doctor)
  db.prepare(`
    INSERT INTO users (address, role, name, email, cnpj)
    VALUES (?, 'lab', 'Laboratório de teste', 'lab@example.com', '11222333000181')
  `).run(addresses.lab)

  const identities = new Map(
    Object.entries(addresses).map(([role, address]) => [
      address,
      { registeredAt: 1n, status: 2n, role: BigInt({ patient: 1, doctor: 2, lab: 3 }[role]) },
    ]),
  )
  const records = new Map()
  const grants = new Map()
  const auditEvents = []
  const registry = {
    owner: async () => adminWallet.address,
    getIdentity: async (address) => identities.get(address.toLowerCase()) || {
      registeredAt: 0n,
      status: 0n,
      role: 0n,
    },
  }
  const medicalRecords = {
    getRecord: async (recordId) => records.get(String(recordId)) || {
      id: 0n,
      patient: `0x${'0'.repeat(40)}`,
      author: `0x${'0'.repeat(40)}`,
      category: 0n,
      contentHash: `0x${'0'.repeat(64)}`,
      storageRef: '',
    },
  }
  const defaultAccessGrants = {
    filters: {
      AccessGranted: (_grantId, patient, grantee) => ({
        patient: patient?.toLowerCase() || null,
        grantee: grantee?.toLowerCase() || null,
      }),
    },
    queryFilter: async (filter) =>
      [...grants.values()]
        .filter(
          (grant) =>
            (!filter.patient || grant.patient === filter.patient) &&
            (!filter.grantee || grant.grantee === filter.grantee),
        )
        .map((grant) => ({ args: { grantId: grant.id } })),
    getGrant: async (grantId) => grants.get(String(grantId)),
    getGrantRecordIds: async (grantId) => grants.get(String(grantId))?.recordIds || [],
    isGrantActive: async (grantId) => {
      const grant = grants.get(String(grantId))
      return Boolean(
        grant &&
          !grant.revoked &&
          grant.expiresAt > BigInt(Math.floor(Date.now() / 1000)),
      )
    },
    hasPermission: async () => true,
    checkAccess: async (grantId, grantee, recordId, category, permission) => {
      const grant = grants.get(String(grantId))
      const record = records.get(String(recordId))
      return Boolean(
        grant &&
          record &&
          !grant.revoked &&
          grant.expiresAt > BigInt(Math.floor(Date.now() / 1000)) &&
          grant.patient === record.patient &&
          grant.grantee === grantee.toLowerCase() &&
          grant.categoriesMask & (1 << Number(category)) &&
          (grant.permissions & Number(permission)) === Number(permission) &&
          (!grant.recordIds?.length || grant.recordIds.includes(String(recordId))),
      )
    },
  }
  const accessGrants = { ...defaultAccessGrants, ...accessGrantsOverride }
  const auditLog = {
    filters: {
      AuditEntry: (patient) => ({ patient: patient.toLowerCase() }),
    },
    queryFilter: async (filter) =>
      auditEvents.filter((event) => event.args.patient.toLowerCase() === filter.patient),
  }
  const appDb = failAccessLog
    ? {
        prepare(sql) {
          if (sql.includes('INSERT INTO access_logs')) {
            return { run() { throw new Error('Falha simulada no log') } }
          }
          return db.prepare(sql)
        },
        transaction: (...args) => db.transaction(...args),
      }
    : db
  const chainProvider = { getBlockNumber: async () => 1 }
  const blobs = new Map()
  const storage = {
    async put(id, bytes) {
      const storageRef = `local:${id}`
      blobs.set(storageRef, Buffer.from(bytes))
      return storageRef
    },
    async get(storageRef) {
      return blobs.get(storageRef)
    },
    async remove(storageRef) {
      blobs.delete(storageRef)
    },
  }
  const app = createApp({
    db: appDb,
    chainProvider,
    registry,
    medicalRecords,
    accessGrants,
    auditLog,
    storage,
    maxBlobBytes,
  })
  const server = app.listen(0)
  await new Promise((resolve) => server.once('listening', resolve))
  const baseUrl = `http://127.0.0.1:${server.address().port}`

  async function login(role) {
    const wallet = role === 'admin' ? adminWallet : wallets[role]
    const nonceResponse = await fetch(`${baseUrl}/api/auth/nonce`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ address: wallet.address }),
    })
    const nonce = await nonceResponse.json()
    const signature = await wallet.signMessage(nonce.message)
    const response = await fetch(`${baseUrl}/api/auth/verify`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        address: wallet.address,
        nonce: nonce.nonce,
        signature,
        role,
      }),
    })
    assert.equal(response.status, 200)
    return (await response.json()).token
  }

  async function upload({
    role = 'lab',
    token,
    blob = createBlob(),
    patient = addresses.patient,
    category = role === 'lab' ? 'exam' : 'diagnosis',
    contentHash = hashBlob(blob),
    contentType = 'application/octet-stream',
    headers: extraHeaders = {},
  } = {}) {
    const authToken = token || await login(role)
    return fetch(`${baseUrl}/api/documents`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${authToken}`,
        'Content-Type': contentType,
        'X-Patient': patient,
        'X-Category': category,
        'X-Content-Hash': contentHash,
        ...extraHeaders,
      },
      body: blob,
    })
  }

  async function confirm(id, recordId, token, wrappedKey = createWrappedKey()) {
    return fetch(`${baseUrl}/api/documents/${id}/confirm`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${token}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ recordId, wrappedKey }),
    })
  }

  return {
    addresses,
    adminAddress: adminWallet.address.toLowerCase(),
    auditEvents,
    blobs,
    baseUrl,
    confirm,
    db,
    identities,
    login,
    grants,
    medicalRecords,
    records,
    server,
    upload,
    async close() {
      await new Promise((resolve) => server.close(resolve))
      db.close()
    },
  }
}

async function confirmSampleDocument(fixture) {
  const uploaded = await (await fixture.upload()).json()
  fixture.records.set('42', {
    id: 42n,
    patient: fixture.addresses.patient,
    author: fixture.addresses.lab,
    category: 0n,
    contentHash: uploaded.contentHash,
    storageRef: uploaded.storageRef,
  })
  const response = await fixture.confirm(
    uploaded.id,
    '42',
    await fixture.login('lab'),
  )
  assert.equal(response.status, 200)
  return uploaded
}

function addDoctorGrant(fixture, id, overrides = {}) {
  fixture.grants.set(String(id), {
    id: BigInt(id),
    patient: fixture.addresses.patient,
    grantee: fixture.addresses.doctor,
    categoriesMask: 1,
    permissions: 1,
    expiresAt: BigInt(Math.floor(Date.now() / 1000) + 3600),
    revoked: false,
    recordIds: [],
    ...overrides,
  })
}

function shareDoctorKey(fixture, documentId, grantId) {
  fixture.db.prepare(`
    INSERT INTO wrapped_keys (
      document_id, recipient, ephemeral_pub, iv, wrapped_key, grant_id
    ) VALUES (?, ?, ?, ?, ?, ?)
  `).run(
    documentId,
    fixture.addresses.doctor,
    Buffer.alloc(32, 4).toString('base64'),
    Buffer.alloc(12, 5).toString('base64'),
    Buffer.alloc(48, 6).toString('base64'),
    String(grantId),
  )
}

test('leituras permitidas registram acesso para medico e paciente proprietario', async () => {
  const fixture = await createDocumentFixture()
  try {
    const uploaded = await confirmSampleDocument(fixture)
    const doctorToken = await fixture.login('doctor')
    const patientToken = await fixture.login('patient')
    addDoctorGrant(fixture, 12)
    shareDoctorKey(fixture, uploaded.id, 12)

    const headers = { Authorization: `Bearer ${doctorToken}` }
    assert.equal(
      (await fetch(`${fixture.baseUrl}/api/documents/42/key`, { headers })).status,
      200,
    )
    assert.equal(
      (await fetch(`${fixture.baseUrl}/api/documents/42/blob`, { headers })).status,
      200,
    )

    const patientHeaders = { Authorization: `Bearer ${patientToken}` }
    assert.equal(
      (await fetch(`${fixture.baseUrl}/api/documents/42/key`, { headers: patientHeaders })).status,
      200,
    )
    assert.equal(
      (await fetch(`${fixture.baseUrl}/api/documents/42/blob`, { headers: patientHeaders })).status,
      200,
    )

    const rows = fixture.db.prepare(`
      SELECT patient, actor, record_id, grant_id, allowed, reason
      FROM access_logs
      ORDER BY id
    `).all()
    assert.equal(rows.length, 4)
    assert.deepEqual(rows.map(({ patient, actor, record_id, grant_id, allowed, reason }) => ({
      patient,
      actor,
      record_id,
      grant_id,
      allowed,
      reason,
    })), [
      {
        patient: fixture.addresses.patient,
        actor: fixture.addresses.doctor,
        record_id: '42',
        grant_id: '12',
        allowed: 1,
        reason: null,
      },
      {
        patient: fixture.addresses.patient,
        actor: fixture.addresses.doctor,
        record_id: '42',
        grant_id: '12',
        allowed: 1,
        reason: null,
      },
      {
        patient: fixture.addresses.patient,
        actor: fixture.addresses.patient,
        record_id: '42',
        grant_id: null,
        allowed: 1,
        reason: null,
      },
      {
        patient: fixture.addresses.patient,
        actor: fixture.addresses.patient,
        record_id: '42',
        grant_id: null,
        allowed: 1,
        reason: null,
      },
    ])
  } finally {
    await fixture.close()
  }
})

test('leituras negadas registram os motivos de concessao, compartilhamento e hash', async () => {
  const fixture = await createDocumentFixture()
  try {
    const uploaded = await confirmSampleDocument(fixture)
    const doctorToken = await fixture.login('doctor')
    const otherPatient = Wallet.createRandom()
    const otherPatientAddress = otherPatient.address.toLowerCase()
    fixture.identities.set(otherPatientAddress, {
      registeredAt: 1n,
      status: 2n,
      role: 1n,
    })
    fixture.db.prepare(`
      INSERT INTO users (address, role, name, email, cpf)
      VALUES (?, 'patient', 'Outro paciente', 'other@example.com', '39053344705')
    `).run(otherPatientAddress)
    const otherPatientLoginResponse = await loginWallet(
      fixture.baseUrl,
      otherPatient,
      'patient',
    )
    assert.equal(otherPatientLoginResponse.status, 200)
    const otherPatientToken = (await otherPatientLoginResponse.json()).token
    const keyUrl = `${fixture.baseUrl}/api/documents/42/key`
    const headers = { Authorization: `Bearer ${doctorToken}` }
    const reasons = []

    assert.equal(
      (await fetch(keyUrl, {
        headers: { Authorization: `Bearer ${otherPatientToken}` },
      })).status,
      403,
    )
    reasons.push('not_owner')

    assert.equal((await fetch(keyUrl, { headers })).status, 403)
    reasons.push('no_grant')

    fixture.grants.clear()
    addDoctorGrant(fixture, 21, {
      expiresAt: BigInt(Math.floor(Date.now() / 1000) - 1),
    })
    assert.equal((await fetch(keyUrl, { headers })).status, 403)
    reasons.push('expired')

    fixture.grants.clear()
    addDoctorGrant(fixture, 22, { revoked: true })
    assert.equal((await fetch(keyUrl, { headers })).status, 403)
    reasons.push('revoked')

    fixture.grants.clear()
    addDoctorGrant(fixture, 23, { categoriesMask: 2 })
    assert.equal((await fetch(keyUrl, { headers })).status, 403)
    reasons.push('category')

    fixture.grants.clear()
    addDoctorGrant(fixture, 24, { recordIds: ['99'] })
    assert.equal((await fetch(keyUrl, { headers })).status, 403)
    reasons.push('scope')

    fixture.grants.clear()
    addDoctorGrant(fixture, 25)
    assert.equal((await fetch(keyUrl, { headers })).status, 404)
    reasons.push('not_shared')
    shareDoctorKey(fixture, uploaded.id, 25)

    const blob = fixture.blobs.get(uploaded.storageRef)
    blob[1] = (blob[1] + 1) % 256
    assert.equal(
      (await fetch(`${fixture.baseUrl}/api/documents/42/blob`, { headers })).status,
      409,
    )
    reasons.push('hash_mismatch')

    const rows = fixture.db.prepare(`
      SELECT allowed, reason
      FROM access_logs
      ORDER BY id
    `).all()
    assert.deepEqual(rows.map((row) => row.reason), reasons)
    assert.ok(rows.every((row) => row.allowed === 0))
  } finally {
    await fixture.close()
  }
})

test('revogacao bloqueia leituras posteriores de chave e blob', async () => {
  const fixture = await createDocumentFixture()
  try {
    const uploaded = await confirmSampleDocument(fixture)
    const doctorToken = await fixture.login('doctor')
    const headers = { Authorization: `Bearer ${doctorToken}` }
    addDoctorGrant(fixture, 26)
    shareDoctorKey(fixture, uploaded.id, 26)

    assert.equal(
      (await fetch(`${fixture.baseUrl}/api/documents/42/key`, { headers })).status,
      200,
    )
    assert.equal(
      (await fetch(`${fixture.baseUrl}/api/documents/42/blob`, { headers })).status,
      200,
    )

    fixture.grants.get('26').revoked = true

    const keyResponse = await fetch(`${fixture.baseUrl}/api/documents/42/key`, { headers })
    assert.equal(keyResponse.status, 403)
    assert.equal((await keyResponse.text()).includes('wrappedKey'), false)

    const blobResponse = await fetch(`${fixture.baseUrl}/api/documents/42/blob`, { headers })
    assert.equal(blobResponse.status, 403)
    assert.equal(blobResponse.headers.get('content-type')?.includes('application/octet-stream'), false)

    const rows = fixture.db.prepare(`
      SELECT grant_id, allowed, reason
      FROM access_logs
      ORDER BY id
    `).all()
    assert.deepEqual(rows, [
      { grant_id: '26', allowed: 1, reason: null },
      { grant_id: '26', allowed: 1, reason: null },
      { grant_id: '26', allowed: 0, reason: 'revoked' },
      { grant_id: '26', allowed: 0, reason: 'revoked' },
    ])
  } finally {
    await fixture.close()
  }
})

test('falha ao gravar auditoria impede leituras e retorna erro explicito', async () => {
  const fixture = await createDocumentFixture({ failAccessLog: true })
  try {
    const uploaded = await confirmSampleDocument(fixture)
    const doctorToken = await fixture.login('doctor')
    const headers = { Authorization: `Bearer ${doctorToken}` }
    const deniedResponse = await fetch(
      `${fixture.baseUrl}/api/documents/42/key`,
      { headers },
    )
    assert.equal(deniedResponse.status, 500)
    assert.equal(
      (await deniedResponse.json()).error,
      'Não foi possível registrar a tentativa de acesso ao documento.',
    )

    addDoctorGrant(fixture, 31)
    shareDoctorKey(fixture, uploaded.id, 31)

    const patientToken = await fixture.login('patient')
    const patientHeaders = { Authorization: `Bearer ${patientToken}` }
    const patientKeyResponse = await fetch(
      `${fixture.baseUrl}/api/documents/42/key`,
      { headers: patientHeaders },
    )
    assert.equal(patientKeyResponse.status, 500)
    assert.equal((await patientKeyResponse.text()).includes('wrappedKey'), false)

    const patientBlobResponse = await fetch(
      `${fixture.baseUrl}/api/documents/42/blob`,
      { headers: patientHeaders },
    )
    assert.equal(patientBlobResponse.status, 500)
    assert.equal(patientBlobResponse.headers.get('content-type')?.includes('application/octet-stream'), false)

    const keyResponse = await fetch(`${fixture.baseUrl}/api/documents/42/key`, { headers })
    assert.equal(keyResponse.status, 500)
    assert.equal((await keyResponse.text()).includes('wrappedKey'), false)

    const blobResponse = await fetch(`${fixture.baseUrl}/api/documents/42/blob`, { headers })
    assert.equal(blobResponse.status, 500)
    assert.equal(blobResponse.headers.get('content-type')?.includes('application/octet-stream'), false)
    assert.equal(fixture.db.prepare('SELECT COUNT(*) AS count FROM access_logs').get().count, 0)
  } finally {
    await fixture.close()
  }
})

test('auditoria une eventos chain e acessos api com autorizacao e paginacao', async () => {
  const fixture = await createDocumentFixture()
  try {
    const patient = fixture.addresses.patient
    const doctor = fixture.addresses.doctor
    fixture.auditEvents.push(
      {
        args: { patient, actor: doctor, action: 0n, refId: 42n, timestamp: 200n },
        index: 1,
        transactionHash: `0x${'a'.repeat(64)}`,
      },
      {
        args: { patient, actor: doctor, action: 3n, refId: 8n, timestamp: 100n },
        index: 2,
        transactionHash: `0x${'b'.repeat(64)}`,
      },
    )
    fixture.db.prepare(`
      INSERT INTO access_logs (patient, actor, record_id, grant_id, allowed, reason, created_at)
      VALUES (?, ?, '43', NULL, 0, 'expired', 300)
    `).run(patient, doctor)
    fixture.db.prepare(`
      INSERT INTO access_logs (patient, actor, record_id, grant_id, allowed, reason, created_at)
      VALUES (?, ?, '44', '9', 1, NULL, 150)
    `).run(patient, doctor)

    const patientToken = await fixture.login('patient')
    const doctorToken = await fixture.login('doctor')
    const url = `${fixture.baseUrl}/api/audit/${patient}`
    const patientHeaders = { Authorization: `Bearer ${patientToken}` }

    const page = await fetch(`${url}?limit=2`, { headers: patientHeaders })
    assert.equal(page.status, 200)
    const pageBody = await page.json()
    assert.deepEqual(pageBody.entries.map((entry) => [entry.source, entry.action, entry.timestamp]), [
      ['api', 'RecordAccessed', 300],
      ['chain', 'RecordAdded', 200],
    ])
    assert.equal(pageBody.entries[0].allowed, 0)
    assert.equal(pageBody.entries[0].reason, 'expired')
    assert.equal(pageBody.entries[1].allowed, null)
    assert.equal(pageBody.entries[1].reason, null)

    const olderPage = await fetch(`${url}?limit=2&before=200`, { headers: patientHeaders })
    assert.equal(olderPage.status, 200)
    const olderBody = await olderPage.json()
    assert.deepEqual(olderBody.entries.map((entry) => entry.timestamp), [150, 100])
    assert.equal(olderBody.entries[1].action, 'AccessRevoked')

    assert.equal((await fetch(url, { headers: { Authorization: `Bearer ${doctorToken}` } })).status, 403)
    assert.equal((await fetch(url)).status, 401)
    assert.equal((await fetch(`${url}?limit=201`, { headers: patientHeaders })).status, 400)
    assert.equal((await fetch(`${url}?before=-1`, { headers: patientHeaders })).status, 400)
  } finally {
    await fixture.close()
  }
})

test('rotas administrativas recusam sessoes que nao sao do owner', async () => {
  const fixture = await createDocumentFixture()
  try {
    const patientToken = await fixture.login('patient')
    const headers = {
      Authorization: `Bearer ${patientToken}`,
      'Content-Type': 'application/json',
    }
    assert.equal(
      (await fetch(`${fixture.baseUrl}/api/users/pending`, { headers })).status,
      403,
    )
    assert.equal(
      (await fetch(`${fixture.baseUrl}/api/users/validate`, {
        method: 'POST',
        headers,
        body: JSON.stringify({ status: 'validated' }),
      })).status,
      403,
    )
  } finally {
    await fixture.close()
  }
})

test('upload grava blob cifrado e metadados pendentes', async () => {
  const fixture = await createDocumentFixture()
  try {
    const blob = createBlob()
    const response = await fixture.upload({ blob })
    assert.equal(response.status, 201)
    const result = await response.json()
    assert.match(result.id, /^[0-9a-f-]{36}$/)
    assert.equal(result.storageRef, `local:${result.id}`)
    assert.equal(result.contentHash, hashBlob(blob))
    assert.equal(result.size, blob.length)

    const document = fixture.db.prepare('SELECT * FROM documents WHERE id = ?').get(result.id)
    assert.equal(document.patient, fixture.addresses.patient)
    assert.equal(document.uploader, fixture.addresses.lab)
    assert.equal(document.category, 'exam')
    assert.equal(document.mime, 'application/octet-stream')
    assert.equal(document.size, blob.length)
    assert.equal(document.status, 'pending')
    assert.equal(document.record_id, null)
    assert.deepEqual(fixture.blobs.get(result.storageRef), blob)
  } finally {
    await fixture.close()
  }
})

test('upload exige sessão e recusa perfil paciente', async () => {
  const fixture = await createDocumentFixture()
  try {
    assert.equal((await fixture.upload({ token: 'inválido' })).status, 401)
    const patientToken = await fixture.login('patient')
    assert.equal((await fixture.upload({ role: 'patient', token: patientToken })).status, 403)
  } finally {
    await fixture.close()
  }
})

test('upload respeita a categoria permitida para laboratório e médico', async () => {
  const fixture = await createDocumentFixture()
  try {
    assert.equal((await fixture.upload({ category: 'diagnosis' })).status, 403)
    assert.equal((await fixture.upload({ role: 'doctor', category: 'exam' })).status, 403)
  } finally {
    await fixture.close()
  }
})

test('upload médico exige permissão WRITE ativa para a categoria', async () => {
  let writePermission = false
  const permissionCalls = []
  const fixture = await createDocumentFixture({
    accessGrants: {
      hasPermission: async (...args) => {
        permissionCalls.push(args)
        return writePermission
      },
    },
  })
  try {
    const denied = await fixture.upload({ role: 'doctor' })
    assert.equal(denied.status, 403)
    assert.equal(fixture.db.prepare('SELECT COUNT(*) AS count FROM documents').get().count, 0)
    assert.equal(fixture.blobs.size, 0)
    assert.deepEqual(permissionCalls[0], [
      fixture.addresses.patient,
      fixture.addresses.doctor,
      1n,
      2,
    ])

    writePermission = true
    assert.equal((await fixture.upload({ role: 'doctor' })).status, 201)
  } finally {
    await fixture.close()
  }
})

test('paciente compartilha a chave e médico acessa o arquivo somente com grant READ ativo', async () => {
  const fixture = await createDocumentFixture()
  try {
    const blob = createBlob()
    const uploadResult = await (await fixture.upload({ blob })).json()
    fixture.records.set('42', {
      id: 42n,
      patient: fixture.addresses.patient,
      author: fixture.addresses.lab,
      category: 0n,
      contentHash: uploadResult.contentHash,
      storageRef: uploadResult.storageRef,
    })
    const patientKey = createWrappedKey()
    const labToken = await fixture.login('lab')
    assert.equal(
      (await fixture.confirm(uploadResult.id, '42', labToken, patientKey)).status,
      200,
    )

    const doctorToken = await fixture.login('doctor')
    const patientToken = await fixture.login('patient')
    const keyUrl = `${fixture.baseUrl}/api/documents/42/key`
    const blobUrl = `${fixture.baseUrl}/api/documents/42/blob`
    const missingDocumentResponse = await fetch(
      `${fixture.baseUrl}/api/documents/999/key`,
      { headers: { Authorization: `Bearer ${patientToken}` } },
    )
    assert.equal(missingDocumentResponse.status, 404)
    assert.equal(
      (await missingDocumentResponse.json()).code,
      'DOCUMENT_NOT_FOUND',
    )
    const patientKeyResponse = await fetch(keyUrl, {
      headers: { Authorization: `Bearer ${patientToken}` },
    })
    assert.equal(patientKeyResponse.status, 200)
    assert.deepEqual((await patientKeyResponse.json()).wrappedKey, patientKey)
    const patientBlobResponse = await fetch(blobUrl, {
      headers: { Authorization: `Bearer ${patientToken}` },
    })
    assert.equal(patientBlobResponse.status, 200)
    assert.deepEqual(
      Buffer.from(await patientBlobResponse.arrayBuffer()),
      blob,
    )

    assert.equal(
      (
        await fetch(keyUrl, {
          headers: { Authorization: `Bearer ${doctorToken}` },
        })
      ).status,
      403,
    )

    fixture.grants.set('7', {
      id: 7n,
      patient: fixture.addresses.patient,
      grantee: fixture.addresses.doctor,
      categoriesMask: 1,
      permissions: 1,
      expiresAt: BigInt(Math.floor(Date.now() / 1000) + 3600),
      revoked: false,
      recordIds: [],
    })
    assert.equal(
      (
        await fetch(keyUrl, {
          headers: { Authorization: `Bearer ${doctorToken}` },
        })
      ).status,
      404,
    )
    assert.equal(
      (
        await fetch(blobUrl, {
          headers: { Authorization: `Bearer ${doctorToken}` },
        })
      ).status,
      404,
    )

    const doctorKey = createWrappedKey()
    const shareResponse = await fetch(`${fixture.baseUrl}/api/documents/42/share`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${patientToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ grantId: '7', wrappedKey: doctorKey }),
    })
    assert.equal(shareResponse.status, 201)
    assert.deepEqual(await shareResponse.json(), {
      recordId: '42',
      grantId: '7',
      recipient: fixture.addresses.doctor,
      status: 'shared',
    })

    const keyResponse = await fetch(keyUrl, {
      headers: { Authorization: `Bearer ${doctorToken}` },
    })
    assert.equal(keyResponse.status, 200)
    assert.equal(keyResponse.headers.get('cache-control'), 'no-store')
    assert.deepEqual((await keyResponse.json()).wrappedKey, doctorKey)

    const blobResponse = await fetch(blobUrl, {
      headers: { Authorization: `Bearer ${doctorToken}` },
    })
    assert.equal(blobResponse.status, 200)
    assert.equal(blobResponse.headers.get('cache-control'), 'no-store')
    assert.equal(blobResponse.headers.get('x-content-hash'), uploadResult.contentHash)
    assert.deepEqual(
      Buffer.from(await blobResponse.arrayBuffer()),
      blob,
    )

    fixture.grants.get('7').revoked = true
    assert.equal(
      (
        await fetch(keyUrl, {
          headers: { Authorization: `Bearer ${doctorToken}` },
        })
      ).status,
      403,
    )
    assert.equal(
      (
        await fetch(blobUrl, {
          headers: { Authorization: `Bearer ${doctorToken}` },
        })
      ).status,
      403,
    )
  } finally {
    await fixture.close()
  }
})

test('paciente não pode compartilhar chave por grant sem READ ou fora do escopo', async () => {
  const fixture = await createDocumentFixture()
  try {
    const uploadResult = await (await fixture.upload()).json()
    fixture.records.set('42', {
      id: 42n,
      patient: fixture.addresses.patient,
      author: fixture.addresses.lab,
      category: 0n,
      contentHash: uploadResult.contentHash,
      storageRef: uploadResult.storageRef,
    })
    assert.equal(
      (
        await fixture.confirm(
          uploadResult.id,
          '42',
          await fixture.login('lab'),
        )
      ).status,
      200,
    )

    fixture.grants.set('8', {
      id: 8n,
      patient: fixture.addresses.patient,
      grantee: fixture.addresses.doctor,
      categoriesMask: 1,
      permissions: 2,
      expiresAt: BigInt(Math.floor(Date.now() / 1000) + 3600),
      revoked: false,
      recordIds: [],
    })
    const patientToken = await fixture.login('patient')
    const shareUrl = `${fixture.baseUrl}/api/documents/42/share`
    const writeOnlyResponse = await fetch(shareUrl, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${patientToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ grantId: '8', wrappedKey: createWrappedKey() }),
    })
    assert.equal(writeOnlyResponse.status, 403)

    fixture.grants.get('8').permissions = 1
    fixture.grants.get('8').recordIds = ['99']
    const outOfScopeResponse = await fetch(shareUrl, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${patientToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ grantId: '8', wrappedKey: createWrappedKey() }),
    })
    assert.equal(outOfScopeResponse.status, 403)
    assert.equal(
      fixture.db.prepare('SELECT COUNT(*) AS count FROM wrapped_keys WHERE recipient = ?')
        .get(fixture.addresses.doctor).count,
      0,
    )
  } finally {
    await fixture.close()
  }
})

test('upload exige paciente existente e validado na blockchain', async () => {
  const fixture = await createDocumentFixture()
  try {
    const missingPatient = Wallet.createRandom().address
    assert.equal((await fixture.upload({ patient: missingPatient })).status, 404)

    fixture.identities.set(fixture.addresses.patient, {
      registeredAt: 1n,
      status: 1n,
      role: 1n,
    })
    assert.equal((await fixture.upload()).status, 403)
  } finally {
    await fixture.close()
  }
})

test('upload valida hash, cabeçalhos, content-type e formato do blob', async () => {
  const fixture = await createDocumentFixture()
  try {
    const blob = createBlob()
    assert.equal(
      (await fixture.upload({ blob, contentHash: `0x${'0'.repeat(64)}` })).status,
      400,
    )
    assert.equal(
      (await fixture.upload({ headers: { 'X-Patient': 'invalido' } })).status,
      400,
    )
    assert.equal(
      (await fixture.upload({ headers: { 'X-Category': 'unknown' } })).status,
      400,
    )
    assert.equal(
      (await fixture.upload({ headers: { 'X-Content-Hash': 'xyz' } })).status,
      400,
    )
    assert.equal((await fixture.upload({ contentType: 'text/plain' })).status, 400)
    assert.equal((await fixture.upload({ blob: createBlob(2) })).status, 400)
    assert.equal((await fixture.upload({ blob: createBlob(1, 28) })).status, 400)
  } finally {
    await fixture.close()
  }
})

test('upload rejeita blob maior que o limite configurado', async () => {
  const fixture = await createDocumentFixture({ maxBlobBytes: 32 })
  try {
    assert.equal((await fixture.upload({ blob: createBlob(1, 33) })).status, 413)
  } finally {
    await fixture.close()
  }
})

test('upload rejeita hash de conteúdo duplicado', async () => {
  const fixture = await createDocumentFixture()
  try {
    const blob = createBlob()
    assert.equal((await fixture.upload({ blob })).status, 201)
    assert.equal((await fixture.upload({ blob })).status, 409)
    assert.equal(
      fixture.db.prepare('SELECT COUNT(*) AS count FROM documents').get().count,
      1,
    )
  } finally {
    await fixture.close()
  }
})

test('confirma documento com dados on-chain e chave embrulhada', async () => {
  const fixture = await createDocumentFixture()
  try {
    const blob = createBlob()
    const uploadResponse = await fixture.upload({ blob })
    const uploaded = await uploadResponse.json()
    fixture.records.set('42', {
      id: 42n,
      patient: fixture.addresses.patient,
      author: fixture.addresses.lab,
      category: 0n,
      contentHash: uploaded.contentHash,
      storageRef: uploaded.storageRef,
    })

    const response = await fixture.confirm(
      uploaded.id,
      '42',
      await fixture.login('lab'),
    )
    assert.equal(response.status, 200)
    assert.deepEqual(await response.json(), {
      id: uploaded.id,
      recordId: '42',
      status: 'confirmed',
    })
    const document = fixture.db.prepare('SELECT * FROM documents WHERE id = ?').get(uploaded.id)
    const key = fixture.db.prepare('SELECT * FROM wrapped_keys WHERE document_id = ?')
      .get(uploaded.id)
    assert.equal(document.record_id, '42')
    assert.equal(document.status, 'confirmed')
    assert.ok(document.confirmed_at)
    assert.equal(key.recipient, fixture.addresses.patient)
    assert.equal(key.grant_id, null)
    assert.equal(Buffer.from(key.ephemeral_pub, 'base64').length, 32)
  } finally {
    await fixture.close()
  }
})

test('confirmação só pode ser feita pelo remetente', async () => {
  const fixture = await createDocumentFixture()
  try {
    const uploaded = await (await fixture.upload()).json()
    assert.equal(
      (await fixture.confirm(uploaded.id, '42', await fixture.login('doctor'))).status,
      403,
    )
  } finally {
    await fixture.close()
  }
})

test('confirmação recusa cada divergência entre documento e registro on-chain', async () => {
  for (const mismatch of ['author', 'patient', 'category', 'contentHash', 'storageRef']) {
    const fixture = await createDocumentFixture()
    try {
      const uploaded = await (await fixture.upload()).json()
      const record = {
        id: 42n,
        patient: fixture.addresses.patient,
        author: fixture.addresses.lab,
        category: 0n,
        contentHash: uploaded.contentHash,
        storageRef: uploaded.storageRef,
      }
      if (mismatch === 'author') record.author = fixture.addresses.doctor
      if (mismatch === 'patient') record.patient = fixture.addresses.doctor
      if (mismatch === 'category') record.category = 1n
      if (mismatch === 'contentHash') record.contentHash = `0x${'1'.repeat(64)}`
      if (mismatch === 'storageRef') record.storageRef = 'local:other'
      fixture.records.set('42', record)

      const response = await fixture.confirm(
        uploaded.id,
        '42',
        await fixture.login('lab'),
      )
      assert.equal(response.status, 400, mismatch)
      assert.equal(
        fixture.db.prepare('SELECT COUNT(*) AS count FROM wrapped_keys').get().count,
        0,
      )
    } finally {
      await fixture.close()
    }
  }
})

test('confirmação devolve 404 para registro on-chain inexistente', async () => {
  const fixture = await createDocumentFixture()
  try {
    const uploaded = await (await fixture.upload()).json()
    const response = await fixture.confirm(uploaded.id, '999', await fixture.login('lab'))
    assert.equal(response.status, 404)
  } finally {
    await fixture.close()
  }
})

test('confirmação repetida é idempotente e outro recordId conflita', async () => {
  const fixture = await createDocumentFixture()
  try {
    const uploaded = await (await fixture.upload()).json()
    fixture.records.set('42', {
      id: 42n,
      patient: fixture.addresses.patient,
      author: fixture.addresses.lab,
      category: 0n,
      contentHash: uploaded.contentHash,
      storageRef: uploaded.storageRef,
    })
    const token = await fixture.login('lab')

    assert.equal((await fixture.confirm(uploaded.id, '42', token)).status, 200)
    assert.equal((await fixture.confirm(uploaded.id, '42', token)).status, 200)
    assert.equal((await fixture.confirm(uploaded.id, '43', token)).status, 409)
    assert.equal(
      fixture.db.prepare('SELECT COUNT(*) AS count FROM wrapped_keys').get().count,
      1,
    )
  } finally {
    await fixture.close()
  }
})

test('confirmação rejeita recordId já associado a outro documento', async () => {
  const fixture = await createDocumentFixture()
  try {
    const uploaded = await (await fixture.upload()).json()
    fixture.records.set('42', {
      id: 42n,
      patient: fixture.addresses.patient,
      author: fixture.addresses.lab,
      category: 0n,
      contentHash: uploaded.contentHash,
      storageRef: uploaded.storageRef,
    })
    fixture.db.prepare(`
      INSERT INTO documents (
        id, record_id, patient, uploader, category, storage_ref,
        content_hash, mime, size, status
      ) VALUES (?, '42', ?, ?, 'exam', ?, ?, 'application/octet-stream', 29, 'confirmed')
    `).run(
      '223e4567-e89b-42d3-a456-426614174000',
      fixture.addresses.patient,
      fixture.addresses.lab,
      'local:other',
      `0x${'1'.repeat(64)}`,
    )

    assert.equal(
      (await fixture.confirm(uploaded.id, '42', await fixture.login('lab'))).status,
      409,
    )
    assert.equal(
      fixture.db.prepare('SELECT COUNT(*) AS count FROM wrapped_keys').get().count,
      0,
    )
  } finally {
    await fixture.close()
  }
})

test('confirmação rejeita wrappedKey malformada', async () => {
  const fixture = await createDocumentFixture()
  try {
    const uploaded = await (await fixture.upload()).json()
    const malformed = createWrappedKey()
    malformed.ephemeralPub = Buffer.alloc(31).toString('base64')
    assert.equal(
      (await fixture.confirm(uploaded.id, '42', await fixture.login('lab'), malformed)).status,
      400,
    )
    assert.equal(
      fixture.db.prepare('SELECT COUNT(*) AS count FROM wrapped_keys').get().count,
      0,
    )
  } finally {
    await fixture.close()
  }
})

test('falha na atualização do documento reverte a inserção da wrapped_key', async () => {
  const fixture = await createDocumentFixture()
  try {
    const uploaded = await (await fixture.upload()).json()
    fixture.records.set('42', {
      id: 42n,
      patient: fixture.addresses.patient,
      author: fixture.addresses.lab,
      category: 0n,
      contentHash: uploaded.contentHash,
      storageRef: uploaded.storageRef,
    })
    fixture.db.exec(`
      CREATE TRIGGER reject_document_confirmation
      BEFORE UPDATE OF status ON documents
      BEGIN
        SELECT RAISE(ABORT, 'falha simulada');
      END;
    `)

    assert.equal(
      (await fixture.confirm(uploaded.id, '42', await fixture.login('lab'))).status,
      500,
    )
    assert.equal(
      fixture.db.prepare('SELECT COUNT(*) AS count FROM wrapped_keys').get().count,
      0,
    )
    assert.equal(
      fixture.db.prepare('SELECT status FROM documents WHERE id = ?').get(uploaded.id).status,
      'pending',
    )
  } finally {
    await fixture.close()
  }
})

test('LocalStorageProvider grava, lê e rejeita identificadores inválidos', async () => {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'healthmap-blobs-'))
  const storage = new LocalStorageProvider(directory)
  const id = '123e4567-e89b-42d3-a456-426614174000'
  const bytes = Buffer.from([1, 2, 3])
  try {
    const storageRef = await storage.put(id, bytes)
    assert.equal(storageRef, `local:${id}`)
    assert.deepEqual(await storage.get(storageRef), bytes)
    await assert.rejects(storage.put('../escape', bytes), /Identificador de storage inválido/)
    await assert.rejects(storage.get('local:../escape'), /Identificador de storage inválido/)
    await assert.rejects(storage.remove('local:../escape'), /Identificador de storage inválido/)
  } finally {
    fs.rmSync(directory, { recursive: true, force: true })
  }
})

test('busca autenticada retorna somente médicos validados sem dados pessoais', async () => {
  const db = openMemoryDatabase()
  const patient = Wallet.createRandom()
  const doctor = Wallet.createRandom()
  const pendingDoctor = Wallet.createRandom()
  const identities = new Map([
    [patient.address.toLowerCase(), { registeredAt: 1n, status: 2n, role: 1n }],
    [doctor.address.toLowerCase(), { registeredAt: 1n, status: 2n, role: 2n }],
    [pendingDoctor.address.toLowerCase(), { registeredAt: 1n, status: 1n, role: 2n }],
  ])
  db.prepare(`
    INSERT INTO users (address, role, name, email, cpf)
    VALUES (?, 'patient', 'Paciente', 'patient@example.com', '52998224725')
  `).run(patient.address.toLowerCase())
  const insertDoctor = db.prepare(`
    INSERT INTO users (address, role, name, email, cpf, crm, specialty)
    VALUES (?, 'doctor', ?, ?, ?, '12345-AL', 'Cardiologia')
  `)
  insertDoctor.run(doctor.address.toLowerCase(), 'Dra. Teste', 'doctor@example.com', '11144477735')
  insertDoctor.run(
    pendingDoctor.address.toLowerCase(),
    'Dr. Pendente',
    'pending@example.com',
    '11122233396',
  )

  const app = createApp({
    db,
    registry: {
      getIdentity: async (address) =>
        identities.get(address.toLowerCase()) || {
          registeredAt: 0n,
          status: 0n,
          role: 0n,
        },
    },
  })
  const server = app.listen(0)
  await new Promise((resolve) => server.once('listening', resolve))
  const baseUrl = `http://127.0.0.1:${server.address().port}`

  try {
    const login = await loginWallet(baseUrl, patient, 'patient')
    const session = await login.json()
    const response = await fetch(`${baseUrl}/api/users/search?q=cardio`, {
      headers: { Authorization: `Bearer ${session.token}` },
    })
    assert.equal(response.status, 200)
    const body = await response.json()
    assert.deepEqual(body.users, [{
      address: doctor.address.toLowerCase(),
      name: 'Dra. Teste',
      specialty: 'Cardiologia',
    }])
    assert.equal(JSON.stringify(body).includes('doctor@example.com'), false)

    const unauthorized = await fetch(`${baseUrl}/api/users/search?q=cardio`)
    assert.equal(unauthorized.status, 401)
  } finally {
    await new Promise((resolve) => server.close(resolve))
    db.close()
  }
})

test('laboratório lista apenas documentos confirmados enviados por sua carteira', async () => {
  const db = openMemoryDatabase()
  const lab = Wallet.createRandom()
  const otherLab = Wallet.createRandom()
  const patient = Wallet.createRandom()
  const documentId = randomUUID()
  const hash = `0x${'a'.repeat(64)}`
  const storageRef = 'local:confirmed-document'
  db.prepare(`
    INSERT INTO users (address, role, name, email, cnpj)
    VALUES (?, 'lab', 'Laboratório', 'lab@example.com', '11222333000181')
  `).run(lab.address.toLowerCase())
  const insertDocument = db.prepare(`
    INSERT INTO documents (
      id, record_id, patient, uploader, category, storage_ref,
      content_hash, mime, size, status, confirmed_at
    ) VALUES (?, ?, ?, ?, 'exam', ?, ?, 'application/octet-stream', 30, ?, 100)
  `)
  insertDocument.run(
    documentId,
    '1',
    patient.address.toLowerCase(),
    lab.address.toLowerCase(),
    storageRef,
    hash,
    'confirmed',
  )
  insertDocument.run(
    randomUUID(),
    null,
    patient.address.toLowerCase(),
    lab.address.toLowerCase(),
    'local:pending-document',
    `0x${'b'.repeat(64)}`,
    'pending',
  )
  insertDocument.run(
    randomUUID(),
    '2',
    patient.address.toLowerCase(),
    otherLab.address.toLowerCase(),
    'local:other-lab-document',
    `0x${'c'.repeat(64)}`,
    'confirmed',
  )

  const app = createApp({
    db,
    registry: {
      getIdentity: async (address) => ({
        registeredAt: 1n,
        status: 2n,
        role: address.toLowerCase() === lab.address.toLowerCase() ? 3n : 1n,
      }),
    },
    medicalRecords: {
      getRecord: async (recordId) => ({
        id: BigInt(recordId),
        patient: patient.address.toLowerCase(),
        author: lab.address.toLowerCase(),
        category: 0n,
        contentHash: hash,
        storageRef,
        createdAt: 100n,
      }),
    },
  })
  const server = app.listen(0)
  await new Promise((resolve) => server.once('listening', resolve))
  const baseUrl = `http://127.0.0.1:${server.address().port}`

  try {
    const login = await loginWallet(baseUrl, lab, 'lab')
    const session = await login.json()
    const response = await fetch(`${baseUrl}/api/documents`, {
      headers: { Authorization: `Bearer ${session.token}` },
    })
    assert.equal(response.status, 200)
    const body = await response.json()
    assert.equal(body.documents.length, 1)
    assert.equal(body.documents[0].id, documentId)
    assert.equal(body.documents[0].status, 'confirmed')
    assert.equal(body.documents[0].recordId, '1')
    assert.equal(body.pendingCount, 1)
  } finally {
    await new Promise((resolve) => server.close(resolve))
    db.close()
  }
})
