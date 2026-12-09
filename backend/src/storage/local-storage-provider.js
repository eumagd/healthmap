import fs from 'node:fs/promises'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { StorageProvider } from './storage-provider.js'

const currentDir = path.dirname(fileURLToPath(import.meta.url))
const uuidV4Pattern =
  /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i

function validateId(id) {
  if (typeof id !== 'string' || !uuidV4Pattern.test(id)) {
    throw new TypeError('Identificador de storage inválido.')
  }
  return id.toLowerCase()
}

function idFromStorageRef(storageRef) {
  if (typeof storageRef !== 'string' || !storageRef.startsWith('local:')) {
    throw new TypeError('Referência de storage inválida.')
  }
  return validateId(storageRef.slice('local:'.length))
}

export class LocalStorageProvider extends StorageProvider {
  constructor(directory = process.env.BLOB_DIR || path.resolve(currentDir, '..', '..', 'data', 'blobs')) {
    super()
    this.directory = path.resolve(directory)
  }

  async put(id, bytes) {
    const safeId = validateId(id)
    if (!Buffer.isBuffer(bytes)) {
      throw new TypeError('O blob deve ser um Buffer.')
    }
    await fs.mkdir(this.directory, { recursive: true })
    await fs.writeFile(path.join(this.directory, safeId), bytes, { flag: 'wx' })
    return `local:${safeId}`
  }

  async get(storageRef) {
    const id = idFromStorageRef(storageRef)
    return fs.readFile(path.join(this.directory, id))
  }

  async remove(storageRef) {
    const id = idFromStorageRef(storageRef)
    await fs.unlink(path.join(this.directory, id))
  }
}
