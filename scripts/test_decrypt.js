// Tests for the encrypted-backup reader (slice S6): plist parser, key bag, decryption.
//
// Runs under Node (`node scripts/test_decrypt.js`, CI) and in a browser through the page in
// tools/decrypt-test/ (local, never published). Needs WebCrypto: Node's global `crypto`, or a page
// served from 127.0.0.1. Needs both fixtures first:
//   python3 scripts/make_fixture.py && python3 scripts/make_fixture.py --encrypted
// Reads only fixture-out/ and fixture-out-enc/ (invented chats, an invented test password).
// Prints one line per check; exit code 3 when a check fails.

import { memorySource, SqliteError } from '../site/js/backup/sqlite-read.js';
import { listChatMedia, proposeOutputNames, WA_DOMAIN } from '../site/js/backup/chat-media.js';
import { parsePlist, resolveKeyedArchive, PlistError, PlistUid } from '../site/js/backup/bplist.js';
import {
  parseKeybag, unlockKeybag, splitClassKey, isIntegrityFailure, KeybagError, WrongPasswordError, DecryptError,
  BackupCryptoError,
} from '../site/js/backup/keybag.js';
import { openBackup, openDecryptingSource, cbcDecryptBlocks, iterateBytes, BackupFormatError } from '../site/js/backup/decrypt.js';

const inNode = typeof process !== 'undefined' && !!(process.versions && process.versions.node);
const origLog = console.log.bind(console);
const lines = [];
const out = (s) => {
  lines.push(s);
  origLog(s);
};

let failures = 0;
let total = 0;
function check(name, ok, detail) {
  total++;
  if (ok) out('ok   - ' + name);
  else {
    failures++;
    out('FAIL - ' + name + (detail ? ': ' + detail : ''));
  }
}
async function guard(name, fn) {
  try {
    await fn();
  } catch (e) {
    check(name + ' (the test itself threw)', false, String(e && e.stack ? e.stack : e));
  }
}
/** Run fn and report the error it throws ({ error } or { value } when it did not throw). */
async function outcome(fn) {
  try {
    return { value: await fn() };
  } catch (e) {
    return { error: e };
  }
}
const isKind = (o, Kind) => !!o.error && o.error instanceof Kind && o.error.name === Kind.name;

// ---- helpers ----
const hex = (b) => Array.from(b, (x) => x.toString(16).padStart(2, '0')).join('');
const unhex = (s) => Uint8Array.from(s.replace(/\s+/g, '').match(/../g) || [], (h) => parseInt(h, 16));
const ascii = (s) => Uint8Array.from(s, (c) => c.charCodeAt(0));
function eqBytes(a, b) {
  if (a.length !== b.length) return false;
  for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) return false;
  return true;
}
function firstDiff(a, b) {
  const n = Math.min(a.length, b.length);
  for (let i = 0; i < n; i++) if (a[i] !== b[i]) return i;
  return a.length === b.length ? -1 : n;
}
function concat(parts) {
  const out2 = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
  let o = 0;
  for (const p of parts) {
    out2.set(p, o);
    o += p.length;
  }
  return out2;
}
function canon(v) {
  if (v instanceof Uint8Array) return { bytes: hex(v) };
  if (v instanceof Date) return { date: v.toISOString() };
  if (v instanceof PlistUid) return { uid: v.value };
  if (typeof v === 'bigint') return { big: String(v) };
  if (Array.isArray(v)) return v.map(canon);
  if (v && typeof v === 'object') {
    const o = {};
    for (const k of Object.keys(v).sort()) o[k] = canon(v[k]);
    return o;
  }
  return v;
}
const same = (a, b) => JSON.stringify(canon(a)) === JSON.stringify(canon(b));
let seed = 20261204;
const rnd = (n) => {
  seed = (Math.imul(seed, 1103515245) + 12345) & 0x7fffffff;
  return seed % n;
};

const base = new URL('../', import.meta.url);
let nodeFs = null;
async function readBytes(rel) {
  if (inNode) {
    nodeFs = nodeFs || (await import('node:fs'));
    const buf = nodeFs.readFileSync(new URL(rel, base));
    return new Uint8Array(buf.buffer, buf.byteOffset, buf.byteLength);
  }
  const r = await fetch(new URL(rel, base));
  if (!r.ok) throw new Error('cannot read ' + rel + ' (' + r.status + '); build both fixtures first');
  return new Uint8Array(await r.arrayBuffer());
}
async function readJson(rel) {
  return JSON.parse(new TextDecoder().decode(await readBytes(rel)));
}
async function loadFolder(dir, names) {
  const map = new Map();
  for (let i = 0; i < names.length; i += 32) {
    await Promise.all(names.slice(i, i + 32).map(async (n) => map.set(n, await readBytes(dir + n))));
  }
  return map;
}
async function idPath(domain, rel) {
  const id = hex(new Uint8Array(await crypto.subtle.digest('SHA-1', new TextEncoder().encode(domain + '-' + rel))));
  return id.slice(0, 2) + '/' + id;
}
const rawGetter = (map) => async (path) => (map.has(path) ? memorySource(map.get(path)) : null);

const subtle = globalThis.crypto && globalThis.crypto.subtle;
if (!subtle) throw new Error('WebCrypto is not available here (Node 19 or later, or a page served from 127.0.0.1)');

// ---- fixtures ----
const expected = await readJson('fixture-out-enc/expected.json');
const plainExpected = await readJson('fixture-out/expected.json');
const enc = expected.encryption;
const PASSWORD = enc.testPassword;
const encFiles = await loadFolder('fixture-out-enc/backup/', expected.backupFiles);
const plainFiles = await loadFolder('fixture-out/backup/', plainExpected.backupFiles);
const manifestPlistBytes = encFiles.get('Manifest.plist');
const manifestPlist = parsePlist(manifestPlistBytes);
const keybagBytes = manifestPlist.BackupKeyBag;
const keybagReal = await readJson('fixture-out-enc/keybag-real.json');
const largePlain = await readBytes('fixture-out-enc/' + enc.large.plainFile);
out('info - fixtures: ' + encFiles.size + ' encrypted files, ' + plainFiles.size + ' plain files, large file ' + largePlain.length + ' bytes');

