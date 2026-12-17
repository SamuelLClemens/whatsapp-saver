// Pick screen: choose the backup folder, ask for the password when the backup is encrypted, open it.
// The password lives only in this file's submit handler: read from the field and encoded to bytes in one
// step, the field is emptied at once, the bytes go to openBackup and are zeroed when it ends (docs/password.md).
// It is never stored, put in the URL, logged or in an error text. The page says "not stored", not "erased":
// the one string the browser hands over when the field is read cannot be wiped, only dropped at once.
import { el, button, linkButton, setMessage, makeThrottle, plural } from '../lib/dom.js';
import { session, clearBackup } from '../lib/session.js';
import { headingWithIcon } from '../lib/icons.js';
import { blobSource } from '../backup/sqlite-read.js';
import { parsePlist } from '../backup/bplist.js';
import { openBackup, BackupFormatError, WrongPasswordError, KeybagError, DecryptError } from '../backup/decrypt.js';
import { T } from '../strings.js';

const MAX_PLIST = 16 * 1024 * 1024;

class PickError extends Error {} // a plain-words message for the person

// ---- raw sources: index by path, read nothing until asked ----

/** getRawSource over a directory handle (showDirectoryPicker). Looks each path up when asked. */
export function handleSource(root) {
  const dirs = new Map();
  async function dirOf(parts) {
    let d = root;
    let path = '';
    for (const p of parts) {
      path += '/' + p;
      let next = dirs.get(path);
      if (!next) {
        next = await d.getDirectoryHandle(p);
        dirs.set(path, next);
      }
      d = next;
    }
    return d;
  }
  return async function getRawSource(path) {
    const parts = path.split('/');
    const name = parts.pop();
    try {
      const fh = await (await dirOf(parts)).getFileHandle(name);
      return blobSource(await fh.getFile());
    } catch (e) {
      if (e.name === 'NotFoundError' || e.name === 'TypeMismatchError') return null;
      throw e;
    }
  };
}

/** A folder that holds one backup folder: use that one. Looks one level down, at most 200 entries. */
async function enterBackupFolder(root) {
  if (await handleSource(root)('Manifest.db')) return root;
  const found = [];
  let seen = 0;
  for await (const entry of root.values()) {
    if (++seen > 200) break;
    if (entry.kind !== 'directory') continue;
    try {
      await entry.getFileHandle('Manifest.db');
      found.push(entry);
    } catch (_) { /* not a backup folder */ }
  }
  if (found.length > 1) throw new PickError(T.pick_this_folder_holds_more);
  return found.length === 1 ? found[0] : root;
}

/** getRawSource over a FileList from <input webkitdirectory>. Paths are indexed, no file is opened. */
function fileListSource(files) {
  const all = new Map();
  for (const f of files) {
    const rel = f.webkitRelativePath || '';
    const cut = rel.indexOf('/');
    if (cut > 0) all.set(rel.slice(cut + 1), f);
  }
  let prefix = '';
  if (!all.has('Manifest.db')) {
    const hits = new Set();
    for (const k of all.keys()) {
      const i = k.indexOf('/');
      if (i > 0 && k.indexOf('/', i + 1) < 0 && k.slice(i + 1) === 'Manifest.db') hits.add(k.slice(0, i + 1));
    }
    if (hits.size > 1) throw new PickError(T.pick_this_folder_holds_more);
    if (hits.size === 1) prefix = [...hits][0];
  }
  return {
    count: all.size,
    async getRawSource(path) {
      const f = all.get(prefix + path);
      return f ? blobSource(f) : null;
    },
  };
}

// ---- opening ----

async function isEncrypted(getRaw) {
  const plist = await getRaw('Manifest.plist');
  if (!plist) return false;
  if (plist.size > MAX_PLIST) throw new PickError(T.pick_this_folder_is_not);
  let value;
  try {
    value = parsePlist(await plist.read(0, plist.size));
  } catch (_) {
    throw new PickError(T.pick_this_folder_is_not);
  }
  return !!value && value.IsEncrypted === true;
}

