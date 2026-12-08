import { x25519 } from "@noble/curves/ed25519";
import { getBytes } from "ethers";

const encoder = new TextEncoder();
const BLOB_VERSION = 1;
const BLOB_IV_LENGTH = 12;
const DEK_LENGTH = 32;
const HASH_PATTERN = /^0x[0-9a-fA-F]{64}$/;
const ADDRESS_PATTERN = /^0x[0-9a-fA-F]{40}$/;
const BLOB_AAD_PREFIX = encoder.encode("healthmap/v1|");
const WRAP_AAD_PREFIX = encoder.encode("healthmap/wrap/v1|");

export function buildDerivationMessage(address, chainId) {
  return [
    "HealthMap v1 — derivar chaves de criptografia",
    `Endereço: ${String(address).toLowerCase()}`,
    `Rede (chainId): ${chainId}`,
    "Esta assinatura não custa gás, não autoriza transações e não deve ser feita em outro site.",
  ].join("\n");
}

export async function deriveKeyPair(signer) {
  const address = await signer.getAddress();
  const network = await signer.provider.getNetwork();
  const message = buildDerivationMessage(address, network.chainId);
  const signature = await signer.signMessage(message);
  const signatureBytes = getBytes(signature);

  if (signatureBytes.length !== 65) {
    signatureBytes.fill(0);
    throw new Error("A assinatura de derivação deve ter 65 bytes.");
  }

  const salt = new TextEncoder().encode("healthmap-v1");
  const info = new TextEncoder().encode("healthmap/x25519/v1");
  let privateKey;
  let returningKeyPair = false;

  try {
    const keyMaterial = await crypto.subtle.importKey(
      "raw",
      signatureBytes,
      "HKDF",
      false,
      ["deriveBits"],
    );
    privateKey = new Uint8Array(
      await crypto.subtle.deriveBits(
        { name: "HKDF", hash: "SHA-256", salt, info },
        keyMaterial,
        256,
      ),
    );
    const publicKey = x25519.getPublicKey(privateKey);
    returningKeyPair = true;
    return { privateKey, publicKey };
  } finally {
    signatureBytes.fill(0);
    salt.fill(0);
    info.fill(0);
    if (!returningKeyPair) {
      privateKey?.fill(0);
    }
  }
}

export function publicKeyToBytes32Hex(publicKey) {
  if (!(publicKey instanceof Uint8Array) || publicKey.length !== 32) {
    throw new Error("A chave pública deve ter 32 bytes.");
  }

  if (publicKey.every((byte) => byte === 0)) {
    throw new Error("A chave pública não pode ser zero.");
  }

  return `0x${Array.from(publicKey, (byte) => byte.toString(16).padStart(2, "0")).join("")}`;
}

function requireBytes(value, length, label) {
  if (!(value instanceof Uint8Array) || (length !== undefined && value.length !== length)) {
    throw new Error(`${label} inválido.`);
  }
}

function requireAddress(address) {
  if (typeof address !== "string" || !ADDRESS_PATTERN.test(address)) {
    throw new Error("O endereço deve estar no formato 0x seguido de 40 dígitos hexadecimais.");
  }
  return address.toLowerCase();
}

function requireCategory(category) {
  if (typeof category !== "string" || category.trim().length === 0) {
    throw new Error("A categoria não pode ser vazia.");
  }
  return category;
}

function requireContentHash(contentHash) {
  if (typeof contentHash !== "string" || !HASH_PATTERN.test(contentHash)) {
    throw new Error("O contentHash deve conter 32 bytes em hexadecimal.");
  }
  return contentHash.toLowerCase();
}

function buildAad(prefix, address, categoryOrHash) {
  const suffix = encoder.encode(`${address}|${categoryOrHash}`);
  const aad = new Uint8Array(prefix.length + suffix.length);
  aad.set(prefix);
  aad.set(suffix, prefix.length);
  suffix.fill(0);
  return aad;
}

