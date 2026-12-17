// Passphrase-based encryption for the on-device vault and for backup files.
// PBKDF2-SHA256 (600k iterations) -> AES-256-GCM via Web Crypto. No custom crypto.
// Works in browsers and in Node (globalThis.crypto).

const enc = new TextEncoder();
const dec = new TextDecoder();

export const KDF_ITERATIONS = 600_000;
const MIN_ITERATIONS = 100_000;
const MAX_ITERATIONS = 5_000_000;
const B64_RE = /^[A-Za-z0-9+/]*={0,2}$/;

function toB64(bytes) {
  let s = "";
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(s);
}

function fromB64(str) {
  const bin = atob(str);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

async function deriveKey(passphrase, salt, iterations) {
  const base = await crypto.subtle.importKey("raw", enc.encode(passphrase), "PBKDF2", false, ["deriveKey"]);
  return crypto.subtle.deriveKey(
    { name: "PBKDF2", hash: "SHA-256", salt, iterations },
    base,
    { name: "AES-GCM", length: 256 },
    false,
    ["encrypt", "decrypt"],
  );
}

/** New key material for a new vault. */
export async function createSession(passphrase, iterations = KDF_ITERATIONS) {
  const salt = crypto.getRandomValues(new Uint8Array(16));
  return { key: await deriveKey(passphrase, salt, iterations), salt, iterations };
}

/** Encrypts any JSON value with a fresh random IV. */
export async function encryptJson(session, value) {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const ct = new Uint8Array(
    await crypto.subtle.encrypt({ name: "AES-GCM", iv }, session.key, enc.encode(JSON.stringify(value))),
  );
  return {
    v: 1,
    kdf: "PBKDF2-SHA256",
    iter: session.iterations,
    salt: toB64(session.salt),
    iv: toB64(iv),
    ct: toB64(ct),
  };
}

function checkEnvelope(e) {
  const ok =
    e && typeof e === "object" && e.v === 1 && e.kdf === "PBKDF2-SHA256" &&
    Number.isInteger(e.iter) && e.iter >= MIN_ITERATIONS && e.iter <= MAX_ITERATIONS &&
    typeof e.salt === "string" && e.salt.length === 24 && B64_RE.test(e.salt) &&
    typeof e.iv === "string" && e.iv.length === 16 && B64_RE.test(e.iv) &&
    typeof e.ct === "string" && e.ct.length > 0 && e.ct.length < 200_000_000 && B64_RE.test(e.ct);
  if (!ok) throw new Error("Datei ist kein gültiges Backup");
}

/** Derives the key from the passphrase and decrypts. Throws a generic error on any failure. */
export async function openEnvelope(passphrase, envelope) {
  checkEnvelope(envelope);
  const salt = fromB64(envelope.salt);
  const session = { key: await deriveKey(passphrase, salt, envelope.iter), salt, iterations: envelope.iter };
  try {
    const plain = await crypto.subtle.decrypt({ name: "AES-GCM", iv: fromB64(envelope.iv) }, session.key, fromB64(envelope.ct));
    return { session, data: JSON.parse(dec.decode(plain)) };
  } catch {
    throw new Error("Passphrase falsch oder Daten beschädigt");
  }
}
