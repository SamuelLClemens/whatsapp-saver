// Two writers behind one interface. Nothing here reads names or content for any other purpose than
// writing it where the person chose; nothing is logged, stored or sent.
//
//   writer.kind                      'folder' or 'zip'
//   await writer.add(name, source, { signal, date })  -> { status: 'saved' | 'skipped', path? }
//                                    (the folder writer says the path it used, which may end in " (2)")
//   await writer.finish()            -> { kind, folderName } or { kind, parts }
//   writer.abort()                   drop anything not yet delivered; a ZIP writer returns { parts, files, bytes }:
//                                    the parts delivered, and the files and bytes dropped with the unfinished one
//
// `name` is "Chat/2026-11/2026-11-30 14.05.12.jpg" (from proposeOutputNames). `source` is a byte source
// { size, read(offset, length), stream?(chunkSize) }. A file is read in pieces of 1 MiB, never whole.

export const CHUNK = 1024 * 1024;
// Fallback writer: the data of one ZIP part stays under this many bytes (see docs/slices/S4.md).
export const ZIP_PART_BYTES = 256 * 1024 * 1024;
const ZIP_MAX_ENTRIES = 60000;             // parts stay below 65,535 entries, so the end record stays classic
const SETTLE_MS = 30000;                   // how long a finished part is kept for the browser to read it

export class SaveAborted extends Error {
  constructor() {
    super('The save was stopped');
    this.name = 'SaveAborted';
  }
}

export function canPickFolder() {
  return typeof window !== 'undefined' && typeof window.showDirectoryPicker === 'function';
}

function check(signal) {
  if (signal && signal.aborted) throw new SaveAborted();
}

/** The bytes of a source in pieces; uses stream() when the source has one (decrypting sources). */
export async function* pieces(source, signal) {
  if (typeof source.stream === 'function') {
    for await (const c of source.stream(CHUNK)) {
      check(signal);
      yield c;
    }
    return;
  }
  for (let off = 0; off < source.size; off += CHUNK) {
    check(signal);
    yield await source.read(off, Math.min(CHUNK, source.size - off));
  }
}

// ---- folder writer (Chrome, Edge) ----

/** Ask the person for a folder (must run inside a click) and return a writer for it. */
export async function chooseFolderWriter() {
  const root = await window.showDirectoryPicker({ mode: 'readwrite' });
  return createFolderWriter(root);
}

function splitName(file) {
  const dot = file.lastIndexOf('.');
  return dot > 0 ? [file.slice(0, dot), file.slice(dot)] : [file, ''];
}

// ---- names marker (slice ZS-NAMES-D, docs/names.md) ----
export const NAMES_MARKER = '.zimsaved-names';
const NAMES_SCHEME = 1; // the naming this release writes; a folder with no marker counts as scheme 1

/**
 * Read the names marker of a chosen folder and write it when it is missing. Never renames or moves anything.
 * Returns { scheme, wrote }. Throws an error with name 'NamesSchemeError' when the folder was made with a
 * naming this release does not know (a newer release), or when the marker is not a plain file or is unreadable
 * text, so names of two schemes are never mixed in one folder.
 */
export async function ensureNamesMarker(root) {
  let handle = null;
  try {
    handle = await root.getFileHandle(NAMES_MARKER);
  } catch (e) {
    if (e.name === 'NotFoundError') handle = null;
    else if (e.name === 'TypeMismatchError') throw Object.assign(new Error('The names marker is not a file'), { name: 'NamesSchemeError' });
    else throw e;
  }
  if (handle) {
    const f = await handle.getFile();
    const text = f.size <= 200 && f.text ? await f.text() : f.size <= 200 ? new TextDecoder().decode(await f.arrayBuffer()) : null;
    const m = text === null ? null : /^zimsaved names scheme=([0-9]{1,6})\s*$/.exec(text);
    if (!m) throw Object.assign(new Error('The names marker cannot be read'), { name: 'NamesSchemeError' });
    const scheme = Number(m[1]);
    if (scheme !== NAMES_SCHEME) throw Object.assign(new Error('The folder uses naming scheme ' + scheme), { name: 'NamesSchemeError' });
    return { scheme, wrote: false };
  }
  const h = await root.getFileHandle(NAMES_MARKER, { create: true });
  const w = await h.createWritable();
  await w.write(new TextEncoder().encode('zimsaved names scheme=' + NAMES_SCHEME + '\n'));
  await w.close();
  return { scheme: NAMES_SCHEME, wrote: true };
}