// ---- 1. published known-answer vectors ----
await guard('known answers', async () => {
  const kek256 = '000102030405060708090A0B0C0D0E0F101112131415161718191A1B1C1D1E1F';
  const rfc3394 = [
    ['4.1', '000102030405060708090A0B0C0D0E0F', '00112233445566778899AABBCCDDEEFF', '1FA68B0A8112B447AEF34BD8FB5A7B829D3E862371D2CFE5'],
    ['4.3', kek256, '00112233445566778899AABBCCDDEEFF', '64E8C3F9CE0F5BA263E9777905818A2A93C8191E7D6E8AE7'],
    ['4.6', kek256, '00112233445566778899AABBCCDDEEFF000102030405060708090A0B0C0D0E0F',
      '28C9F404C4B810F4CBCCB35CFB87F8263F5786E2D80ED326CBC7F0E71A99F43BFB988B9B7A02DD21'],
  ];
  for (const [n, kekHex, dataHex, ctHex] of rfc3394) {
    const kek = await subtle.importKey('raw', unhex(kekHex), 'AES-KW', false, ['wrapKey', 'unwrapKey']);
    const data = await subtle.importKey('raw', unhex(dataHex), 'AES-CBC', true, ['encrypt', 'decrypt']);
    const wrapped = new Uint8Array(await subtle.wrapKey('raw', data, kek, 'AES-KW'));
    check('RFC 3394 section ' + n + ': wrap equals the published ciphertext', hex(wrapped) === ctHex.toLowerCase());
    const back = await subtle.unwrapKey('raw', unhex(ctHex), kek, 'AES-KW', 'AES-CBC', true, ['decrypt']);
    check('RFC 3394 section ' + n + ': unwrap gives the published key', hex(new Uint8Array(await subtle.exportKey('raw', back))) === dataHex.toLowerCase());
  }
  {
    const kek = await subtle.importKey('raw', unhex(kek256), 'AES-KW', false, ['unwrapKey']);
    const bad = unhex('64E8C3F9CE0F5BA263E9777905818A2A93C8191E7D6E8AE7');
    bad[5] ^= 1;
    const r = await outcome(() => subtle.unwrapKey('raw', bad, kek, 'AES-KW', { name: 'AES-CBC' }, false, ['decrypt']));
    check('RFC 3394: a damaged wrapped key fails the integrity check, recognised by isIntegrityFailure', isIntegrityFailure(r.error), String(r.error && r.error.name));
  }
  const pbkdf2 = async (hash, pw, salt, iter, bytes) => {
    const k = await subtle.importKey('raw', ascii(pw), 'PBKDF2', false, ['deriveBits']);
    return hex(new Uint8Array(await subtle.deriveBits({ name: 'PBKDF2', hash, salt: ascii(salt), iterations: iter }, k, bytes * 8)));
  };
  const sha1Cases = [[1, '0c60c80f961f0e71f3a9b524af6012062fe037a6'], [2, 'ea6c014dc72d6f8ccd1ed92ace1d41f0d8de8957'], [4096, '4b007901b765489abead49d926f721d065a429c1']];
  for (const [c, want] of sha1Cases) {
    check('RFC 6070 PBKDF2-HMAC-SHA1, c=' + c, (await pbkdf2('SHA-1', 'password', 'salt', c, 20)) === want);
  }
  check('RFC 7914 section 11 PBKDF2-HMAC-SHA256, passwd/salt c=1 (64 bytes)', (await pbkdf2('SHA-256', 'passwd', 'salt', 1, 64)) ===
    '55ac046e56e3089fec1691c22544b605f94185216dde0465e68b9d57c20dacbc49ca9cccf179b645991664b39d77ef317c71b845b1e30bd509112041d3a19783');
  check('RFC 7914 section 11 PBKDF2-HMAC-SHA256, Password/NaCl c=80000 (64 bytes)', (await pbkdf2('SHA-256', 'Password', 'NaCl', 80000, 64)) ===
    '4ddcd8f60b98be21830cee5ef22701f9641a4418d04c0414aeff08876b34ab56a1d425a1225833549adb841b51c9b3176a272bdebba1d078478f62b397f33c8d');

  // NIST SP 800-38A F.2.5 (CBC-AES256) through our own block routine, with the extra-block step
  const key = await subtle.importKey('raw', unhex('603deb1015ca71be2b73aef0857d77811f352c073b6108d72d9810a30914dff4'), 'AES-CBC', false, ['encrypt', 'decrypt']);
  const iv = unhex('000102030405060708090a0b0c0d0e0f');
  const ct = unhex('f58c4c04d6e5f1ba779eabfb5f7bfbd6 9cfc4e967edb808d679f777bc6702c7d 39f23369a9d9bacfa530e26304231461 b2eb05e2c39be9fcda6c19078c6a9d1b');
  const pt = '6bc1bee22e409f96e93d7e117393172aae2d8a571e03ac9c9eb76fac45af8e5130c81c46a35ce411e5fbc1191a0a52eff69f2445df4f9b17ad2b417be66c3710';
  check('NIST SP 800-38A F.2.5: four blocks decrypt as published', hex(await cbcDecryptBlocks(subtle, key, iv, ct)) === pt);
  check('NIST SP 800-38A F.2.5: starting at block 3 with block 2 as the IV gives the same bytes',
    hex(await cbcDecryptBlocks(subtle, key, ct.subarray(16, 32), ct.subarray(32))) === pt.slice(64));
});

