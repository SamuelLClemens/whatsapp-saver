// Lists the chat-app media saved on an iPhone, from a backup. Pure module: no DOM, no storage,
// no network. Input is a getSource(backupPath) function (see manifest.js). Output is a plain list.
//
// Assumptions about the format (docs/PLAN.md facts F1 and F2, listed in docs/slices/S3.md for the
// real-backup test to confirm): the domain below; ChatStorage.sqlite at the root of the domain;
// ZMEDIALOCALPATH is relative to the "Message/" folder of the domain; ZMESSAGEDATE is seconds
// since 2001-01-01. The chat database's "-wal" file is replayed when the backup holds it (docs/wal.md).

import { openSqlite, WalError } from './sqlite-read.js';
import { readManifest } from './manifest.js';

// The backup domain of the chat app. This identifier must match the backup exactly, so it keeps the app's real name.
export const WA_DOMAIN = 'AppDomainGroup-group.net.whatsapp.WhatsApp.shared';
const UNSORTED = 'Unsorted';
const APPLE_EPOCH_OFFSET = 978307200; // seconds from 1970-01-01 to 2001-01-01
const MEDIA_PREFIX = 'Message/Media/';

const KIND_BY_EXT = {
  photo: ['jpg', 'jpeg', 'png', 'heic', 'heif', 'gif', 'webp'],
  video: ['mp4', 'mov', 'm4v', '3gp', 'avi'],
  audio: ['opus', 'm4a', 'mp3', 'aac', 'ogg', 'wav', 'amr', 'caf'],
  document: ['pdf', 'doc', 'docx', 'xls', 'xlsx', 'ppt', 'pptx', 'txt', 'rtf', 'csv', 'odt'],
};
const KIND_LOOKUP = {};
for (const kind of Object.keys(KIND_BY_EXT)) for (const e of KIND_BY_EXT[kind]) KIND_LOOKUP[e] = kind;

function extOf(path) {
  const name = path.slice(path.lastIndexOf('/') + 1);
  const dot = name.lastIndexOf('.');
  return dot > 0 ? name.slice(dot + 1).toLowerCase() : '';
}

/** photo, video, audio, document or other, by file extension. */
export function kindOf(path) {
  return KIND_LOOKUP[extOf(path)] || 'other';
}

function normalizeLocalPath(p) {
  let s = String(p).replace(/^\/+/, '');
  if (!s.startsWith('Message/')) s = 'Message/' + s;
  return s;
}

function compareItems(a, b) {
  if (a.chatName !== b.chatName) return a.chatName < b.chatName ? -1 : 1;
  const da = a.date === null ? 0 : a.date;
  const db = b.date === null ? 0 : b.date;
  if (da !== db) return da < db ? -1 : 1;
  return a.relativePath < b.relativePath ? -1 : a.relativePath > b.relativePath ? 1 : 0;
}

/** The chat database cannot be opened. code: 'absent' (the backup has none) or 'incomplete' (listed, but its file is missing). */
class ChatDataError extends Error {
  constructor(code, message) {
    super(message);
    this.name = 'ChatDataError';
    this.code = code;
  }
}

/**
 * Find every chat-app media file in the backup.
 * Returns { items, missing, warnings, stats }.
 *  items:   { backupPath, relativePath, chatName, chatId, date, kind, size }
 *           date is a JS timestamp in ms (null for files no message references, which go to "Unsorted").
 *  missing: media rows whose file cannot be read: same fields plus reason
 *           ("not-in-manifest" or "file-absent"), without backupPath and size when not known.
 *  warnings: technical lines; any warning means the newest messages may be missing from the list
 *           (the WAL is unreadable, or not in the backup at all). The page shows one plain note.
 *  stats.wal: "none" (not in WAL mode, no -wal), "replayed", "unreadable" (listed, but missing or
 *           damaged) or "absent" (WAL mode, but no -wal listed); stats.walFrames and stats.walPages
 *           count what the WAL added (counts only).
 */
