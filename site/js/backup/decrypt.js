// Opens an iPhone backup, encrypted or not, and hands out byte sources that read like plain files.
// Pure module: no DOM, no storage, no network. Needs WebCrypto for an encrypted backup.
//
//   const backup = await openBackup(getRawSource, password, { onProgress });
//   backup.encrypted            // true when Manifest.plist says IsEncrypted
//   backup.getSource(path)      // exactly the contract of manifest.js and chat-media.js:
//                               // a byte source { size, read(offset, length) } or null
//   listChatMedia(backup.getSource)   // works unchanged
//
// getRawSource(path) returns a byte source for a path relative to the backup folder (for example
// "Manifest.plist", "Manifest.db", "ab/abcdef...") or null. For an unencrypted backup getSource
// is getRawSource itself. The password is only used for the key step inside keybag.js; nothing
// here keeps it (the helpers below are built in functions that never see it).
//
// How a stored file is decrypted (format notes in keybag.js and docs/slices/S6.md):
//   AES-256-CBC, zero IV, PKCS7 padding, one key per file (unwrapped from the "file" record in
//   Manifest.db), Manifest.db under the manifest key. CBC can start at any block: the IV of block
//   n is ciphertext block n-1. WebCrypto insists on valid padding at the end of what it is given,
//   so every call appends one extra block made by encrypting an empty message with the last
//   ciphertext block as the IV: it decrypts to a block of 16 x 0x10 that WebCrypto strips, and
//   everything before it comes back untouched. A file is therefore read piece by piece and never
//   held whole.
//
// What cannot be detected: CBC has no checksum, so damage in the middle of a media file only
// garbles that part. What is detected: a ciphertext that is not whole blocks, wrong padding at
// the end, a size record that disagrees with the padding, a key that does not unwrap, and a
// Manifest.db that does not decrypt into a database.

import { parsePlist, resolveKeyedArchive, PlistError } from './bplist.js';
import { unlockKeybag, splitClassKey, getSubtle, BackupCryptoError, DecryptError } from './keybag.js';
import { readManifest } from './manifest.js';
import { WA_DOMAIN } from './chat-media.js';

export { BackupCryptoError, DecryptError, KeybagError, WrongPasswordError } from './keybag.js';

/** The folder is not a readable iPhone backup (missing or unreadable Manifest.plist or Manifest.db). */
export class BackupFormatError extends BackupCryptoError {
  constructor(message) {
    super(message);
    this.name = 'BackupFormatError';
  }
}

const BLOCK = 16;
const CHUNK = 64 * 1024; // random-access reads decrypt this much at a time
const CACHE_CHUNKS = 16;
const MAX_PLIST = 16 * 1024 * 1024;
const ZERO_IV = new Uint8Array(BLOCK);
const SQLITE_MAGIC = 'SQLite format 3\0';

function asciiOf(bytes, n) {
  let s = '';
  for (let i = 0; i < n && i < bytes.length; i++) s += String.fromCharCode(bytes[i]);
  return s;
}

/**
 * Decrypt whole blocks of AES-CBC with the IV given (the previous ciphertext block, or zeros at
 * the start of a file). `cipher` is a multiple of 16 bytes and at least one block. Returns as many
 * plaintext bytes; padding is NOT removed (see the file comment for the extra-block step).
 */
export async function cbcDecryptBlocks(subtle, key, iv, cipher) {
  if (cipher.length === 0 || cipher.length % BLOCK !== 0) throw new DecryptError('Data to decrypt is not whole 16-byte blocks');
  const last = cipher.subarray(cipher.length - BLOCK);
  const pad = new Uint8Array(await subtle.encrypt({ name: 'AES-CBC', iv: last }, key, new Uint8Array(0)));
  const input = new Uint8Array(cipher.length + BLOCK);
  input.set(cipher, 0);
  input.set(pad, cipher.length);
  const out = new Uint8Array(await subtle.decrypt({ name: 'AES-CBC', iv }, key, input));
  if (out.length !== cipher.length) throw new DecryptError('Decryption gave an unexpected length');
  return out;
}

/** Number of PKCS7 padding bytes in the last decrypted block, or 0 when the padding is not valid. */
function padLength(block) {
  const n = block[BLOCK - 1];
  if (n < 1 || n > BLOCK) return 0;
  for (let i = BLOCK - n; i < BLOCK; i++) if (block[i] !== n) return 0;
  return n;
}