// ---- 2. property list parser ----
await guard('plist', async () => {
  const xmlBytes = await readBytes('fixture-out-enc/Manifest-xml.plist');
  const xmlPlist = parsePlist(xmlBytes);
  check('binary and XML Manifest.plist parse to the same content', same(manifestPlist, xmlPlist));
  check('Manifest.plist: IsEncrypted, key bag and manifest key', manifestPlist.IsEncrypted === true &&
    manifestPlist.BackupKeyBag instanceof Uint8Array && manifestPlist.ManifestKey.length === 44);
  const x = manifestPlist.FixtureExtras;
  check('plist values: integers (also 2^40 and negative), real, empty string and data, long list',
    same(x.ints, [0, 1, -2, 255, 256, 70000, 1099511627776, -1099511627776]) && x.real === 1.5 && x.empty === '' &&
    x.nothing.length === 0 && x.long.length === 40 && x.long[39] === 'item 39');
  check('plist values: non-ASCII text, astral character, markup characters', x.text === 'Zoë 北京 \u{1F600} <&>', JSON.stringify(x.text));
  check('plist values: a date and nested containers', manifestPlist.Date.toISOString() === '2026-01-02T03:04:05.000Z' && x.nested.a.b.c[0] === true && x.nested.a.b.c[1] === false);

  // hand-written XML
  const xml = (body) => ascii('<?xml version="1.0" encoding="UTF-8"?><!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd"><plist version="1.0">' + body + '</plist>');
  const hand = parsePlist(xml('<!-- c --><dict><key>a</key><true/><key>b</key><array><integer>-5</integer><real>2.5</real><string/><string>x &amp; &lt;y&gt; &#65;&#x42;<![CDATA[<z>]]></string><data> AQID\nBA== </data><date>2020-02-03T04:05:06Z</date><dict/></array></dict>'));
  check('XML plist: entities, CDATA, comments, empty elements, base64, date',
    hand.a === true && hand.b[0] === -5 && hand.b[1] === 2.5 && hand.b[2] === '' && hand.b[3] === 'x & <y> AB<z>' &&
    eqBytes(hand.b[4], Uint8Array.of(1, 2, 3, 4)) && hand.b[5].toISOString() === '2020-02-03T04:05:06.000Z' && Object.keys(hand.b[6]).length === 0, JSON.stringify(canon(hand)));
  const proto = parsePlist(xml('<dict><key>__proto__</key><string>x</string></dict>'));
  check('a key named __proto__ is only a key (no prototype change)', Object.keys(proto)[0] === '__proto__' && ({}).x === undefined && Object.getPrototypeOf(proto) === null);
  const xmlBad = {
    'unknown element': '<foo/>', 'unknown entity': '<string>&bogus;</string>', 'unterminated string': '<string>abc', 'bad integer': '<integer>1x</integer>',
    'bad base64': '<data>!!!</data>', 'bad date': '<date>yesterday</date>', 'key without value': '<dict><key>a</key></dict>', 'value without key': '<dict><string>a</string></dict>',
    'nested 100 deep': '<array>'.repeat(100) + '</array>'.repeat(100), 'surrogate reference': '<string>&#xD800;</string>',
  };
  for (const [name, body] of Object.entries(xmlBad)) {
    const r = await outcome(() => parsePlist(xml(body)));
    check('XML plist refused: ' + name, isKind(r, PlistError), r.error ? r.error.name : 'parsed');
  }
  check('not a plist at all gives PlistError', isKind(await outcome(() => parsePlist(ascii('hello world'))), PlistError));
  check('empty input gives PlistError', isKind(await outcome(() => parsePlist(new Uint8Array(0))), PlistError));

  // hand-built binary plists: objects are raw bytes, references one byte wide
  const bin = (objs, top = 0, tweak = {}) => {
    const body = [];
    const offsets = [];
    let pos = 8;
    for (const o of objs) {
      offsets.push(pos);
      body.push(Uint8Array.from(o));
      pos += o.length;
    }
    const table = Uint8Array.from(tweak.offsets || offsets);
    const trailer = new Uint8Array(32);
    const dv = new DataView(trailer.buffer);
    trailer[6] = tweak.offSize === undefined ? 1 : tweak.offSize;
    trailer[7] = tweak.refSize === undefined ? 1 : tweak.refSize;
    dv.setBigUint64(8, BigInt(tweak.count === undefined ? objs.length : tweak.count));
    dv.setBigUint64(16, BigInt(top));
    dv.setBigUint64(24, BigInt(tweak.tableAt === undefined ? pos : tweak.tableAt));
    return concat([ascii('bplist00'), ...body, table, trailer]);
  };
  const good = parsePlist(bin([[0xd1, 1, 2], [0x51, 0x61], [0x10, 0x07]]));
  check('binary plist built by hand parses (dict of one entry)', good.a === 7);
  const binBad = {
    'a reference to itself': bin([[0xa1, 0x00]]),
    'nested 200 deep': bin(Array.from({ length: 200 }, (_, i) => (i < 199 ? [0xa1, i + 1] : [0x00]))),
    'dictionary key that is not a string': bin([[0xd1, 1, 2], [0x10, 5], [0x10, 6]]),
    'data longer than the file': bin([[0x4f, 0x11, 0xff, 0xff]]),
    'array longer than the file': bin([[0xaf, 0x12, 0xff, 0xff, 0xff, 0xff]]),
    'a reference past the last object': bin([[0xa1, 0x09]]),
    'an object offset outside the object area': bin([[0x00]], 0, { offsets: [0xff] }),
    'object count larger than the offset table': bin([[0x00]], 0, { count: 5000 }),
    'object count larger than references can address': bin([[0x00]], 0, { count: 300 }),
    'offset table outside the file': bin([[0x00]], 0, { tableAt: 100000 }),
    'top object outside the table': bin([[0x00]], 3),
    'reference size zero': bin([[0x00]], 0, { refSize: 0 }),
    'offset size nine': bin([[0x00]], 0, { offSize: 9 }),
    'a version that is not 00': (() => {
      const b = bin([[0x00]]);
      b[7] = 0x35;
      return b;
    })(),
    'unsupported object type': bin([[0xe0]]),
    'only the header': ascii('bplist00'),
  };
  for (const [name, bytes] of Object.entries(binBad)) {
    const r = await outcome(() => parsePlist(bytes));
    check('binary plist refused: ' + name, isKind(r, PlistError), r.error ? r.error.name + ': ' + r.error.message : 'parsed');
  }
  // Cut Manifest.plist at many places, and flip single bytes: only ever a value or a PlistError.
  let odd = 0;
  for (let cut = 0; cut < manifestPlistBytes.length; cut += cut < 80 ? 1 : 13) {
    const r = await outcome(() => parsePlist(manifestPlistBytes.subarray(0, cut)));
    if (!r.error || !(r.error instanceof PlistError)) odd++;
  }
  check('Manifest.plist cut at every length: always a PlistError (never another exception, never a value)', odd === 0, odd + ' cuts misbehaved');
  odd = 0;
  for (let n = 0; n < 600; n++) {
    const copy = manifestPlistBytes.slice();
    copy[rnd(copy.length)] ^= 1 << rnd(8);
    const r = await outcome(() => parsePlist(copy));
    if (r.error && !(r.error instanceof PlistError)) odd++;
  }
  check('Manifest.plist with one flipped bit (600 trials): a value or a PlistError, nothing else', odd === 0, odd + ' trials threw another kind of error');

  // NSKeyedArchiver
  const uid = (n) => new PlistUid(n);
  const archive = { $archiver: 'NSKeyedArchiver', $top: { root: uid(1) }, $objects: ['$null', { Size: 5, Name: uid(2), Key: uid(3), Gone: uid(0), $class: uid(4) }, 'file.txt', { 'NS.data': Uint8Array.of(9, 8, 7), $class: uid(4) }, { $classname: 'X' }] };
  check('archive: UIDs resolve, NSData becomes bytes, $null becomes null, $class is dropped',
    same(resolveKeyedArchive(archive), { Size: 5, Name: 'file.txt', Key: Uint8Array.of(9, 8, 7), Gone: null }));
  const cyc = { $archiver: 'NSKeyedArchiver', $top: { root: uid(1) }, $objects: ['$null', { a: uid(1) }] };
  check('archive: a circular reference is refused', isKind(await outcome(() => resolveKeyedArchive(cyc)), PlistError));
  check('archive: a UID past the end is refused', isKind(await outcome(() => resolveKeyedArchive({ ...archive, $top: { root: uid(50) } })), PlistError));
  check('archive: a plain dictionary is refused', isKind(await outcome(() => resolveKeyedArchive({ a: 1 })), PlistError));
});

