// Progress screen: list the media, let the person tick the kinds, then save with a cancel button.
// Names and content are only passed on to the writer in lib/save.js. Counts are the only thing kept.
import { el, button, linkButton, setMessage, makeThrottle, fmtBytes, fmtCount, plural } from '../lib/dom.js';
import { session, clearBackup } from '../lib/session.js';
import { headingWithIcon } from '../lib/icons.js';
import { listChatMedia, proposeOutputNames } from '../backup/chat-media.js';
import { canPickFolder, chooseFolderWriter, ensureNamesMarker, createZipWriter, ZIP_PART_BYTES, SaveAborted } from '../lib/save.js';
import { verifyFolder } from '../lib/report.js';

const KINDS = [
  { id: 'photo', label: 'Photos', on: true },
  { id: 'video', label: 'Videos', on: true },
  { id: 'audio', label: 'Voice notes and audio', on: true },
  { id: 'document', label: 'Documents', on: true },
  { id: 'other', label: 'Other files', on: false },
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

export function render(root) {
  if (!session.backup) {
    location.hash = '#/pick';
    return;
  }
  root.append(el('h1', 'Looking for your media'));
  const wait = el('div');
  const bar = document.createElement('progress');
  bar.setAttribute('aria-label', 'Reading the backup');
  const text = el('p', 'Reading the list of files in the backup. A big backup can take a few minutes.');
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
      root.querySelector('h1').textContent = 'Choose what to save';
      showChoice(root, listing);
    },
    () => {
      if (render.current !== token) return;
      wait.remove();
      root.querySelector('h1').textContent = 'No chat media found';
      const m = el('p');
      setMessage(m, 'This backup does not seem to hold chat-app data, or it could not be read. Check that the chat app is installed on this iPhone and that the backup has finished.', 'error');
      m.setAttribute('role', 'alert');
      const a = el('div', null, 'actions');
      a.append(linkButton('Choose another folder', '#/pick'));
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

  root.append(el('p', 'Folder: ' + session.folderName + (session.backup.encrypted ? ' (password protected)' : '')));
  if (listing.warnings.length) {
    // The chat database's newest part (its write-ahead log) could not be read, or is not in the
    // backup at all (docs/wal.md). Either way the list may be short, so say it plainly.
    const w = el('p');
    w.id = 'wal-warning';
    setMessage(w, listing.stats.wal === 'absent'
      ? 'This backup does not include the file where the chat app keeps its newest messages, so media from recent days may be missing from this list. Making a new backup with Finder and choosing the new folder may help. You can still save what is listed here.'
      : 'Some of the newest messages in this backup could not be read, so media from recent days may be missing from this list. To get them, make a new backup with Finder and choose the new folder. You can still save what is listed here.', 'error');
    w.setAttribute('role', 'alert');
    root.append(w);
  }
  const card = el('section', null, 'card');
  card.append(headingWithIcon('h2', 'What was found', 'folder'));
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
      el('span', plural(total[k.id].n, 'file', 'files') + ', ' + fmtBytes(total[k.id].bytes), 'kind-count'));
    li.append(label);
    rows.append(li);
  }
  card.append(rows);
  root.append(card);

  const notes = [];
  const unsorted = items.filter((i) => i.date === null).length;
  if (unsorted) notes.push(plural(unsorted, 'file', 'files') + ' cannot be matched to a chat. They go in a folder called Unsorted.');
  if (listing.missing.length) {
    notes.push(plural(listing.missing.length, 'file is', 'files are') + ' listed by the chat app but not in the backup. They were probably deleted from the phone or never downloaded, and cannot be saved.');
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
  how.append(headingWithIcon('h2', 'Where the files go', 'pick'));
  if (canPickFolder()) {
    how.append(el('p', 'When you press Save, your browser asks you to choose a folder. Make a new empty folder first, for example "Zimsaved media" on your Desktop, and choose it. The files go in one folder per chat, then one folder per month. Nothing in your backup is changed.'));
  } else {
    how.append(el('p', 'Your browser cannot write into a folder, so the files are downloaded as ZIP files of about ' + Math.round(ZIP_PART_BYTES / (1024 * 1024)) + ' MB each, one after another. Your browser may ask whether this page may download several files: say yes. Open each ZIP when it has finished.'));
  }
  root.append(how);

  const actions = el('div', null, 'actions');
  const save = button('Save');
  save.id = 'save';
  const back = linkButton('Choose another folder', '#/pick', 'secondary');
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
    summary.textContent = s.idx.length === 0 ? 'Nothing is ticked.' : plural(s.idx.length, 'file', 'files') + ' will be saved, ' + fmtBytes(s.bytes) + '.';
    save.textContent = s.idx.length === 0 ? 'Save' : 'Save ' + plural(s.idx.length, 'file', 'files');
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
      if (e && e.name === 'AbortError') setMessage(problem, 'No folder was chosen. Press Save again when you are ready.');
      else setMessage(problem, 'Your browser did not allow that folder. Make a new empty folder (for example on the Desktop) and choose it.', 'error');
      return;
    }
    if (writer.kind === 'folder') {
      try {
        await ensureNamesMarker(writer.root);
      } catch (e) {
        if (e && e.name === 'NamesSchemeError') setMessage(problem, 'This folder was made by a different version of Zimsaved, so nothing was saved, to keep its names in order. Choose a new empty folder, or update this page and try again.', 'error');
        else setMessage(problem, 'Your browser did not allow that folder. Make a new empty folder (for example on the Desktop) and choose it.', 'error');
        return;
      }
    }
    run(root, writer, sel, items, names);
  });
}