/**
 * A random-access byte source over an encrypted file.
 *  cipherSource: the raw stored file as a byte source.
 *  getKey():     Promise of the AES-CBC CryptoKey (called once, at the first read).
 *  declaredSize: the "Size" from the backup's index, or undefined when there is none (Manifest.db).
 * The reported size is the declared one when the file's length agrees with it (no key and no read
 * needed, so listing thousands of files stays cheap). When it does not agree, or there is no
 * declared size, the true length comes from the padding of the last block, as the reference
 * implementations do (the index is known to be wrong for files that change while backing up).
 * The result also has stream(chunkSize): an async iterator over the plaintext for copying.
 */
export async function openDecryptingSource(subtle, cipherSource, getKey, declaredSize) {
  const C = cipherSource.size;
  if (!Number.isSafeInteger(C) || C % BLOCK !== 0) {
    throw new DecryptError('A stored file is not a whole number of 16-byte blocks, so it cannot be an encrypted file');
  }
  let keyPromise = null;
  const key = () => (keyPromise = keyPromise || getKey());

  // Decrypt ciphertext bytes [from, to) (both multiples of 16) and check the padding if the range
  // reaches the end of the file. Returns the plaintext of that range, padding included.
  async function decryptRange(from, to) {
    const k = await key();
    const wantIv = from > 0;
    const raw = await cipherSource.read(wantIv ? from - BLOCK : from, to - from + (wantIv ? BLOCK : 0));
    if (raw.length !== to - from + (wantIv ? BLOCK : 0)) {
      throw new DecryptError('A stored file is shorter than it should be: the backup is incomplete');
    }
    const iv = wantIv ? raw.subarray(0, BLOCK) : ZERO_IV;
    const plain = await cbcDecryptBlocks(subtle, k, iv, wantIv ? raw.subarray(BLOCK) : raw);
    if (to === C) {
      const n = padLength(plain.subarray(plain.length - BLOCK));
      if (n === 0) throw new DecryptError('A file did not decrypt cleanly at its end: wrong key or damaged data');
      if (C - n !== size) throw new DecryptError('The size recorded in the backup does not match the stored file');
    }
    return plain;
  }

  let size;
  if (C === 0) size = 0;
  else if (Number.isSafeInteger(declaredSize) && declaredSize >= 0 && C - declaredSize >= 1 && C - declaredSize <= BLOCK) {
    size = declaredSize;
  } else {
    const k = await key();
    const tail = await cipherSource.read(Math.max(0, C - 2 * BLOCK), Math.min(C, 2 * BLOCK));
    if (tail.length !== Math.min(C, 2 * BLOCK)) throw new DecryptError('A stored file is shorter than it should be');
    const iv = C >= 2 * BLOCK ? tail.subarray(0, BLOCK) : ZERO_IV;
    const plain = await cbcDecryptBlocks(subtle, k, iv, tail.subarray(tail.length - BLOCK));
    const n = padLength(plain);
    if (n === 0) throw new DecryptError('A file did not decrypt cleanly at its end: wrong key or damaged data');
    size = C - n;
  }

  // The padding block is only ever reached by a range that ends at C. When the size is a multiple of
  // the chunk (or stream) size, the data ends before it, so the end is checked on its own, once.
  let endCheck = null;
  const checkEnd = () => {
    if (C === 0) return Promise.resolve();
    endCheck = endCheck || decryptRange(C - BLOCK, C).then(() => undefined);
    return endCheck;
  };

  const cache = new Map(); // chunk number -> Promise of plaintext
  function chunk(index) {
    let p = cache.get(index);
    if (p) {
      cache.delete(index); // keep it most recent
      cache.set(index, p);
      return p;
    }
    p = decryptRange(index * CHUNK, Math.min(C, (index + 1) * CHUNK));
    p.catch(() => cache.delete(index));
    if (cache.size >= CACHE_CHUNKS) cache.delete(cache.keys().next().value);
    cache.set(index, p);
    return p;
  }

  return {
    size,
    /** Bytes [offset, offset + length) of the plaintext, clipped at the end. Do not modify the result. */
    async read(offset, length) {
      if (!Number.isSafeInteger(offset) || !Number.isSafeInteger(length) || offset < 0 || length < 0) {
        throw new DecryptError('A read was asked for with a bad offset or length');
      }
      const end = Math.min(size, offset + length);
      if (offset >= end) return new Uint8Array(0);
      if (end === size) await checkEnd();
      const first = Math.floor(offset / CHUNK);
      const last = Math.floor((end - 1) / CHUNK);
      if (first === last) {
        const c = await chunk(first);
        return c.subarray(offset - first * CHUNK, end - first * CHUNK);
      }
      const out = new Uint8Array(end - offset);
      for (let i = first; i <= last; i++) {
        const c = await chunk(i);
        const from = Math.max(offset, i * CHUNK);
        const to = Math.min(end, i * CHUNK + c.length);
        out.set(c.subarray(from - i * CHUNK, to - i * CHUNK), from - offset);
      }
      return out;
    },
    /** The whole plaintext in pieces of about chunkSize bytes, for copying large files without holding them. */
    async *stream(chunkSize = 1024 * 1024) {
      const step = Math.max(BLOCK, chunkSize - (chunkSize % BLOCK));
      for (let from = 0; from < size; from += step) {
        const plain = await decryptRange(from, Math.min(C, from + step));
        yield plain.subarray(0, Math.min(plain.length, size - from));
      }
      await checkEnd();
    },
  };
}

