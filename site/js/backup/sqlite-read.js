// Minimal read-only SQLite reader. No library, no DOM, no storage, no network.
//
// It reads through a byte source { size, read(offset, length) -> Promise<Uint8Array> }, so the
// browser can pass File.slice and tests can pass memory. It never needs the whole file in memory:
// it reads one page at a time (plus overflow pages) and keeps a small page cache.
//
// Supported: file header and page size, sqlite_schema lookup, table b-tree interior and leaf
// pages, all record serial types, UTF-8 text, overflow pages, an async row iterator.
// The WAL flag is exposed (db.walMode). Pass the "-wal" file as options.wal and its committed
// pages are read in place of the database's (sqlite-wal.js, docs/wal.md).
// Anything else (UTF-16 text, WITHOUT ROWID tables, virtual tables, a truncated file) throws
// a SqliteError with a clear message.

import { readWal, WalError } from './sqlite-wal.js';

export { WalError };

export class SqliteError extends Error {
  constructor(message) {
    super(message);
    this.name = 'SqliteError';
  }
}

const MAGIC = 'SQLite format 3\0';
const PAGE_CACHE_LIMIT = 256;

/** A byte source over a Uint8Array held in memory (tests, small files). */
export function memorySource(bytes) {
  return {
    size: bytes.length,
    read(offset, length) {
      return Promise.resolve(bytes.subarray(offset, Math.min(bytes.length, offset + length)));
    },
  };
}

/** A byte source over a browser File or Blob. */
export function blobSource(blob) {
  return {
    size: blob.size,
    async read(offset, length) {
      return new Uint8Array(await blob.slice(offset, offset + length).arrayBuffer());
    },
  };
}

let vlen = 0; // length of the last varint read

function readVarint(buf, pos) {
  let v = 0;
  for (let i = 0; i < 8; i++) {
    const b = buf[pos + i];
    v = v * 128 + (b & 0x7f);
    if (b < 0x80) {
      vlen = i + 1;
      return v;
    }
  }
  v = v * 256 + buf[pos + 8];
  vlen = 9;
  return v;
}

function utf8Decode(buf, start, end) {
  if (typeof TextDecoder === 'function') {
    return new TextDecoder('utf-8').decode(buf.subarray(start, end));
  }
  let out = '';
  let i = start;
  while (i < end) {
    const b = buf[i++];
    let cp;
    if (b < 0x80) cp = b;
    else if (b >= 0xc2 && b < 0xe0 && i < end) cp = ((b & 0x1f) << 6) | (buf[i++] & 0x3f);
    else if (b >= 0xe0 && b < 0xf0 && i + 1 < end) {
      cp = ((b & 0x0f) << 12) | ((buf[i] & 0x3f) << 6) | (buf[i + 1] & 0x3f);
      i += 2;
    } else if (b >= 0xf0 && b < 0xf5 && i + 2 < end) {
      cp = ((b & 0x07) << 18) | ((buf[i] & 0x3f) << 12) | ((buf[i + 1] & 0x3f) << 6) | (buf[i + 2] & 0x3f);
      i += 3;
    } else cp = 0xfffd;
    out += String.fromCodePoint(cp);
  }
  return out;
}

function readInt(buf, start, n) {
  if (n === 8) {
    const big = new DataView(buf.buffer, buf.byteOffset + start, 8).getBigInt64(0, false);
    return big >= -9007199254740991n && big <= 9007199254740991n ? Number(big) : big;
  }
  let v = 0;
  for (let i = 0; i < n; i++) v = v * 256 + buf[start + i];
  if (buf[start] >= 0x80) v -= 2 ** (8 * n);
  return v;
}

const INT_BYTES = [0, 1, 2, 3, 4, 6, 8];

function serialSize(t) {
  if (t < 12) return t >= 1 && t <= 6 ? INT_BYTES[t] : t === 7 ? 8 : 0;
  return t % 2 === 0 ? (t - 12) / 2 : (t - 13) / 2;
}