// ---- 3. key bag ----
function keybagBlocks(bytes) {
  const blocks = [];
  let p = 0;
  while (p < bytes.length) {
    const len = new DataView(bytes.buffer, bytes.byteOffset + p + 4, 4).getUint32(0);
    blocks.push({ tag: String.fromCharCode(...bytes.subarray(p, p + 4)), start: p, data: bytes.subarray(p + 8, p + 8 + len) });
    p += 8 + len;
  }
  return blocks;
}
function buildKeybag(blocks) {
  return concat(blocks.map((b) => {
    const head = new Uint8Array(8);
    head.set(ascii(b.tag), 0);
    new DataView(head.buffer).setUint32(4, b.data.length);
    return concat([head, b.data]);
  }));
}
const u32 = (n) => Uint8Array.of((n >>> 24) & 255, (n >>> 16) & 255, (n >>> 8) & 255, n & 255);

await guard('keybag', async () => {
  const kb = parseKeybag(keybagBytes);
  check('key bag parses: 11 class keys, DPIC and ITER as written, class 7 is asymmetric',
    kb.classes.size === 11 && kb.attrs.dpic === enc.dpic && kb.attrs.iter === enc.iter && kb.classes.get(7).ktyp === 1 && kb.classes.get(3).ktyp === 0 && kb.type === 1,
    JSON.stringify([kb.classes.size, kb.attrs.dpic, kb.attrs.iter]));

  const events = [];
  const unlocked = await unlockKeybag(keybagBytes, PASSWORD, { onProgress: (e) => events.push(e) });
  check('right password: the 10 symmetric class keys unlock (the asymmetric one is skipped)', unlocked.classes.length === 10 && !unlocked.classes.includes(7) && unlocked.classes.includes(3), JSON.stringify(unlocked.classes));
  check('progress: keybag, stretching, stretched, unwrapping, unlocked, in that order',
    JSON.stringify([...new Set(events.map((e) => e.stage))]) === JSON.stringify(['keybag', 'stretching', 'stretched', 'unwrapping', 'unlocked']), JSON.stringify(events.map((e) => e.stage)));
  const probeWrapped = unhex(keybagReal.wrappedKey);
  const probeKey = await unlocked.unwrap(keybagReal.class, probeWrapped);
  const probePlain = await cbcDecryptBlocks(subtle, probeKey, new Uint8Array(16), unhex(keybagReal.cipher));
  check('an unwrapped key decrypts the probe block (the right key came out)', new TextDecoder().decode(probePlain) === keybagReal.plain);
  const damaged = probeWrapped.slice();
  damaged[7] ^= 1;
  check('a damaged wrapped key gives DecryptError', isKind(await outcome(() => unlocked.unwrap(keybagReal.class, damaged)), DecryptError));
  check('a key of class with no key gives DecryptError', isKind(await outcome(() => unlocked.unwrap(7, probeWrapped)), DecryptError));
  check('a wrapped key of the wrong length gives DecryptError', isKind(await outcome(() => unlocked.unwrap(3, probeWrapped.subarray(0, 32))), DecryptError));
  check('class keys are not extractable CryptoKey objects, so their bytes never reach JavaScript',
    (await outcome(() => subtle.exportKey('raw', probeKey))).error !== undefined);

  // wrong password: one specific error
  const wrong = await outcome(() => unlockKeybag(keybagBytes, PASSWORD + 'x'));
  check('wrong password gives WrongPasswordError (a BackupCryptoError)', isKind(wrong, WrongPasswordError) && wrong.error instanceof BackupCryptoError);
  check('the wrong-password message does not contain either password', !wrong.error.message.includes(PASSWORD) && !String(wrong.error.stack).includes(PASSWORD));
  check('an empty password gives WrongPasswordError', isKind(await outcome(() => unlockKeybag(keybagBytes, '')), WrongPasswordError));
  check('a password that is not a string gives WrongPasswordError', isKind(await outcome(() => unlockKeybag(keybagBytes, undefined)), WrongPasswordError));
  check('the same password in another case is wrong too', isKind(await outcome(() => unlockKeybag(keybagBytes, PASSWORD.toUpperCase())), WrongPasswordError));

  // damaged key bags: clear errors, never a crash, never a partial result
  const blocks = keybagBlocks(keybagBytes);
  const cuts = { 'cut inside a block header': 5, 'cut inside block data': 40, 'cut three bytes before the end': keybagBytes.length - 3, 'empty': 0 };
  for (const [name, n] of Object.entries(cuts)) {
    const r = await outcome(() => unlockKeybag(keybagBytes.subarray(0, n), PASSWORD));
    check('key bag ' + name + ': KeybagError', isKind(r, KeybagError), r.error ? r.error.name : 'unlocked');
  }
  const without = (tag) => buildKeybag(blocks.filter((b) => b.tag !== tag));
  check('key bag without SALT: KeybagError', isKind(await outcome(() => unlockKeybag(without('SALT'), PASSWORD)), KeybagError));
  check('key bag without ITER: KeybagError', isKind(await outcome(() => unlockKeybag(without('ITER'), PASSWORD)), KeybagError));
  check('key bag without DPSL but with DPIC: KeybagError', isKind(await outcome(() => unlockKeybag(without('DPSL'), PASSWORD)), KeybagError));
  const firstClass = blocks.map((b, i) => (b.tag === 'UUID' ? i : -1)).filter((i) => i >= 0)[1]; // the second UUID starts the first class key
  check('key bag with no class keys: KeybagError', isKind(await outcome(() => unlockKeybag(buildKeybag(blocks.slice(0, firstClass)), PASSWORD)), KeybagError));
  const setTag = (tag, value) => buildKeybag(blocks.map((b) => (b.tag === tag ? { ...b, data: value } : b)));
  const hugeIter = await outcome(() => unlockKeybag(setTag('ITER', u32(2000000000)), PASSWORD));
  check('key bag with an absurd ITER (2,000,000,000) is refused at once', isKind(hugeIter, KeybagError));
  check('key bag with an absurd DPIC is refused at once', isKind(await outcome(() => unlockKeybag(setTag('DPIC', u32(4000000000)), PASSWORD)), KeybagError));
  check('key bag with a number block of the wrong length: KeybagError', isKind(await outcome(() => unlockKeybag(setTag('ITER', Uint8Array.of(1, 2, 3)), PASSWORD)), KeybagError));
  check('a block length that runs past the end: KeybagError', isKind(await outcome(() => {
    const b = keybagBytes.slice();
    b[7] = 0xff;
    return unlockKeybag(b, PASSWORD);
  }), KeybagError));
  const wp = blocks.filter((b) => b.tag === 'WPKY');
  const flipped = (which) => {
    const b = keybagBytes.slice();
    b[blocks.find((x) => x.data === wp[which].data).start + 8 + 3] ^= 1;
    return b;
  };
  check('a damaged FIRST class key reads as a wrong password (the two cannot be told apart)', isKind(await outcome(() => unlockKeybag(flipped(0), PASSWORD)), WrongPasswordError));
  check('a damaged later class key is a KeybagError, not a wrong password', isKind(await outcome(() => unlockKeybag(flipped(4), PASSWORD)), KeybagError));
  check('a damaged SALT reads as a wrong password (derived key differs)', isKind(await outcome(() => {
    const b = keybagBytes.slice();
    b[blocks.find((x) => x.tag === 'SALT').start + 9] ^= 1;
    return unlockKeybag(b, PASSWORD);
  }), WrongPasswordError));
  check('splitClassKey: class is little-endian', splitClassKey(manifestPlist.ManifestKey).clas === enc.manifestClass && splitClassKey(manifestPlist.ManifestKey).wrapped.length === 40);
  check('splitClassKey: a blob of the wrong length is refused', isKind(await outcome(() => splitClassKey(new Uint8Array(40))), KeybagError));
});

