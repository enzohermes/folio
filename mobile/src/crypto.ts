import { gcm } from "@noble/ciphers/aes";
import { pbkdf2 } from "@noble/hashes/pbkdf2";
import { sha256 } from "@noble/hashes/sha2";

const PBKDF2_ITERATIONS = 210_000;
const SALT_LEN = 16;
const NONCE_LEN = 12;
const KEY_LEN = 32;
const VERIFIER_MAGIC = "folio-vault-v1";

const B64_CHARS =
  "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";

export function base64Encode(bytes: Uint8Array): string {
  let result = "";
  let i = 0;
  const len = bytes.length;
  for (; i + 2 < len; i += 3) {
    const triplet = (bytes[i] << 16) | (bytes[i + 1] << 8) | bytes[i + 2];
    result +=
      B64_CHARS[(triplet >> 18) & 63] +
      B64_CHARS[(triplet >> 12) & 63] +
      B64_CHARS[(triplet >> 6) & 63] +
      B64_CHARS[triplet & 63];
  }
  const rem = len - i;
  if (rem === 1) {
    const v = bytes[i] << 16;
    result += B64_CHARS[(v >> 18) & 63] + B64_CHARS[(v >> 12) & 63] + "==";
  } else if (rem === 2) {
    const v = (bytes[i] << 16) | (bytes[i + 1] << 8);
    result +=
      B64_CHARS[(v >> 18) & 63] +
      B64_CHARS[(v >> 12) & 63] +
      B64_CHARS[(v >> 6) & 63] +
      "=";
  }
  return result;
}

export function base64Decode(str: string): Uint8Array {
  const clean = str.replace(/[\r\n\s]/g, "");
  const pad = clean.endsWith("==") ? 2 : clean.endsWith("=") ? 1 : 0;
  const outLen = (clean.length * 3) / 4 - pad;
  const out = new Uint8Array(outLen);
  let outIdx = 0;
  for (let i = 0; i < clean.length; i += 4) {
    const c0 = B64_CHARS.indexOf(clean[i]);
    const c1 = B64_CHARS.indexOf(clean[i + 1]);
    const c2 = clean[i + 2] === "=" ? 0 : B64_CHARS.indexOf(clean[i + 2]);
    const c3 = clean[i + 3] === "=" ? 0 : B64_CHARS.indexOf(clean[i + 3]);
    const triplet = (c0 << 18) | (c1 << 12) | (c2 << 6) | c3;
    if (outIdx < outLen) out[outIdx++] = (triplet >> 16) & 0xff;
    if (outIdx < outLen) out[outIdx++] = (triplet >> 8) & 0xff;
    if (outIdx < outLen) out[outIdx++] = triplet & 0xff;
  }
  return out;
}

function randomBytes(length: number): Uint8Array {
  const out = new Uint8Array(length);
  if (typeof globalThis.crypto?.getRandomValues === "function") {
    globalThis.crypto.getRandomValues(out);
    return out;
  }
  for (let i = 0; i < length; i++) {
    out[i] = Math.floor(Math.random() * 256);
  }
  return out;
}

function deriveKey(password: string, salt: Uint8Array): Uint8Array {
  return pbkdf2(sha256, new TextEncoder().encode(password), salt, {
    c: PBKDF2_ITERATIONS,
    dkLen: KEY_LEN,
  });
}

/**
 * Encrypts UTF-8 plaintext with AES-256-GCM + PBKDF2-HMAC-SHA256 (210,000 iterations).
 * Exact format match with `src/crypto.rs`: `v1:<b64_salt>:<b64_nonce>:<b64_ciphertext>`
 */
export function encryptText(password: string, plaintext: string): string {
  if (!password) {
    throw new Error("A senha do cofre não pode estar vazia.");
  }
  const salt = randomBytes(SALT_LEN);
  const nonce = randomBytes(NONCE_LEN);
  const key = deriveKey(password, salt);
  const aes = gcm(key, nonce);
  const ciphertext = aes.encrypt(new TextEncoder().encode(plaintext));
  return `v1:${base64Encode(salt)}:${base64Encode(nonce)}:${base64Encode(ciphertext)}`;
}

/**
 * Decrypts `v1:<b64_salt>:<b64_nonce>:<b64_ciphertext>` produced on Windows or iOS.
 */
export function decryptText(password: string, payload: string): string {
  const parts = (payload || "").trim().split(":");
  if (parts.length !== 4 || parts[0] !== "v1") {
    throw new Error("Formato de nota criptografada inválido.");
  }
  const salt = base64Decode(parts[1]);
  const nonce = base64Decode(parts[2]);
  const ciphertext = base64Decode(parts[3]);
  if (salt.length !== SALT_LEN || nonce.length !== NONCE_LEN) {
    throw new Error("Parâmetros criptográficos inválidos.");
  }
  const key = deriveKey(password, salt);
  try {
    const aes = gcm(key, nonce);
    const plainBytes = aes.decrypt(ciphertext);
    return new TextDecoder().decode(plainBytes);
  } catch {
    throw new Error("Senha do cofre incorreta. Tente novamente.");
  }
}

export function createVerifier(password: string): string {
  if (!password || password.length < 4) {
    throw new Error("Use pelo menos 4 caracteres na senha do cofre.");
  }
  return encryptText(password, VERIFIER_MAGIC);
}

export function verifyPassword(password: string, verifier: string): boolean {
  try {
    return decryptText(password, verifier) === VERIFIER_MAGIC;
  } catch {
    return false;
  }
}
