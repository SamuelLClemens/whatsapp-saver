// Tests for the verified-copy report (slice ZS-DEL1): SHA-256, the report format, and verifyFolder.
// Runs under JavaScriptCore (`jsc -m scripts/test_verify.js`) and under node (`node scripts/test_verify.js`).
// Invented bytes only. Prints one line per check; throws (non-zero exit) when a check fails.
const isJsc = typeof read === 'function' && typeof process === 'undefined';
const out = (s) => (isJsc ? print(s) : console.log(s));
if (typeof TextEncoder === 'undefined') {
  globalThis.TextEncoder = class {
    encode(str) {
      const b = [];
      for (const ch of str) {
        const c = ch.codePointAt(0);
        if (c < 0x80) b.push(c);
        else if (c < 0x800) b.push(0xc0 | (c >> 6), 0x80 | (c & 63));
        else if (c < 0x10000) b.push(0xe0 | (c >> 12), 0x80 | ((c >> 6) & 63), 0x80 | (c & 63));
        else b.push(0xf0 | (c >> 18), 0x80 | ((c >> 12) & 63), 0x80 | ((c >> 6) & 63), 0x80 | (c & 63));
      }
      return Uint8Array.from(b);
    }
  };
}
const { Sha256 } = await import('../site/js/lib/sha256.js');
const { reportText, verifyFolder, hashSource, hashFile, REPORT_NAME } = await import('../site/js/lib/report.js');

let total = 0;
let failures = 0;
function check(name, ok, detail) {
  total++;
  if (!ok) failures++;
  out((ok ? 'ok   - ' : 'FAIL - ') + name + (ok || detail === undefined ? '' : ': ' + detail));
}
const enc = new TextEncoder();
const hex = (s) => new Sha256().update(enc.encode(s)).hex();

// ---- SHA-256 known answers (FIPS 180-4 examples) ----
check('sha256 of the empty input', hex('') === 'e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855');
check('sha256 of "abc"', hex('abc') === 'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad');
check('sha256 of the 448-bit message', hex('abcdbcdecdefdefgefghfghighijhijkijkljklmklmnlmnomnopnopq') === '248d6a61d20638b8e5c026930c3e6039a33ce45964ff2167f6ecedd419db06c1');
check('sha256 of the 896-bit message', hex('abcdefghbcdefghicdefghijdefghijkefghijklfghijklmghijklmnhijklmnoijklmnopjklmnopqklmnopqrlmnopqrsmnopqrstnopqrstu') === 'cf5b16a778af8380036ce59e7b0492370b249b11e8f07a51afac45037afee9d1');
{
  const h = new Sha256();
  const a = new Uint8Array(1000).fill(97);
  for (let i = 0; i < 1000; i++) h.update(a);
  check('sha256 of one million "a"', h.hex() === 'cdc76e5c9914fb9281a1c7e284d73e67f1809a48a497200e046d39ccc7112cd0');
}
{
  const data = Uint8Array.from({ length: 1000 }, (_, i) => (i * 37 + 11) & 255);
  const whole = new Sha256().update(data).hex();
  let same = true;
  for (const step of [1, 3, 55, 56, 63, 64, 65, 127, 333]) {
    const h = new Sha256();
    for (let o = 0; o < data.length; o += step) h.update(data.subarray(o, o + step));
    if (h.hex() !== whole) same = false;
  }
  check('sha256 gives the same answer for any way of cutting the input into pieces', same);
}

// ---- the report text (golden: scripts/test_helper.py holds the same expectation for the helper) ----
const rows = [
  { path: 'b/2024-03/y.jpg', size: 5, sha256: '11'.repeat(32) },
  { path: 'a, "quoted"/z.jpg', size: 7, sha256: '22'.repeat(32) },
  { path: 'a/é.jpg', size: 0, sha256: 'e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855' },
  { path: 'a/z.jpg', size: 9, sha256: '33'.repeat(32) },
];
const golden = 'path,bytes,sha256\n"a, ""quoted""/z.jpg",7,' + '22'.repeat(32) + '\na/z.jpg,9,' + '33'.repeat(32) +
  '\na/é.jpg,0,e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855\nb/2024-03/y.jpg,5,' + '11'.repeat(32) + '\n';