function explain(e) {
  if (e instanceof PickError) return e.message;
  if (e instanceof WrongPasswordError) return T.pick_that_password_did_not;
  if (e instanceof BackupFormatError) return T.pick_this_folder_is_not_2;
  if (e instanceof KeybagError || e instanceof DecryptError) return T.pick_the_backup_could_not;
  if (e && (e.name === 'NotAllowedError' || e.name === 'SecurityError' || e.name === 'NotReadableError')) {
    return T.pick_your_browser_could_not;
  }
  return T.pick_the_folder_could_not;
}

export function render(root) {
  clearBackup();
  session.result = null;
  root.append(
    el('h1', T.pick_choose_your_backup_folder),
    el('p', T.pick_choose_the_iphone_backup),
  );
  const guideLink = el('p');
  const a = el('a', T.pick_how_to_make_and);
  a.href = '#/guide';
  guideLink.append(a);
  root.append(guideLink);

  const status = el('p');
  status.setAttribute('role', 'status');
  status.hidden = true;
  const alert = el('p');
  alert.setAttribute('role', 'alert');
  alert.hidden = true;

  // folder choice
  const choose = el('section', null, 'card');
  choose.append(headingWithIcon('h2', T.pick_step_1_the_folder, 'folder'));
  const actions = el('div', null, 'actions');
  const input = document.createElement('input');
  input.type = 'file';
  input.id = 'folder-input';
  input.className = 'sr-only';
  input.setAttribute('webkitdirectory', '');
  input.multiple = true;
  const label = el('label', null, (typeof window.showDirectoryPicker === 'function' ? 'btn secondary' : 'btn'));
  label.htmlFor = 'folder-input';
  label.append(el('span', typeof window.showDirectoryPicker === 'function' ? T.pick_choose_the_folder_another : T.pick_choose_the_backup_folder));
  input.addEventListener('focus', () => label.classList.add('focus'));
  input.addEventListener('blur', () => label.classList.remove('focus'));
  if (typeof window.showDirectoryPicker === 'function') {
    const pick = button(T.pick_choose_the_backup_folder);
    pick.id = 'pick-folder';
    pick.addEventListener('click', onPickHandle);
    actions.append(pick);
  }
  actions.append(input, label);
  choose.append(actions);
  if (typeof window.showDirectoryPicker !== 'function') {
    choose.append(el('p', T.pick_your_browser_will_ask, 'hint'));
  }
  // Nothing stands below the messages and the password box, so nothing is pushed down when they appear.
  const back = el('div', null, 'actions');
  back.append(linkButton(T.pick_back_to_the_guide, '#/guide', 'secondary'));
  root.append(choose, back, status);

  // password
  const pwBox = el('section', null, 'card');
  pwBox.hidden = true;
  pwBox.id = 'password-box';
  pwBox.append(headingWithIcon('h2', T.pick_step_2_the_backup, 'lock'));
  pwBox.append(el('p', T.pick_this_backup_is_protected));
  const form = document.createElement('form');
  form.noValidate = true;
  const pwLabel = el('label', T.pick_backup_password, 'field-label');
  pwLabel.htmlFor = 'backup-password';
  const pw = document.createElement('input');
  pw.type = 'password';
  pw.id = 'backup-password';
  pw.autocomplete = 'off';
  pw.autocapitalize = 'off';
  pw.spellcheck = false;
  const go = el('button', T.pick_unlock_the_backup, 'btn');
  go.type = 'submit';
  go.id = 'unlock';
  form.append(pwLabel, pw, el('div', null, 'actions'));
  form.lastChild.append(go);
  pwBox.append(form);
  const wait = el('div');
  wait.hidden = true;
  const bar = document.createElement('progress');
  bar.setAttribute('aria-label', T.pick_checking_the_password);
  const waitText = el('p');
  waitText.setAttribute('role', 'status');
  const ticker = el('p', null, 'hint');
  ticker.setAttribute('aria-hidden', 'true');
  wait.append(bar, waitText, ticker);
  pwBox.append(wait);
  const room = el('div', null, 'unlock'); // keeps room for the box and the message, so the footer stays in place
  room.append(pwBox, alert);
  root.append(room);

  let rawSource = null;
  let folderName = '';
  let busy = false;

  function failure(e) {
    setMessage(status, '');
    setMessage(alert, explain(e), 'error');
    pwBox.hidden = true;
    alert.scrollIntoView({ block: 'nearest' });
  }

  async function open(getRaw, name) {
    rawSource = getRaw;
    folderName = name;
    setMessage(alert, '');
    pwBox.hidden = true;
    setMessage(status, T.pick_looking_at_the_folder);
    try {
      if (!(await getRaw('Manifest.db'))) throw new PickError(T.pick_this_folder_is_not_2);
      if (await isEncrypted(getRaw)) {
        setMessage(status, T.pick_this_backup_has_a);
        pwBox.hidden = false;
        pw.focus();
        return;
      }
      await unlock(new Uint8Array(0));
    } catch (e) {
      failure(e);
    }
  }

  async function unlock(password) { // password: Uint8Array, zeroed by the time this ends
    busy = true;
    go.disabled = true;
    pw.disabled = true;
    setMessage(alert, '');
    wait.hidden = false;
    const t0 = performance.now();
    const gate = makeThrottle(500);
    let estimate = 0;
    const timer = setInterval(() => {
      const s = Math.round((performance.now() - t0) / 1000);
      ticker.textContent = estimate ? T.pick_waiting_for + s + T.common_seconds : '';
    }, 1000);
    const onProgress = (ev) => {
      if (ev.stage === 'stretching') {
        estimate = Math.max(1, Math.round((ev.estimatedMs || 0) / 1000));
        waitText.textContent = T.pick_checking_the_password_this + estimate + T.pick_seconds_or_longer_please;
      } else if (ev.stage === 'stretched') waitText.textContent = T.pick_password_accepted_opening_the;
      else if (ev.stage === 'unwrapping' && gate()) waitText.textContent = T.pick_opening_the_keys + ev.done + T.common_of + ev.total + '.';
      else if (ev.stage === 'manifest') waitText.textContent = T.pick_reading_the_list_of;
      else if (ev.stage === 'ready') waitText.textContent = T.pick_found + plural(ev.files, T.common_file, T.common_files) + T.pick_to_look_at;
    };
    try {
      const backup = await openBackup(rawSource, password, { onProgress });
      session.backup = backup;
      session.folderName = folderName;
      session.listing = null;
      location.hash = '#/progress';
    } catch (e) {
      wait.hidden = true;
      setMessage(status, '');
      if (e instanceof WrongPasswordError) {
        setMessage(alert, explain(e), 'error');
        pwBox.hidden = false;
        pw.disabled = false;
        go.disabled = false;
        pw.focus();
        alert.scrollIntoView({ block: 'nearest' });
      } else failure(e);
    } finally {
      clearInterval(timer);
      busy = false;
      password.fill(0); // already zeroed by openBackup; kept so no path leaves bytes behind
    }
  }

  form.addEventListener('submit', (ev) => {
    ev.preventDefault();
    if (busy || pw.value === '') return;
    const typed = new TextEncoder().encode(pw.value); // the one string read from the field is dropped here
    pw.value = '';
    unlock(typed);
  });

  async function onPickHandle() {
    let handle;
    try {
      handle = await window.showDirectoryPicker({ mode: 'read' });
    } catch (e) {
      if (e && e.name === 'AbortError') setMessage(status, T.pick_no_folder_was_chosen);
      else failure(e);
      return;
    }
    try {
      const folder = await enterBackupFolder(handle);
      await open(handleSource(folder), folder.name);
    } catch (e) {
      failure(e);
    }
  }

  input.addEventListener('change', async () => {
    const files = input.files;
    if (!files || files.length === 0) {
      setMessage(status, '');
      setMessage(alert, T.pick_your_browser_gave_no, 'error');
      return;
    }
    try {
      const src = fileListSource(files);
      const first = files[0].webkitRelativePath || '';
      await open(src.getRawSource, first.slice(0, first.indexOf('/')) || 'backup');
    } catch (e) {
      failure(e);
    }
    input.value = '';
  });
}