function decodeValue(buf, pos, t) {
  if (t === 0) return null;
  if (t >= 1 && t <= 6) return readInt(buf, pos, INT_BYTES[t]);
  if (t === 7) return new DataView(buf.buffer, buf.byteOffset + pos, 8).getFloat64(0, false);
  if (t === 8) return 0;
  if (t === 9) return 1;
  if (t === 10 || t === 11) throw new SqliteError('unsupported record serial type ' + t);
  if (t % 2 === 0) return buf.slice(pos, pos + (t - 12) / 2);
  return utf8Decode(buf, pos, pos + (t - 13) / 2);
}

/** Split the column definitions out of a CREATE TABLE statement. */
export function parseColumns(sql) {
  if (!sql) throw new SqliteError('table has no CREATE statement');
  if (/without\s+rowid/i.test(sql)) throw new SqliteError('WITHOUT ROWID tables are not supported');
  if (/^\s*create\s+virtual/i.test(sql)) throw new SqliteError('virtual tables are not supported');
  const open = sql.indexOf('(');
  if (open < 0) throw new SqliteError('cannot read the CREATE TABLE statement');
  const defs = [];
  let depth = 0;
  let quote = '';
  let cur = '';
  for (let i = open + 1; i < sql.length; i++) {
    const c = sql[i];
    if (quote) {
      cur += c;
      if (c === quote) quote = '';
      continue;
    }
    if (c === "'" || c === '"' || c === '`') { quote = c; cur += c; continue; }
    if (c === '[') { quote = ']'; cur += c; continue; }
    if (c === '(') depth++;
    if (c === ')') {
      if (depth === 0) break;
      depth--;
    }
    if (c === ',' && depth === 0) { defs.push(cur); cur = ''; continue; }
    cur += c;
  }
  defs.push(cur);
  const columns = [];
  let rowidAlias = -1;
  for (const raw of defs) {
    const d = raw.trim();
    if (!d) continue;
    if (/^(constraint|primary|unique|check|foreign)\b/i.test(d)) continue;
    const m = /^(?:"((?:[^"]|"")*)"|`([^`]*)`|\[([^\]]*)\]|'([^']*)'|([^\s]+))/.exec(d);
    const name = m[1] !== undefined ? m[1].replace(/""/g, '"') : m[2] ?? m[3] ?? m[4] ?? m[5];
    if (/\binteger\s+primary\s+key\b(?!\s+desc)/i.test(d) && rowidAlias < 0) rowidAlias = columns.length;
    columns.push(name);
  }
  return { columns, rowidAlias };
}

class Database {
  constructor(source, header) {
    this.source = source;
    this.pageSize = header.pageSize;
    this.usable = header.pageSize - header.reserved;
    this.pageCount = header.pageCount;
    this.walMode = header.walMode;
    this.wal = header.wal; // { source, frames } when committed pages come from a WAL, else null
    this.walStats = header.walStats; // counts from the WAL scan, or null when no WAL was given
    this.stats = { pagesRead: 0, interiorPages: 0, overflowPages: 0, maxDepth: 0, walPagesRead: 0 };
    this._cache = new Map();
    this._schema = null;
  }

  async _page(n) {
    if (!Number.isInteger(n) || n < 1 || n > this.pageCount) {
      throw new SqliteError('page number ' + n + ' is outside the file (' + this.pageCount + ' pages)');
    }
    const hit = this._cache.get(n);
    if (hit) return hit;
    const at = this.wal ? this.wal.frames.get(n) : undefined;
    const buf = at === undefined
      ? await this.source.read((n - 1) * this.pageSize, this.pageSize)
      : await this.wal.source.read(at, this.pageSize);
    if (buf.length !== this.pageSize) throw new SqliteError('short read on page ' + n + ': the file is truncated');
    this.stats.pagesRead++;
    if (at !== undefined) this.stats.walPagesRead++;
    if (this._cache.size >= PAGE_CACHE_LIMIT) this._cache.delete(this._cache.keys().next().value);
    this._cache.set(n, buf);
    return buf;
  }