// ---- 4. the password is not kept, logged or reported ----
await guard('password handling', async () => {
  const secret = PASSWORD;
  const needle = ascii(secret);
  const hits = (value, seen = new Set()) => {
    if (typeof value === 'string') return value.includes(secret);
    if (!value || typeof value !== 'object' || seen.has(value)) return false;
    seen.add(value);
    if (ArrayBuffer.isView(value)) {
      const b = new Uint8Array(value.buffer, value.byteOffset, value.byteLength);
      for (let i = 0; i + needle.length <= b.length; i++) if (b[i] === needle[0] && eqBytes(b.subarray(i, i + needle.length), needle)) return true;
      return false;
    }
    if (value instanceof Map) return [...value.entries()].some(([k, v]) => hits(k, seen) || hits(v, seen));
    if (value instanceof Set) return [...value].some((v) => hits(v, seen));
    return Reflect.ownKeys(value).some((k) => hits(typeof k === 'string' ? k : '', seen) || hits(value[k], seen));
  };
  const logged = [];
  const saved = {};
  for (const m of ['log', 'info', 'warn', 'error', 'debug']) {
    saved[m] = console[m];
    console[m] = (...a) => logged.push(a.map(String).join(' '));
  }
  const events = [];
  let backup;
  let wrongErr;
  try {
    backup = await openBackup(rawGetter(encFiles), secret, { onProgress: (e) => events.push(e) });
    wrongErr = (await outcome(() => openBackup(rawGetter(encFiles), secret + '!'))).error;
  } finally {
    for (const m of Object.keys(saved)) console[m] = saved[m];
  }
  check('nothing is logged while a backup is opened (right or wrong password)', logged.length === 0, JSON.stringify(logged));
  check('the password is not in the open backup object or its progress events', !hits(backup) && !hits(events));
  check('the password is not in the wrong-password error (message, stack, properties)', !hits(wrongErr) && !String(wrongErr.stack).includes(secret));
  const unlocked = await unlockKeybag(keybagBytes, secret);
  check('the password is not in the unlocked key object', !hits(unlocked));
});

// ---- 5. decrypting sources on their own ----
const zeroIv = new Uint8Array(16);
const synthKey = await subtle.importKey('raw', unhex('00112233445566778899aabbccddeeff000102030405060708090a0b0c0d0e0f'), 'AES-CBC', false, ['encrypt', 'decrypt']);
const otherKey = await subtle.importKey('raw', unhex('ffeeddccbbaa99887766554433221100f0e0d0c0b0a090807060504030201000'), 'AES-CBC', false, ['encrypt', 'decrypt']);
const synthPlain = (n) => Uint8Array.from({ length: n }, (_, i) => (i * 7 + (i >> 8) * 13 + n) & 255);
const synthCipher = async (plain, key = synthKey) => new Uint8Array(await subtle.encrypt({ name: 'AES-CBC', iv: zeroIv }, key, plain));

