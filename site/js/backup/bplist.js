// Read-only property list parser: the binary form ("bplist00") and the XML form.
// Pure module: no DOM, no storage, no network, no crypto.
//
// What it is for: Manifest.plist of a backup (binary or XML) and the NSKeyedArchiver blobs in the
// "file" column of Manifest.db. It is not a general plist library: it reads, it never writes.
//
// Result types: dict -> object without a prototype (a key named "__proto__" is only a key),
// array -> Array, string -> string, integer -> number (BigInt when it does not fit exactly),
// real -> number, true/false -> boolean, null -> null, date -> Date, data -> Uint8Array (a copy),
// UID -> PlistUid. Every offset and length is checked against the input, the nesting depth is
// capped and circular references are refused, so a hostile file ends in a PlistError, never in a
// crash, a hang or an out-of-range read.

export class PlistError extends Error {
  constructor(message) {
    super(message);
    this.name = 'PlistError';
  }
}

/** A reference inside an NSKeyedArchiver graph (binary plist type 0x8). */
export class PlistUid {
  constructor(value) {
    this.value = value;
  }
}

const MAX_DEPTH = 64;
const MAX_INPUT = 64 * 1024 * 1024;
const MAX_SAFE = Number.MAX_SAFE_INTEGER;
const APPLE_EPOCH_OFFSET = 978307200; // seconds from 1970-01-01 to 2001-01-01

function newDict() {
  return Object.create(null);
}

function isDict(v) {
  return v !== null && typeof v === 'object' && !Array.isArray(v) && !(v instanceof Uint8Array) &&
    !(v instanceof PlistUid) && !(v instanceof Date);
}

// ---- text helpers (jsc has no TextDecoder, so there is a plain fallback) ----

export function decodeUtf8(buf) {
  if (typeof TextDecoder === 'function') return new TextDecoder('utf-8').decode(buf);
  let out = '';
  let i = 0;
  while (i < buf.length) {
    const b = buf[i++];
    let cp;
    if (b < 0x80) cp = b;
    else if (b >= 0xc2 && b < 0xe0 && i < buf.length) cp = ((b & 0x1f) << 6) | (buf[i++] & 0x3f);
    else if (b >= 0xe0 && b < 0xf0 && i + 1 < buf.length) {
      cp = ((b & 0x0f) << 12) | ((buf[i] & 0x3f) << 6) | (buf[i + 1] & 0x3f);
      i += 2;
    } else if (b >= 0xf0 && b < 0xf5 && i + 2 < buf.length) {
      cp = ((b & 0x07) << 18) | ((buf[i] & 0x3f) << 12) | ((buf[i + 1] & 0x3f) << 6) | (buf[i + 2] & 0x3f);
      i += 3;
    } else cp = 0xfffd;
    out += String.fromCodePoint(cp);
  }
  return out;
}

const B64 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';

function base64Decode(text) {
  const lookup = {};
  for (let i = 0; i < 64; i++) lookup[B64[i]] = i;
  const clean = text.replace(/[ \t\r\n]+/g, '').replace(/=+$/, '');
  if (clean.length % 4 === 1) throw new PlistError('XML plist: bad base64 data');
  const out = new Uint8Array(Math.floor((clean.length * 3) / 4));
  let acc = 0;
  let bits = 0;
  let o = 0;
  for (let i = 0; i < clean.length; i++) {
    const v = lookup[clean[i]];
    if (v === undefined) throw new PlistError('XML plist: bad base64 data');
    acc = (acc << 6) | v;
    bits += 6;
    if (bits >= 8) {
      bits -= 8;
      out[o++] = (acc >> bits) & 0xff;
      acc &= (1 << bits) - 1;
    }
  }
  return out;
}

// ---- entry point ----

