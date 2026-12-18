// Tests for the two writers in site/js/lib/save.js (slice S4). Runs under Node (CI): `node scripts/test_save.js`.
// Uses only invented bytes. The ZIP parts are also opened by Python's zipfile (python3 must be on the path).
// Prints one line per check; exit code 3 when a check fails.
process.env.TZ = 'UTC'; // the ZIP date fields use local time; the golden hash below was made in UTC
import { CHUNK, NAMES_MARKER, ensureNamesMarker, createFolderWriter, createZipWriter, crc32, SaveAborted, ZIP_PART_BYTES } from '../site/js/lib/save.js';
import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, writeFileSync, rmSync } from 'node:fs';
import { open } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

let total = 0;
let failures = 0;
function check(name, ok, detail) {
  total++;
  if (!ok) failures++;
  console.log((ok ? 'ok   - ' : 'FAIL - ') + name + (ok || detail === undefined ? '' : ': ' + detail));
}
const sha = (b) => createHash('sha256').update(b).digest('hex');
const enc = new TextEncoder();
const bytesOf = (n, seed) => Uint8Array.from({ length: n }, (_, i) => (i * 31 + seed * 7 + (i >> 8)) & 255);
const memSource = (bytes) => ({ size: bytes.length, read: async (o, l) => bytes.subarray(o, Math.min(bytes.length, o + l)) });
const streamSource = (bytes, piece) => ({
  size: bytes.length,
  read: async (o, l) => bytes.subarray(o, o + l),
  async *stream() { for (let o = 0; o < bytes.length; o += piece) yield bytes.subarray(o, Math.min(bytes.length, o + piece)); },
});
const named = (name, msg) => Object.assign(new Error(msg || name), { name });

// ---- a directory handle with the shape of the browser one ----
class FakeFile {
  constructor(name) { this.kind = 'file'; this.name = name; this.data = new Uint8Array(0); }
  async getFile() { const d = this.data; return { size: d.length, arrayBuffer: async () => d.slice().buffer }; }
  async createWritable() {
    const self = this;
    const parts = [];
    return {
      async write(c) { parts.push(Uint8Array.from(c)); },
      async close() { const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0)); let o = 0; for (const p of parts) { out.set(p, o); o += p.length; } self.data = out; },
      async abort() { parts.length = 0; },
    };
  }
}
class FakeDir {
  constructor(name) { this.kind = 'directory'; this.name = name; this.kids = new Map(); }
  async getDirectoryHandle(n, o = {}) {
    let k = this.kids.get(n);
    if (!k) { if (!o.create) throw named('NotFoundError'); k = new FakeDir(n); this.kids.set(n, k); }
    if (k.kind !== 'directory') throw named('TypeMismatchError');
    return k;
  }
  async getFileHandle(n, o = {}) {
    let k = this.kids.get(n);
    if (!k) { if (!o.create) throw named('NotFoundError'); k = new FakeFile(n); this.kids.set(n, k); }
    if (k.kind !== 'file') throw named('TypeMismatchError');
    return k;
  }
  async removeEntry(n) { this.kids.delete(n); }
}
function walk(dir, prefix = '', out = {}) {
  for (const [n, k] of dir.kids) k.kind === 'file' ? (out[prefix + n] = sha(k.data) + ':' + k.data.length) : walk(k, prefix + n + '/', out);
  return out;
}

// ---- names marker (slice ZS-NAMES-D) ----
{
  const root = new FakeDir('chosen');
  const r1 = await ensureNamesMarker(root);
  const f = root.kids.get(NAMES_MARKER);
  check('names marker: written into an empty folder as scheme 1', r1.scheme === 1 && r1.wrote === true && f && new TextDecoder().decode(f.data) === 'zimsaved names scheme=1\n');
  const r2 = await ensureNamesMarker(root);
  check('names marker: a second call reads it and writes nothing', r2.scheme === 1 && r2.wrote === false);
  const before = walk(root);
  await createFolderWriter(root).add('Alice/2026-11/2026-11-30 14.05.12.jpg', memSource(bytesOf(50, 3)));
  check('names marker: the writer leaves it as it is and adds only the file', Object.keys(walk(root)).sort().join('|') === NAMES_MARKER + '|Alice/2026-11/2026-11-30 14.05.12.jpg' && walk(root)[NAMES_MARKER] === before[NAMES_MARKER]);
  const newer = new FakeDir('newer');
  const nf = await newer.getFileHandle(NAMES_MARKER, { create: true });
  nf.data = enc.encode('zimsaved names scheme=2\n');
  let err = null;
  try { await ensureNamesMarker(newer); } catch (e) { err = e; }
  check('names marker: a scheme this release does not know is refused (NamesSchemeError), file untouched', err && err.name === 'NamesSchemeError' && new TextDecoder().decode(nf.data) === 'zimsaved names scheme=2\n');
  const junk = new FakeDir('junk');
  (await junk.getFileHandle(NAMES_MARKER, { create: true })).data = enc.encode('hello');
  err = null;
  try { await ensureNamesMarker(junk); } catch (e) { err = e; }
  check('names marker: unreadable text is refused', err && err.name === 'NamesSchemeError');
  const dirAsMarker = new FakeDir('dm');
  dirAsMarker.kids.set(NAMES_MARKER, new FakeDir(NAMES_MARKER));
  err = null;
  try { await ensureNamesMarker(dirAsMarker); } catch (e) { err = e; }
  check('names marker: a folder in its place is refused', err && err.name === 'NamesSchemeError');
}

