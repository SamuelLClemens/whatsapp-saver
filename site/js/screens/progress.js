// Progress screen: list the media, let the person tick the kinds, then save with a cancel button.
// Names and content are only passed on to the writer in lib/save.js. Counts are the only thing kept.
import { el, arrive, button, linkButton, setMessage, makeThrottle, fmtBytes, fmtCount, plural } from '../lib/dom.js';
import { session, clearBackup } from '../lib/session.js';
import { headingWithIcon } from '../lib/icons.js';
import { listChatMedia, proposeOutputNames } from '../backup/chat-media.js';
import { canPickFolder, chooseFolderWriter, ensureNamesMarker, createZipWriter, ZIP_PART_BYTES, SaveAborted } from '../lib/save.js';
import { verifyFolder } from '../lib/report.js';
import { T } from '../strings.js';

const KINDS = [
  { id: 'photo', label: T.progress_photos, on: true },
  { id: 'video', label: T.progress_videos, on: true },
  { id: 'audio', label: T.progress_voice_notes_and_audio, on: true },
  { id: 'document', label: T.progress_documents, on: true },
  { id: 'other', label: T.progress_other_files, on: false },
];
const BAR_MS = 250;   // how often the bar moves
const LIVE_MS = 3000; // how often the spoken progress line changes

function reasonOf(e) {
  const n = e && e.name;
  if (n === 'DecryptError') return 'damaged';
  if (n === 'QuotaExceededError') return 'no room';
  if (n === 'NotAllowedError' || n === 'SecurityError') return 'blocked';
  return 'other';
}

/** Why the list could not be read: the heading and the text to show. The technical message is never shown. */
function readProblem(e) {
  const n = e && e.name;
  if (n === 'ChatDataError') {
    return e.code === 'absent'
      ? [T.progress_no_chat_media_found, T.progress_this_backup_does_not]
      : [T.progress_this_backup_is_not, T.progress_a_file_that_the];
  }
  if (['SqliteError', 'WalError', 'DecryptError', 'BackupFormatError', 'PlistError'].includes(n)) {
    return [T.progress_this_backup_could_not, T.progress_the_list_of_chats];
  }
  if (['NotAllowedError', 'SecurityError', 'NotReadableError', 'NotFoundError', 'ManifestError'].includes(n)) {
    return [T.progress_this_backup_could_not, T.progress_your_browser_lost_the];
  }
  return [T.progress_this_backup_could_not, T.progress_something_went_wrong_while];
}

export function render(root) {
  if (!session.backup) {
    location.hash = '#/pick';
    return;
  }
  root.append(el('h1', T.progress_looking_for_your_media));
  const wait = el('div');
  const bar = document.createElement('progress');
  bar.setAttribute('aria-label', T.progress_reading_the_backup);
  const text = el('p', T.progress_reading_the_list_of);
  text.setAttribute('role', 'status');
  wait.append(bar, text);
  root.append(wait);

  const token = {};
  render.current = token;
  listChatMedia(session.backup.getSource).then(
    (listing) => {
      if (render.current !== token) return;
      session.listing = listing;
      wait.remove();
      root.querySelector('h1').textContent = T.progress_choose_what_to_save;
      showChoice(root, listing);
    },
    (e) => {
      if (render.current !== token) return;
      wait.remove();
      const [title, text] = readProblem(e);
      root.querySelector('h1').textContent = title;
      const m = el('p');
      setMessage(m, text, 'error');
      m.setAttribute('role', 'alert');
      const a = el('div', null, 'actions');
      a.append(linkButton(T.progress_choose_another_folder, '#/pick'));
      root.append(m, a);
    },
  );
}

