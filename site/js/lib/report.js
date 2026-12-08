// The verified-copy report (slice ZS-DEL1). After a run into a folder, every file is read again from the
// disk and from the backup, both are hashed with SHA-256, and the two must agree in size and hash. The
// report lists the files that agree: path, bytes, sha256, one line per file, sorted by the bytes of the
// path, UTF-8, "\n" line ends. The Mac helper writes the same format (helper/save-media.sh), so both
// routes give the same list for the same backup. Nothing here changes the backup or the phone, and
// nothing is sent anywhere; the report is a file in the folder the person chose.
import { Sha256 } from './sha256.js';
import { CHUNK, SaveAborted, pieces } from './save.js';

export const REPORT_NAME = 'Zimsaved copy report.csv';
export const REPORT_HEADER = 'path,bytes,sha256';

function check(signal) {
  if (signal && signal.aborted) throw new SaveAborted();
}

/** SHA-256 of a byte source (`pieces` order, 1 MiB at a time), as 64 hex characters. */
export async function hashSource(source, signal) {
  const h = new Sha256();
  for await (const c of pieces(source, signal)) h.update(c);
  return h.hex();
}

/** SHA-256 of a File (or any object with size and slice(start, end).arrayBuffer()), in 1 MiB steps. */
export async function hashFile(file, signal) {
  const h = new Sha256();
  for (let off = 0; off < file.size; off += CHUNK) {
    check(signal);
    h.update(new Uint8Array(await file.slice(off, Math.min(file.size, off + CHUNK)).arrayBuffer()));
  }
  return h.hex();
}

function csvField(s) {
  return /[",\r\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s;
}

const encoder = new TextEncoder();

function byBytes(a, b) {
  const x = encoder.encode(a.path);
  const y = encoder.encode(b.path);
  const n = Math.min(x.length, y.length);
  for (let i = 0; i < n; i++) if (x[i] !== y[i]) return x[i] - y[i];
  return x.length - y.length;
}

/** The report text for rows [{ path, size, sha256 }]. */
export function reportText(rows) {
  const lines = [REPORT_HEADER];
  for (const r of [...rows].sort(byBytes)) lines.push(csvField(r.path) + ',' + r.size + ',' + r.sha256);
  return lines.join('\n') + '\n';
}

async function openFile(root, path) {
  const parts = path.split('/');
  const name = parts.pop();
  let dir = root;
  for (const p of parts) dir = await dir.getDirectoryHandle(p);
  return (await dir.getFileHandle(name)).getFile();
}

/**
 * Check every file the run handled. `entries` is [{ path, backupPath }]: the path the folder writer reported
 * and the backup path it came from; `opts.getSource(backupPath)` opens the backup source. Both sides are read again here; nothing from the run is trusted.
 * A file counts as verified only when the disk file and the backup source have the same size and the same
 * SHA-256. Writes the report with the verified files. Returns
 * { checked, ok, mismatched, unreadable, reportWritten }. `ok === checked` means every copy is proven.
 */
export async function verifyFolder(root, entries, opts = {}) {
  const { signal, onProgress, getSource } = opts;
  const rows = [];
  let mismatched = 0;
  let unreadable = 0;
  let n = 0;
  for (const e of entries) {
    check(signal);
    let file = null;
    let sha = null;
    try {
      file = await openFile(root, e.path);
      sha = await hashFile(file, signal);
    } catch (err) {
      if (err instanceof SaveAborted) throw err;
      unreadable++;
    }
    if (file) {
      let want = null;
      let source = null;
      try {
        source = await getSource(e.backupPath);
        want = source ? await hashSource(source, signal) : null;
      } catch (err) {
        if (err instanceof SaveAborted) throw err;
      }
      if (want === null) unreadable++;
      else if (file.size === source.size && sha === want) rows.push({ path: e.path, size: file.size, sha256: sha });
      else mismatched++;
    }
    n++;
    if (onProgress) onProgress(n, entries.length);
  }
  let reportWritten = false;
  try {
    const w = await (await root.getFileHandle(REPORT_NAME, { create: true })).createWritable();
    await w.write(encoder.encode(reportText(rows)));
    await w.close();
    reportWritten = true;
  } catch (_) { /* the result below still says what was proven */ }
  return { checked: entries.length, ok: rows.length, mismatched, unreadable, reportWritten };
}
