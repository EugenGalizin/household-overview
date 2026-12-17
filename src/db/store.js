// Encrypted storage in IndexedDB. Only ciphertext and the key-derivation parameters are stored.
// The key lives in memory for the session and is dropped on lock.

import { createSession, encryptJson, openEnvelope } from "./crypto.js";
import { emptyVault, validateVault } from "./vault.js";

const DB_NAME = "household-overview";
const STORE = "vault";
const RECORD = "main";

function open() {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, 1);
    req.onupgradeneeded = () => req.result.createObjectStore(STORE);
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(new Error("Speicher nicht verfügbar"));
  });
}

async function readRecord() {
  const db = await open();
  return new Promise((resolve, reject) => {
    const req = db.transaction(STORE).objectStore(STORE).get(RECORD);
    req.onsuccess = () => resolve(req.result ?? null);
    req.onerror = () => reject(new Error("Speicher nicht lesbar"));
  });
}

async function writeRecord(envelope) {
  const db = await open();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE, "readwrite");
    tx.objectStore(STORE).put(envelope, RECORD);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(new Error("Speicher nicht beschreibbar"));
  });
}

export async function vaultExists() {
  return (await readRecord()) !== null;
}

let session = null;

export const isUnlocked = () => session !== null;
export const lock = () => {
  session = null;
};

/** First start: creates a vault protected by `passphrase`. */
export async function createVault(passphrase) {
  session = await createSession(passphrase);
  const vault = emptyVault();
  await writeRecord(await encryptJson(session, vault));
  return vault;
}

export async function unlockVault(passphrase) {
  const envelope = await readRecord();
  if (!envelope) throw new Error("Kein Tresor vorhanden");
  const opened = await openEnvelope(passphrase, envelope);
  session = opened.session;
  return validateVault(opened.data);
}

export async function saveVault(vault) {
  if (!session) throw new Error("Tresor ist gesperrt");
  await writeRecord(await encryptJson(session, vault));
}

/** Encrypted backup with the current passphrase/key, as a JSON string. */
export async function exportBackup(vault) {
  if (!session) throw new Error("Tresor ist gesperrt");
  return JSON.stringify(await encryptJson(session, vault));
}

/** Reads a backup file; it may be protected by a different passphrase than the local vault. */
export async function readBackup(text, passphrase) {
  let envelope;
  try {
    envelope = JSON.parse(text);
  } catch {
    throw new Error("Datei ist kein gültiges Backup");
  }
  const { data } = await openEnvelope(passphrase, envelope);
  return validateVault(data);
}

export async function eraseAll() {
  session = null;
  const db = await open();
  await new Promise((resolve, reject) => {
    const tx = db.transaction(STORE, "readwrite");
    tx.objectStore(STORE).clear();
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(new Error("Löschen fehlgeschlagen"));
  });
}
