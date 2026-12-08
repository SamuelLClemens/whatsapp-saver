// Memory measurement for large files (slice ZS-P4). Local test page, never published.
// Query: ?scenario=folder|zip|decrypt-folder|decrypt-zip&mib=1024
// Pushes one synthetic file of `mib` MiB through the real writers in site/js/lib/save.js (and, for the
// decrypt scenarios, through the real decrypting source) and reports what the page itself can see. The
// driver (run-chrome.py) adds the process memory of the whole browser. All bytes are invented.
import { createFolderWriter, createZipWriter, CHUNK } from '../../site/js/lib/save.js';
import { openDecryptingSource } from '../../site/js/backup/decrypt.js';

const q = new URLSearchParams(location.search);
const scenario = q.get('scenario') || 'folder';
const mib = Number(q.get('mib') || 1024);
const SIZE = mib * 1024 * 1024;
globalThis.__phase = 'start';
let heapPeak = 0;
const sample = () => { if (performance.memory) heapPeak = Math.max(heapPeak, performance.memory.usedJSHeapSize); };

// Any single read bigger than two chunks means a file is being read whole: the run fails.
const wholeCheck = (length) => { if (length > 2 * CHUNK) throw new Error('A whole-file read of ' + length + ' bytes was asked for'); };

// A source of `size` bytes made on the fly: nothing is kept, so any growth belongs to the writer.
function syntheticSource(size) {
  const buf = new Uint8Array(CHUNK);
  const fill = (n) => { sample(); for (let i = 0; i < buf.length; i += 4096) buf[i] = (n + i) & 255; };
  return {
    size,
    async read(offset, length) { wholeCheck(length); fill(offset / CHUNK); return buf.subarray(0, Math.min(length, size - offset)); },
    async *stream(chunk) {
      for (let o = 0, n = 0; o < size; o += chunk, n++) { fill(n); yield buf.subarray(0, Math.min(chunk, size - o)); }
    },
  };
}

// A cipher file of `size` bytes (multiple of 16) with a valid last block, generated on demand.
async function syntheticCipher(subtle, size) {
  const key = await subtle.importKey('raw', new Uint8Array(32).fill(7), 'AES-CBC', false, ['encrypt', 'decrypt']);
  const body = (offset, length) => {
    const out = new Uint8Array(length);
    for (let i = 0; i < length; i++) out[i] = ((offset + i) * 2654435761 >>> 24) & 255;
    return out;
  };
  const prev = body(size - 32, 16);
  const pad = new Uint8Array(16).fill(16);
  const last = new Uint8Array(await subtle.encrypt({ name: 'AES-CBC', iv: prev }, key, pad)).subarray(0, 16);
  return {
    key,
    source: {
      size,
      async read(offset, length) {
        wholeCheck(length);
        const end = Math.min(size, offset + length);
        const out = body(offset, end - offset);
        if (end > size - 16) { const from = Math.max(offset, size - 16); out.set(last.subarray(from - (size - 16), end - (size - 16)), from - offset); }
        return out;
      },
    },
  };
}


async function run() {
  const name = 'Chat/2026-01/video.mov';
  let source;
  if (scenario.startsWith('decrypt')) {
    const { key, source: cipher } = await syntheticCipher(crypto.subtle, SIZE + 16);
    source = await openDecryptingSource(crypto.subtle, cipher, async () => key, SIZE);
  } else {
    source = syntheticSource(SIZE);
  }
  let written = 0;
  let writer;
  if (scenario.endsWith('zip')) {
    writer = createZipWriter({ download: async (blob) => { sample(); written += blob.size; } }); // the blob is dropped at once
  } else {
    const sink = { async write(c) { sample(); written += c.length; }, async close() {}, async abort() {} };
    const file = { getFile: async () => ({ size: written }), createWritable: async () => sink };
    const dir = { getDirectoryHandle: async () => dir, getFileHandle: async (n, o = {}) => { if (!o.create) { const e = new Error('x'); e.name = 'NotFoundError'; throw e; } return file; }, removeEntry: async () => {} };
    writer = createFolderWriter(dir);
  }
  globalThis.__phase = 'ready'; // the driver reads the baseline here, then sets __go
  while (!globalThis.__go) await new Promise((r) => setTimeout(r, 20));
  globalThis.__phase = 'running';
  const t0 = performance.now();
  await writer.add(name, source);
  const result = await writer.finish();
  return { written, ms: Math.round(performance.now() - t0), result };
}

try {
  const r = await run();
  globalThis.__result = { scenario, mib, ok: r.written >= SIZE, writtenMiB: Math.round(r.written / 1048576), ms: r.ms, jsHeapPeakMiB: Math.round(heapPeak / 1048576), hasHeapApi: !!performance.memory };
} catch (e) {
  globalThis.__result = { scenario, mib, ok: false, error: String(e && e.stack || e) };
}
globalThis.__phase = 'done';
document.getElementById('out').textContent = JSON.stringify(globalThis.__result);