function showChoice(root, listing) {
  const items = listing.items;
  // names for every item at once, so a choice of kinds never changes a name (a second run then matches)
  const names = proposeOutputNames(items, { timeZone: 'local' });
  const total = {};
  for (const k of KINDS) total[k.id] = { n: 0, bytes: 0 };
  for (const it of items) {
    const t = total[it.kind] || total.other;
    t.n++;
    t.bytes += it.size;
  }

  root.append(el('p', T.progress_folder + session.folderName + (session.backup.encrypted ? T.progress_password_protected : '')));
  if (listing.warnings.length) {
    // The chat database's newest part (its write-ahead log) could not be read, or is not in the
    // backup at all (docs/wal.md). Either way the list may be short, so say it plainly.
    const w = el('p');
    w.id = 'wal-warning';
    setMessage(w, listing.stats.wal === 'absent'
      ? T.progress_this_backup_does_not_2
      : T.progress_some_of_the_newest, 'error');
    w.setAttribute('role', 'alert');
    root.append(w);
  }
  const card = el('section', null, 'card');
  card.append(headingWithIcon('h2', T.progress_what_was_found, 'folder'));
  const rows = el('ul', null, 'kinds');
  const boxes = {};
  for (const k of KINDS) {
    if (total[k.id].n === 0 && !k.on) continue;
    const li = el('li');
    const label = el('label');
    const box = document.createElement('input');
    box.type = 'checkbox';
    box.checked = k.on && total[k.id].n > 0;
    box.disabled = total[k.id].n === 0;
    box.dataset.kind = k.id;
    boxes[k.id] = box;
    label.append(box, el('span', k.label, 'kind-name'),
      el('span', plural(total[k.id].n, T.common_file, T.common_files) + ', ' + fmtBytes(total[k.id].bytes), 'kind-count'));
    li.append(label);
    rows.append(li);
  }
  card.append(rows);
  root.append(card);

  const notes = [];
  const unsorted = items.filter((i) => i.date === null).length;
  if (unsorted) notes.push(plural(unsorted, T.common_file, T.common_files) + T.progress_cannot_be_matched_to);
  if (listing.missing.length) {
    notes.push(plural(listing.missing.length, T.progress_file_is, T.progress_files_are) + T.progress_listed_by_the_chat);
  }
  if (notes.length) {
    const n = el('section', null, 'note');
    for (const t of notes) n.append(el('p', t));
    root.append(n);
  }

  const summary = el('p', null, 'summary');
  summary.setAttribute('role', 'status');
  root.append(summary);

  const how = el('section', null, 'card');
  how.append(headingWithIcon('h2', T.progress_where_the_files_go, 'pick'));
  if (canPickFolder()) {
    how.append(el('p', T.progress_when_you_press_save));
  } else {
    how.append(el('p', T.progress_your_browser_cannot_write + Math.round(ZIP_PART_BYTES / (1024 * 1024)) + T.progress_mb_each_one_after));
  }
  how.append(el('p', T.dom_copies_no_password));
  root.append(how);

  const actions = el('div', null, 'actions');
  const save = button(T.progress_save);
  save.id = 'save';
  const back = linkButton(T.progress_choose_another_folder, '#/pick', 'secondary');
  actions.append(save, back);
  root.append(actions);
  const problem = el('p');
  problem.setAttribute('role', 'alert');
  problem.hidden = true;
  root.append(problem);

  function selected() {
    const kinds = new Set(KINDS.filter((k) => boxes[k.id] && boxes[k.id].checked).map((k) => k.id));
    const idx = [];
    let bytes = 0;
    items.forEach((it, i) => {
      if (kinds.has(it.kind) || (!total[it.kind] && kinds.has('other'))) {
        idx.push(i);
        bytes += it.size;
      }
    });
    return { idx, bytes };
  }
  function refresh() {
    const s = selected();
    summary.textContent = s.idx.length === 0 ? T.progress_nothing_is_ticked : plural(s.idx.length, T.common_file, T.common_files) + T.progress_will_be_saved + fmtBytes(s.bytes) + '.';
    save.textContent = s.idx.length === 0 ? T.progress_save : T.progress_save_2 + plural(s.idx.length, T.common_file, T.common_files);
    save.disabled = s.idx.length === 0;
  }
  for (const id of Object.keys(boxes)) boxes[id].addEventListener('change', refresh);
  refresh();

  save.addEventListener('click', async () => {
    const sel = selected();
    if (sel.idx.length === 0) return;
    setMessage(problem, '');
    let writer;
    try {
      writer = canPickFolder() ? await chooseFolderWriter() : createZipWriter();
    } catch (e) {
      if (e && e.name === 'AbortError') setMessage(problem, T.progress_no_folder_was_chosen);
      else setMessage(problem, T.progress_your_browser_did_not, 'error');
      return;
    }
    if (writer.kind === 'folder') {
      try {
        await ensureNamesMarker(writer.root);
      } catch (e) {
        if (e && e.name === 'NamesSchemeError') setMessage(problem, T.progress_this_folder_was_made, 'error');
        else setMessage(problem, T.progress_your_browser_did_not, 'error');
        return;
      }
    }
    if (!save.isConnected) return; // the person left while the folder was being chosen
    run(root, writer, sel, items, names);
  });
}

/** The question shown when the person leaves while a save runs. The save goes on until they choose to stop. */
function leaveQuestion(onStop) {
  const box = document.createElement('dialog');
  box.id = 'leave';
  box.className = 'ask';
  const title = el('h2', T.progress_stop_saving_question);
  title.id = 'leave-title';
  box.setAttribute('aria-labelledby', title.id);
  const keep = button(T.progress_keep_saving);
  keep.id = 'leave-keep';
  const stop = button(T.progress_stop_saving, 'secondary');
  stop.id = 'leave-stop';
  keep.addEventListener('click', () => box.close());
  stop.addEventListener('click', () => { box.close(); onStop(); });
  const actions = el('div', null, 'actions');
  actions.append(keep, stop);
  box.append(title, el('p', T.progress_the_saving_is_not), actions);
  return box;
}

/** Ends a stopped run. Files in a ZIP that was not finished are lost with it, so they do not count as saved. */
function dropUnfinished(writer, result) {
  const left = writer.abort();
  if (!left) return; // a folder: every file that was saved is there
  result.parts = left.parts;
  result.saved -= left.files;
  result.bytes -= left.bytes;
}

