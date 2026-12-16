// Reads a SQLite write-ahead log (the "-wal" file beside a database in WAL mode) the way SQLite
// itself recovers one when its "-shm" index is not there. Pure module: no DOM, no storage, no
// network. It only reads. Format: sqlite.org "Database File Format", section "The Write-Ahead
// Log". Why the web reader replays the WAL instead of only warning: docs/wal.md.
//
// The result is an index { page number -> byte offset of the newest committed copy of that page },
// plus the database size in pages after the last commit. Page data stays in the file: it is read
// one page at a time later, like the database file.

export class WalError extends Error {
  constructor(message) {
    super(message);
    this.name = 'WalError';
  }
}

const HEADER = 32;
const FRAME_HEADER = 24;
const MAX_READ = 65536; // the scan reads a few frames at a time, never more than this (unless one frame is bigger)
const VERSION = 3007000;
const MAGIC_LE = 0x377f0682; // checksums over little-endian words
const MAGIC_BE = 0x377f0683; // checksums over big-endian words

/** SQLite's WAL checksum over len bytes (a multiple of 8) from off, continuing from s = [s0, s1]. */
function checksum(dv, off, len, little, s) {
  let s0 = s[0];
  let s1 = s[1];
  for (let i = off; i < off + len; i += 8) {
    s0 = (s0 + dv.getUint32(i, little) + s1) >>> 0;
    s1 = (s1 + dv.getUint32(i + 4, little) + s0) >>> 0;
  }
  return [s0, s1];
}

/**
 * Index a WAL file read through a byte source { size, read(offset, length) }.
 * Returns { pageSize, dbSize, frames, stats }:
 *   frames:  Map of page number -> byte offset of that page's newest committed data in the WAL
 *   dbSize:  database size in pages after the last valid commit, 0 when nothing valid is committed
 *            (normal: SQLite reuses the file after a checkpoint, with new salts)
 *   stats:   { frames, committedFrames, ignoredFrames, pages } (counts only)
 * Frames count only while their salts equal the header's and the running checksum matches; the scan
 * stops at the first frame that fails. Frames after the last commit frame are ignored.
 * An empty file is an empty WAL. Anything that is not a readable WAL throws a WalError.
 */
export async function readWal(source) {
  if (!source || typeof source.read !== 'function' || typeof source.size !== 'number') {
    throw new WalError('a byte source { size, read } is required');
  }
  const stats = { frames: 0, committedFrames: 0, ignoredFrames: 0, pages: 0, cutShort: false };
  if (source.size === 0) return { pageSize: 0, dbSize: 0, frames: new Map(), stats };
  if (source.size < HEADER) throw new WalError('the WAL file is shorter than its header');
  const head = await source.read(0, HEADER);
  if (head.length < HEADER) throw new WalError('short read on the WAL header');
  const hv = new DataView(head.buffer, head.byteOffset, HEADER);
  const magic = hv.getUint32(0, false);
  if (magic !== MAGIC_LE && magic !== MAGIC_BE) throw new WalError('not a WAL file: the magic number is wrong');
  const little = magic === MAGIC_LE;
  if (hv.getUint32(4, false) !== VERSION) throw new WalError('unsupported WAL version ' + hv.getUint32(4, false));
  const pageSize = hv.getUint32(8, false);
  if (pageSize < 512 || pageSize > 65536 || (pageSize & (pageSize - 1)) !== 0) {
    throw new WalError('bad WAL page size ' + pageSize);
  }
  const start = checksum(hv, 0, 24, little, [0, 0]);
  if (start[0] !== hv.getUint32(24, false) || start[1] !== hv.getUint32(28, false)) {
    throw new WalError('the WAL header checksum is wrong');
  }
  const salt1 = hv.getUint32(16, false);
  const salt2 = hv.getUint32(20, false);

  const frameSize = FRAME_HEADER + pageSize;
  const total = Math.floor((source.size - HEADER) / frameSize);
  // A WAL is a header plus whole frames. A last frame that stops part way means the copy was cut short.
  stats.cutShort = (source.size - HEADER) % frameSize !== 0;
  const perRead = Math.max(1, Math.floor(MAX_READ / frameSize));
  const frames = new Map();
  const pending = new Map(); // frames of a transaction whose commit frame is not reached yet
  let dbSize = 0;
  let sum = start;
  let i = 0;
  let valid = true;
  while (valid && i < total) {
    const n = Math.min(perRead, total - i);
    const chunkAt = HEADER + i * frameSize;
    const buf = await source.read(chunkAt, n * frameSize);
    if (buf.length < n * frameSize) throw new WalError('short read: the WAL file is truncated');
    const dv = new DataView(buf.buffer, buf.byteOffset, buf.length);
    for (let k = 0; k < n; k++) {
      const f = k * frameSize;
      const page = dv.getUint32(f, false);
      const commit = dv.getUint32(f + 4, false);
      if (page === 0 || dv.getUint32(f + 8, false) !== salt1 || dv.getUint32(f + 12, false) !== salt2) {
        valid = false;
        break;
      }
      const next = checksum(dv, f + FRAME_HEADER, pageSize, little, checksum(dv, f, 8, little, sum));
      if (next[0] !== dv.getUint32(f + 16, false) || next[1] !== dv.getUint32(f + 20, false)) {
        valid = false;
        break;
      }
      sum = next;
      stats.frames++;
      pending.set(page, chunkAt + f + FRAME_HEADER);
      if (commit !== 0) {
        for (const [p, at] of pending) frames.set(p, at);
        pending.clear();
        dbSize = commit;
        stats.committedFrames = stats.frames;
      }
    }
    i += n;
  }
  stats.ignoredFrames = total - stats.committedFrames;
  stats.pages = frames.size;
  return { pageSize, dbSize, frames, stats };
}
