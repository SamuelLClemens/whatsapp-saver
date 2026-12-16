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
  if (found.length > 1) throw new PickError('This folder holds more than one backup. Choose one of the folders inside it.');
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
    if (hits.size > 1) throw new PickError('This folder holds more than one backup. Choose one of the folders inside it.');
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
  if (plist.size > MAX_PLIST) throw new PickError('This folder is not an iPhone backup.');
  let value;
  try {
    value = parsePlist(await plist.read(0, plist.size));
  } catch (_) {
    throw new PickError('This folder is not an iPhone backup.');
  }
  return !!value && value.IsEncrypted === true;
}

function explain(e) {
  if (e instanceof PickError) return e.message;
  if (e instanceof WrongPasswordError) return 'That password did not work. Type it again. It is the password you chose for the backup in Finder, not the passcode of your iPhone.';
  if (e instanceof BackupFormatError) return 'This folder is not an iPhone backup. Choose the folder with the long name of letters and digits, the one that holds a file called Manifest.db.';
  if (e instanceof KeybagError || e instanceof DecryptError) return 'The backup could not be unlocked. It may be damaged or unfinished. Make a new backup in Finder and try again.';
  if (e && (e.name === 'NotAllowedError' || e.name === 'SecurityError' || e.name === 'NotReadableError')) {
    return 'Your browser could not read this folder. Copy the backup folder to the Desktop with Finder first, then choose the copy. The steps are in the guide.';
  }
  return 'The folder could not be read. Try again, or copy the backup folder to the Desktop with Finder first.';
}

export function render(root) {
  clearBackup();
  session.result = null;
  root.append(
    el('h1', 'Choose your backup folder'),
    el('p', 'Choose the iPhone backup folder you made with Finder. The tool reads it on this computer. Nothing is uploaded.'),
  );
  const guideLink = el('p');
  const a = el('a', 'How to make and find the backup folder');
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
  choose.append(headingWithIcon('h2', 'Step 1: the folder', 'folder'));
  const actions = el('div', null, 'actions');
  const input = document.createElement('input');
  input.type = 'file';
  input.id = 'folder-input';
  input.className = 'sr-only';
  input.setAttribute('webkitdirectory', '');
  input.multiple = true;
  const label = el('label', null, 'btn' + (typeof window.showDirectoryPicker === 'function' ? ' secondary' : ''));
  label.htmlFor = 'folder-input';
  label.append(el('span', typeof window.showDirectoryPicker === 'function' ? 'Choose the folder another way' : 'Choose the backup folder'));
  input.addEventListener('focus', () => label.classList.add('focus'));
  input.addEventListener('blur', () => label.classList.remove('focus'));
  if (typeof window.showDirectoryPicker === 'function') {
    const pick = button('Choose the backup folder');
    pick.id = 'pick-folder';
    pick.addEventListener('click', onPickHandle);
    actions.append(pick);
  }
  actions.append(input, label);
  choose.append(actions);
  if (typeof window.showDirectoryPicker !== 'function') {
    choose.append(el('p', 'Your browser will ask you to allow reading the folder. It only reads. It does not upload anything.', 'hint'));
  }
  root.append(choose, status, alert);

  // password
  const pwBox = el('section', null, 'card');
  pwBox.hidden = true;
  pwBox.id = 'password-box';
  pwBox.append(headingWithIcon('h2', 'Step 2: the backup password', 'lock'));
  pwBox.append(el('p', 'This backup is protected with a password. Type the one you chose in Finder. It is used on this computer only. It is not stored: the box is emptied when you press the button, and nothing is written to the browser or sent anywhere.'));
  const form = document.createElement('form');
  form.noValidate = true;
  const pwLabel = el('label', 'Backup password', 'field-label');
  pwLabel.htmlFor = 'backup-password';
  const pw = document.createElement('input');
  pw.type = 'password';
  pw.id = 'backup-password';
  pw.autocomplete = 'off';
  pw.autocapitalize = 'off';
  pw.spellcheck = false;
  const go = el('button', 'Unlock the backup', 'btn');
  go.type = 'submit';
  go.id = 'unlock';
  form.append(pwLabel, pw, el('div', null, 'actions'));
  form.lastChild.append(go);
  pwBox.append(form);
  const wait = el('div');
  wait.hidden = true;
  const bar = document.createElement('progress');
  bar.setAttribute('aria-label', 'Checking the password');
  const waitText = el('p');
  waitText.setAttribute('role', 'status');
  const ticker = el('p', null, 'hint');
  ticker.setAttribute('aria-hidden', 'true');
  wait.append(bar, waitText, ticker);
  pwBox.append(wait);
  root.append(pwBox);

  let rawSource = null;
  let folderName = '';
  let busy = false;

  function failure(e) {
    setMessage(status, '');
    setMessage(alert, explain(e), 'error');
    pwBox.hidden = true;
  }

  async function open(getRaw, name) {
    rawSource = getRaw;
    folderName = name;
    setMessage(alert, '');
    pwBox.hidden = true;
    setMessage(status, 'Looking at the folder.');
    try {
      if (!(await getRaw('Manifest.db'))) throw new PickError('This folder is not an iPhone backup. Choose the folder with the long name of letters and digits, the one that holds a file called Manifest.db.');
      if (await isEncrypted(getRaw)) {
        setMessage(status, 'This backup has a password.');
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
      ticker.textContent = estimate ? 'Waiting for ' + s + ' seconds' : '';
    }, 1000);
    const onProgress = (ev) => {
      if (ev.stage === 'stretching') {
        estimate = Math.max(1, Math.round((ev.estimatedMs || 0) / 1000));
        waitText.textContent = 'Checking the password. This is slow on purpose: about ' + estimate + ' seconds, or longer. Please keep this page open.';
      } else if (ev.stage === 'stretched') waitText.textContent = 'Password accepted. Opening the backup.';
      else if (ev.stage === 'unwrapping' && gate()) waitText.textContent = 'Opening the keys: ' + ev.done + ' of ' + ev.total + '.';
      else if (ev.stage === 'manifest') waitText.textContent = 'Reading the list of files.';
      else if (ev.stage === 'ready') waitText.textContent = 'Found ' + plural(ev.files, 'file', 'files') + ' to look at.';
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
      if (e && e.name === 'AbortError') setMessage(status, 'No folder was chosen.');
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
      setMessage(alert, 'Your browser gave no files from that folder. If you chose a folder inside your Library folder, copy it to the Desktop with Finder first and choose the copy. The steps are in the guide.', 'error');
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

  const back = el('div', null, 'actions');
  back.append(linkButton('Back to the guide', '#/guide', 'secondary'));
  root.append(back);
}
