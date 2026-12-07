import test from 'node:test'
import assert from 'node:assert/strict'
import Database from 'better-sqlite3'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { createApp } from './app.js'
import { isValidCnpj, isValidCpf } from './validation.js'

function openMemoryDatabase() {
  const db = new Database(':memory:')
  const dir = path.dirname(fileURLToPath(import.meta.url))
  db.exec(fs.readFileSync(path.join(dir, 'db', 'schema.sql'), 'utf8'))
  return db
}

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
