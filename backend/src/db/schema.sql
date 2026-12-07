CREATE TABLE IF NOT EXISTS users (
  address     TEXT PRIMARY KEY CHECK (address = lower(address) AND length(address) = 42),
  role        TEXT NOT NULL CHECK (role IN ('patient', 'doctor', 'lab')),
  name        TEXT NOT NULL,
  email       TEXT NOT NULL,
  cpf         TEXT CHECK (cpf IS NULL OR length(cpf) = 11),
  cnpj        TEXT CHECK (cnpj IS NULL OR length(cnpj) = 14),
  crm         TEXT,
  specialty   TEXT,
  created_at  INTEGER NOT NULL DEFAULT (unixepoch()),
  CHECK (
    (role = 'patient' AND cpf  IS NOT NULL AND cnpj IS NULL AND crm IS NULL AND specialty IS NULL) OR
    (role = 'lab'     AND cnpj IS NOT NULL AND cpf  IS NULL AND crm IS NULL AND specialty IS NULL) OR
    (role = 'doctor'  AND cpf  IS NOT NULL AND cnpj IS NULL AND crm IS NOT NULL AND specialty IS NOT NULL)
  )
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_users_cpf  ON users (cpf)  WHERE cpf  IS NOT NULL;
CREATE UNIQUE INDEX IF NOT EXISTS idx_users_cnpj ON users (cnpj) WHERE cnpj IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_users_role ON users (role);

CREATE TABLE IF NOT EXISTS nonces (
  nonce       TEXT PRIMARY KEY,
  address     TEXT NOT NULL CHECK (address = lower(address)),
  message     TEXT NOT NULL,
  expires_at  INTEGER NOT NULL,
  used_at     INTEGER
);

CREATE INDEX IF NOT EXISTS idx_nonces_address ON nonces (address);

CREATE TABLE IF NOT EXISTS documents (
  id            TEXT PRIMARY KEY,
  record_id     TEXT UNIQUE,
  patient       TEXT NOT NULL CHECK (patient  = lower(patient)),
  uploader      TEXT NOT NULL CHECK (uploader = lower(uploader)),
  category      TEXT NOT NULL CHECK (category IN ('exam', 'diagnosis', 'prescription')),
  storage_ref   TEXT NOT NULL,
  content_hash  TEXT NOT NULL,
  mime          TEXT NOT NULL,
  size          INTEGER NOT NULL CHECK (size > 0),
  status        TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'confirmed')),
  created_at    INTEGER NOT NULL DEFAULT (unixepoch()),
  confirmed_at  INTEGER,
  CHECK ((status = 'confirmed') = (record_id IS NOT NULL))
);

CREATE INDEX IF NOT EXISTS idx_documents_patient ON documents (patient, created_at);

CREATE TABLE IF NOT EXISTS wrapped_keys (
  document_id    TEXT NOT NULL REFERENCES documents (id),
  recipient      TEXT NOT NULL CHECK (recipient = lower(recipient)),
  ephemeral_pub  TEXT NOT NULL,
  iv             TEXT NOT NULL,
  wrapped_key    TEXT NOT NULL,
  grant_id       TEXT,
  created_at     INTEGER NOT NULL DEFAULT (unixepoch()),
  PRIMARY KEY (document_id, recipient)
);

CREATE TABLE IF NOT EXISTS access_logs (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  patient     TEXT NOT NULL CHECK (patient = lower(patient)),
  actor       TEXT NOT NULL CHECK (actor   = lower(actor)),
  record_id   TEXT,
  grant_id    TEXT,
  allowed     INTEGER NOT NULL CHECK (allowed IN (0, 1)),
  reason      TEXT,
  created_at  INTEGER NOT NULL DEFAULT (unixepoch())
);

CREATE INDEX IF NOT EXISTS idx_access_logs_patient ON access_logs (patient, created_at);