// ---- CRC-32 ----
check('CRC-32 of "123456789" is the published check value 0xCBF43926', crc32(enc.encode('123456789')) === 0xcbf43926);
check('CRC-32 of nothing is 0', crc32(new Uint8Array(0)) === 0);
{
  const b = bytesOf(10000, 1);
  check('CRC-32 over pieces equals CRC-32 over the whole', crc32(b.subarray(3000), crc32(b.subarray(0, 3000))) === crc32(b));
}

// ---- folder writer ----
{
  const root = new FakeDir('chosen');
  const w = createFolderWriter(root);
  const a = bytesOf(5000, 1), b = bytesOf(70, 2), c = bytesOf(2500000, 3);
  const r1 = await w.add('Alice/2026-11/2026-11-30 14.05.12.jpg', memSource(a));
  const r2 = await w.add('Alice/2026-11/2026-11-30 14.05.13.mp4', streamSource(c, 1000000));
  const r3 = await w.add('Zoë 北京/2026-11/x.pdf', memSource(b));
  check('folder: files are saved into nested folders', r1.status === 'saved' && r2.status === 'saved' && r3.status === 'saved');
  const want = { 'Alice/2026-11/2026-11-30 14.05.12.jpg': sha(a) + ':5000', 'Alice/2026-11/2026-11-30 14.05.13.mp4': sha(c) + ':' + c.length, 'Zoë 北京/2026-11/x.pdf': sha(b) + ':70' };
  check('folder: the bytes equal the originals', JSON.stringify(walk(root)) === JSON.stringify(want));
  const again = await createFolderWriter(root).add('Alice/2026-11/2026-11-30 14.05.12.jpg', memSource(a));
  check('folder: a second run skips a file that exists with the same size', again.status === 'skipped');
  // a different file with the same name is never overwritten
  const other = bytesOf(4999, 9);
  const r4 = await w.add('Alice/2026-11/2026-11-30 14.05.12.jpg', memSource(other));
  const t = walk(root);
  check('folder: a different file with the same name is kept, the new one becomes " (2)"',
    r4.status === 'saved' && t['Alice/2026-11/2026-11-30 14.05.12.jpg'] === sha(a) + ':5000' && t['Alice/2026-11/2026-11-30 14.05.12 (2).jpg'] === sha(other) + ':4999');
  const r5 = await w.add('Alice/2026-11/2026-11-30 14.05.12.jpg', memSource(other));
  check('folder: the same different file on a third run is skipped, not copied again', r5.status === 'skipped' && Object.keys(walk(root)).length === 4);
  // an empty leftover is reused
  const d = new FakeDir('d');
  (await d.getFileHandle('left.bin', { create: true })).data = new Uint8Array(0);
  const r6 = await createFolderWriter(d).add('left.bin', memSource(b));
  check('folder: an empty leftover file is reused (nothing lost)', r6.status === 'saved' && JSON.stringify(walk(d)) === JSON.stringify({ 'left.bin': sha(b) + ':70' }));
  // cancel, read error and wrong size leave no file
  const e = new FakeDir('e');
  const ew = createFolderWriter(e);
  const ctl = new AbortController();
  const slow = { size: 3000000, read: async () => new Uint8Array(0), async *stream() { yield new Uint8Array(1000000); ctl.abort(); yield new Uint8Array(1000000); } };
  let err = null;
  try { await ew.add('a/x.bin', slow, { signal: ctl.signal }); } catch (x) { err = x; }
  check('folder: a cancelled file throws SaveAborted and leaves no file behind', err instanceof SaveAborted && Object.keys(walk(e)).length === 0);
  err = null;
  try { await ew.add('a/y.bin', { size: 10, read: async () => { throw named('DecryptError'); } }); } catch (x) { err = x; }
  check('folder: a source that cannot be read throws and leaves no file behind', err && err.name === 'DecryptError' && Object.keys(walk(e)).length === 0);
  err = null;
  try { await ew.add('a/z.bin', { size: 100, read: async () => new Uint8Array(50) }); } catch (x) { err = x; }
  check('folder: a file that comes out the wrong size is refused and removed', !!err && Object.keys(walk(e)).length === 0);
  const fin = await w.finish();
  check('folder: finish names the folder', fin.kind === 'folder' && fin.folderName === 'chosen');
}

