// The key bag of an encrypted iPhone backup, and the password step. Pure module: no DOM, no
// storage, no network. It needs WebCrypto (crypto.subtle), which browsers give only to secure
// pages (https or 127.0.0.1) and Node gives as a global.
//
// Format (docs/PLAN.md fact F3; reference code read for the format only, nothing copied):
//   BackupKeyBag is a run of tag-length-value blocks: 4 ASCII tag bytes, a 4-byte big-endian
//   length, the data. Header tags: VERS TYPE UUID HMCK WRAP SALT ITER DPWT DPIC DPSL. The first
//   UUID and the first WRAP belong to the header; every further UUID starts one class key, with
//   CLAS (class number), WRAP, KTYP, WPKY (the wrapped key) and, for asymmetric keys, PBKY.
//   Numbers are 4-byte big-endian.
//   Password step: PBKDF2-HMAC-SHA256(password, DPSL, DPIC rounds), then PBKDF2-HMAC-SHA1(that,
//   SALT, ITER rounds), 32 bytes out. That key unwraps each class key whose WRAP has bit 2 set
//   (RFC 3394 AES key wrap). Class keys then unwrap the 40-byte keys of Manifest.db and files.
//
// The password: unlockKeybag encodes it in its first synchronous step and drops its own reference
// at once; the encoded bytes go to WebCrypto and are zeroed. It is not stored on any object, not
// logged and never part of an error message. A JavaScript string cannot be wiped from memory, so
// the honest claim is "not stored", not "erased": the engine frees the string when it chooses. The unwrapped class keys
// stay non-extractable CryptoKey objects: their bytes never appear in JavaScript.

export class BackupCryptoError extends Error {
  constructor(message) {
    super(message);
    this.name = 'BackupCryptoError';
  }
}

/** The key bag or a key in it is malformed, truncated or damaged. */
export class KeybagError extends BackupCryptoError {
  constructor(message) {
    super(message);
    this.name = 'KeybagError';
  }
}

/** The password does not unlock the backup. The only error that means "type it again". */
export class WrongPasswordError extends BackupCryptoError {
  constructor() {
    super('The password is not correct for this backup.');
    this.name = 'WrongPasswordError';
  }
}

/** A key or a file inside an unlocked backup did not decrypt (damaged data or a wrong assumption). */
export class DecryptError extends BackupCryptoError {
  constructor(message) {
    super(message);
    this.name = 'DecryptError';
  }
}

// The reference implementation refuses anything above these; a larger value is a hostile key bag
// that would keep the page busy for minutes.
const MAX_DPIC = 20000000;
const MAX_ITER = 1000000;
const WRAP_PASSCODE = 2;
const INT_TAGS = new Set(['VERS', 'TYPE', 'WRAP', 'CLAS', 'KTYP', 'ITER', 'DPIC', 'DPWT']);

export function getSubtle(subtle) {
  const s = subtle || (globalThis.crypto && globalThis.crypto.subtle);
  if (!s) {
    throw new BackupCryptoError(
      'This browser does not offer WebCrypto here. Open the page over https (or from 127.0.0.1) in a current browser.',
    );
  }
  return s;
}

/** True for the error WebCrypto gives when a key unwrap or a decryption does not verify. */
export function isIntegrityFailure(e) {
  return !!e && (e.name === 'OperationError' || e.name === 'DataError');
}

function asciiTag(b, pos) {
  return String.fromCharCode(b[pos], b[pos + 1], b[pos + 2], b[pos + 3]);
}

/**
 * Parse BackupKeyBag. Returns { type, uuid, attrs, classes } where attrs holds the header values
 * (salt, iter, dpsl, dpic, dpwt, vers) and classes is a Map from class number to
 * { clas, wrap, ktyp, wpky }. Throws KeybagError on anything malformed. Reads no key.
 */