check('report: header, sorted by path bytes, quoting, newline-ended', reportText(rows) === golden, JSON.stringify(reportText(rows)));
check('report: the empty list is the header only', reportText([]) === 'path,bytes,sha256\n');

// ---- a folder with the shape of the browser handle ----
const named = (name) => Object.assign(new Error(name), { name });
class FakeFile {
  constructor(name, data) { this.kind = 'file'; this.name = name; this.data = data || new Uint8Array(0); }
  async getFile() { const d = this.data; return { size: d.length, slice: (a, b) => ({ arrayBuffer: async () => d.slice(a, b).buffer }) }; }
  async createWritable() {
    const self = this;
    const parts = [];
    return {
      async write(c) { parts.push(Uint8Array.from(c)); },
      async close() { const o = new Uint8Array(parts.reduce((n, p) => n + p.length, 0)); let at = 0; for (const p of parts) { o.set(p, at); at += p.length; } self.data = o; },
    };
  }
}
class FakeDir {
  constructor(name) { this.kind = 'directory'; this.name = name; this.kids = new Map(); }
  async getDirectoryHandle(n) { const k = this.kids.get(n); if (!k || k.kind !== 'directory') throw named('NotFoundError'); return k; }
  async getFileHandle(n, o = {}) {
    let k = this.kids.get(n);
    if (!k) { if (!o.create) throw named('NotFoundError'); k = new FakeFile(n); this.kids.set(n, k); }
    return k;
  }
  put(path, data) {
    const parts = path.split('/');
    const file = parts.pop();
    let d = this;
    for (const p of parts) { if (!d.kids.has(p)) d.kids.set(p, new FakeDir(p)); d = d.kids.get(p); }
    d.kids.set(file, new FakeFile(file, data));
  }
}
const bytesOf = (n, seed) => Uint8Array.from({ length: n }, (_, i) => (i * 31 + seed * 7 + (i >> 8)) & 255);
const memSource = (b) => ({ size: b.length, read: async (o, l) => b.subarray(o, Math.min(b.length, o + l)) });
const streamSource = (b, piece) => ({ size: b.length, read: async (o, l) => b.subarray(o, o + l), async *stream() { for (let o = 0; o < b.length; o += piece) yield b.subarray(o, Math.min(b.length, o + piece)); } });

const data = {
  'one': bytesOf(10, 1), 'two': bytesOf(1024 * 1024 + 17, 2), 'three': bytesOf(0, 3), 'four': bytesOf(300, 4),
};
const paths = { one: 'Chat A/2024-03/one.jpg', two: 'Chat A/2024-03/two.mp4', three: 'Chat B/2024-04/three.txt', four: 'Chat B/2024-04/four (2).jpg' };
const sources = { one: memSource(data.one), two: streamSource(data.two, 70000), three: memSource(data.three), four: memSource(data.four) };
const getSource = async (k) => sources[k] || null;
const entries = Object.keys(paths).map((k) => ({ path: paths[k], backupPath: k }));
function makeDisk() {
  const root = new FakeDir('Out');
  for (const k of Object.keys(paths)) root.put(paths[k], Uint8Array.from(data[k]));
  return root;
}
const sha = (b) => new Sha256().update(b).hex();
const reportIs = (root, text) => root.kids.has(REPORT_NAME) && sha(root.kids.get(REPORT_NAME).data) === sha(enc.encode(text));
const expectRows = (keys) => reportText(keys.map((k) => ({ path: paths[k], size: data[k].length, sha256: sha(data[k]) })));