async function run(root, writer, sel, items, names) {
  root.replaceChildren();
  root.append(el('h1', 'Saving your files'));
  const bar = document.createElement('progress');
  bar.setAttribute('aria-label', 'Files saved');
  bar.max = sel.idx.length;
  bar.value = 0;
  const live = el('p');
  live.setAttribute('role', 'status');
  live.setAttribute('aria-live', 'polite');
  const detail = el('p', null, 'hint');
  detail.setAttribute('aria-hidden', 'true');
  const cancel = button('Cancel', 'secondary');
  cancel.id = 'cancel';
  root.append(bar, live, detail, el('p', 'Keep this page open until it says it is finished. You can cancel at any time; what is saved stays saved.'), cancel);

  const ctl = new AbortController();
  const result = { saved: 0, skipped: 0, failed: 0, cancelled: false, total: sel.idx.length, bytes: 0, reasons: {}, kind: writer.kind, folderName: '', parts: 0, verify: null };
  const handled = []; // { path, backupPath } of every file now in the folder, for the check at the end
  const stop = () => ctl.abort();
  cancel.addEventListener('click', () => { cancel.disabled = true; live.textContent = 'Stopping.'; stop(); });
  const leave = () => ctl.abort(); // leaving this page ends the run
  const warn = (ev) => { ev.preventDefault(); ev.returnValue = ''; };
  window.addEventListener('hashchange', leave, { once: true });
  window.addEventListener('beforeunload', warn);

  const barGate = makeThrottle(BAR_MS);
  const liveGate = makeThrottle(LIVE_MS);
  let done = 0;
  let doneBytes = 0;
  const totalBytes = sel.bytes;
  function paint(force) {
    if (barGate(force)) {
      bar.value = done;
      detail.textContent = fmtCount(done) + ' of ' + fmtCount(result.total) + ' files, ' + fmtBytes(doneBytes) + ' of ' + fmtBytes(totalBytes);
    }
    if (liveGate(force)) {
      live.textContent = 'Handled ' + fmtCount(done) + ' of ' + fmtCount(result.total) + ' files.' + (result.failed ? ' ' + plural(result.failed, 'problem', 'problems') + '.' : '');
    }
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
    if (result.cancelled) writer.abort();
    else {
      live.textContent = 'Finishing.';
      const f = await writer.finish();
      result.folderName = f.folderName || '';
      result.parts = f.parts || 0;
      if (writer.kind === 'folder' && handled.length) {
        // Read every copy again from the disk and from the backup and compare (docs/PLAN.md, ZS-DEL1).
        root.querySelector('h1').textContent = 'Checking your copies';
        bar.setAttribute('aria-label', 'Copies checked');
        bar.max = handled.length;
        bar.value = 0;
        live.textContent = 'Reading every saved file again and comparing it with the backup.';
        try {
          result.verify = await verifyFolder(writer.root, handled, {
            signal: ctl.signal,
            getSource: session.backup.getSource,
            onProgress: (n, of) => { bar.value = n; detail.textContent = fmtCount(n) + ' of ' + fmtCount(of) + ' files checked'; },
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
    try { writer.abort(); } catch (_) { /* nothing to drop */ }
  } finally {
    window.removeEventListener('hashchange', leave);
    window.removeEventListener('beforeunload', warn);
  }
  if (document.getElementById('cancel') !== cancel) return; // the person left this page
  session.result = result;
  if (!result.cancelled) clearBackup();
  location.hash = '#/done';
}