export function parseKeybag(bytes) {
  if (!(bytes instanceof Uint8Array)) throw new KeybagError('The key bag is missing');
  const header = { type: null, uuid: null, wrap: null };
  const attrs = {};
  const classes = new Map();
  let current = null;
  let pos = 0;
  const flush = () => {
    if (!current) return;
    if (typeof current.clas !== 'number') throw new KeybagError('A class key in the key bag has no class number');
    classes.set(current.clas, current);
  };
  while (pos < bytes.length) {
    if (pos + 8 > bytes.length) throw new KeybagError('The key bag is cut off inside a block header');
    const tag = asciiTag(bytes, pos);
    const length = new DataView(bytes.buffer, bytes.byteOffset + pos + 4, 4).getUint32(0, false);
    const start = pos + 8;
    if (length > bytes.length - start) throw new KeybagError('The key bag is cut off: block ' + tag + ' runs past the end');
    let data = bytes.subarray(start, start + length);
    pos = start + length;
    if (INT_TAGS.has(tag)) {
      if (length !== 4) throw new KeybagError('Block ' + tag + ' in the key bag has an unexpected length');
      data = new DataView(data.buffer, data.byteOffset, 4).getUint32(0, false);
    } else data = data.slice(); // own copy
    if (tag === 'TYPE') header.type = data;
    else if (tag === 'UUID' && header.uuid === null) header.uuid = data;
    else if (tag === 'WRAP' && header.wrap === null) header.wrap = data;
    else if (tag === 'UUID') {
      flush();
      current = { uuid: data, clas: null, wrap: null, ktyp: null, wpky: null };
    } else if (tag === 'CLAS' || tag === 'WRAP' || tag === 'KTYP' || tag === 'WPKY' || tag === 'PBKY') {
      if (!current) throw new KeybagError('The key bag has a class block before the first class key');
      if (tag === 'CLAS') current.clas = data;
      else if (tag === 'WRAP') current.wrap = data;
      else if (tag === 'KTYP') current.ktyp = data;
      else if (tag === 'WPKY') current.wpky = data;
    } else attrs[tag.toLowerCase()] = data;
  }
  flush();

  if (!(attrs.salt instanceof Uint8Array) || attrs.salt.length === 0 || typeof attrs.iter !== 'number') {
    throw new KeybagError('The key bag has no SALT or ITER');
  }
  const hasDp = attrs.dpic !== undefined || attrs.dpsl !== undefined;
  if (hasDp && (typeof attrs.dpic !== 'number' || !(attrs.dpsl instanceof Uint8Array) || attrs.dpsl.length === 0)) {
    throw new KeybagError('The key bag has only one of DPIC and DPSL');
  }
  if (attrs.iter < 1 || attrs.iter > MAX_ITER) throw new KeybagError('The key bag has an unreasonable ITER value');
  if (hasDp && (attrs.dpic < 1 || attrs.dpic > MAX_DPIC)) throw new KeybagError('The key bag has an unreasonable DPIC value');
  if (classes.size === 0) throw new KeybagError('The key bag holds no class keys');
  return { type: header.type, uuid: header.uuid, wrap: header.wrap, attrs, classes };
}

function emit(onProgress, event) {
  if (typeof onProgress !== 'function') return;
  try {
    onProgress(event);
  } catch (e) {
    /* a faulty progress callback must not break the unlock */
  }
}

const now = () => (typeof performance !== 'undefined' && performance.now ? performance.now() : Date.now());

/**
 * The slow step: password to the key that unwraps the class keys. The returned key is a
 * non-extractable AES-KW CryptoKey. It takes the encoded password bytes and zeroes them.
 */
async function stretchPassword(subtle, pw, attrs, onProgress) {
  let base;
  try {
    base = await subtle.importKey('raw', pw, 'PBKDF2', false, ['deriveBits', 'deriveKey']);
  } finally {
    pw.fill(0);
  }
  const rounds = (attrs.dpic || 0) + attrs.iter;
  let estimatedMs = null;
  if (attrs.dpic >= 1000000) {
    // One hundredth of the work, timed, so the page can say roughly how long to wait.
    const probe = 100000;
    const t0 = now();
    await subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt: attrs.dpsl, iterations: probe }, base, 256);
    estimatedMs = Math.round(((now() - t0) / probe) * attrs.dpic);
  }
  emit(onProgress, { stage: 'stretching', rounds, estimatedMs });
  const t1 = now();
  let second = base;
  if (attrs.dpic) {
    const round1 = new Uint8Array(
      await subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt: attrs.dpsl, iterations: attrs.dpic }, base, 256),
    );
    try {
      second = await subtle.importKey('raw', round1, 'PBKDF2', false, ['deriveKey']);
    } finally {
      round1.fill(0);
    }
  }
  const kek = await subtle.deriveKey(
    { name: 'PBKDF2', hash: 'SHA-1', salt: attrs.salt, iterations: attrs.iter },
    second,
    { name: 'AES-KW', length: 256 },
    false,
    ['unwrapKey'],
  );
  emit(onProgress, { stage: 'stretched', ms: Math.round(now() - t1) });
  return kek;
}