function isAllZero(bytes) {
  return bytes.every((byte) => byte === 0);
}

function concatenate(...parts) {
  const result = new Uint8Array(parts.reduce((total, part) => total + part.length, 0));
  let offset = 0;
  for (const part of parts) {
    result.set(part, offset);
    offset += part.length;
  }
  return result;
}

async function importAesKey(keyBytes, usages) {
  return crypto.subtle.importKey("raw", keyBytes, { name: "AES-GCM" }, false, usages);
}

export function generateDek() {
  return crypto.getRandomValues(new Uint8Array(DEK_LENGTH));
}

export async function encryptBlob({ dek, data, header, patientAddress, category }) {
  requireBytes(dek, DEK_LENGTH, "A DEK");
  const normalizedAddress = requireAddress(patientAddress);
  const normalizedCategory = requireCategory(category);
  if (header === null || typeof header !== "object" || Array.isArray(header)) {
    throw new Error("O cabeçalho deve ser um objeto.");
  }
  if (!(data instanceof Uint8Array) && !(typeof File !== "undefined" && data instanceof File)) {
    throw new Error("Os dados devem ser Uint8Array ou File.");
  }

  let headerBytes;
  let fileBytes;
  let plaintext;
  let keyBytes;
  let aad;
  let iv;
  let ciphertext;
  let blob;
  let returningBlob = false;

  try {
    const serializedHeader = JSON.stringify(header);
    if (typeof serializedHeader !== "string") {
      throw new Error("O cabeçalho não pôde ser serializado.");
    }
    headerBytes = encoder.encode(serializedHeader);
    if (headerBytes.length > 0xffffffff) {
      throw new Error("O cabeçalho excede o tamanho permitido.");
    }
    fileBytes = data instanceof Uint8Array ? data.slice() : new Uint8Array(await data.arrayBuffer());
    plaintext = new Uint8Array(4 + headerBytes.length + fileBytes.length);
    new DataView(plaintext.buffer).setUint32(0, headerBytes.length, false);
    plaintext.set(headerBytes, 4);
    plaintext.set(fileBytes, 4 + headerBytes.length);
    keyBytes = dek.slice();
    aad = buildAad(BLOB_AAD_PREFIX, normalizedAddress, normalizedCategory);
    iv = crypto.getRandomValues(new Uint8Array(BLOB_IV_LENGTH));

    const key = await importAesKey(keyBytes, ["encrypt"]);
    ciphertext = new Uint8Array(
      await crypto.subtle.encrypt({ name: "AES-GCM", iv, additionalData: aad, tagLength: 128 }, key, plaintext),
    );
    blob = new Uint8Array(1 + iv.length + ciphertext.length);
    blob[0] = BLOB_VERSION;
    blob.set(iv, 1);
    blob.set(ciphertext, 1 + iv.length);
    const digest = new Uint8Array(await crypto.subtle.digest("SHA-256", blob));
    try {
      const result = { blob, contentHash: `0x${bytesToHex(digest)}` };
      returningBlob = true;
      return result;
    } finally {
      digest.fill(0);
    }
  } finally {
    headerBytes?.fill(0);
    fileBytes?.fill(0);
    plaintext?.fill(0);
    keyBytes?.fill(0);
    aad?.fill(0);
    iv?.fill(0);
    ciphertext?.fill(0);
    if (!returningBlob) {
      blob?.fill(0);
    }
  }
}