export async function listChatMedia(getSource) {
  const manifest = await readManifest(getSource, WA_DOMAIN);
  const byPath = new Map();
  for (const e of manifest.entries) if (e.flags === 1) byPath.set(e.relativePath, e);

  const chatEntry = byPath.get('ChatStorage.sqlite');
  if (!chatEntry) throw new ChatDataError('absent', 'ChatStorage.sqlite is not in the chat-app part of this backup');
  const chatSource = await getSource(chatEntry.backupPath);
  if (!chatSource) throw new ChatDataError('incomplete', 'ChatStorage.sqlite is listed in the backup but its file is missing');

  // The newest messages may live only in the write-ahead log. Replay it; if it is listed but cannot
  // be read, open the database alone and say so (never a silent short list).
  const warnings = [];
  let walState = 'none';
  let db = null;
  const walEntry = byPath.get('ChatStorage.sqlite-wal');
  if (walEntry) {
    let walSource = null;
    let problem = '';
    try {
      walSource = await getSource(walEntry.backupPath);
      if (!walSource) problem = 'ChatStorage.sqlite-wal is listed in the backup but its file is missing';
    } catch (e) {
      problem = 'ChatStorage.sqlite-wal could not be read (' + (e && e.name) + ')';
    }
    if (walSource) {
      try {
        db = await openSqlite(chatSource, { wal: walSource });
        walState = 'replayed';
        // Whole frames only: a last frame that stops part way means the copy was cut short.
        if (db.walStats && db.walStats.cutShort) warnings.push('ChatStorage.sqlite-wal ends part way through a frame: the copy looks cut short; the newest messages may be missing.');
      } catch (e) {
        if (!(e instanceof WalError) && !(e && e.name === 'DecryptError')) throw e;
        problem = 'ChatStorage.sqlite-wal could not be read: ' + e.message;
      }
    }
    if (problem) {
      walState = 'unreadable';
      warnings.push(problem + '; the newest messages may be missing.');
    }
  }
  if (!db) db = await openSqlite(chatSource);
  if (!walEntry && db.walMode) {
    // The header says WAL mode but the backup lists no -wal: it may have been checkpointed and
    // removed, or left out of the backup. The reader cannot tell which, so it says so (docs/wal.md).
    walState = 'absent';
    warnings.push('ChatStorage.sqlite is in WAL mode but the backup lists no ChatStorage.sqlite-wal; the newest messages may be missing.');
  }

  // 1. media rows
  const mediaRows = [];
  const messageIds = new Set();
  for await (const r of db.rows('ZWAMEDIAITEM', { columns: ['ZMESSAGE', 'ZMEDIALOCALPATH'] })) {
    mediaRows.push({ message: r.ZMESSAGE, localPath: r.ZMEDIALOCALPATH });
    if (r.ZMESSAGE !== null) messageIds.add(r.ZMESSAGE);
  }
  // 2. only the messages those rows point at
  const messages = new Map();
  for await (const r of db.rows('ZWAMESSAGE', { columns: ['ZCHATSESSION', 'ZMESSAGEDATE'] })) {
    if (messageIds.has(r.rowid)) messages.set(r.rowid, { session: r.ZCHATSESSION, date: r.ZMESSAGEDATE });
  }
  // 3. chats
  const chats = new Map();
  for await (const r of db.rows('ZWACHATSESSION', { columns: ['ZCONTACTJID', 'ZPARTNERNAME'] })) {
    const jid = r.ZCONTACTJID === null ? null : String(r.ZCONTACTJID);
    const name = r.ZPARTNERNAME === null || r.ZPARTNERNAME === '' ? jid : String(r.ZPARTNERNAME);
    chats.set(r.rowid, { id: jid, name: name || UNSORTED });
  }

  const items = [];
  const missing = [];
  const referenced = new Set();
  const stats = {
    mediaRows: mediaRows.length, noLocalPath: 0, unreferenced: 0, unreferencedAbsent: 0, wal: walState,
    walFrames: db.wal ? db.walStats.committedFrames : 0, walPages: db.wal ? db.walStats.pages : 0,
  };

  for (const m of mediaRows) {
    if (m.localPath === null || m.localPath === '') {
      stats.noLocalPath++; // media that was never downloaded to the phone
      continue;
    }
    const relativePath = normalizeLocalPath(m.localPath);
    const msg = messages.get(m.message);
    const chat = msg ? chats.get(msg.session) : undefined;
    const base = {
      relativePath,
      chatName: chat ? chat.name : UNSORTED,
      chatId: chat ? chat.id : null,
      date:
        msg && typeof msg.date === 'number' ? Math.round((msg.date + APPLE_EPOCH_OFFSET) * 1000) : null,
      kind: kindOf(relativePath),
    };
    const entry = byPath.get(relativePath);
    if (!entry) {
      missing.push({ ...base, reason: 'not-in-manifest' });
      continue;
    }
    referenced.add(relativePath);
    const src = await getSource(entry.backupPath);
    if (!src) {
      missing.push({ ...base, reason: 'file-absent' });
      continue;
    }
    items.push({ backupPath: entry.backupPath, ...base, size: src.size });
  }

  // 4. media files in the backup that no message references
  for (const e of manifest.entries) {
    if (e.flags !== 1 || !e.relativePath.startsWith(MEDIA_PREFIX) || referenced.has(e.relativePath)) continue;
    const src = await getSource(e.backupPath);
    if (!src) {
      stats.unreferencedAbsent++;
      continue;
    }
    stats.unreferenced++;
    items.push({
      backupPath: e.backupPath,
      relativePath: e.relativePath,
      chatName: UNSORTED,
      chatId: null,
      date: null,
      kind: kindOf(e.relativePath),
      size: src.size,
    });
  }

  items.sort(compareItems);
  missing.sort(compareItems);
  return { items, missing, warnings, stats };
}