  /** Whole payload of a cell: local part plus the overflow chain. */
  async _payload(page, pos, total) {
    const U = this.usable;
    const X = U - 35;
    if (total <= X) return page.subarray(pos, pos + total);
    const M = Math.floor(((U - 12) * 32) / 255) - 23;
    const K = M + ((total - M) % (U - 4));
    const local = K <= X ? K : M;
    const out = new Uint8Array(total);
    out.set(page.subarray(pos, pos + local), 0);
    let filled = local;
    let next = new DataView(page.buffer, page.byteOffset + pos + local, 4).getUint32(0, false);
    let guard = 0;
    while (filled < total) {
      if (next === 0 || ++guard > this.pageCount) throw new SqliteError('broken overflow chain');
      const op = await this._page(next);
      this.stats.overflowPages++;
      const take = Math.min(total - filled, U - 4);
      out.set(op.subarray(4, 4 + take), filled);
      filled += take;
      next = new DataView(op.buffer, op.byteOffset, 4).getUint32(0, false);
    }
    return out;
  }

  /** Walk one table b-tree, yielding { rowid, payload } in rowid order. */
  async *_walk(root, depth = 1) {
    if (depth > 40) throw new SqliteError('b-tree is too deep (corrupt file?)');
    if (depth > this.stats.maxDepth) this.stats.maxDepth = depth;
    const page = await this._page(root);
    const base = root === 1 ? 100 : 0;
    const type = page[base];
    const dv = new DataView(page.buffer, page.byteOffset, page.byteLength);
    const cells = dv.getUint16(base + 3, false);
    if (type === 0x0d) {
      const ptrs = base + 8;
      for (let i = 0; i < cells; i++) {
        let pos = dv.getUint16(ptrs + 2 * i, false);
        const total = readVarint(page, pos);
        pos += vlen;
        const rowid = readVarint(page, pos);
        pos += vlen;
        yield { rowid, payload: await this._payload(page, pos, total) };
      }
    } else if (type === 0x05) {
      this.stats.interiorPages++;
      const ptrs = base + 12;
      for (let i = 0; i < cells; i++) {
        const pos = dv.getUint16(ptrs + 2 * i, false);
        yield* this._walk(dv.getUint32(pos, false), depth + 1);
      }
      yield* this._walk(dv.getUint32(base + 8, false), depth + 1);
    } else if (type === 0x02 || type === 0x0a) {
      throw new SqliteError('expected a table b-tree page but found an index page');
    } else {
      throw new SqliteError('unknown b-tree page type ' + type + ' on page ' + root);
    }
  }

  async _loadSchema() {
    if (this._schema) return this._schema;
    const schema = new Map();
    for await (const { payload } of this._walk(1)) {
      const rec = decodeRecord(payload, [0, 1, 3, 4]);
      if (rec[0] === 'table') {
        schema.set(String(rec[1]).toLowerCase(), { name: rec[1], rootPage: rec[2], sql: rec[3] });
      }
    }
    this._schema = schema;
    return schema;
  }

  /** Names of the tables in the file. */
  async tables() {
    return [...(await this._loadSchema()).values()].map((t) => t.name);
  }

  /** Column names and root page of a table. Throws if it does not exist. */
  async table(name) {
    const t = (await this._loadSchema()).get(String(name).toLowerCase());
    if (!t) throw new SqliteError('table ' + name + ' not found');
    if (!t.rootPage) throw new SqliteError('table ' + name + ' has no b-tree (virtual table?)');
    if (!t.info) t.info = parseColumns(t.sql);
    return { name: t.name, rootPage: t.rootPage, columns: t.info.columns, rowidAlias: t.info.rowidAlias };
  }

  /**
   * Async iterator over the rows of a table. Yields { rowid, <column>: value, ... }.
   * Pass { columns: ['A', 'B'] } to decode only those columns (faster for big tables).
   * A missing column is an error, not a silent undefined.
   */
  async *rows(name, opts = {}) {
    const t = await this.table(name);
    const wanted = opts.columns || t.columns;
    const index = wanted.map((c) => {
      const i = t.columns.findIndex((x) => x.toLowerCase() === String(c).toLowerCase());
      if (i < 0) throw new SqliteError('column ' + c + ' not found in table ' + t.name);
      return i;
    });
    for await (const { rowid, payload } of this._walk(t.rootPage)) {
      const rec = decodeRecord(payload, index);
      const row = { rowid };
      for (let k = 0; k < index.length; k++) {
        row[t.columns[index[k]]] = index[k] === t.rowidAlias ? rowid : rec[k];
      }
      yield row;
    }
  }
}

