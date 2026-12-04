// Reads the index of an iPhone backup (Manifest.db). Pure module: no DOM, no storage, no network.
//
// getSource(backupPath) must return a byte source { size, read(offset, length) } for a path
// relative to the backup folder (for example "Manifest.db" or "ab/abcdef..."), or null if the
// file is not there. The reader only reads; it never changes anything in the backup.

import { openSqlite } from './sqlite-read.js';

export class ManifestError extends Error {
  constructor(message) {
    super(message);
    this.name = 'ManifestError';
  }
}

/** Where a file lives in the backup: a folder named by the first two characters of its id. */
export function backupPathFor(fileID) {
  return fileID.slice(0, 2) + '/' + fileID;
}

/**
 * Read the Files table and return the entries of one domain, as
 * { fileID, domain, relativePath, flags, backupPath }. flags 1 is a file, 2 a folder.
 * Only the wanted domain is kept in memory, so a backup with hundreds of thousands of
 * rows in other domains costs nothing extra.
 * options.includeFile: also return the raw "file" column (the per-file record, a binary plist)
 * as entry.file, for encrypted backups, where it holds the file's key. Off by default.
 */
export async function readManifest(getSource, domain, options = {}) {
  const source = await getSource('Manifest.db');
  if (!source) throw new ManifestError('Manifest.db was not found in the backup');
  const db = await openSqlite(source);
  const entries = [];
  const wanted = domain === null ? null : Array.isArray(domain) ? domain : [domain]; // null: every domain
  const columns = ['fileID', 'domain', 'relativePath', 'flags'];
  if (options.includeFile) columns.push('file');
  for await (const r of db.rows('Files', { columns })) {
    if (wanted && !wanted.includes(r.domain)) continue;
    const entry = {
      fileID: r.fileID,
      domain: r.domain,
      relativePath: r.relativePath,
      flags: r.flags,
      backupPath: backupPathFor(r.fileID),
    };
    if (options.includeFile) entry.file = r.file;
    entries.push(entry);
  }
  return { entries, walMode: db.walMode, stats: db.stats };
}