/** The bytes of any byte source in pieces: uses stream() when the source has one (encrypted files). */
export async function* iterateBytes(source, chunkSize = 1024 * 1024) {
  if (typeof source.stream === 'function') {
    yield* source.stream(chunkSize);
    return;
  }
  for (let off = 0; off < source.size; off += chunkSize) yield await source.read(off, Math.min(chunkSize, source.size - off));
}

// ---- the backup ----

async function readPlistFile(source, name) {
  if (source.size > MAX_PLIST) throw new BackupFormatError(name + ' is too large to be a backup index');
  const bytes = await source.read(0, source.size);
  try {
    const value = parsePlist(bytes);
    if (value === null || typeof value !== 'object' || Array.isArray(value)) throw new PlistError('the top level is not a dictionary');
    return value;
  } catch (e) {
    if (e instanceof PlistError) throw new BackupFormatError(name + ' cannot be read: ' + e.message);
    throw e;
  }
}

/** The key record of one file: { clas, wrapped, size }, wrapped is null for files without a key. */
function readFileRecord(blob) {
  let root;
  try {
    root = resolveKeyedArchive(parsePlist(blob));
  } catch (e) {
    if (e instanceof PlistError) throw new BackupFormatError('A file record in Manifest.db cannot be read: ' + e.message);
    throw e;
  }
  if (root === null || typeof root !== 'object') throw new BackupFormatError('A file record in Manifest.db has an unexpected shape');
  const size = typeof root.Size === 'number' ? root.Size : undefined;
  if (root.EncryptionKey === undefined || root.EncryptionKey === null) return { clas: null, wrapped: null, size };
  if (!(root.EncryptionKey instanceof Uint8Array)) throw new BackupFormatError('A file record in Manifest.db has a bad key');
  const { clas: prefixClass, wrapped } = splitClassKey(root.EncryptionKey);
  // The reference implementation takes the class from ProtectionClass; the prefix is the fallback.
  const clas = Number.isInteger(root.ProtectionClass) ? root.ProtectionClass : prefixClass;
  return { clas, wrapped, size };
}

const BACKUP_PATH = /^[0-9a-fA-F]{2}\/([0-9a-fA-F]{40})$/;

// Built apart from openBackup so that no closure here can see the password.
function makeGetSource({ subtle, getRawSource, unlocked, manifestSource, files }) {
  return async function getSource(path) {
    if (path === 'Manifest.db') return manifestSource;
    const m = BACKUP_PATH.exec(path);
    if (!m) return getRawSource(path); // Manifest.plist, Info.plist and the like are not encrypted
    const blob = files.get(m[1]);
    if (!blob) return null; // not in the part of the index that was opened (see options.domains)
    const raw = await getRawSource(path);
    if (!raw) return null;
    const rec = readFileRecord(blob);
    if (!rec.wrapped) return raw; // a file with no key is stored as it is
    return openDecryptingSource(subtle, raw, () => unlocked.unwrap(rec.clas, rec.wrapped), rec.size);
  };
}

