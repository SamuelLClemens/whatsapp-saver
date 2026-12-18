// Small helpers shared by the screens. No storage, no network.
import { T } from '../strings.js';

/** Owner decision D13: shown on the home, done and helper screens. */
export const OTHERS_NOTE = T.dom_the_saved_files_include;

/** Owner decision of 2026-12-08 ("Tell the user only"): the full text, with the Terminal steps, is shown on the helper screen only (ZS-DONE1). Wording pending the owner's OK. */
export const LOCAL_NOTE = T.dom_other_user_accounts_on;

/** ZS-DONE1: the first sentence of LOCAL_NOTE alone, for the home and done screens. */
export const OTHER_ACCOUNTS_NOTE = T.dom_other_accounts;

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

/** A new screen is shown: start at the top, with the focus on its heading. */
export function arrive(root) {
  const h1 = root.querySelector('h1');
  if (h1) {
    h1.tabIndex = -1;
    h1.focus({ preventScroll: true });
  }
  window.scrollTo(0, 0);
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
  if (n < 1000) return n + T.common_bytes;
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
