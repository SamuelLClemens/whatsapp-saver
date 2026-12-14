// Small helpers shared by the screens. No storage, no network.

/** Owner decision D13: shown on the home, done and helper screens. */
export const OTHERS_NOTE = 'The saved files include photos, videos and messages that other people sent you. Keep them private.';

/** Owner decision of 2026-12-08 ("Tell the user only"): shown on the home, done and helper screens. Wording pending the owner's OK. */
export const LOCAL_NOTE = 'Other user accounts on the same Mac may be able to open the folders you save. If the Mac helper is stopped by force or the power fails, a temporary working copy of the chat database can stay behind: in Terminal, run open "$TMPDIR" and move any folder whose name starts with "zimsaved-work" (or "wa-saver", left by an older version) to the Trash. The helper also removes such a folder itself at its next start, once it is over an hour old.';

export function el(tag, text, cls) {
  const e = document.createElement(tag);
  if (text !== undefined && text !== null && text !== '') e.textContent = text;
  if (cls) e.className = cls;
  return e;
}

export function list(tag, items) {
  const l = el(tag);
  for (const t of items) l.append(el('li', t));
  return l;
}

/** A link that looks like a button. */
export function linkButton(text, href, cls) {
  const a = el('a', text, 'btn' + (cls ? ' ' + cls : ''));
  a.href = href;
  return a;
}

export function button(text, cls) {
  const b = el('button', text, 'btn' + (cls ? ' ' + cls : ''));
  b.type = 'button';
  return b;
}

/** 1234567 -> "1.2 MB" (powers of 1000, the way Finder shows sizes). */
export function fmtBytes(n) {
  if (n < 1000) return n + ' bytes';
  const units = ['KB', 'MB', 'GB', 'TB'];
  let v = n;
  let i = -1;
  do {
    v /= 1000;
    i++;
  } while (v >= 1000 && i < units.length - 1);
  return (v >= 100 ? v.toFixed(0) : v.toFixed(1)) + ' ' + units[i];
}

export function fmtCount(n) {
  return String(n).replace(/\B(?=(\d{3})+(?!\d))/g, ',');
}

export function plural(n, one, many) {
  return fmtCount(n) + ' ' + (n === 1 ? one : many);
}

/** Returns gate(): true at most once every `ms` milliseconds (and always the first time). */
export function makeThrottle(ms) {
  let last = -Infinity;
  return function gate(force) {
    const now = performance.now();
    if (force || now - last >= ms) {
      last = now;
      return true;
    }
    return false;
  };
}

/** A status line: kind is "info" (default), "error" or "ok". */
export function setMessage(node, text, kind) {
  node.textContent = text;
  node.className = 'msg' + (kind && kind !== 'info' ? ' ' + kind : '');
  node.hidden = !text;
}