async function openManifest(subtle, unlocked, manifestKey, rawManifest) {
  const { clas, wrapped } = splitClassKey(manifestKey);
  const key = await unlocked.unwrap(clas, wrapped);
  const source = await openDecryptingSource(subtle, rawManifest, () => Promise.resolve(key), undefined);
  const head = await source.read(0, SQLITE_MAGIC.length);
  if (asciiOf(head, SQLITE_MAGIC.length) !== SQLITE_MAGIC) {
    throw new DecryptError('Manifest.db did not decrypt into a database: the backup is damaged or uses a format this tool does not know');
  }
  return source;
}

function emit(onProgress, event) {
  if (typeof onProgress !== 'function') return;
  try {
    onProgress(event);
  } catch (e) {
    /* a faulty progress callback must not break the open */
  }
}

/**
 * Open a backup. Returns { encrypted, getSource, stats }.
 *  getRawSource(path): byte source of a stored file, or null.
 *  password: needed only for an encrypted backup; typed each time, never kept. A Uint8Array (the encoded
 *    field) is zeroed when this call ends; a string is only dropped (JavaScript cannot wipe a string).
 *  options.onProgress(event): stages 'keybag', 'stretching' { rounds, estimatedMs }, 'stretched'
 *    { ms }, 'unwrapping' { done, total }, 'unlocked', 'manifest', 'ready' { files }.
 *  options.domains: which domains of Manifest.db to make readable (default: the chat app's). null
 *    means all of them, which holds one small record per file of the whole phone in memory.
 *  options.subtle: a SubtleCrypto to use instead of crypto.subtle.
 * Errors: WrongPasswordError (type it again), KeybagError, DecryptError, BackupFormatError; all are
 * BackupCryptoError. None of them carries the password.
 */
export async function openBackup(getRawSource, password, options = {}) {
  try {
    return await openBackupInner(getRawSource, password, options);
  } finally {
    // Whatever way this ends (opened, wrong password, damaged backup), bytes of a password are wiped.
    if (password instanceof Uint8Array) password.fill(0);
  }
}

async function openBackupInner(getRawSource, password, options) {
  const plistSource = await getRawSource('Manifest.plist');
  let plist = null;
  if (plistSource) plist = await readPlistFile(plistSource, 'Manifest.plist');
  else {
    const db = await getRawSource('Manifest.db');
    if (!db) throw new BackupFormatError('This folder has no Manifest.plist and no Manifest.db: it is not an iPhone backup');
    if (asciiOf(await db.read(0, SQLITE_MAGIC.length), SQLITE_MAGIC.length) !== SQLITE_MAGIC) {
      throw new BackupFormatError('Manifest.plist is missing and Manifest.db is not a database');
    }
  }
  if (!plist || plist.IsEncrypted !== true) return { encrypted: false, getSource: getRawSource, stats: { files: 0 } };

  const keybag = plist.BackupKeyBag;
  const manifestKey = plist.ManifestKey;
  if (!(keybag instanceof Uint8Array) || !(manifestKey instanceof Uint8Array)) {
    throw new BackupFormatError('Manifest.plist says the backup is encrypted but has no BackupKeyBag or ManifestKey');
  }
  const subtle = getSubtle(options.subtle);
  // unlockKeybag encodes the password in its synchronous start; drop this frame's reference at once.
  const pending = unlockKeybag(keybag, password, { subtle, onProgress: options.onProgress });
  password = '';
  const unlocked = await pending;

  emit(options.onProgress, { stage: 'manifest' });
  const rawManifest = await getRawSource('Manifest.db');
  if (!rawManifest) throw new BackupFormatError('Manifest.db is missing from the backup');
  const manifestSource = await openManifest(subtle, unlocked, manifestKey, rawManifest);

  const domains = options.domains === undefined ? [WA_DOMAIN] : options.domains;
  const index = await readManifest(async (p) => (p === 'Manifest.db' ? manifestSource : null), domains, { includeFile: true });
  const files = new Map();
  for (const e of index.entries) if (e.flags === 1 && e.file instanceof Uint8Array) files.set(e.fileID, e.file.slice()); // own copy: do not pin database pages
  emit(options.onProgress, { stage: 'ready', files: files.size });

  return {
    encrypted: true,
    getSource: makeGetSource({ subtle, getRawSource, unlocked, manifestSource, files }),
    stats: { files: files.size },
  };
}