export async function decryptBlob({ dek, blob, patientAddress, category }) {
  let keyBytes;
  let aad;
  let plaintext;
  let headerBytes;
  try {
    requireBytes(dek, DEK_LENGTH, "A DEK");
    requireBytes(blob);
    if (blob.length < 1 + BLOB_IV_LENGTH + 16 || blob[0] !== BLOB_VERSION) {
      throw new Error("Invalid blob.");
    }
    const normalizedAddress = requireAddress(patientAddress);
    const normalizedCategory = requireCategory(category);
    const iv = blob.slice(1, 1 + BLOB_IV_LENGTH);
    const ciphertext = blob.slice(1 + BLOB_IV_LENGTH);
    keyBytes = dek.slice();
    aad = buildAad(BLOB_AAD_PREFIX, normalizedAddress, normalizedCategory);
    let key;
    try {
      key = await importAesKey(keyBytes, ["decrypt"]);
      plaintext = new Uint8Array(
        await crypto.subtle.decrypt(
          { name: "AES-GCM", iv, additionalData: aad, tagLength: 128 },
          key,
          ciphertext,
        ),
      );
    } finally {
      iv.fill(0);
      ciphertext.fill(0);
    }
    if (plaintext.length < 4) {
      throw new Error("Invalid plaintext.");
    }
    const headerLength = new DataView(plaintext.buffer, plaintext.byteOffset, 4).getUint32(0, false);
    if (headerLength > plaintext.length - 4) {
      throw new Error("Invalid header.");
    }
    headerBytes = plaintext.slice(4, 4 + headerLength);
    const header = JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(headerBytes));
    if (header === null || typeof header !== "object" || Array.isArray(header)) {
      throw new Error("Invalid header.");
    }
    return { header, bytes: plaintext.slice(4 + headerLength) };
  } catch {
    throw new Error("Falha ao decifrar o documento");
  } finally {
    keyBytes?.fill(0);
    aad?.fill(0);
    plaintext?.fill(0);
    headerBytes?.fill(0);
  }
}

export async function wrapKey({ dek, recipientPublicKey, recipientAddress, contentHash }) {
  requireBytes(dek, DEK_LENGTH, "A DEK");
  requireBytes(recipientPublicKey, 32, "A chave pública do destinatário");
  const normalizedAddress = requireAddress(recipientAddress);
  const normalizedHash = requireContentHash(contentHash);

  let ephemeralPrivateKey;
  let ephemeralPub;
  let recipientPub;
  let sharedSecret;
  let salt;
  let info;
  let aad;
  let dekBytes;
  let wrappingKeyBytes;
  let wrappedKey;
  let iv;
  try {
    ephemeralPrivateKey = crypto.getRandomValues(new Uint8Array(32));
    ephemeralPub = x25519.getPublicKey(ephemeralPrivateKey);
    recipientPub = recipientPublicKey.slice();
    sharedSecret = x25519.getSharedSecret(ephemeralPrivateKey, recipientPub);
    if (isAllZero(sharedSecret)) {
      throw new Error("Não foi possível estabelecer uma chave compartilhada.");
    }

    salt = concatenate(ephemeralPub, recipientPub);
    info = encoder.encode("healthmap/wrap/v1");
    aad = buildAad(WRAP_AAD_PREFIX, normalizedAddress, normalizedHash);
    dekBytes = dek.slice();
    const keyMaterial = await crypto.subtle.importKey("raw", sharedSecret, "HKDF", false, ["deriveBits"]);
    wrappingKeyBytes = new Uint8Array(
      await crypto.subtle.deriveBits({ name: "HKDF", hash: "SHA-256", salt, info }, keyMaterial, 256),
    );
    const key = await importAesKey(wrappingKeyBytes, ["encrypt"]);
    iv = crypto.getRandomValues(new Uint8Array(BLOB_IV_LENGTH));
    wrappedKey = new Uint8Array(
      await crypto.subtle.encrypt({ name: "AES-GCM", iv, additionalData: aad, tagLength: 128 }, key, dekBytes),
    );
    return {
      v: 1,
      ephemeralPub: bytesToBase64(ephemeralPub),
      iv: bytesToBase64(iv),
      wrappedKey: bytesToBase64(wrappedKey),
    };
  } finally {
    ephemeralPrivateKey?.fill(0);
    ephemeralPub?.fill(0);
    recipientPub?.fill(0);
    sharedSecret?.fill(0);
    salt?.fill(0);
    info?.fill(0);
    aad?.fill(0);
    dekBytes?.fill(0);
    wrappingKeyBytes?.fill(0);
    iv?.fill(0);
    wrappedKey?.fill(0);
  }
}

