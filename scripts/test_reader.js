// Reader tests. Run from the repo root after `python3 scripts/make_fixture.py`.
// Runs under JavaScriptCore (`jsc -m scripts/test_reader.js`) and under node
// (`node scripts/test_reader.js`). Prints one line per check; throws (non-zero exit) on failure.
// Reads only fixture-out/ (invented chats). Never point it at a real backup.

import { openSqlite, memorySource, SqliteError, WalError } from '../site/js/backup/sqlite-read.js';
import { listChatMedia, proposeOutputNames, safeName, kindOf } from '../site/js/backup/chat-media.js';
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
const waEntries = (await readManifest(getSource, 'AppDomainGroup-group.net.whatsapp.WhatsApp.shared')).entries;
const chatEntry = waEntries.find((e) => e.relativePath === 'ChatStorage.sqlite');
const walEntry = waEntries.find((e) => e.relativePath === 'ChatStorage.sqlite-wal');
{
  const chat = chatEntry;
  check('manifest: finds ChatStorage.sqlite in the right domain', !!chat);
  check('manifest: backup path is <xx>/<fileID>', chat.backupPath === chat.fileID.slice(0, 2) + '/' + chat.fileID);
  check('manifest: finds ChatStorage.sqlite-wal next to it', !!walEntry);
  const db = await openSqlite(backupSource(chat.backupPath), { wal: backupSource(walEntry.backupPath) });
  check('chatstorage: page size', db.pageSize === expected.chatStoragePageSize, String(db.pageSize));
  check('chatstorage: is in WAL mode and its -wal was replayed', db.walMode === true && db.walStats.committedFrames > 0 &&
    db.walStats.ignoredFrames === 0, JSON.stringify(db.walStats));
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
  check('chatstorage: some pages were read from the -wal', db.stats.walPagesRead > 0, JSON.stringify(db.stats));
}

