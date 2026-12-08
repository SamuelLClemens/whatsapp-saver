// Tests for the two writers in site/js/lib/save.js (slice S4). Runs under Node (CI): `node scripts/test_save.js`.
// Uses only invented bytes. The ZIP parts are also opened by Python's zipfile (python3 must be on the path).
// Prints one line per check; exit code 3 when a check fails.
import { createFolderWriter, createZipWriter, crc32, SaveAborted, ZIP_PART_BYTES } from '../site/js/lib/save.js';
import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, writeFileSync, rmSync } from 'node:fs';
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
  err = null;
  try { await w.add('Huge/x.bin', { size: 2 ** 32, read: async () => new Uint8Array(0) }); } catch (x) { err = x; }
  check('zip: a file of 4 GiB or more is refused with RangeError', err instanceof RangeError);
  const cancel = new AbortController();
  cancel.abort();
  err = null;
  try { await w.add('Cancelled/x.bin', memSource(bytesOf(10, 1)), { signal: cancel.signal }); } catch (x) { err = x; }
  check('zip: a cancelled add throws SaveAborted', err instanceof SaveAborted);
  const fin = await w.finish();
  check('zip: finish reports the number of parts (' + fin.parts + ')', fin.parts === parts.length && parts.length >= 4);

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

console.log(total - failures + ' of ' + total + ' checks passed');
process.exit(failures === 0 ? 0 : 3);
