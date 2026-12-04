// Reader tests. Run from the repo root after `python3 scripts/make_fixture.py`.
// Runs under JavaScriptCore (`jsc -m scripts/test_reader.js`) and under node
// (`node scripts/test_reader.js`). Prints one line per check; throws (non-zero exit) on failure.
// Reads only fixture-out/ (invented chats). Never point it at a real backup.

import { openSqlite, memorySource, SqliteError } from '../site/js/backup/sqlite-read.js';
import { listWhatsAppMedia, proposeOutputNames, safeName, kindOf } from '../site/js/backup/whatsapp.js';
import { readManifest } from '../site/js/backup/manifest.js';

const isJsc = typeof read === 'function' && typeof process === 'undefined';
const fs = isJsc ? null : await import('node:fs');
const out = (s) => (isJsc ? print(s) : console.log(s));

let prefix = null;
function readBytes(path) {
  const prefixes = prefix === null ? ['', '../'] : [prefix];
  let last;
  for (const p of prefixes) {
    try {
      let b;
      if (isJsc) b = read(p + path, 'binary');
      else {
        const buf = fs.readFileSync(p + path);
        b = new Uint8Array(buf.buffer, buf.byteOffset, buf.byteLength);
      }
      prefix = p;
      return b;
    } catch (e) {
      last = e;
    }
  }
  throw new Error('cannot read ' + path + ' (run python3 scripts/make_fixture.py first): ' + last);
}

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
function canon(v) {
  if (Array.isArray(v)) return v.map(canon);
  if (v && typeof v === 'object') {
    const o = {};
    for (const k of Object.keys(v).sort()) o[k] = canon(v[k]);
    return o;
  }
  return v;
}
function same(a, b) {
  return JSON.stringify(canon(a)) === JSON.stringify(canon(b));
}
async function throwsError(fn, part) {
  try {
    await fn();
  } catch (e) {
    return e instanceof Error && e.message.includes(part);
  }
  return false;
}

readBytes('fixture-out/expected.json'); // sets the path prefix
const expectedText = isJsc ? read(prefix + 'fixture-out/expected.json') : fs.readFileSync(prefix + 'fixture-out/expected.json', 'utf8');
const expected = JSON.parse(expectedText);

const onDisk = new Set(expected.backupFiles);
// A byte source over a backup file that records how much it was asked for.
const reads = { calls: 0, maxLength: 0 };
function backupSource(path) {
  if (!onDisk.has(path)) return null; // a file the backup does not hold
  const bytes = readBytes('fixture-out/backup/' + path);
  return {
    size: bytes.length,
    read(offset, length) {
      reads.calls++;
      if (length > reads.maxLength) reads.maxLength = length;
      return Promise.resolve(bytes.subarray(offset, Math.min(bytes.length, offset + length)));
    },
  };
}
const getSource = async (path) => backupSource(path);

// ---- sqlite reader ----
{
  const db = await openSqlite(backupSource('Manifest.db'));
  check('manifest: page size', db.pageSize === expected.manifestPageSize, String(db.pageSize));
  check('manifest: WAL flag off', db.walMode === false);
  let n = 0;
  for await (const r of db.rows('Files')) n++;
  check('manifest: row count', n === expected.manifestRows, n + ' vs ' + expected.manifestRows);
  check('manifest: interior pages visited', db.stats.interiorPages > 0, JSON.stringify(db.stats));
  check('manifest: table list', same(await db.tables(), ['Files']), JSON.stringify(await db.tables()));
}
{
  const chat = (await readManifest(getSource, 'AppDomainGroup-group.net.whatsapp.WhatsApp.shared')).entries.find(
    (e) => e.relativePath === 'ChatStorage.sqlite'
  );
  check('manifest: finds ChatStorage.sqlite in the right domain', !!chat);
  check('manifest: backup path is <xx>/<fileID>', chat.backupPath === chat.fileID.slice(0, 2) + '/' + chat.fileID);
  const db = await openSqlite(backupSource(chat.backupPath));
  check('chatstorage: page size', db.pageSize === expected.chatStoragePageSize, String(db.pageSize));
  for (const t of Object.keys(expected.tables)) {
    let n = 0;
    for await (const r of db.rows(t)) n++;
    check('chatstorage: rows in ' + t, n === expected.tables[t], n + ' vs ' + expected.tables[t]);
  }
  let sum = 0;
  let maxTitle = 0;
  let nulls = 0;
  let aliasOk = true;
  let prev = 0;
  for await (const r of db.rows('ZWAMEDIAITEM')) {
    sum += r.ZFILESIZE;
    if (r.ZTITLE) maxTitle = Math.max(maxTitle, r.ZTITLE.length);
    if (r.ZMEDIALOCALPATH === null) nulls++;
    if (r.Z_PK !== r.rowid || r.rowid <= prev) aliasOk = false;
    prev = r.rowid;
  }
  check('chatstorage: integer sizes (1 to 6 bytes, negative) add up', sum === expected.fileSizeSum, sum + ' vs ' + expected.fileSizeSum);
  check('chatstorage: overflow row decodes (non-ASCII text across pages)', maxTitle === expected.maxTitleLength, String(maxTitle));
  check('chatstorage: NULL values', nulls === expected.noLocalPath, String(nulls));
  check('chatstorage: INTEGER PRIMARY KEY comes from the rowid, in order', aliasOk);
  check('chatstorage: overflow pages used', db.stats.overflowPages > 0, JSON.stringify(db.stats));
  check('chatstorage: b-tree is at least 3 levels deep', db.stats.maxDepth >= 3, JSON.stringify(db.stats));
  check('chatstorage: only a few pages cached at a time', db.stats.pagesRead > 0 && db._cache.size <= 256);
  check('chatstorage: a missing column is an error', await throwsError(async () => {
    for await (const r of db.rows('ZWAMESSAGE', { columns: ['NOPE'] })) break;
  }, 'not found'));
  check('chatstorage: a missing table is an error', await throwsError(() => db.table('NOPE'), 'not found'));
}
{
  const db = await openSqlite(memorySource(readBytes('fixture-out/wal-flag.sqlite')));
  check('wal-flag database reports WAL mode', db.walMode === true);
  const bytes = readBytes('fixture-out/wal-flag.sqlite');
  check('bad header throws a clear error', await throwsError(() => openSqlite(memorySource(new Uint8Array(2048))), 'not a SQLite'));
  check('tiny file throws a clear error', await throwsError(() => openSqlite(memorySource(bytes.subarray(0, 100))), 'too small'));
  check('truncated file throws a clear error', await throwsError(
    () => openSqlite(memorySource(bytes.subarray(0, bytes.length - 100))), 'truncated'
  ));
  const utf16 = bytes.slice();
  utf16[59] = 2;
  check('UTF-16 database throws a clear error', await throwsError(() => openSqlite(memorySource(utf16)), 'UTF-8'));
}