/**
 * Writer over a FileSystemDirectoryHandle. Creates the folders. Never overwrites: a file that already
 * exists with the same size is skipped (so a second run resumes); one with another size is left alone
 * and the new file gets " (2)", " (3)" and so on. An empty leftover of an interrupted run is reused.
 * A cancelled write is aborted, so no half-written file is kept.
 */
export function createFolderWriter(root) {
  const dirs = new Map();
  async function dirFor(parts) {
    let handle = root;
    let path = '';
    for (const p of parts) {
      path += '/' + p;
      let d = dirs.get(path);
      if (!d) {
        d = await handle.getDirectoryHandle(p, { create: true });
        dirs.set(path, d);
      }
      handle = d;
    }
    return handle;
  }
  return {
    kind: 'folder',
    root,
    async add(name, source, opts = {}) {
      const { signal } = opts;
      check(signal);
      const parts = name.split('/');
      const file = parts.pop();
      const dir = await dirFor(parts);
      const [stem, ext] = splitName(file);
      for (let n = 1; ; n++) {
        const candidate = n === 1 ? file : stem + ' (' + n + ')' + ext;
        let existing = null;
        try {
          existing = await dir.getFileHandle(candidate);
        } catch (e) {
          if (e.name !== 'NotFoundError') throw e;
        }
        let handle = existing;
        if (existing) {
          const size = (await existing.getFile()).size;
          if (size === source.size) return { status: 'skipped', path: parts.concat(candidate).join('/') };
          if (size !== 0) continue; // somebody else's file: leave it, try the next name
        } else {
          handle = await dir.getFileHandle(candidate, { create: true });
        }
        const w = await handle.createWritable();
        try {
          for await (const c of pieces(source, signal)) await w.write(c);
          await w.close();
          if ((await handle.getFile()).size !== source.size) throw new Error('The saved file has the wrong size');
        } catch (e) {
          try { await w.abort(); } catch (_) { /* already closed */ }
          // Chrome can still hold the lock for a moment after abort(): retry, so no empty leftover stays behind.
          for (let tries = 0; tries < 6; tries++) {
            try { await dir.removeEntry(candidate); break; } catch (re) {
              if (re.name === 'NotFoundError') break;
              await new Promise((r) => setTimeout(r, 25 * (tries + 1)));
            }
          }
          throw e;
        }
        return { status: 'saved', path: parts.concat(candidate).join('/') };
      }
    },
    async finish() {
      return { kind: 'folder', folderName: root.name };
    },
    abort() {},
  };
}

// ---- ZIP writer (Safari, Firefox) ----

const CRC_TABLE = (() => {
  const t = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    t[n] = c >>> 0;
  }
  return t;
})();

/** CRC-32 (the ZIP one). Pass the previous value to continue over the next piece; start from 0. */
export function crc32(bytes, prev = 0) {
  let c = ~prev >>> 0;
  for (let i = 0; i < bytes.length; i++) c = CRC_TABLE[(c ^ bytes[i]) & 0xff] ^ (c >>> 8);
  return ~c >>> 0;
}

function dosDateTime(ms) {
  const d = Number.isFinite(ms) ? new Date(ms) : new Date();
  const year = Math.min(2107, Math.max(1980, d.getFullYear()));
  const time = (d.getHours() << 11) | (d.getMinutes() << 5) | (d.getSeconds() >> 1);
  const date = ((year - 1980) << 9) | ((d.getMonth() + 1) << 5) | d.getDate();
  return [time, date];
}

const FLAGS = 0x0808; // bit 3: sizes and CRC follow the data; bit 11: names are UTF-8

// ZIP64 follows the PKWARE ZIP application note (APPNOTE.TXT 6.3.x): 4.3.7 local file header, 4.3.9.2
// data descriptor with 8-byte sizes, 4.3.12 central directory header, 4.3.14 ZIP64 end of central
// directory record, 4.3.15 locator, 4.5.3 ZIP64 extended information extra field (id 0x0001), 4.4.1.4
// (a value that does not fit is stored as all ones, so a value equal to the all-ones value is also
// written in ZIP64). Nothing here is written for an archive whose sizes, offsets and entry count fit
// the classic fields: such output is byte for byte what it was before ZIP64 support.
const M32 = 0xffffffff;
const M16 = 0xffff;