/**
 * Unlock a key bag with the backup password.
 * Returns an object with unwrap(clas, wrapped40) -> Promise<CryptoKey> (AES-CBC, encrypt and
 * decrypt), and classes (the class numbers that can be used).
 * Throws WrongPasswordError when the password is wrong, KeybagError when the key bag is damaged.
 * options: { subtle, onProgress }. onProgress gets { stage: 'keybag' | 'stretching' | 'stretched' |
 * 'unwrapping' | 'unlocked', ... }; the stretching step is one opaque WebCrypto call, so there is
 * no count inside it, only the estimate in the 'stretching' event.
 */
export async function unlockKeybag(keybagBytes, password, options = {}) {
  // The password arrives as bytes (the page encodes the field at once, so no string outlives that step) or,
  // for older callers, as a string. Either way only the bytes live on, and they are zeroed after the key step.
  const isBytes = password instanceof Uint8Array;
  if (!isBytes && (typeof password !== 'string' || password.length === 0)) throw new WrongPasswordError();
  if (isBytes && password.length === 0) throw new WrongPasswordError();
  let pwBytes = null;
  try {
    const subtle = getSubtle(options.subtle);
    const kb = parseKeybag(keybagBytes);
    emit(options.onProgress, { stage: 'keybag', classes: kb.classes.size });
    // Encode now (before any await) and drop the string reference.
    pwBytes = isBytes ? password : new TextEncoder().encode(password);
    password = null;
    return await unlockWith(subtle, kb, pwBytes, options);
  } finally {
    if (pwBytes) pwBytes.fill(0); // also when the key bag was damaged or the page stopped early
    else if (isBytes) password.fill(0);
  }
}

async function unlockWith(subtle, kb, pwBytes, options) {
  const kek = await stretchPassword(subtle, pwBytes, kb.attrs, options.onProgress);

  const candidates = [...kb.classes.values()].filter(
    (c) => c.wpky instanceof Uint8Array && typeof c.wrap === 'number' && (c.wrap & WRAP_PASSCODE) && (c.ktyp === null || c.ktyp === 0),
  );
  if (candidates.length === 0) throw new KeybagError('The key bag has no class key that the password can unlock');
  const keys = new Map();
  let done = 0;
  for (const c of candidates) {
    emit(options.onProgress, { stage: 'unwrapping', done, total: candidates.length });
    try {
      const key = await subtle.unwrapKey('raw', c.wpky, kek, 'AES-KW', { name: 'AES-KW' }, false, ['unwrapKey']);
      keys.set(c.clas, key);
    } catch (e) {
      if (!isIntegrityFailure(e)) throw new KeybagError('A class key in the key bag could not be read');
      // The first one failing is what a wrong password looks like (the check value does not
      // match). A later one failing after the first worked means the key bag itself is damaged.
      if (done === 0) throw new WrongPasswordError();
      throw new KeybagError('A class key in the key bag is damaged');
    }
    done++;
  }
  emit(options.onProgress, { stage: 'unlocked', classKeys: keys.size });

  return {
    classes: [...keys.keys()],
    /** Unwrap a 40-byte wrapped key (a file key or the manifest key) with the key of class `clas`. */
    async unwrap(clas, wrapped) {
      const classKey = keys.get(clas);
      if (!classKey) throw new DecryptError('The backup has no usable key for protection class ' + clas);
      if (!(wrapped instanceof Uint8Array) || wrapped.length !== 40) throw new DecryptError('A wrapped key has the wrong length');
      try {
        return await subtle.unwrapKey('raw', wrapped, classKey, 'AES-KW', { name: 'AES-CBC' }, false, ['encrypt', 'decrypt']);
      } catch (e) {
        if (isIntegrityFailure(e)) throw new DecryptError('A key in the backup did not unwrap: the backup data is damaged');
        throw new DecryptError('A key in the backup could not be read');
      }
    },
  };
}

/** Split ManifestKey or EncryptionKey data: 4 bytes of class (little-endian), then the wrapped key. */
export function splitClassKey(bytes) {
  if (!(bytes instanceof Uint8Array) || bytes.length !== 44) {
    throw new KeybagError('A key blob in the backup has an unexpected length');
  }
  return { clas: new DataView(bytes.buffer, bytes.byteOffset, 4).getUint32(0, true), wrapped: bytes.slice(4) };
}