export async function unwrapKey({ wrapped, recipientPrivateKey, recipientAddress, contentHash }) {
  let ephemeralPub;
  let iv;
  let wrappedKey;
  let recipientPub;
  let sharedSecret;
  let salt;
  let info;
  let aad;
  let wrappingKeyBytes;
  try {
    requireBytes(recipientPrivateKey, 32, "A chave privada do destinatário");
    if (!wrapped || wrapped.v !== 1) {
      throw new Error("Invalid wrapped key.");
    }
    const normalizedAddress = requireAddress(recipientAddress);
    const normalizedHash = requireContentHash(contentHash);
    ephemeralPub = base64ToBytes(wrapped.ephemeralPub);
    iv = base64ToBytes(wrapped.iv);
    wrappedKey = base64ToBytes(wrapped.wrappedKey);
    requireBytes(ephemeralPub, 32, "A chave pública efêmera");
    requireBytes(iv, BLOB_IV_LENGTH, "O IV");
    if (wrappedKey.length !== DEK_LENGTH + 16) {
      throw new Error("Invalid wrapped key.");
    }
    recipientPub = x25519.getPublicKey(recipientPrivateKey);
    sharedSecret = x25519.getSharedSecret(recipientPrivateKey, ephemeralPub);
    if (isAllZero(sharedSecret)) {
      throw new Error("Invalid shared secret.");
    }
    salt = concatenate(ephemeralPub, recipientPub);
    info = encoder.encode("healthmap/wrap/v1");
    aad = buildAad(WRAP_AAD_PREFIX, normalizedAddress, normalizedHash);
    const keyMaterial = await crypto.subtle.importKey("raw", sharedSecret, "HKDF", false, ["deriveBits"]);
    wrappingKeyBytes = new Uint8Array(
      await crypto.subtle.deriveBits({ name: "HKDF", hash: "SHA-256", salt, info }, keyMaterial, 256),
    );
    const key = await importAesKey(wrappingKeyBytes, ["decrypt"]);
    return new Uint8Array(
      await crypto.subtle.decrypt(
        { name: "AES-GCM", iv, additionalData: aad, tagLength: 128 },
        key,
        wrappedKey,
      ),
    );
  } catch {
    throw new Error("Falha ao desembrulhar a chave do documento");
  } finally {
    ephemeralPub?.fill(0);
    iv?.fill(0);
    wrappedKey?.fill(0);
    recipientPub?.fill(0);
    sharedSecret?.fill(0);
    salt?.fill(0);
    info?.fill(0);
    aad?.fill(0);
    wrappingKeyBytes?.fill(0);
  }
}

export function bytesToBase64(bytes) {
  requireBytes(bytes);
  let binary = "";
  const chunkSize = 0x8000;
  for (let offset = 0; offset < bytes.length; offset += chunkSize) {
    binary += String.fromCharCode(...bytes.subarray(offset, offset + chunkSize));
  }
  return btoa(binary);
}

export function base64ToBytes(value) {
  if (typeof value !== "string" || value.length % 4 !== 0 || !/^(?:[A-Za-z0-9+/]{4})*(?:[A-Za-z0-9+/]{2}==|[A-Za-z0-9+/]{3}=)?$/.test(value)) {
    throw new Error("O valor não é uma string base64 válida.");
  }
  const binary = atob(value);
  return Uint8Array.from(binary, (character) => character.charCodeAt(0));
}

export function bytesToHex(bytes) {
  requireBytes(bytes);
  return Array.from(bytes, (byte) => byte.toString(16).padStart(2, "0")).join("");
}