// ---- output names ----

/** Replace characters that are unsafe in a file or folder name on Mac, Windows and Linux. */
export function safeName(s, limit) {
  let out = '';
  for (const c of String(s)) out += '\\/:*?"<>|'.includes(c) || c.charCodeAt(0) < 32 ? '_' : c;
  if (limit) out = [...out].slice(0, limit).join('');
  out = out.replace(/^ +/, '').replace(/[. ]+$/, '').replace(/^ +/, '');
  return out === '' || out === '.' || out === '..' ? '_' : out;
}

const pad = (n, w = 2) => String(n).padStart(w, '0');

/**
 * Propose "Chat name/YYYY-MM/YYYY-MM-DD HH.MM.SS.ext" for each item (same order as the input).
 * Files with no date (chat "Unsorted") keep their own name: "Unsorted/<original name>".
 * Duplicates are numbered " (2)", " (3)", compared without regard to case (Mac and Windows).
 * options.timeZone: 'utc' (default, deterministic) or 'local' (the person's own clock).
 */
export function proposeOutputNames(items, options = {}) {
  const local = options.timeZone === 'local';
  const taken = new Set();
  return items.map((item) => {
    const file = item.relativePath.slice(item.relativePath.lastIndexOf('/') + 1);
    const ext = extOf(file);
    const dot = ext ? '.' + ext : '';
    let stem;
    if (item.date === null) {
      const d = file.lastIndexOf('.');
      stem = 'Unsorted/' + safeName(d > 0 ? file.slice(0, d) : file);
    } else {
      const d = new Date(item.date);
      const Y = local ? d.getFullYear() : d.getUTCFullYear();
      const M = local ? d.getMonth() + 1 : d.getUTCMonth() + 1;
      const D = local ? d.getDate() : d.getUTCDate();
      const h = local ? d.getHours() : d.getUTCHours();
      const mi = local ? d.getMinutes() : d.getUTCMinutes();
      const s = local ? d.getSeconds() : d.getUTCSeconds();
      stem = safeName(item.chatName, 100) + '/' + pad(Y, 4) + '-' + pad(M) + '/' +
        pad(Y, 4) + '-' + pad(M) + '-' + pad(D) + ' ' + pad(h) + '.' + pad(mi) + '.' + pad(s);
    }
    let name = stem + dot;
    for (let n = 2; taken.has(name.toLowerCase()); n++) name = stem + ' (' + n + ')' + dot;
    taken.add(name.toLowerCase());
    return name;
  });
}