// ---- WhatsApp media list ----
const result = await listWhatsAppMedia(getSource);
check('reader never asks for more than one page at a time', reads.maxLength <= 65536 && reads.calls > 100,
  'max ' + reads.maxLength + ', calls ' + reads.calls);
check('items: count', result.items.length === expected.items.length, result.items.length + ' vs ' + expected.items.length);
let firstDiff = -1;
for (let i = 0; i < expected.items.length && firstDiff < 0; i++) {
  if (!same(result.items[i], expected.items[i])) firstDiff = i;
}
check('items: every field of every item equals expected.json (order too)', firstDiff < 0 && result.items.length === expected.items.length,
  firstDiff >= 0 ? JSON.stringify(result.items[firstDiff]) + ' vs ' + JSON.stringify(expected.items[firstDiff]) : '');
check('missing: list equals expected.json', same(result.missing, expected.missing), JSON.stringify(result.missing));
check('missing: both reasons present', ['not-in-manifest', 'file-absent'].every((r) => result.missing.some((m) => m.reason === r)));
check('unsorted: unreferenced files land in "Unsorted"', result.items.filter((i) => i.chatName === 'Unsorted').length === 4);
check('stats: rows without a local path are counted, not missing', result.stats.noLocalPath === expected.noLocalPath);
check('decoy domains are ignored', !result.items.some((i) => i.relativePath.includes('decoy')));
check('a group chat, a non-ASCII chat name and a jid fallback are present',
  ['Weekend Hikers', 'Zoë Ñandú 北京', '15550100005@s.whatsapp.net'].every((n) => result.items.some((i) => i.chatName === n)));
check('fractional seconds survive as milliseconds', result.items.some((i) => i.date !== null && i.date % 1000 === 500));
check('no warnings on the fixture', result.warnings.length === 0, JSON.stringify(result.warnings));

// ---- names ----
const names = proposeOutputNames(result.items);
check('names: equal expected.json', same(names, expected.names.map((n) => n.name)),
  JSON.stringify(names.filter((n, i) => n !== expected.names[i].name).slice(0, 2)));
check('names: all unique ignoring case', new Set(names.map((n) => n.toLowerCase())).size === names.length);
check('names: duplicates are numbered', names.some((n) => / \(2\)\.[a-z]+$/.test(n)));
check('names: no unsafe characters in any path part', names.every((n) => n.split('/').every((p) => !/[\\:*?"<>|\u0000-\u001f]/.test(p))));
check('names: unsafe chat name is cleaned', safeName('Fish/Chips: 50%? "best"') === 'Fish_Chips_ 50%_ _best_');
check('names: empty and dot names are replaced', safeName('') === '_' && safeName('..') === '_' && safeName(' x. ') === 'x');
check('names: local time option shapes the same way',
  /^.+\/\d{4}-\d{2}\/\d{4}-\d{2}-\d{2} \d{2}\.\d{2}\.\d{2}\.[a-z]+$/.test(proposeOutputNames([result.items[0]], { timeZone: 'local' })[0]));
check('kinds by extension', kindOf('a/b.JPG') === 'photo' && kindOf('x.opus') === 'audio' && kindOf('noext') === 'other' && kindOf('x.unknown') === 'other');

// ---- failure paths of the list ----
check('no Manifest.db gives a clear error', await throwsError(() => listWhatsAppMedia(async () => null), 'Manifest.db'));

out(total - failures + ' of ' + total + ' checks passed');
if (failures > 0) throw new Error(failures + ' check(s) failed');