// ---- write-ahead log (docs/wal.md): the newest rows exist only in the -wal ----
async function rowsOf(db, table, columns) {
  const list = [];
  for await (const r of db.rows(table, columns ? { columns } : undefined)) list.push(r);
  return list;
}
const W = expected.chatStorageWal;
{
  const chatBytes = readBytes('fixture-out/backup/' + chatEntry.backupPath);
  const walBytes = readBytes('fixture-out/backup/' + walEntry.backupPath);
  check('wal fixture: the -wal is not empty', walBytes.length === W.walBytes && W.walBytes > 32, String(walBytes.length));
  // without the -wal: the finding of the audit, now a test
  const alone = await openSqlite(memorySource(chatBytes));
  const aloneMedia = await rowsOf(alone, 'ZWAMEDIAITEM');
  const aloneChats = await rowsOf(alone, 'ZWACHATSESSION');
  check('wal: the database file alone misses the newest media rows', aloneMedia.length === W.mediaRowsWithoutWal &&
    W.mediaRowsWithoutWal < expected.tables.ZWAMEDIAITEM, aloneMedia.length + ' vs ' + W.mediaRowsWithoutWal);
  check('wal: the database file alone misses the newest chat', !aloneChats.some((c) => c.Z_PK === W.walChat));
  check('wal: the database file alone has the old chat name',
    aloneChats.find((c) => c.Z_PK === W.renamedChat).ZPARTNERNAME === W.oldName);
  // with the -wal: everything, and the newest version of a changed row
  const db = await openSqlite(memorySource(chatBytes), { wal: memorySource(walBytes) });
  const chats = await rowsOf(db, 'ZWACHATSESSION');
  check('wal: replay finds the chat that exists only in the -wal', chats.some((c) => c.Z_PK === W.walChat));
  check('wal: replay gives the newest version of a changed row',
    chats.find((c) => c.Z_PK === W.renamedChat).ZPARTNERNAME === W.newName);
  check('wal: replay grows the database past the pages of the file', db.pageCount > chatBytes.length / db.pageSize,
    db.pageCount + ' pages, file ' + chatBytes.length / db.pageSize);
  // an empty -wal (after a clean checkpoint) changes nothing
  const empty = await openSqlite(memorySource(chatBytes), { wal: memorySource(new Uint8Array(0)) });
  check('wal: an empty -wal reads like no -wal', (await rowsOf(empty, 'ZWAMEDIAITEM')).length === W.mediaRowsWithoutWal);
  // damaged -wal files are an error, never a silent partial answer
  const badMagic = walBytes.slice();
  badMagic[3] ^= 0xff;
  check('wal: a -wal with a bad magic number is a WalError', await throwsError(
    () => openSqlite(memorySource(chatBytes), { wal: memorySource(badMagic) }), 'magic number'));
  const badHeader = walBytes.slice();
  badHeader[20] ^= 0xff; // salt 2 without its checksum
  check('wal: a -wal whose header checksum fails is a WalError', await throwsError(
    () => openSqlite(memorySource(chatBytes), { wal: memorySource(badHeader) }), 'header checksum'));
  check('wal: a -wal shorter than its header is a WalError', await throwsError(
    () => openSqlite(memorySource(chatBytes), { wal: memorySource(walBytes.subarray(0, 20)) }), 'shorter than its header'));
  let isWalError = false;
  try {
    await openSqlite(memorySource(chatBytes), { wal: memorySource(badMagic) });
  } catch (e) {
    isWalError = e instanceof WalError;
  }
  check('wal: the error is a WalError', isWalError);
  // a frame damaged after the first commit: the reader keeps only the commits before it, like SQLite
  const badFrame = walBytes.slice();
  badFrame[walBytes.length - 1] ^= 0xff;
  const cut = await openSqlite(memorySource(chatBytes), { wal: memorySource(badFrame) });
  check('wal: frames after a damaged frame are not used', cut.walStats.ignoredFrames > 0, JSON.stringify(cut.walStats));
  // a copy that stops part way through its last frame is flagged (ZS-B7); whole frames are not
  check('wal: a whole -wal is not flagged as cut short', cut.walStats.cutShort === false && (await openSqlite(memorySource(chatBytes), { wal: memorySource(walBytes) })).walStats.cutShort === false);
  const partFrame = await openSqlite(memorySource(chatBytes), { wal: memorySource(walBytes.subarray(0, walBytes.length - 100)) });
  check('wal: a -wal with a part frame at its end is flagged as cut short', partFrame.walStats.cutShort === true, JSON.stringify(partFrame.walStats));
  // a damaged database file stays an error even when the -wal holds page 1
  const badFile = chatBytes.slice();
  badFile[2] ^= 0xff;
  check('wal: a damaged database file is still an error with a -wal', await throwsError(
    () => openSqlite(memorySource(badFile), { wal: memorySource(walBytes) }), 'not a SQLite'));
}
// small cases written by sqlite3; the answer for each is what sqlite3 itself read (expected.walCases)
{
  const caseDb = async (name, withWal) => openSqlite(memorySource(readBytes('fixture-out/wal-cases/' + name + '.sqlite')),
    withWal ? { wal: memorySource(readBytes('fixture-out/wal-cases/' + name + '.sqlite-wal')) } : {});
  const C = expected.walCases;
  let db = await caseDb('only-wal', true);
  let rows = await rowsOf(db, 'T');
  let maxV = rows.map((r) => r.V).sort().pop();
  check('wal case: a table that exists only in the -wal (page 1 from the -wal, page size 1024)',
    same([[rows.length, maxV]], C['only-wal'].rows) && db.pageSize === 1024, JSON.stringify([rows.length, maxV]));
  check('wal case: without the -wal the table does not exist', C['only-wal'].aloneRows === null &&
    await throwsError(async () => rowsOf(await caseDb('only-wal', false), 'T'), 'not found'));
  db = await caseDb('uncommitted', true);
  rows = await rowsOf(db, 'T');
  check('wal case: frames of a transaction that never committed are ignored',
    same([[rows.length, Math.max(...rows.map((r) => r.Z_PK))]], C.uncommitted.rows) && db.walStats.ignoredFrames > 0,
    JSON.stringify([rows.length, db.walStats]));
  db = await caseDb('restarted', true);
  rows = await rowsOf(db, 'T');
  check('wal case: after a checkpoint, frames with old salts are ignored and the newest edit wins',
    same([[rows.find((r) => r.Z_PK === 1).V]], C.restarted.rows) && db.walStats.ignoredFrames > 0,
    JSON.stringify([rows.find((r) => r.Z_PK === 1).V, db.walStats]));
  db = await caseDb('restarted', false);
  rows = await rowsOf(db, 'T');
  check('wal case: the file alone holds the checkpointed version', same([[rows.find((r) => r.Z_PK === 1).V]], C.restarted.aloneRows));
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

// ---- chat media list ----
const result = await listChatMedia(getSource);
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
check('wal: the list replays the -wal', result.stats.wal === 'replayed' && result.stats.walPages > 0, JSON.stringify(result.stats));
check('wal: the media of the chat that exists only in the -wal is listed',
  W.walOnlyItems > 0 && result.items.filter((i) => i.chatId === W.walChatId).length === W.walOnlyItems,
  String(result.items.filter((i) => i.chatId === W.walChatId).length));
check('wal: the chat renamed in the -wal shows its newest name', result.items.some((i) => i.chatName === W.newName) &&
  !result.items.some((i) => i.chatName === W.oldName));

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
{
  // the -wal is listed in the index but its file is not in the backup folder: a loud warning, never silence
  const noWal = await listChatMedia(async (path) => (path === walEntry.backupPath ? null : backupSource(path)));
  check('wal: a -wal that is listed but absent gives a warning', noWal.warnings.length === 1 && noWal.stats.wal === 'unreadable' &&
    /newest messages may be missing/.test(noWal.warnings[0]), JSON.stringify(noWal.warnings));
  check('wal: without the -wal the newest chat and name are missing, as the warning says',
    !noWal.items.some((i) => i.chatName === W.newName || i.chatId === W.walChatId) &&
    noWal.items.some((i) => i.chatName === W.oldName),
    JSON.stringify([...new Set(noWal.items.map((i) => i.chatName))].length));
  // a damaged -wal: the same warning, and the rest of the list still works
  const walBytes = readBytes('fixture-out/backup/' + walEntry.backupPath).slice();
  walBytes[0] ^= 0xff;
  const bad = await listChatMedia(async (path) => (path === walEntry.backupPath ? memorySource(walBytes) : backupSource(path)));
  check('wal: a damaged -wal gives a warning and the rest is listed', bad.warnings.length === 1 && bad.stats.wal === 'unreadable' &&
    bad.items.length === noWal.items.length, JSON.stringify(bad.warnings));
  // a -wal whose read fails (a lost file, a decrypt error) gives the same warning
  const fails = await listChatMedia(async (path) => {
    if (path === walEntry.backupPath) throw new Error('read failed');
    return backupSource(path);
  });
  check('wal: a -wal that cannot be read gives a warning', fails.warnings.length === 1 && fails.stats.wal === 'unreadable',
    JSON.stringify(fails.warnings));
  // the database is in WAL mode but the index lists no -wal at all (left out of the backup, or removed
  // after a checkpoint: the reader cannot tell): a warning of its own
  const indexNoWal = readBytes('fixture-out/manifest-without-wal.db');
  const absent = await listChatMedia(async (path) => (path === 'Manifest.db' ? memorySource(indexNoWal) : backupSource(path)));
  check('wal: WAL mode with no -wal in the index gives a warning', absent.warnings.length === 1 && absent.stats.wal === 'absent' &&
    /lists no ChatStorage.sqlite-wal/.test(absent.warnings[0]), JSON.stringify([absent.stats.wal, absent.warnings]));
  check('wal: and the list is what the database file alone holds', !absent.items.some((i) => i.chatId === W.walChatId));
}
check('no Manifest.db gives a clear error', await throwsError(() => listChatMedia(async () => null), 'Manifest.db'));

out(total - failures + ' of ' + total + ' checks passed');
if (failures > 0) throw new Error(failures + ' check(s) failed');