/** Decode the wanted column indexes (in the order given) of one record. */
function decodeRecord(buf, wanted) {
  const hdrSize = readVarint(buf, 0);
  let p = vlen;
  const types = [];
  while (p < hdrSize) {
    types.push(readVarint(buf, p));
    p += vlen;
  }
  const offsets = new Array(types.length);
  let off = hdrSize;
  for (let i = 0; i < types.length; i++) {
    offsets[i] = off;
    off += serialSize(types[i]);
  }
  if (off > buf.length) throw new SqliteError('record is longer than its payload (corrupt file?)');
  return wanted.map((i) => (i < types.length ? decodeValue(buf, offsets[i], types[i]) : null));
}

/** Check the 100-byte file header; returns { head, dv, pageSize }. */
function parseHeader(head) {
  if (head.length < 100) throw new SqliteError('short read on the file header');
  let magic = '';
  for (let i = 0; i < 16; i++) magic += String.fromCharCode(head[i]);
  if (magic !== MAGIC) throw new SqliteError('not a SQLite database: the header text is wrong');
  const dv = new DataView(head.buffer, head.byteOffset, 100);
  let pageSize = dv.getUint16(16, false);
  if (pageSize === 1) pageSize = 65536;
  if (pageSize < 512 || (pageSize & (pageSize - 1)) !== 0) throw new SqliteError('bad page size ' + pageSize);
  const enc = dv.getUint32(56, false);
  if (enc !== 0 && enc !== 1) throw new SqliteError('only UTF-8 databases are supported (text encoding ' + enc + ')');
  return { head, dv, pageSize };
}

/**
 * Open a SQLite file from a byte source. Throws SqliteError on anything unsupported.
 * options.wal: a byte source over the database's "-wal" file. Its committed pages are then read in
 * place of the file's, as SQLite does. A WAL that cannot be read throws a WalError (the caller
 * decides whether to open the file alone and warn); a WAL with nothing committed changes nothing.
 */
export async function openSqlite(source, options = {}) {
  if (!source || typeof source.read !== 'function' || typeof source.size !== 'number') {
    throw new SqliteError('a byte source { size, read } is required');
  }
  let wal = null;
  let walStats = null;
  if (options.wal) {
    const index = await readWal(options.wal);
    walStats = index.stats;
    if (index.dbSize > 0) wal = { source: options.wal, frames: index.frames, pageSize: index.pageSize, dbSize: index.dbSize };
  }
  const page1 = wal ? wal.frames.get(1) : undefined;
  // The file's own header is checked whenever the file is not empty, even when the WAL holds a newer
  // page 1: a damaged file is reported, not hidden behind its WAL (stricter than SQLite).
  let own = null;
  if (source.size > 0 || page1 === undefined) {
    if (source.size < 512) throw new SqliteError('not a SQLite database: the file is too small');
    own = parseHeader(await source.read(0, 100));
    if (wal && own.pageSize !== wal.pageSize) {
      throw new WalError('the WAL page size (' + wal.pageSize + ') differs from the database (' + own.pageSize + ')');
    }
  }
  const { head, dv, pageSize } = page1 === undefined ? own : parseHeader(await wal.source.read(page1, 100));
  let pageCount;
  if (wal) {
    if (wal.pageSize !== pageSize) {
      throw new WalError('the WAL page size (' + wal.pageSize + ') differs from the database (' + pageSize + ')');
    }
    // The last commit says how big the database is. Pages the WAL does not hold come from the file;
    // a page beyond the end of the file is reported as truncated when it is read.
    pageCount = wal.dbSize;
  } else {
    const bySize = Math.floor(source.size / pageSize);
    pageCount = dv.getUint32(28, false);
    if (pageCount === 0 || dv.getUint32(24, false) !== dv.getUint32(92, false)) pageCount = bySize;
    if (pageCount > bySize) throw new SqliteError('the file is truncated: header says ' + pageCount + ' pages, found ' + bySize);
  }
  return new Database(source, {
    pageSize,
    reserved: head[20],
    pageCount,
    walMode: head[18] === 2 || head[19] === 2,
    wal,
    walStats,
  });
}
