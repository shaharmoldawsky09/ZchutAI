// Encrypted personal vault in the browser: AES-256-GCM (WebCrypto) over IndexedDB.
// The key is derived from a passkey's PRF output (Face ID / fingerprint) when the browser supports it,
// and from a passphrase (PBKDF2-SHA256, 310,000 rounds) otherwise. Nothing is sent to a server.
// Losing the passkey or the passphrase means losing the vault: there is deliberately no recovery.

const DB = 'zchutai-vault';
const STORE = 'items';
const META = '__meta';
const enc = new TextEncoder();
const dec = new TextDecoder();

function openDb() {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB, 1);
    req.onupgradeneeded = () => req.result.createObjectStore(STORE);
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

async function tx(mode, fn) {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const t = db.transaction(STORE, mode);
    const request = fn(t.objectStore(STORE));
    // An open connection would block deleting the vault, so close it with every transaction.
    t.oncomplete = () => { db.close(); resolve(request.result); };
    t.onabort = () => { db.close(); reject(t.error); };
  });
}
const idbGet = (k) => tx('readonly', (s) => s.get(k));
const idbPut = (k, v) => tx('readwrite', (s) => s.put(v, k));
const idbKeys = () => tx('readonly', (s) => s.getAllKeys());

const random = (n) => crypto.getRandomValues(new Uint8Array(n));

export async function keyFromPassphrase(passphrase, salt) {
  const base = await crypto.subtle.importKey('raw', enc.encode(passphrase), 'PBKDF2', false, ['deriveKey']);
  return crypto.subtle.deriveKey({ name: 'PBKDF2', salt, iterations: 310000, hash: 'SHA-256' },
    base, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
}

async function keyFromSecret(secret, salt) {
  const base = await crypto.subtle.importKey('raw', secret, 'HKDF', false, ['deriveKey']);
  return crypto.subtle.deriveKey({ name: 'HKDF', hash: 'SHA-256', salt, info: enc.encode('zchutai-vault-v1') },
    base, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
}

export async function encrypt(key, data) {
  const iv = random(12);
  const bytes = data instanceof Uint8Array ? data : enc.encode(JSON.stringify(data));
  const ct = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, bytes));
  return { iv, ct, binary: data instanceof Uint8Array };
}

export async function decrypt(key, box) {
  const pt = new Uint8Array(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: box.iv }, key, box.ct));
  return box.binary ? pt : JSON.parse(dec.decode(pt));
}

// --- Passkey (WebAuthn PRF) ---
export async function biometricSupported() {
  return Boolean(window.PublicKeyCredential && PublicKeyCredential.isUserVerifyingPlatformAuthenticatorAvailable
    && await PublicKeyCredential.isUserVerifyingPlatformAuthenticatorAvailable());
}

async function prfSecret(credentialId, prfSalt) {
  const cred = await navigator.credentials.get({ publicKey: {
    challenge: random(32), userVerification: 'required',
    allowCredentials: [{ type: 'public-key', id: credentialId }],
    extensions: { prf: { eval: { first: prfSalt } } },
  } });
  const out = cred.getClientExtensionResults().prf?.results?.first;
  if (!out) throw new Error('prf-unsupported');
  return new Uint8Array(out);
}

async function createPasskey() {
  const cred = await navigator.credentials.create({ publicKey: {
    challenge: random(32),
    rp: { name: 'ZchutAI' },
    user: { id: random(16), name: 'zchutai-vault', displayName: 'הכספת שלי ב-ZchutAI' },
    pubKeyCredParams: [{ type: 'public-key', alg: -7 }, { type: 'public-key', alg: -257 }],
    authenticatorSelection: { authenticatorAttachment: 'platform', userVerification: 'required', residentKey: 'preferred' },
    extensions: { prf: {} },
  } });
  if (!cred.getClientExtensionResults().prf?.enabled) throw new Error('prf-unsupported');
  return new Uint8Array(cred.rawId);
}

// --- Vault lifecycle ---
export async function vaultExists() { return Boolean(await idbGet(META)); }

// method: 'biometric' or 'passphrase'. Returns an unlocked vault.
export async function createVault(method, passphrase) {
  const salt = random(16);
  let key, meta;
  if (method === 'biometric') {
    const credentialId = await createPasskey();
    const prfSalt = random(32);
    key = await keyFromSecret(await prfSecret(credentialId, prfSalt), salt);
    meta = { method, salt, credentialId, prfSalt };
  } else {
    if (!passphrase || passphrase.length < 8) throw new Error('weak-passphrase');
    key = await keyFromPassphrase(passphrase, salt);
    meta = { method, salt };
  }
  meta.check = await encrypt(key, { ok: true });
  await idbPut(META, meta);
  return vaultHandle(key);
}

export async function unlockVault(passphrase) {
  const meta = await idbGet(META);
  if (!meta) throw new Error('no-vault');
  const key = meta.method === 'biometric'
    ? await keyFromSecret(await prfSecret(meta.credentialId, meta.prfSalt), meta.salt)
    : await keyFromPassphrase(passphrase, meta.salt);
  try { await decrypt(key, meta.check); } catch { throw new Error('wrong-key'); }
  return vaultHandle(key);
}

export async function vaultMethod() { return (await idbGet(META))?.method || null; }

export async function deleteVault() {
  await new Promise((resolve, reject) => {
    const req = indexedDB.deleteDatabase(DB);
    req.onsuccess = resolve; req.onerror = () => reject(req.error); req.onblocked = resolve;
  });
}

function vaultHandle(key) {
  return {
    async put(name, data) { await idbPut('item:' + name, await encrypt(key, data)); },
    async get(name) { const box = await idbGet('item:' + name); return box ? decrypt(key, box) : null; },
    async list() { return (await idbKeys()).filter((k) => String(k).startsWith('item:')).map((k) => k.slice(5)); },
  };
}