await guard('decrypting sources', async () => {
  let bad = [];
  for (const n of [0, 1, 15, 16, 17, 31, 32, 33, 100, 4095, 4096, 65535, 65536, 65537, 131071, 131072, 131073, 200000]) {
    const plain = synthPlain(n);
    const cipher = await synthCipher(plain);
    for (const declared of [n, undefined]) {
      const src = await openDecryptingSource(subtle, memorySource(cipher), () => Promise.resolve(synthKey), declared);
      if (src.size !== n) bad.push(n + '/' + declared + ': size ' + src.size);
      if (!eqBytes(await src.read(0, n), plain)) bad.push(n + '/' + declared + ': whole read differs');
      const parts = [];
      for await (const c of src.stream(1000)) parts.push(c);
      if (!eqBytes(concat(parts), plain)) bad.push(n + '/' + declared + ': stream differs');
      for (let t = 0; t < 12 && n > 0; t++) {
        const off = rnd(n + 20);
        const len = rnd(70000) + (t % 3 === 0 ? 0 : 1);
        if (!eqBytes(await src.read(off, len), plain.subarray(Math.min(off, n), Math.min(n, off + len)))) bad.push(n + '/' + declared + ': read(' + off + ',' + len + ') differs');
      }
    }
  }
  check('sizes 0 to 200,000, with the size from the index and without it: size, whole read, stream and 12 random reads each', bad.length === 0, bad.slice(0, 3).join('; '));
  check('an empty stored file (0 bytes) is an empty source', (await openDecryptingSource(subtle, memorySource(new Uint8Array(0)), () => Promise.resolve(synthKey), 0)).size === 0);

  const plain = synthPlain(100);
  const cipher = await synthCipher(plain);
  const stale = await openDecryptingSource(subtle, memorySource(cipher), () => Promise.resolve(synthKey), 1000);
  check('a size in the index that is far off is replaced by the length the padding gives', stale.size === 100 && eqBytes(await stale.read(0, 1000), plain));
  const off13 = await openDecryptingSource(subtle, memorySource(cipher), () => Promise.resolve(synthKey), 99);
  check('a size that fits the block count but disagrees with the padding: DecryptError when the end is read', isKind(await outcome(() => off13.read(0, 99)), DecryptError));
  check('a stored file that is not whole blocks: DecryptError at once', isKind(await outcome(() => openDecryptingSource(subtle, memorySource(cipher.subarray(0, 100)), () => Promise.resolve(synthKey), 100)), DecryptError));
  check('a stored file with its last block missing: DecryptError', isKind(await outcome(() => openDecryptingSource(subtle, memorySource(cipher.subarray(0, 96)), () => Promise.resolve(synthKey), undefined)), DecryptError));
  check('the wrong key: DecryptError (padding does not check out)', isKind(await outcome(() => openDecryptingSource(subtle, memorySource(cipher), () => Promise.resolve(otherKey), undefined)), DecryptError));
  const wrongKeyFast = await openDecryptingSource(subtle, memorySource(cipher), () => Promise.resolve(otherKey), 100);
  check('the wrong key with a size from the index: DecryptError at the first read', isKind(await outcome(() => wrongKeyFast.read(0, 10)), DecryptError));
  const brokenKey = await openDecryptingSource(subtle, memorySource(cipher), () => Promise.reject(new DecryptError('key')), 100);
  check('a key that fails to unwrap: DecryptError at the first read, not at open', brokenKey.size === 100 && isKind(await outcome(() => brokenKey.read(0, 1)), DecryptError));
  const lastBad = cipher.slice();
  lastBad[lastBad.length - 16] ^= 0x55;
  const lb = await openDecryptingSource(subtle, memorySource(lastBad), () => Promise.resolve(synthKey), 100);
  check('damage in the last block (the padding): DecryptError when the end is read', isKind(await outcome(() => lb.read(96, 4)), DecryptError));
  check('negative or fractional offsets are refused', isKind(await outcome(() => stale.read(-1, 5)), DecryptError) && isKind(await outcome(() => stale.read(1.5, 5)), DecryptError));

  // Sizes that end exactly on a chunk (64 KiB) or stream-piece boundary never touch the padding block
  // through a normal read; the end must still be checked.
  for (const n of [65536, 131072]) {
    const plainN = synthPlain(n);
    const cipherN = await synthCipher(plainN);
    const okSrc = await openDecryptingSource(subtle, memorySource(cipherN), () => Promise.resolve(synthKey), n);
    check('size ' + n + ' (ends on a chunk boundary): reads fine with the right key and the size from the index',
      okSrc.size === n && eqBytes(await okSrc.read(0, n), plainN));
    const wrongN = await openDecryptingSource(subtle, memorySource(cipherN), () => Promise.resolve(otherKey), n);
    check('size ' + n + ': the wrong key is DecryptError on a read that stops exactly at the end', isKind(await outcome(() => wrongN.read(0, n)), DecryptError));
    const badEnd = cipherN.slice();
    badEnd[badEnd.length - 3] ^= 0x44;
    const badSrc = await openDecryptingSource(subtle, memorySource(badEnd), () => Promise.resolve(synthKey), n);
    check('size ' + n + ': a damaged last block is DecryptError for read()', isKind(await outcome(() => badSrc.read(0, n)), DecryptError));
    const badStream = await openDecryptingSource(subtle, memorySource(badEnd), () => Promise.resolve(synthKey), n);
    check('size ' + n + ': a damaged last block is DecryptError for stream() with pieces that end exactly at the data',
      isKind(await outcome(async () => { for await (const c of badStream.stream(65536)) if (c.length === 0) break; }), DecryptError));
    const wrongStream = await openDecryptingSource(subtle, memorySource(cipherN), () => Promise.resolve(otherKey), n);
    check('size ' + n + ': the wrong key is DecryptError for stream()', isKind(await outcome(async () => { for await (const c of wrongStream.stream(32768)) if (c.length === 0) break; }), DecryptError));
  }

  // CBC has no checksum: damage in the middle is NOT detected, and only two blocks change.
  const bigPlain = synthPlain(40000);
  const bigCipher = await synthCipher(bigPlain);
  const mid = bigCipher.slice();
  mid[16 * 1000 + 3] ^= 0x80;
  const ms = await openDecryptingSource(subtle, memorySource(mid), () => Promise.resolve(synthKey), 40000);
  const got = await ms.read(0, 40000);
  const diffs = [];
  for (let i = 0; i < got.length; i++) if (got[i] !== bigPlain[i]) diffs.push(Math.floor(i / 16));
  check('damage in the middle of a file is not detected (no checksum in CBC): exactly blocks 1000 and 1001 change',
    new Set(diffs).size === 2 && diffs[0] === 1000 && diffs[diffs.length - 1] === 1001, JSON.stringify([...new Set(diffs)]));
  check('iterateBytes streams an encrypted source and a plain one', eqBytes(concat(await (async () => {
    const o = [];
    for await (const c of iterateBytes(ms, 4096)) o.push(c);
    return o;
  })()), got) && eqBytes(concat(await (async () => {
    const o = [];
    for await (const c of iterateBytes(memorySource(bigPlain), 5000)) o.push(c);
    return o;
  })()), bigPlain));
});