/** Parse a plist given as bytes. Detects the binary and the XML form. */
export function parsePlist(bytes) {
  if (!(bytes instanceof Uint8Array)) throw new PlistError('A plist must be given as bytes');
  if (bytes.length > MAX_INPUT) throw new PlistError('The plist is too large to be a backup plist');
  if (bytes.length >= 6 && bytes[0] === 0x62 && bytes[1] === 0x70 && bytes[2] === 0x6c &&
      bytes[3] === 0x69 && bytes[4] === 0x73 && bytes[5] === 0x74) {
    return parseBinary(bytes);
  }
  let i = 0;
  if (bytes[0] === 0xef && bytes[1] === 0xbb && bytes[2] === 0xbf) i = 3; // UTF-8 byte order mark
  while (i < bytes.length && (bytes[i] === 0x20 || bytes[i] === 0x09 || bytes[i] === 0x0a || bytes[i] === 0x0d)) i++;
  if (bytes[i] === 0x3c) return parseXml(decodeUtf8(bytes.subarray(i)));
  throw new PlistError('Not a property list: it starts with neither "bplist" nor "<"');
}

// ---- binary form ----

function uintAt(b, pos, n, what) {
  if (pos < 0 || n < 1 || pos + n > b.length) throw new PlistError('Binary plist: ' + what + ' is outside the file');
  if (n <= 6) {
    let v = 0;
    for (let i = 0; i < n; i++) v = v * 256 + b[pos + i];
    return v;
  }
  let big = 0n;
  for (let i = 0; i < n; i++) big = big * 256n + BigInt(b[pos + i]);
  if (big > BigInt(MAX_SAFE)) throw new PlistError('Binary plist: ' + what + ' is too large');
  return Number(big);
}

