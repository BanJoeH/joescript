/**
 * Field encryption for transaction data at rest in Turso.
 *
 * `LEDGER_ENCRYPTION_KEY` (32 random bytes, base64) is the only secret. HKDF
 * derives two independent keys from it: AES-256-GCM for sealing, and
 * HMAC-SHA-256 for row hashes. Row hashes are keyed so that someone with the
 * database but not the key cannot confirm a guessed payee by hashing it.
 */

export type LedgerKeys = {
  /** Short fingerprint stored on each row; changes when the key changes. */
  keyId: string;
  sealKey: CryptoKey;
  macKey: CryptoKey;
};

const SEAL_PREFIX = "v1:";
const IV_BYTES = 12;

function bytesToBase64(bytes: Uint8Array) {
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary);
}

function base64ToBytes(value: string): Uint8Array<ArrayBuffer> {
  const binary = atob(value);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) bytes[i] = binary.charCodeAt(i);
  return bytes;
}

function bytesToHex(bytes: Uint8Array) {
  return Array.from(bytes, (byte) => byte.toString(16).padStart(2, "0")).join("");
}

export function decodeMasterKey(base64Key: string) {
  let bytes: Uint8Array<ArrayBuffer>;
  try {
    bytes = base64ToBytes(base64Key.trim());
  } catch {
    throw new Error("LEDGER_ENCRYPTION_KEY must be base64.");
  }
  if (bytes.length !== 32) {
    throw new Error("LEDGER_ENCRYPTION_KEY must decode to exactly 32 bytes.");
  }
  return bytes;
}

const keyCache = new Map<string, Promise<LedgerKeys>>();

export function loadLedgerKeys(base64Key: string): Promise<LedgerKeys> {
  let pending = keyCache.get(base64Key);
  if (!pending) {
    pending = deriveKeys(decodeMasterKey(base64Key));
    keyCache.set(base64Key, pending);
  }
  return pending;
}

async function deriveKeys(master: Uint8Array<ArrayBuffer>): Promise<LedgerKeys> {
  const hkdf = await crypto.subtle.importKey("raw", master, "HKDF", false, [
    "deriveKey",
    "deriveBits",
  ]);
  const salt = new TextEncoder().encode("ledger.joescript.io");
  const info = (label: string) => new TextEncoder().encode(label);

  const sealKey = await crypto.subtle.deriveKey(
    { name: "HKDF", hash: "SHA-256", salt, info: info("seal/v1") },
    hkdf,
    { name: "AES-GCM", length: 256 },
    false,
    ["encrypt", "decrypt"],
  );
  const macKey = await crypto.subtle.deriveKey(
    { name: "HKDF", hash: "SHA-256", salt, info: info("row-hash/v1") },
    hkdf,
    { name: "HMAC", hash: "SHA-256", length: 256 },
    false,
    ["sign"],
  );
  const idBits = await crypto.subtle.deriveBits(
    { name: "HKDF", hash: "SHA-256", salt, info: info("key-id/v1") },
    hkdf,
    64,
  );

  return { keyId: bytesToHex(new Uint8Array(idBits)), sealKey, macKey };
}

/** Encrypts `value` as JSON. `bindTo` (the transaction id) is authenticated, so a sealed blob cannot be moved to another row. */
export async function seal(keys: LedgerKeys, value: unknown, bindTo: string) {
  const iv = crypto.getRandomValues(new Uint8Array(IV_BYTES));
  const ciphertext = await crypto.subtle.encrypt(
    { name: "AES-GCM", iv, additionalData: new TextEncoder().encode(bindTo) },
    keys.sealKey,
    new TextEncoder().encode(JSON.stringify(value)),
  );
  const out = new Uint8Array(IV_BYTES + ciphertext.byteLength);
  out.set(iv, 0);
  out.set(new Uint8Array(ciphertext), IV_BYTES);
  return SEAL_PREFIX + bytesToBase64(out);
}

export async function unseal<T>(keys: LedgerKeys, sealed: string, bindTo: string): Promise<T> {
  if (!sealed.startsWith(SEAL_PREFIX)) throw new Error("Unknown sealed format.");
  const bytes = base64ToBytes(sealed.slice(SEAL_PREFIX.length));
  const plaintext = await crypto.subtle.decrypt(
    {
      name: "AES-GCM",
      iv: bytes.slice(0, IV_BYTES),
      additionalData: new TextEncoder().encode(bindTo),
    },
    keys.sealKey,
    bytes.slice(IV_BYTES),
  );
  return JSON.parse(new TextDecoder().decode(plaintext)) as T;
}

export async function keyedHash(keys: LedgerKeys, value: string) {
  const mac = await crypto.subtle.sign("HMAC", keys.macKey, new TextEncoder().encode(value));
  return bytesToBase64(new Uint8Array(mac));
}

/** For setup docs and tests: a fresh random key in the expected format. */
export function generateMasterKey() {
  return bytesToBase64(crypto.getRandomValues(new Uint8Array(32)));
}