// ---- 6. the whole encrypted fixture ----
await guard('full run', async () => {
  const events = [];
  const backup = await openBackup(rawGetter(encFiles), PASSWORD, { onProgress: (e) => events.push(e) });
  check('openBackup: encrypted is true, progress ends with manifest and ready',
    backup.encrypted === true && events.map((e) => e.stage).slice(-2).join() === 'manifest,ready' && events[events.length - 1].files > 200, JSON.stringify(events.slice(-2)));
  const result = await listChatMedia(backup.getSource);
  check('listChatMedia on the encrypted backup: items equal expected.json exactly (paths, chats, dates, kinds, sizes)', same(result.items, expected.items),
    result.items.length + ' items, expected ' + expected.items.length);
  check('listChatMedia: the rows that cannot be read are reported as in the plain fixture', same(result.missing, expected.missing));
  check('listChatMedia: no warnings; counts of rows without a path and unreferenced files as expected',
    result.warnings.length === 0 && result.stats.noLocalPath === expected.noLocalPath && result.stats.mediaRows === expected.tables.ZWAMEDIAITEM, JSON.stringify(result.warnings));
  check('proposed output names equal expected.json', same(proposeOutputNames(result.items).map((name, i) => ({ backupPath: result.items[i].backupPath, name })), expected.names));
  check('the encrypted listing equals the listing of the plain fixture', same(result.items, (await listChatMedia(rawGetter(plainFiles))).items));

  // every media file decrypts to the original bytes
  let wrong = [];
  let bytes = 0;
  for (const item of result.items) {
    const src = await backup.getSource(item.backupPath);
    const got = await src.read(0, src.size);
    const want = plainFiles.get(item.backupPath);
    bytes += got.length;
    if (!eqBytes(got, want)) wrong.push(item.backupPath);
  }
  check('all ' + result.items.length + ' media files decrypt to exactly the original bytes (' + bytes + ' bytes)', wrong.length === 0, wrong.slice(0, 3).join(','));
  const stream = [];
  for (const item of result.items.slice(0, 40)) {
    const parts = [];
    for await (const c of iterateBytes(await backup.getSource(item.backupPath), 100)) parts.push(c);
    if (!eqBytes(concat(parts), plainFiles.get(item.backupPath))) stream.push(item.backupPath);
  }
  check('the chunked stream of 40 media files equals the originals', stream.length === 0);

  // files whose index size is stale
  const stale = expected.encryption.staleSizes;
  const orphan = result.items.find((i) => i.relativePath === stale[1]);
  check('a media file whose index size is wrong (7) is listed with its true size', orphan && orphan.size === plainFiles.get(orphan.backupPath).length, JSON.stringify(orphan && orphan.size));
  const chatEntry = await idPath(WA_DOMAIN, 'ChatStorage.sqlite');
  const chatSrc = await backup.getSource(chatEntry);
  check('ChatStorage.sqlite, whose index size is too large by 4096, has its true size', chatSrc.size === plainFiles.get(chatEntry).length, chatSrc.size + ' vs ' + plainFiles.get(chatEntry).length);

  // the large file: random access
  const large = await backup.getSource(enc.large.backupPath);
  check('the large file reports its size (' + enc.large.size + ' bytes, not a multiple of 16)', large.size === enc.large.size && large.size % 16 !== 0);
  const L = largePlain.length;
  const spots = [[0, 1], [0, 16], [1, 15], [15, 2], [16, 16], [17, 100], [65535, 2], [65536, 1], [65537, 70000], [131071, 131074], [1048575, 3], [1048576, 65536], [L - 1, 1], [L - 16, 16], [L - 17, 40], [L - 100, 100], [L - 5, 100], [L, 10], [L + 50, 10]];
  const badSpots = [];
  for (const [off, len] of spots) {
    if (!eqBytes(await large.read(off, len), largePlain.subarray(Math.min(off, L), Math.min(L, off + len)))) badSpots.push(off + '+' + len);
  }
  check('reads at block and chunk boundaries and around the end equal the plaintext (19 reads, some past the end)', badSpots.length === 0, badSpots.join(' '));
  let badRand = 0;
  for (let i = 0; i < 300; i++) {
    const off = rnd(L);
    const len = 1 + rnd(i % 10 === 0 ? 300000 : 9000);
    if (!eqBytes(await large.read(off, len), largePlain.subarray(off, Math.min(L, off + len)))) badRand++;
  }
  check('300 random reads in the middle of the large encrypted file equal the plaintext', badRand === 0, badRand + ' differ');
  const inMiddle = await large.read(1000003, 5000);
  check('a read in the middle needs no earlier data: it equals the plaintext slice', eqBytes(inMiddle, largePlain.subarray(1000003, 1005003)));
  const parts = [];
  let maxPiece = 0;
  for await (const c of iterateBytes(large, 262144)) {
    parts.push(c);
    maxPiece = Math.max(maxPiece, c.length);
  }
  check('the stream of the large file in 256 KiB pieces equals the plaintext and never holds more than a piece', eqBytes(concat(parts), largePlain) && maxPiece <= 262144, 'largest piece ' + maxPiece);

  // domains and unknown paths
  check('a well-formed path that is not in the index gives null', (await backup.getSource('2a/' + '0'.repeat(40))) === null);
  const decoyPath = await idPath('AppDomain-com.example.decoy', 'Message/Media/decoy.jpg');
  const everything = await openBackup(rawGetter(encFiles), PASSWORD, { domains: null });
  const decoySrc = await everything.getSource(decoyPath);
  check('a file in a domain that was not opened gives null by default', encFiles.has(decoyPath) && (await backup.getSource(decoyPath)) === null);
  check('options.domains: null opens every domain: the same decoy-domain file decrypts to the original', !!decoySrc && eqBytes(await decoySrc.read(0, decoySrc.size), plainFiles.get(decoyPath)));
  const plistViaSource = await backup.getSource('Manifest.plist');
  check('files that are not encrypted (Manifest.plist) pass through unchanged', eqBytes(await plistViaSource.read(0, plistViaSource.size), manifestPlistBytes));
  check('a path that does not exist gives null', (await backup.getSource('zz/nothing')) === null);

  // wrong password through the whole stack
  const wrong2 = await outcome(() => openBackup(rawGetter(encFiles), PASSWORD + 'x'));
  check('openBackup with a wrong password: WrongPasswordError', isKind(wrong2, WrongPasswordError));
  check('openBackup with no password on an encrypted backup: WrongPasswordError', isKind(await outcome(() => openBackup(rawGetter(encFiles))), WrongPasswordError));
});

// ---- 7. damaged and unusual backups ----
await guard('damaged backups', async () => {
  const withFile = (path, bytes) => {
    const m = new Map(encFiles);
    m.set(path, bytes);
    return m;
  };
  const without = (path) => {
    const m = new Map(encFiles);
    m.delete(path);
    return m;
  };
  const items = expected.items.filter((i) => i.kind === 'photo');
  const target = items[3].backupPath;
  const cipher = encFiles.get(target);
  const backupWith = async (map) => openBackup(rawGetter(map), PASSWORD);

  let b = await backupWith(withFile(target, cipher.subarray(0, cipher.length - 5)));
  check('a media file cut to a length that is not whole blocks: DecryptError', isKind(await outcome(() => b.getSource(target)), DecryptError));
  b = await backupWith(withFile(target, cipher.subarray(0, cipher.length - 16)));
  let r = await outcome(async () => {
    const s = await b.getSource(target);
    return s.read(0, s.size);
  });
  check('a media file with its last block cut off: DecryptError (not silently shorter)', isKind(r, DecryptError), r.error ? r.error.message : 'read');
  const flipped = cipher.slice();
  flipped[flipped.length - 1] ^= 0xff;
  flipped[flipped.length - 9] ^= 0x31;
  b = await backupWith(withFile(target, flipped));
  r = await outcome(async () => {
    const s = await b.getSource(target);
    return s.read(0, s.size);
  });
  check('a media file with damage in its last block: DecryptError', isKind(r, DecryptError), r.error ? r.error.message : 'read');

  const man = encFiles.get('Manifest.db').slice();
  man[3] ^= 0x10;
  r = await outcome(() => backupWith(withFile('Manifest.db', man)));
  check('Manifest.db damaged in its first block: DecryptError ("did not decrypt into a database")', isKind(r, DecryptError), r.error ? r.error.name : 'opened');
  r = await outcome(() => backupWith(withFile('Manifest.db', encFiles.get('Manifest.db').subarray(0, 4000))));
  check('Manifest.db cut short: an error, not a crash (DecryptError or SqliteError)', !!r.error && (r.error instanceof DecryptError || r.error instanceof SqliteError), r.error ? r.error.name : 'opened');
  r = await outcome(() => backupWith(without('Manifest.db')));
  check('Manifest.db missing: BackupFormatError', isKind(r, BackupFormatError));

  const chat = await idPath(WA_DOMAIN, 'ChatStorage.sqlite');
  const chatDamaged = encFiles.get(chat).slice();
  chatDamaged[2] ^= 0x01;
  b = await backupWith(withFile(chat, chatDamaged));
  r = await outcome(() => listChatMedia(b.getSource));
  check('ChatStorage.sqlite with damage in its first block: the reader reports a SqliteError', isKind(r, SqliteError) || (!!r.error && /SQLite|database/i.test(r.error.message)), r.error ? r.error.name + ': ' + r.error.message : 'listed');

  const xmlPlist = (body) => ascii('<?xml version="1.0"?><plist version="1.0"><dict>' + body + '</dict></plist>');
  const onlyPlist = (bytes) => rawGetter(new Map([['Manifest.plist', bytes], ['Manifest.db', encFiles.get('Manifest.db')]]));
  check('encrypted but no key bag: BackupFormatError', isKind(await outcome(() => openBackup(onlyPlist(xmlPlist('<key>IsEncrypted</key><true/>')), PASSWORD)), BackupFormatError));
  check('Manifest.plist that is garbage: BackupFormatError', isKind(await outcome(() => openBackup(onlyPlist(ascii('not a plist')), PASSWORD)), BackupFormatError));
  check('no Manifest.plist and a Manifest.db that is not a database: BackupFormatError',
    isKind(await outcome(() => openBackup(rawGetter(new Map([['Manifest.db', encFiles.get('Manifest.db')]])), PASSWORD)), BackupFormatError));
  check('an empty folder: BackupFormatError', isKind(await outcome(() => openBackup(rawGetter(new Map()), PASSWORD)), BackupFormatError));

  // unencrypted backups pass straight through
  const plainRaw = rawGetter(plainFiles);
  const plainOpen = await openBackup(plainRaw, undefined);
  check('plain backup without Manifest.plist: encrypted is false and getSource is the raw getter', plainOpen.encrypted === false && plainOpen.getSource === plainRaw);
  check('plain backup: listChatMedia through openBackup equals expected.json', same((await listChatMedia(plainOpen.getSource)).items, plainExpected.items));
  const notEncrypted = new Map(plainFiles);
  notEncrypted.set('Manifest.plist', xmlPlist('<key>IsEncrypted</key><false/>'));
  const flagged = await openBackup(rawGetter(notEncrypted), undefined);
  check('plain backup with a Manifest.plist saying IsEncrypted false: passes through, password ignored', flagged.encrypted === false && (await openBackup(rawGetter(notEncrypted), 'ignored')).encrypted === false);
});