function parseBinary(b) {
  if (b[6] !== 0x30 || b[7] !== 0x30) throw new PlistError('Binary plist: only version 00 is supported');
  if (b.length < 8 + 1 + 32) throw new PlistError('Binary plist: the file is too short');
  const t = b.length - 32;
  const offSize = b[t + 6];
  const refSize = b[t + 7];
  if (offSize < 1 || offSize > 8 || refSize < 1 || refSize > 8) throw new PlistError('Binary plist: bad trailer sizes');
  const count = uintAt(b, t + 8, 8, 'object count');
  const top = uintAt(b, t + 16, 8, 'top object');
  const tableAt = uintAt(b, t + 24, 8, 'offset table position');
  if (count < 1 || top >= count) throw new PlistError('Binary plist: bad object count or top object');
  if (tableAt < 8 || tableAt + count * offSize > t) throw new PlistError('Binary plist: the offset table is outside the file');
  if (refSize < 8 && count > Math.pow(256, refSize)) throw new PlistError('Binary plist: references are too small for the object count');

  const state = new Uint8Array(count); // 0 not read, 1 being read, 2 done
  const values = new Array(count);
  const dv = new DataView(b.buffer, b.byteOffset, b.byteLength);

  function offsetOf(i) {
    const off = uintAt(b, tableAt + i * offSize, offSize, 'object offset');
    if (off < 8 || off >= tableAt) throw new PlistError('Binary plist: an object offset is outside the object area');
    return off;
  }

  // Length of a counted object (data, string, array, dict): in the marker or in the next int object.
  function countAt(off, info) {
    if (info < 15) return { n: info, start: off + 1 };
    if (off + 1 >= tableAt) throw new PlistError('Binary plist: truncated length');
    const m = b[off + 1];
    if (m >> 4 !== 1 || (m & 0xf) > 3) throw new PlistError('Binary plist: bad length marker');
    const size = 1 << (m & 0xf);
    return { n: uintAt(b, off + 2, size, 'length'), start: off + 2 + size };
  }

  function refAt(pos) {
    const r = uintAt(b, pos, refSize, 'reference');
    if (r >= count) throw new PlistError('Binary plist: a reference points past the last object');
    return r;
  }

  function read(i, depth) {
    if (depth > MAX_DEPTH) throw new PlistError('Binary plist: nested too deeply');
    if (state[i] === 2) return values[i];
    if (state[i] === 1) throw new PlistError('Binary plist: circular reference');
    state[i] = 1;
    const off = offsetOf(i);
    const marker = b[off];
    const type = marker >> 4;
    const info = marker & 0xf;
    let v;
    switch (type) {
      case 0x0:
        if (marker === 0x00) v = null;
        else if (marker === 0x08) v = false;
        else if (marker === 0x09) v = true;
        else throw new PlistError('Binary plist: unsupported simple value');
        break;
      case 0x1: {
        if (info > 3) throw new PlistError('Binary plist: integers wider than 64 bits are not supported');
        const size = 1 << info;
        if (off + 1 + size > tableAt) throw new PlistError('Binary plist: truncated integer');
        if (size === 8) {
          const s = dv.getBigInt64(off + 1);
          v = s >= BigInt(-MAX_SAFE) && s <= BigInt(MAX_SAFE) ? Number(s) : s;
        } else v = uintAt(b, off + 1, size, 'integer');
        break;
      }
      case 0x2: {
        const size = 1 << info;
        if ((size !== 4 && size !== 8) || off + 1 + size > tableAt) throw new PlistError('Binary plist: bad real number');
        v = size === 4 ? dv.getFloat32(off + 1) : dv.getFloat64(off + 1);
        break;
      }
      case 0x3: {
        if (info !== 3 || off + 9 > tableAt) throw new PlistError('Binary plist: bad date');
        v = new Date((dv.getFloat64(off + 1) + APPLE_EPOCH_OFFSET) * 1000);
        break;
      }
      case 0x4: {
        const { n, start } = countAt(off, info);
        if (start + n > tableAt) throw new PlistError('Binary plist: data runs past the object area');
        v = b.slice(start, start + n);
        break;
      }
      case 0x5: {
        const { n, start } = countAt(off, info);
        if (start + n > tableAt) throw new PlistError('Binary plist: string runs past the object area');
        let s = '';
        for (let k = start; k < start + n; k++) s += String.fromCharCode(b[k]);
        v = s;
        break;
      }
      case 0x6: {
        const { n, start } = countAt(off, info);
        if (start + n * 2 > tableAt) throw new PlistError('Binary plist: string runs past the object area');
        const parts = [];
        for (let k = 0; k < n; k++) parts.push(String.fromCharCode((b[start + 2 * k] << 8) | b[start + 2 * k + 1]));
        v = parts.join('');
        break;
      }
      case 0x7: {
        const { n, start } = countAt(off, info);
        if (start + n > tableAt) throw new PlistError('Binary plist: string runs past the object area');
        v = decodeUtf8(b.subarray(start, start + n));
        break;
      }
      case 0x8: {
        const size = info + 1;
        if (size > 8 || off + 1 + size > tableAt) throw new PlistError('Binary plist: bad UID');
        v = new PlistUid(uintAt(b, off + 1, size, 'UID'));
        break;
      }
      case 0xa:
      case 0xc: {
        const { n, start } = countAt(off, info);
        if (start + n * refSize > tableAt) throw new PlistError('Binary plist: array runs past the object area');
        const arr = [];
        for (let k = 0; k < n; k++) arr.push(read(refAt(start + k * refSize), depth + 1));
        v = arr;
        break;
      }
      case 0xd: {
        const { n, start } = countAt(off, info);
        if (start + 2 * n * refSize > tableAt) throw new PlistError('Binary plist: dictionary runs past the object area');
        const dict = newDict();
        for (let k = 0; k < n; k++) {
          const key = read(refAt(start + k * refSize), depth + 1);
          if (typeof key !== 'string') throw new PlistError('Binary plist: a dictionary key is not a string');
          dict[key] = read(refAt(start + (n + k) * refSize), depth + 1);
        }
        v = dict;
        break;
      }
      default:
        throw new PlistError('Binary plist: unsupported object type 0x' + type.toString(16));
    }
    values[i] = v;
    state[i] = 2;
    return v;
  }

  return read(top, 0);
}

// ---- XML form ----

const ENTITIES = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" };