check('hashSource and hashFile agree (including a source that streams in odd pieces)',
  (await hashSource(sources.two)) === sha(data.two) && (await hashFile({ size: data.two.length, slice: (a, b) => ({ arrayBuffer: async () => data.two.slice(a, b).buffer }) })) === sha(data.two));

{
  const root = makeDisk();
  const seen = [];
  const r = await verifyFolder(root, entries, { getSource, onProgress: (n) => seen.push(n) });
  check('verify: a faithful copy passes, every file', r.checked === 4 && r.ok === 4 && r.mismatched === 0 && r.unreadable === 0, JSON.stringify(r));
  check('verify: the report is written with all four files', r.reportWritten && reportIs(root, expectRows(['one', 'two', 'three', 'four'])));
  check('verify: progress is reported per file', seen.join() === '1,2,3,4');
}
{
  const root = makeDisk();
  const d = root.kids.get('Chat A').kids.get('2024-03').kids.get('two.mp4');
  d.data[500000] ^= 1; // one flipped bit in a file of the right size
  const r = await verifyFolder(root, entries, { getSource });
  check('verify: one flipped bit in a file of the right size is caught', r.mismatched === 1 && r.ok === 3 && r.unreadable === 0, JSON.stringify(r));
  check('verify: the damaged file is not in the report', reportIs(root, expectRows(['one', 'three', 'four'])));
}
{
  const root = makeDisk();
  root.kids.get('Chat A').kids.get('2024-03').kids.get('one.jpg').data = bytesOf(9, 1);
  const r = await verifyFolder(root, entries, { getSource });
  check('verify: a file of the wrong size is caught', r.mismatched === 1 && r.ok === 3, JSON.stringify(r));
}
{
  const root = makeDisk();
  root.kids.get('Chat B').kids.get('2024-04').kids.delete('three.txt');
  const r = await verifyFolder(root, entries, { getSource });
  check('verify: a missing file is counted as unreadable, never as verified', r.unreadable === 1 && r.ok === 3 && r.mismatched === 0, JSON.stringify(r));
}
{
  const root = makeDisk();
  const r = await verifyFolder(root, entries, { getSource: async (k) => (k === 'four' ? null : sources[k]) });
  check('verify: a backup source that cannot be opened is unreadable, never verified', r.unreadable === 1 && r.ok === 3, JSON.stringify(r));
}
{
  const root = makeDisk();
  const r = await verifyFolder(root, entries, { getSource: async (k) => { if (k === 'four') throw new Error('broken'); return sources[k]; } });
  check('verify: a backup source that throws is unreadable, never verified', r.unreadable === 1 && r.ok === 3, JSON.stringify(r));
}
{
  const root = makeDisk();
  const ctl = { aborted: false };
  let threw = null;
  try {
    await verifyFolder(root, entries, { getSource, signal: ctl, onProgress: (n) => { if (n === 2) ctl.aborted = true; } });
  } catch (e) { threw = e; }
  check('verify: stopping part way throws SaveAborted and writes no report', threw && threw.name === 'SaveAborted' && !root.kids.has(REPORT_NAME));
}
{
  const root = makeDisk();
  root.put(REPORT_NAME, enc.encode('old'));
  const r = await verifyFolder(root, [], { getSource });
  check('verify: nothing to check gives a header-only report and checked 0 (never "all verified")', r.checked === 0 && r.ok === 0 && reportIs(root, 'path,bytes,sha256\n'));
}
{
  const root = makeDisk();
  const before = JSON.stringify([...root.kids.keys()]);
  await verifyFolder(root, entries, { getSource });
  const A = root.kids.get('Chat A').kids.get('2024-03');
  check('verify: media files are only read, never changed', A.kids.get('one.jpg').data.length === 10 && sha(A.kids.get('two.mp4').data) === sha(data.two) && JSON.stringify([...root.kids.keys()].filter((k) => k !== REPORT_NAME)) === before);
}

out('\n' + (total - failures) + ' of ' + total + ' checks passed');
if (failures) throw new Error(failures + ' check(s) failed');