// ---- ZIP writer ----
{
  const PART = 5000;
  const parts = [];
  const w = createZipWriter({ partBytes: PART, download: async (blob, name) => { parts.push({ name, bytes: new Uint8Array(await blob.arrayBuffer()) }); } });
  const expected = {};
  const files = [];
  for (let i = 0; i < 40; i++) files.push(['Chat ' + (i % 3) + '/2026-11/file ' + i + '.bin', bytesOf(i === 7 ? 0 : 200 + i * 37, i)]);
  files.push(['Zoë 北京/é.txt', bytesOf(333, 77)]);
  files.push(['Big/huge.bin', bytesOf(PART * 3, 5)]);   // larger than a part
  files.push(['After/small.bin', bytesOf(100, 6)]);
  let k = 0;
  for (const [name, bytes] of files) {
    const src = k++ % 2 ? streamSource(bytes, 777) : memSource(bytes);
    await w.add(name, src, { date: Date.UTC(2026, 10, 30, 14, 5, 12) });
    expected[name] = sha(bytes) + ':' + bytes.length;
  }
  // a failing file in the middle is rolled back and does not disturb the next one
  let err = null;
  try { await w.add('Broken/x.bin', { size: 5000, read: async () => { throw named('DecryptError'); } }); } catch (x) { err = x; }
  check('zip: a source that cannot be read throws', !!err && err.name === 'DecryptError');
  err = null;
  try { await w.add('Short/x.bin', { size: 400, read: async () => new Uint8Array(100) }); } catch (x) { err = x; }
  check('zip: a source that is shorter than it says is refused', !!err);
  await w.add('Last/ok.bin', memSource(bytesOf(50, 8)));
  expected['Last/ok.bin'] = sha(bytesOf(50, 8)) + ':50';
  const cancel = new AbortController();
  cancel.abort();
  err = null;
  try { await w.add('Cancelled/x.bin', memSource(bytesOf(10, 1)), { signal: cancel.signal }); } catch (x) { err = x; }
  check('zip: a cancelled add throws SaveAborted', err instanceof SaveAborted);
  const fin = await w.finish();
  check('zip: finish reports the number of parts (' + fin.parts + ')', fin.parts === parts.length && parts.length >= 4);
  let given = 0;
  const s = createZipWriter({ partBytes: PART, download: async () => { given++; } });
  for (const n of ['a', 'b', 'c']) await s.add('Stop/' + n + '.bin', memSource(bytesOf(2000, 3)));
  const left = s.abort();
  check('zip: a stopped run tells what was delivered and what was dropped', given === 1 && left.parts === 1 && left.files === 1 && left.bytes === 2000);

  const dir = mkdtempSync(join(tmpdir(), 's4-zip-'));
  try {
    parts.forEach((p) => writeFileSync(join(dir, p.name), p.bytes));
    check('zip: part names are numbered', parts.every((p, i) => p.name === 'Zimsaved media part ' + (i + 1) + '.zip'));
    const py = 'import sys,zipfile,hashlib,json,glob\nout={}\nbad=[]\nfor f in sorted(glob.glob(sys.argv[1]+"/*.zip")):\n z=zipfile.ZipFile(f)\n if z.testzip() is not None: bad.append(f)\n for i in z.infolist():\n  d=z.read(i.filename)\n  out[i.filename]=hashlib.sha256(d).hexdigest()+":"+str(len(d))\nprint(json.dumps({"bad":bad,"files":out}))';
    let res = null;
    try { res = JSON.parse(execFileSync('python3', ['-I', '-c', py, dir], { encoding: 'utf8' })); } catch (e) { console.log('info - python3 zipfile check could not run: ' + e.message); }
    check('zip: Python zipfile opens every part and finds no bad CRC', !!res && res.bad.length === 0);
    check('zip: the parts together hold exactly the expected names and bytes', !!res && JSON.stringify(Object.entries(res.files).sort()) === JSON.stringify(Object.entries(expected).sort()));
    const sizes = parts.map((p) => p.bytes.length);
    const multi = [];
    for (const f of walkParts(parts)) multi.push(f);
    check('zip: every part with more than one file is at most ' + PART + ' bytes (sizes ' + sizes.join(', ') + ')',
      multi.every((m) => m.files === 1 || m.bytes <= PART), JSON.stringify(multi));
    check('zip: the file larger than a part sits alone in its own part', multi.some((m) => m.files === 1 && m.bytes > PART));
    check('zip: the default part size is 256 MiB', ZIP_PART_BYTES === 256 * 1024 * 1024);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

/** Entry count and size of each part, read from its end record. */
function walkParts(parts) {
  return parts.map((p) => {
    const v = new DataView(p.bytes.buffer, p.bytes.byteOffset, p.bytes.length);
    return { files: v.getUint16(p.bytes.length - 22 + 10, true), bytes: p.bytes.length };
  });
}

// ---- ZIP writer: small archives are unchanged by ZIP64 support ----
{
  // Made with the writer as it was before ZIP64 (release of PR 29): 9 files, 3000-byte parts, UTC dates.
  const parts = [];
  const w = createZipWriter({ partBytes: 3000, download: async (b) => parts.push(new Uint8Array(await b.arrayBuffer())) });
  for (let i = 0; i < 9; i++) {
    const bytes = bytesOf(i === 4 ? 0 : 300 + i * 211, i);
    await w.add('Chat ' + (i % 2) + '/f' + i + (i === 3 ? ' \u00e9\u5317' : '') + '.bin', memSource(bytes), { date: Date.UTC(2026, 10, 30, 14, 5, 12) });
  }
  await w.finish();
  const h = createHash('sha256');
  parts.forEach((p) => h.update(p));
  check('zip: a small archive is byte for byte what the writer made before ZIP64 (5 parts, sha-256 of the parts)',
    parts.length === 5 && h.digest('hex') === 'f623581815987d8dd609de7d8c68e84a13e4c899edb61710d9e63702874ef80d');
  const flat = Buffer.concat(parts);
  check('zip: a small archive has no ZIP64 record or locator', !flat.includes(Buffer.from([0x50, 0x4b, 0x06, 0x06])) && !flat.includes(Buffer.from([0x50, 0x4b, 0x06, 0x07])));
}

// ---- ZIP writer: ZIP64 (sinks write to a temporary folder outside the repository; deleted afterwards) ----
const PY_READ = 'import sys,zipfile,hashlib,json\nz=zipfile.ZipFile(sys.argv[1])\nbad=z.testzip()\nout={}\nfor i in z.infolist():\n h=hashlib.sha256()\n with z.open(i) as f:\n  while True:\n   d=f.read(1<<20)\n   if not d: break\n   h.update(d)\n out[i.filename]=[i.file_size,i.compress_size,i.CRC,h.hexdigest(),i.header_offset]\nprint(json.dumps({"bad":bad,"n":len(z.infolist()),"files":out}))';
function fileSink(dir) {
  return (filename) => {
    const opened = open(join(dir, filename), 'w');
    return { write: async (c) => (await opened).write(c), close: async () => (await opened).close() };
  };
}
function systemUnzip(file) {
  try {
    execFileSync('unzip', ['-tq', file], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });
    return true;
  } catch (e) {
    if (e.code === 'ENOENT') { console.log('info - unzip is not installed here, its check is skipped'); return null; }
    return false;
  }
}
{
  const dir = mkdtempSync(join(tmpdir(), 's4-zip64-'));
  try {
    // many entries: more than 65,534 in one part needs the ZIP64 end records
    const w = createZipWriter({ partBytes: 2 ** 40, maxEntries: 70000, sink: fileSink(dir) });
    for (let i = 0; i < 70000; i++) await w.add('e/' + i + '.bin', memSource(new Uint8Array(0)), { date: Date.UTC(2026, 10, 30, 14, 5, 12) });
    const fin = await w.finish();
    const file = join(dir, 'Zimsaved media part 1.zip');
    const res = JSON.parse(execFileSync('python3', ['-I', '-c', PY_READ, file], { encoding: 'utf8', maxBuffer: 2 ** 28 }));
    check('zip64: 70,000 entries in one part are read back by Python zipfile (' + res.n + ', ' + fin.parts + ' part)', fin.parts === 1 && res.n === 70000 && res.bad === null);
    const u = systemUnzip(file);
    check('zip64: unzip -t accepts the 70,000-entry part', u !== false);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

const GiB = 2 ** 30;
const BIG = 5 * GiB + 12345; // an invented file: 5 GiB and a tail that is not a multiple of the piece size
if (process.env.ZS_SKIP_BIG === '1') {
  console.log('info - the 5 GiB ZIP64 check was skipped because ZS_SKIP_BIG=1 (it must run before a PR)');
} else {
  const base = mkdtempSync(join(tmpdir(), 's4-zip64-big-'));
  try {
    const df = execFileSync('df', ['-k', base], { encoding: 'utf8' }).trim().split('\n').pop().trim().split(/\s+/);
    const freeGiB = Number(df[3]) / (1024 * 1024);
    if (!(freeGiB >= 12)) {
      console.log('FAIL - zip64: the 5 GiB check needs at least 12 GiB free in the temporary folder, only ' + freeGiB.toFixed(1) + ' GiB is free. Free some space or set ZS_SKIP_BIG=1.');
      failures++; total++;
    } else {
      const tmpl = new Uint8Array(CHUNK);
      for (let i = 0; i < tmpl.length; i++) tmpl[i] = (i * 131 + (i >> 9) * 17) & 255;
      const dv = new DataView(tmpl.buffer);
      const expect = createHash('sha256');
      let rssBase = process.memoryUsage().rss, rssPeak = rssBase;
      const big = {
        size: BIG,
        read: async () => { throw new Error('stream only'); },
        async *stream() {
          for (let off = 0, i = 0; off < BIG; off += tmpl.length, i++) {
            dv.setUint32(0, i, true);
            dv.setUint32(4, Math.imul(i, 2654435761) >>> 0, true);
            const piece = tmpl.subarray(0, Math.min(tmpl.length, BIG - off));
            expect.update(piece);
            yield piece;
            const r = process.memoryUsage().rss;
            if (r > rssPeak) rssPeak = r;
          }
        },
      };
      const small1 = bytesOf(1000, 1), small2 = bytesOf(2000, 2);
      const date = Date.UTC(2026, 10, 30, 14, 5, 12);
      const w = createZipWriter({ partBytes: 12 * GiB, sink: fileSink(base) });
      const t0 = Date.now();
      await w.add('Chat/before.bin', memSource(small1), { date });
      await w.add('Chat/big.bin', big, { date });
      await w.add('Chat/after.bin', memSource(small2), { date }); // starts past 4 GiB: needs a ZIP64 offset
      const fin = await w.finish();
      const file = join(base, 'Zimsaved media part 1.zip');
      const tWrite = (Date.now() - t0) / 1000;
      const res = JSON.parse(execFileSync('python3', ['-I', '-c', PY_READ, file], { encoding: 'utf8', maxBuffer: 2 ** 26 }));
      const f = res.files;
      const crcOf = (bytes) => crc32(bytes);
      check('zip64: one part with three files was written (' + fin.parts + ' part, written in ' + tWrite.toFixed(0) + ' s)', fin.parts === 1 && res.n === 3);
      check('zip64: Python zipfile reads every CRC and finds none bad', res.bad === null);
      check('zip64: the 5 GiB file has the size written (' + BIG + ' bytes)', f['Chat/big.bin'] && f['Chat/big.bin'][0] === BIG && f['Chat/big.bin'][1] === BIG);
      check('zip64: the 5 GiB file reads back with the sha-256 of the bytes that were generated', f['Chat/big.bin'] && f['Chat/big.bin'][3] === expect.digest('hex'));
      check('zip64: the small files before and after it are intact',
        f['Chat/before.bin'] && f['Chat/before.bin'][3] === sha(small1) && f['Chat/before.bin'][2] === crcOf(small1) &&
        f['Chat/after.bin'] && f['Chat/after.bin'][3] === sha(small2) && f['Chat/after.bin'][2] === crcOf(small2));
      check('zip64: the last file starts past 4 GiB (offset ' + (f['Chat/after.bin'] && f['Chat/after.bin'][4]) + ')', f['Chat/after.bin'] && f['Chat/after.bin'][4] > 4 * GiB);
      const u = systemUnzip(file);
      check('zip64: the system unzip -t accepts the part (size and CRC)', u !== false);
      const peak = (rssPeak - rssBase) / (1024 * 1024);
      console.log('info - zip64: peak resident memory rose by ' + peak.toFixed(0) + ' MiB over the start while 5 GiB passed through (start ' + (rssBase / 2 ** 20).toFixed(0) + ' MiB, peak ' + (rssPeak / 2 ** 20).toFixed(0) + ' MiB)');
      check('zip64: memory stays flat while 5 GiB passes through (rise ' + peak.toFixed(0) + ' MiB, limit 256 MiB)', peak < 256);
    }
  } finally {
    rmSync(base, { recursive: true, force: true });
  }
}

console.log(total - failures + ' of ' + total + ' checks passed');
process.exit(failures === 0 ? 0 : 3);