function decodeText(raw) {
  // CDATA sections are taken literally; everything else may hold entities.
  let out = '';
  let i = 0;
  while (i < raw.length) {
    const cd = raw.indexOf('<![CDATA[', i);
    const end = cd === -1 ? raw.length : cd;
    out += decodeEntities(raw.slice(i, end));
    if (cd === -1) break;
    const close = raw.indexOf(']]>', cd + 9);
    if (close === -1) throw new PlistError('XML plist: unterminated CDATA section');
    out += raw.slice(cd + 9, close);
    i = close + 3;
  }
  return out;
}

function decodeEntities(s) {
  if (s.indexOf('&') === -1) return s;
  return s.replace(/&(#x[0-9a-fA-F]+|#[0-9]+|[a-z]+);/g, (m, body) => {
    if (body[0] === '#') {
      const cp = body[1] === 'x' ? parseInt(body.slice(2), 16) : parseInt(body.slice(1), 10);
      if (!(cp >= 0 && cp <= 0x10ffff) || (cp >= 0xd800 && cp < 0xe000)) throw new PlistError('XML plist: bad character reference');
      return String.fromCodePoint(cp);
    }
    if (!(body in ENTITIES)) throw new PlistError('XML plist: unknown entity &' + body + ';');
    return ENTITIES[body];
  });
}

function parseXml(text) {
  let p = 0;
  const fail = (m) => {
    throw new PlistError('XML plist: ' + m);
  };

  function skipSpace() {
    for (;;) {
      while (p < text.length && ' \t\r\n'.indexOf(text[p]) !== -1) p++;
      if (text.startsWith('<!--', p)) {
        const e = text.indexOf('-->', p + 4);
        if (e === -1) fail('unterminated comment');
        p = e + 3;
      } else if (text.startsWith('<?', p)) {
        const e = text.indexOf('?>', p + 2);
        if (e === -1) fail('unterminated declaration');
        p = e + 2;
      } else if (text.startsWith('<!DOCTYPE', p)) {
        const e = text.indexOf('>', p + 9);
        if (e === -1) fail('unterminated DOCTYPE');
        p = e + 1;
      } else return;
    }
  }

  // Reads "<name>" or "<name/>" (attributes are ignored) and returns { name, empty }.
  function openTag() {
    if (text[p] !== '<' || text[p + 1] === '/') fail('an element was expected at position ' + p);
    const e = text.indexOf('>', p);
    if (e === -1) fail('unterminated tag');
    let inner = text.slice(p + 1, e);
    p = e + 1;
    const empty = inner.endsWith('/');
    if (empty) inner = inner.slice(0, -1);
    const m = /^([A-Za-z][A-Za-z0-9_-]*)/.exec(inner);
    if (!m) fail('bad tag');
    return { name: m[1], empty };
  }

  function textUntilClose(name) {
    const close = '</' + name + '>';
    const e = text.indexOf(close, p);
    if (e === -1) fail('missing ' + close);
    const raw = text.slice(p, e);
    p = e + close.length;
    return decodeText(raw);
  }

  function parseValue(depth) {
    if (depth > MAX_DEPTH) fail('nested too deeply');
    skipSpace();
    const { name, empty } = openTag();
    switch (name) {
      case 'true':
        return true;
      case 'false':
        return false;
      case 'string':
        return empty ? '' : textUntilClose('string');
      case 'integer': {
        const t = (empty ? '' : textUntilClose('integer')).trim();
        if (!/^[+-]?[0-9]+$/.test(t)) fail('bad integer');
        const big = BigInt(t);
        return big >= BigInt(-MAX_SAFE) && big <= BigInt(MAX_SAFE) ? Number(big) : big;
      }
      case 'real': {
        const t = (empty ? '' : textUntilClose('real')).trim();
        const n = Number(t);
        if (t === '' || Number.isNaN(n)) fail('bad real number');
        return n;
      }
      case 'data':
        return empty ? new Uint8Array(0) : base64Decode(textUntilClose('data'));
      case 'date': {
        const t = (empty ? '' : textUntilClose('date')).trim();
        const ms = Date.parse(t);
        if (!/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\dZ$/.test(t) || Number.isNaN(ms)) fail('bad date');
        return new Date(ms);
      }
      case 'array': {
        const arr = [];
        if (empty) return arr;
        for (;;) {
          skipSpace();
          if (text.startsWith('</array>', p)) {
            p += 8;
            return arr;
          }
          if (p >= text.length) fail('unterminated array');
          arr.push(parseValue(depth + 1));
        }
      }
      case 'dict': {
        const dict = newDict();
        if (empty) return dict;
        for (;;) {
          skipSpace();
          if (text.startsWith('</dict>', p)) {
            p += 7;
            return dict;
          }
          if (p >= text.length) fail('unterminated dictionary');
          const k = openTag();
          if (k.name !== 'key') fail('a dictionary entry must start with <key>');
          dict[k.empty ? '' : textUntilClose('key')] = parseValue(depth + 1);
        }
      }
      default:
        return fail('unsupported element <' + name + '>');
    }
  }

  skipSpace();
  const root = openTag();
  if (root.name !== 'plist' || root.empty) fail('the document is not a <plist>');
  const value = parseValue(0);
  skipSpace();
  if (!text.startsWith('</plist>', p)) fail('missing </plist>');
  return value;
}

