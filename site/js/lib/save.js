// Two writers behind one interface. Nothing here reads names or content for any other purpose than
// writing it where the person chose; nothing is logged, stored or sent.
//
//   writer.kind                      'folder' or 'zip'
//   await writer.add(name, source, { signal, date })  -> { status: 'saved' | 'skipped', path? }
//                                    (the folder writer says the path it used, which may end in " (2)")
//   await writer.finish()            -> { kind, folderName } or { kind, parts }
//   writer.abort()                   drop anything not yet delivered
//
// `name` is "Chat/2026-11/2026-11-30 14.05.12.jpg" (from proposeOutputNames). `source` is a byte source
// { size, read(offset, length), stream?(chunkSize) }. A file is read in pieces of 1 MiB, never whole.

export const CHUNK = 1024 * 1024;
// Fallback writer: the data of one ZIP part stays under this many bytes (see docs/slices/S4.md).
export const ZIP_PART_BYTES = 256 * 1024 * 1024;
export const ZIP_ENTRY_LIMIT = 0xfffffffe; // no ZIP64: one file must be smaller than 4 GiB
const ZIP_MAX_ENTRIES = 60000;             // a part holds at most 65,535 entries without ZIP64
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
          try { await dir.removeEntry(candidate); } catch (_) { /* nothing to remove */ }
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

function localHeader(nameBytes, time, date) {
  const b = new DataView(new ArrayBuffer(30 + nameBytes.length));
  b.setUint32(0, 0x04034b50, true);
  b.setUint16(4, 20, true);
  b.setUint16(6, FLAGS, true);
  b.setUint16(8, 0, true); // stored
  b.setUint16(10, time, true);
  b.setUint16(12, date, true);
  b.setUint16(26, nameBytes.length, true);
  new Uint8Array(b.buffer).set(nameBytes, 30);
  return new Uint8Array(b.buffer);
}

function descriptor(crc, size) {
  const b = new DataView(new ArrayBuffer(16));
  b.setUint32(0, 0x08074b50, true);
  b.setUint32(4, crc, true);
  b.setUint32(8, size, true);
  b.setUint32(12, size, true);
  return new Uint8Array(b.buffer);
}

function centralRecord(e) {
  const b = new DataView(new ArrayBuffer(46 + e.nameBytes.length));
  b.setUint32(0, 0x02014b50, true);
  b.setUint16(4, 20, true);
  b.setUint16(6, 20, true);
  b.setUint16(8, FLAGS, true);
  b.setUint16(10, 0, true);
  b.setUint16(12, e.time, true);
  b.setUint16(14, e.date, true);
  b.setUint32(16, e.crc, true);
  b.setUint32(20, e.size, true);
  b.setUint32(24, e.size, true);
  b.setUint16(28, e.nameBytes.length, true);
  b.setUint32(42, e.offset, true);
  new Uint8Array(b.buffer).set(e.nameBytes, 46);
  return new Uint8Array(b.buffer);
}

function endRecord(count, cdSize, cdOffset) {
  const b = new DataView(new ArrayBuffer(22));
  b.setUint32(0, 0x06054b50, true);
  b.setUint16(8, count, true);
  b.setUint16(10, count, true);
  b.setUint32(12, cdSize, true);
  b.setUint32(16, cdOffset, true);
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
 * larger than that gets a part of its own, so memory is then that one file; a file of 4 GiB or more cannot
 * be written and is refused). Pieces are copied into Blobs as they arrive, which the browser may keep on
 * disk. When a part is full it is handed to `download` and the next one starts after `download` resolves,
 * so at most one part is held at a time.
 */
export function createZipWriter(options = {}) {
  const partBytes = options.partBytes || ZIP_PART_BYTES;
  const download = options.download || ((blob, name) => downloadBlob(blob, name, options.settleMs));
  const encoder = new TextEncoder();
  let blobs = [];
  let entries = [];
  let size = 0;
  let central = 0; // bytes the central directory of this part will take
  let partNo = 0;

  async function flush() {
    if (entries.length === 0) return;
    const cd = entries.map(centralRecord);
    const cdSize = cd.reduce((n, c) => n + c.length, 0);
    const cdOffset = size;
    const blob = new Blob([...blobs, ...cd, endRecord(entries.length, cdSize, cdOffset)], { type: 'application/zip' });
    partNo++;
    blobs = [];
    entries = [];
    size = 0;
    central = 0;
    await download(blob, 'Zimsaved media part ' + partNo + '.zip');
  }

  return {
    kind: 'zip',
    partBytes,
    async add(name, source, opts = {}) {
      const { signal } = opts;
      check(signal);
      if (source.size > ZIP_ENTRY_LIMIT) throw new RangeError('This file is too large for ZIP files (4 GB or more)');
      const nameBytes = encoder.encode(name);
      const own = 30 + 16 + nameBytes.length;       // local header, name, descriptor
      const record = 46 + nameBytes.length;        // its central directory record
      if (entries.length > 0 && (size + source.size + own + central + record + 22 > partBytes || entries.length >= ZIP_MAX_ENTRIES)) {
        await flush();
      }
      const [time, date] = dosDateTime(opts.date);
      const keep = { blobs: blobs.length, size };
      const offset = size;
      try {
        const head = localHeader(nameBytes, time, date);
        blobs.push(new Blob([head]));
        size += head.length;
        let crc = 0;
        let n = 0;
        for await (const c of pieces(source, signal)) {
          crc = crc32(c, crc);
          blobs.push(new Blob([c])); // a copy: the source may reuse its buffer
          n += c.length;
          size += c.length;
        }
        if (n !== source.size) throw new Error('The file was shorter than expected');
        const tail = descriptor(crc, n);
        blobs.push(new Blob([tail]));
        size += tail.length;
        entries.push({ nameBytes, time, date, crc, size: n, offset });
        central += record;
      } catch (e) {
        blobs.length = keep.blobs; // forget the half-written entry
        size = keep.size;
        throw e;
      }
      return { status: 'saved' };
    },
    async finish() {
      await flush();
      return { kind: 'zip', parts: partNo };
    },
    abort() {
      blobs = [];
      entries = [];
      size = 0;
      central = 0;
    },
  };
}
