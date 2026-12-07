import Database from 'better-sqlite3'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const currentDir = path.dirname(fileURLToPath(import.meta.url))
const databasePath =
  process.env.HEALTHMAP_DB_PATH || path.join(currentDir, 'healthmap.sqlite')

export function openDatabase() {
  fs.mkdirSync(path.dirname(databasePath), { recursive: true })
  const db = new Database(databasePath)
  db.pragma('foreign_keys = ON')
  db.exec(fs.readFileSync(path.join(currentDir, 'schema.sql'), 'utf8'))
  return db
}