// ---- NSKeyedArchiver ----

/**
 * Turn a parsed NSKeyedArchiver plist ($archiver, $objects, $top) into plain values: every UID is
 * replaced by the object it points to, "$null" becomes null, NSDictionary / NSArray / NSData
 * wrappers become dict / array / bytes, and "$class" entries are dropped.
 * Returns the object that $top.root points to.
 */
export function resolveKeyedArchive(plist) {
  if (!isDict(plist) || !Array.isArray(plist.$objects) || !isDict(plist.$top)) {
    throw new PlistError('Not an NSKeyedArchiver plist: $objects or $top is missing');
  }
  const objects = plist.$objects;
  const root = plist.$top.root;
  if (!(root instanceof PlistUid)) throw new PlistError('Not an NSKeyedArchiver plist: $top.root is not a UID');
  const memo = new Map();
  const active = new Set();

  function byIndex(i, depth) {
    if (!Number.isInteger(i) || i < 0 || i >= objects.length) throw new PlistError('Archive: a UID points outside $objects');
    if (memo.has(i)) return memo.get(i);
    if (depth > MAX_DEPTH) throw new PlistError('Archive: nested too deeply');
    if (active.has(i)) throw new PlistError('Archive: circular reference');
    active.add(i);
    const o = objects[i];
    let out;
    if (o === '$null') out = null;
    else if (isDict(o) && 'NS.data' in o) out = value(o['NS.data'], depth + 1);
    else if (isDict(o) && Array.isArray(o['NS.keys']) && Array.isArray(o['NS.objects'])) {
      const keys = value(o['NS.keys'], depth + 1);
      const vals = value(o['NS.objects'], depth + 1);
      if (keys.length !== vals.length) throw new PlistError('Archive: NSDictionary keys and objects differ in number');
      out = newDict();
      keys.forEach((k, n) => {
        out[String(k)] = vals[n];
      });
    } else if (isDict(o) && Array.isArray(o['NS.objects'])) out = value(o['NS.objects'], depth + 1);
    else out = value(o, depth + 1);
    active.delete(i);
    memo.set(i, out);
    return out;
  }

  function value(v, depth) {
    if (depth > MAX_DEPTH) throw new PlistError('Archive: nested too deeply');
    if (v instanceof PlistUid) return byIndex(v.value, depth + 1);
    if (Array.isArray(v)) return v.map((x) => value(x, depth + 1));
    if (isDict(v)) {
      const out = newDict();
      for (const k of Object.keys(v)) if (k !== '$class') out[k] = value(v[k], depth + 1);
      return out;
    }
    return v;
  }

  return byIndex(root.value, 0);
}