function localHeader(nameBytes, time, date, big, size) {
  const extra = big ? 20 : 0; // id, length, uncompressed size, compressed size
  const b = new DataView(new ArrayBuffer(30 + nameBytes.length + extra));
  b.setUint32(0, 0x04034b50, true);
  b.setUint16(4, big ? 45 : 20, true);
  b.setUint16(6, FLAGS, true);
  b.setUint16(8, 0, true); // stored
  b.setUint16(10, time, true);
  b.setUint16(12, date, true);
  if (big) {
    b.setUint32(18, M32, true); // compressed size: see the extra field
    b.setUint32(22, M32, true); // uncompressed size: see the extra field
  }
  b.setUint16(26, nameBytes.length, true);
  b.setUint16(28, extra, true);
  new Uint8Array(b.buffer).set(nameBytes, 30);
  if (big) {
    const x = 30 + nameBytes.length;
    b.setUint16(x, 0x0001, true);
    b.setUint16(x + 2, 16, true);
    b.setBigUint64(x + 4, BigInt(size), true);
    b.setBigUint64(x + 12, BigInt(size), true);
  }
  return new Uint8Array(b.buffer);
}

function descriptor(crc, size, big) {
  const b = new DataView(new ArrayBuffer(big ? 24 : 16));
  b.setUint32(0, 0x08074b50, true);
  b.setUint32(4, crc, true);
  if (big) {
    b.setBigUint64(8, BigInt(size), true);
    b.setBigUint64(16, BigInt(size), true);
  } else {
    b.setUint32(8, size, true);
    b.setUint32(12, size, true);
  }
  return new Uint8Array(b.buffer);
}

function centralRecord(e) {
  const bigSize = e.size >= M32;
  const bigOffset = e.offset >= M32;
  const fields = (bigSize ? 16 : 0) + (bigOffset ? 8 : 0);
  const extra = fields ? 4 + fields : 0;
  const b = new DataView(new ArrayBuffer(46 + e.nameBytes.length + extra));
  b.setUint32(0, 0x02014b50, true);
  b.setUint16(4, extra ? 45 : 20, true);
  b.setUint16(6, extra ? 45 : 20, true);
  b.setUint16(8, FLAGS, true);
  b.setUint16(10, 0, true);
  b.setUint16(12, e.time, true);
  b.setUint16(14, e.date, true);
  b.setUint32(16, e.crc, true);
  b.setUint32(20, bigSize ? M32 : e.size, true);
  b.setUint32(24, bigSize ? M32 : e.size, true);
  b.setUint16(28, e.nameBytes.length, true);
  b.setUint16(30, extra, true);
  b.setUint32(42, bigOffset ? M32 : e.offset, true);
  new Uint8Array(b.buffer).set(e.nameBytes, 46);
  if (extra) {
    let x = 46 + e.nameBytes.length; // the fields come in this order: sizes, then offset (4.5.3)
    b.setUint16(x, 0x0001, true);
    b.setUint16(x + 2, fields, true);
    x += 4;
    if (bigSize) {
      b.setBigUint64(x, BigInt(e.size), true);
      b.setBigUint64(x + 8, BigInt(e.size), true);
      x += 16;
    }
    if (bigOffset) b.setBigUint64(x, BigInt(e.offset), true);
  }
  return new Uint8Array(b.buffer);
}

/** The end of the archive: the classic record, preceded by the ZIP64 record and locator when needed. */
function endRecords(count, cdSize, cdOffset) {
  const big = count >= M16 || cdSize >= M32 || cdOffset >= M32;
  const b = new DataView(new ArrayBuffer(big ? 56 + 20 + 22 : 22));
  let x = 0;
  if (big) {
    b.setUint32(0, 0x06064b50, true);
    b.setBigUint64(4, 44n, true);       // size of the rest of this record
    b.setUint16(12, 45, true);
    b.setUint16(14, 45, true);
    b.setBigUint64(24, BigInt(count), true);
    b.setBigUint64(32, BigInt(count), true);
    b.setBigUint64(40, BigInt(cdSize), true);
    b.setBigUint64(48, BigInt(cdOffset), true);
    b.setUint32(56, 0x07064b50, true);  // locator
    b.setBigUint64(64, BigInt(cdOffset + cdSize), true);
    b.setUint32(72, 1, true);           // total number of disks
    x = 76;
  }
  b.setUint32(x, 0x06054b50, true);
  b.setUint16(x + 8, Math.min(count, M16), true);
  b.setUint16(x + 10, Math.min(count, M16), true);
  b.setUint32(x + 12, Math.min(cdSize, M32), true);
  b.setUint32(x + 16, Math.min(cdOffset, M32), true);
  return new Uint8Array(b.buffer);
}