// ---- 7b. the password is wiped right after use (ZS-PWD, docs/password.md) ----
await guard('password lifetime', async () => {
  const enc8 = () => new TextEncoder().encode(PASSWORD);
  const isZero = (b) => b.every((v) => v === 0);
  // right password as bytes: it unlocks, and the caller's array is all zeros when the call ends
  const okBytes = enc8();
  const unlocked = await unlockKeybag(keybagBytes, okBytes);
  check('bytes: the right password unlocks the key bag', unlocked.classes.length === 10);
  check('bytes: the caller array is all zeros after unlockKeybag', isZero(okBytes));
  // wrong password as bytes: the error path wipes too
  const wrongBytes = new TextEncoder().encode(PASSWORD + 'x');
  check('bytes: a wrong password is WrongPasswordError', isKind(await outcome(() => unlockKeybag(keybagBytes, wrongBytes)), WrongPasswordError));
  check('bytes: the array is all zeros after a wrong password', isZero(wrongBytes));
  // a damaged key bag stops before the key step: the bytes are wiped anyway
  const earlyBytes = enc8();
  const early = await outcome(() => unlockKeybag(new Uint8Array(8), earlyBytes));
  check('bytes: a damaged key bag is an error', early.error !== undefined);
  check('bytes: the array is all zeros after a damaged key bag', isZero(earlyBytes));
  // an empty array is a wrong password, not a hang
  check('bytes: an empty array is WrongPasswordError', isKind(await outcome(() => unlockKeybag(keybagBytes, new Uint8Array(0))), WrongPasswordError));
  // openBackup wipes on every way out: opened, wrong password, damaged backup
  const openOk = enc8();
  const opened = await openBackup(rawGetter(encFiles), openOk);
  check('openBackup: opens with the password as bytes', opened.encrypted === true && opened.stats.files > 0);
  check('openBackup: the array is all zeros after opening', isZero(openOk));
  const openBad = new TextEncoder().encode(PASSWORD + 'x');
  check('openBackup: a wrong password is WrongPasswordError', isKind(await outcome(() => openBackup(rawGetter(encFiles), openBad)), WrongPasswordError));
  check('openBackup: the array is all zeros after a wrong password', isZero(openBad));
  const openNone = enc8();
  const none = await outcome(() => openBackup(async () => null, openNone));
  check('openBackup: a folder that is no backup is an error', none.error !== undefined);
  check('openBackup: the array is all zeros after that error', isZero(openNone));
  // no error text, name or stack carries the password
  check('no error text carries the password', ![none, early].some((o) => String(o.error && o.error.stack).includes(PASSWORD)));
});

// ---- 8. the key step at the real round counts ----
await guard('real round counts', async () => {
  const events = [];
  const t0 = performance.now();
  const unlocked = await unlockKeybag(unhex(keybagReal.keybag), PASSWORD, { onProgress: (e) => events.push(e) });
  const total = Math.round(performance.now() - t0);
  const kb = parseKeybag(unhex(keybagReal.keybag));
  check('real key bag: DPIC 10,000,000 and ITER 10,000 are read as written', kb.attrs.dpic === 10000000 && kb.attrs.iter === 10000);
  const probeKey = await unlocked.unwrap(keybagReal.class, unhex(keybagReal.wrappedKey));
  const plain = await cbcDecryptBlocks(subtle, probeKey, zeroIv, unhex(keybagReal.cipher));
  check('real key bag: the password unlocks it and the right key comes out', new TextDecoder().decode(plain) === keybagReal.plain);
  const st = events.find((e) => e.stage === 'stretching');
  const done = events.find((e) => e.stage === 'stretched');
  check('real key bag: the stretching event announces 10,010,000 rounds with an estimate', st && st.rounds === 10010000 && typeof st.estimatedMs === 'number' && st.estimatedMs > 0, JSON.stringify(st));
  out('info - key step at real round counts: ' + done.ms + ' ms measured (estimate given beforehand: ' + st.estimatedMs + ' ms; whole unlock ' + total + ' ms)');
  const wrong = await outcome(() => unlockKeybag(unhex(keybagReal.keybag), PASSWORD + 'x'));
  check('real key bag: a wrong password is WrongPasswordError', isKind(wrong, WrongPasswordError));
});

out(failures === 0 ? total + ' of ' + total + ' checks passed' : (total - failures) + ' of ' + total + ' checks passed');
globalThis.__testResult = { total, failures, lines };
if (inNode) process.exitCode = failures === 0 ? 0 : 3;