async function run(root, writer, sel, items, names) {
  root.replaceChildren();
  root.append(el('h1', T.progress_saving_your_files));
  const bar = document.createElement('progress');
  bar.setAttribute('aria-label', T.progress_files_saved);
  bar.max = sel.idx.length;
  bar.value = 0;
  // ZS-DONE1: one counter on the screen, painted with the bar. Screen readers hear a calmer copy of it (`said`).
  const count = el('p', null, 'live');
  count.id = 'count';
  count.setAttribute('aria-hidden', 'true');
  const said = el('p', null, 'sr-only');
  said.setAttribute('role', 'status');
  said.setAttribute('aria-live', 'polite');
  const cancel = button(T.progress_cancel, 'secondary');
  cancel.id = 'cancel';
  root.append(bar, count, said, el('p', T.progress_keep_this_page_open), cancel);
  const tell = (text) => { count.textContent = text; said.textContent = text; };
  arrive(root);

  const ctl = new AbortController();
  const result = { saved: 0, skipped: 0, failed: 0, cancelled: false, total: sel.idx.length, bytes: 0, reasons: {}, kind: writer.kind, encrypted: session.backup.encrypted, folderName: '', parts: 0, verify: null };
  const handled = []; // { path, backupPath } of every file now in the folder, for the check at the end
  const stop = () => ctl.abort();
  const stopNow = () => { cancel.disabled = true; tell(T.progress_stopping); stop(); };
  cancel.addEventListener('click', stopNow);
  const ask = leaveQuestion(stopNow);
  root.append(ask);
  session.askLeave = () => { if (!ask.open && !ctl.signal.aborted) ask.showModal(); };
  const warn = (ev) => { ev.preventDefault(); ev.returnValue = ''; };
  window.addEventListener('beforeunload', warn);

  const barGate = makeThrottle(BAR_MS);
  const liveGate = makeThrottle(LIVE_MS);
  let done = 0;
  let doneBytes = 0;
  const totalBytes = sel.bytes;
  function paint(force) {
    if (ctl.signal.aborted) return; // the stopping line stays until the screen changes
    if (!barGate(force)) return;
    bar.value = done;
    const text = T.progress_handled + fmtCount(done) + T.common_of + fmtCount(result.total) + T.progress_files + fmtBytes(doneBytes) + T.common_of + fmtBytes(totalBytes) + '.' +
      (result.failed ? ' ' + plural(result.failed, T.common_problem, T.common_problems) + '.' : '');
    count.textContent = text;
    if (liveGate(force)) said.textContent = text;
  }
  paint(true);

  try {
    for (let n = 0; n < sel.idx.length; n++) {
      if (ctl.signal.aborted) break;
      const i = sel.idx[n];
      const item = items[i];
      try {
        const source = await session.backup.getSource(item.backupPath);
        if (!source) throw new Error('missing');
        const r = await writer.add(names[i], source, { signal: ctl.signal, date: item.date });
        if (r.path) handled.push({ path: r.path, backupPath: item.backupPath });
        if (r.status === 'skipped') result.skipped++;
        else {
          result.saved++;
          result.bytes += item.size;
        }
      } catch (e) {
        if (e instanceof SaveAborted || ctl.signal.aborted) break;
        result.failed++;
        const why = reasonOf(e);
        result.reasons[why] = (result.reasons[why] || 0) + 1;
      }
      done++;
      doneBytes += item.size;
      paint(false);
      if (n % 25 === 24) await new Promise((r) => setTimeout(r)); // let the page breathe
    }
    result.cancelled = ctl.signal.aborted;
    if (result.cancelled) dropUnfinished(writer, result);
    else {
      tell(T.progress_finishing);
      const f = await writer.finish();
      result.folderName = f.folderName || '';
      result.parts = f.parts || 0;
      if (writer.kind === 'folder' && handled.length) {
        // Read every copy again from the disk and from the backup and compare (docs/PLAN.md, ZS-DEL1).
        root.querySelector('h1').textContent = T.progress_checking_your_copies;
        bar.setAttribute('aria-label', T.progress_copies_checked);
        bar.max = handled.length;
        bar.value = 0;
        tell(T.progress_reading_every_saved_file);
        try {
          result.verify = await verifyFolder(writer.root, handled, {
            signal: ctl.signal,
            getSource: session.backup.getSource,
            onProgress: (n, of) => { bar.value = n; count.textContent = fmtCount(n) + T.common_of + fmtCount(of) + T.common_files_checked + '.'; },
          });
        } catch (e) {
          result.verify = { checked: handled.length, ok: 0, mismatched: 0, unreadable: 0, reportWritten: false, stopped: true };
        }
        result.verify.notIncluded = items.length - sel.idx.length; // backup files whose kind was not ticked
      }
    }
  } catch (e) {
    result.cancelled = true; // the writer itself failed: stop and report what was done
    const why = reasonOf(e);
    result.reasons[why] = (result.reasons[why] || 0) + 1;
    dropUnfinished(writer, result);
  } finally {
    session.askLeave = null;
    window.removeEventListener('beforeunload', warn);
  }
  clearBackup(); // finished or stopped: an unlocked backup never stays open
  if (document.getElementById('cancel') !== cancel) return; // another screen took over
  session.result = result;
  location.hash = '#/done';
}