/** Hand a Blob to the browser as a download. Resolves after `settleMs`, when the Blob may be dropped. */
export function downloadBlob(blob, filename, settleMs = SETTLE_MS) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.hidden = true;
  document.body.append(a);
  a.click();
  a.remove();
  return new Promise((resolve) => setTimeout(() => { URL.revokeObjectURL(url); resolve(); }, settleMs));
}

/**
 * Store-only ZIP parts. Each part is a complete ZIP file: its data stays under `partBytes` (a single file
 * larger than that gets a part of its own). A file, or a part, of 4 GiB or more is written as ZIP64; smaller
 * output is classic ZIP. Pieces are copied into Blobs as they arrive, which the browser may keep on disk.
 * When a part is full it is handed to `download` and the next one starts after `download` resolves, so at
 * most one part is held at a time.
 *
 * `options.sink(filename)` (optional) replaces the Blobs: it returns { write(bytes), close() } and each piece
 * goes straight to it, so memory stays flat whatever the size of the file. A file that fails half way cannot
 * be taken back from a sink: its bytes stay as an unused gap that no directory entry points to, which ZIP
 * readers ignore. `options.maxEntries` (optional) lowers the entries per part.
 */
export function createZipWriter(options = {}) {
  const partBytes = options.partBytes || ZIP_PART_BYTES;
  const maxEntries = options.maxEntries || ZIP_MAX_ENTRIES;
  const download = options.download || ((blob, name) => downloadBlob(blob, name, options.settleMs));
  const encoder = new TextEncoder();
  let blobs = [];
  let sink = null;
  let entries = [];
  let size = 0;
  let central = 0; // bytes the central directory of this part will take
  let partNo = 0;

  async function put(bytes) {
    if (options.sink) {
      if (!sink) sink = options.sink('Zimsaved media part ' + (partNo + 1) + '.zip');
      await sink.write(bytes);
    } else {
      blobs.push(new Blob([bytes])); // a copy: the source may reuse its buffer
    }
    size += bytes.length;
  }

  async function flush() {
    if (entries.length === 0) {
      if (sink) { const dead = sink; sink = null; await dead.close(); } // nothing but a failed file: close it
      return;
    }
    const cd = entries.map(centralRecord);
    const cdSize = cd.reduce((n, c) => n + c.length, 0);
    const end = endRecords(entries.length, cdSize, size);
    const name = 'Zimsaved media part ' + (partNo + 1) + '.zip';
    const wasSink = sink;
    const done = blobs;
    partNo++;
    blobs = [];
    entries = [];
    size = 0;
    central = 0;
    sink = null;
    if (wasSink) {
      for (const c of cd) await wasSink.write(c);
      await wasSink.write(end);
      await wasSink.close();
    } else {
      await download(new Blob([...done, ...cd, end], { type: 'application/zip' }), name);
    }
  }

  return {
    kind: 'zip',
    partBytes,
    async add(name, source, opts = {}) {
      const { signal } = opts;
      check(signal);
      const nameBytes = encoder.encode(name);
      const big = source.size >= M32;                 // sizes need the ZIP64 extra field
      const own = 30 + (big ? 20 + 24 : 16) + nameBytes.length; // local header, extra, name, descriptor
      const record = 46 + nameBytes.length + (big ? 20 : 0);    // its central directory record
      if (entries.length > 0 && (size + source.size + own + central + record + 22 + (big ? 76 : 0) > partBytes || entries.length >= maxEntries)) {
        await flush();
      }
      const [time, date] = dosDateTime(opts.date);
      const keep = { blobs: blobs.length, size };
      const offset = size;
      try {
        await put(localHeader(nameBytes, time, date, big, source.size));
        let crc = 0;
        let n = 0;
        for await (const c of pieces(source, signal)) {
          crc = crc32(c, crc);
          await put(c);
          n += c.length;
        }
        if (n !== source.size) throw new Error('The file was shorter than expected');
        await put(descriptor(crc, n, big));
        entries.push({ nameBytes, time, date, crc, size: n, offset });
        central += record;
      } catch (e) {
        if (!options.sink) {
          blobs.length = keep.blobs; // forget the half-written entry
          size = keep.size;
        }
        throw e;
      }
      return { status: 'saved' };
    },
    async finish() {
      await flush();
      return { kind: 'zip', parts: partNo };
    },
    abort() {
      const left = { parts: partNo, files: entries.length, bytes: entries.reduce((n, e) => n + e.size, 0) };
      blobs = [];
      entries = [];
      size = 0;
      central = 0;
      sink = null;
      return left;
    },
  };
}
