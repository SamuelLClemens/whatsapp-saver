// Done screen: what was saved, skipped and failed, where the files are, what to do next.
import { el, list, linkButton, plural, fmtBytes, OTHERS_NOTE, LOCAL_NOTE } from '../lib/dom.js';
import { session, clearBackup } from '../lib/session.js';
import { REPORT_NAME } from '../lib/report.js';

const WHY = {
  damaged: 'the stored file is damaged or incomplete',
  'no room': 'there was no room left on the disk',
  blocked: 'the browser stopped writing to the folder',
  'too large': 'the file is too large for ZIP files (4 GB or more)',
  other: 'another error',
};

export function render(root) {
  const r = session.result;
  if (!r) {
    location.hash = '#/';
    return;
  }
  const stopped = r.cancelled;
  root.append(el('h1', stopped ? 'Stopped' : (r.failed && r.saved + r.skipped === 0 ? 'Nothing could be saved' : 'Finished')));
  root.append(el('p', stopped
    ? 'The run was stopped. What was already saved stays saved.'
    : 'Your chat media is saved.'));

  const card = el('section', null, 'card');
  card.append(el('h2', 'The numbers'));
  const dl = el('dl', null, 'stats');
  const add = (k, v, id) => {
    const dt = el('dt', k);
    const dd = el('dd', v);
    if (id) dd.id = id;
    dl.append(dt, dd);
  };
  add('Saved', String(r.saved) + (r.bytes ? ' (' + fmtBytes(r.bytes) + ')' : ''), 'n-saved');
  add('Skipped, already there', String(r.skipped), 'n-skipped');
  add('Failed', String(r.failed), 'n-failed');
  if (stopped) add('Not handled', String(Math.max(0, r.total - r.saved - r.skipped - r.failed)), 'n-left');
  card.append(dl);
  const reasons = Object.keys(r.reasons);
  if (reasons.length) {
    card.append(el('p', 'Why some files failed:'));
    card.append(list('ul', reasons.map((k) => plural(r.reasons[k], 'file', 'files') + ': ' + (WHY[k] || WHY.other))));
  }
  root.append(card);

  const v = r.verify;
  if (v || (!stopped && r.kind === 'zip' && r.parts)) {
    const chk = el('section', null, 'card');
    chk.id = 'copy-check';
    chk.append(el('h2', 'Check of the copies'));
    if (!v) {
      chk.append(el('p', 'This page cannot read ZIP files back, so the copies were not checked. To have every copy checked, use a browser that can save into a folder (Chrome or Edge) or the Mac helper.'));
    } else if (v.stopped) {
      chk.append(el('p', 'The check was stopped before it finished, so these copies are not proven.'));
    } else if (v.checked > 0 && v.ok === v.checked && r.failed === 0) {
      chk.append(el('p', 'Every one of the ' + plural(v.ok, 'file', 'files') + ' saved in this run was read again from the folder and compared with the backup. Every one matches, byte for byte.'));
    } else {
      const bad = v.checked - v.ok;
      const m = el('p');
      m.setAttribute('role', 'alert');
      const parts = [];
      if (bad) parts.push(plural(bad, 'file does', 'files do') + ' not match the backup (' + v.mismatched + ' different, ' + v.unreadable + ' that could not be read)');
      if (r.failed) parts.push(plural(r.failed, 'file', 'files') + ' could not be saved');
      m.textContent = parts.join(', and ') + '. These copies are not proven, so do not rely on them. Run the tool again and save into a new, empty folder.';
      chk.append(m);
    }
    if (v && v.notIncluded > 0) chk.append(el('p', plural(v.notIncluded, 'file in the backup was', 'files in the backup were') + ' not saved in this run because their kind was not ticked, so ' + (v.notIncluded === 1 ? 'it is' : 'they are') + ' not covered by this check.'));
    if (v && v.reportWritten) chk.append(el('p', 'The list of checked files, with their sizes and SHA-256 fingerprints, is in the folder as "' + REPORT_NAME + '".'));
    root.append(chk);
  }

  const where = el('section', null, 'card');
  where.append(el('h2', 'Where the files are'));
  if (r.kind === 'folder') {
    where.append(el('p', 'In the folder you chose' + (r.folderName ? ', "' + r.folderName + '"' : '') + '. Inside it there is one folder per chat, and in each chat one folder per month.'));
  } else {
    where.append(el('p', r.parts
      ? 'Your browser saved ' + plural(r.parts, 'ZIP file', 'ZIP files') + ', named "Zimsaved media part 1.zip" and so on, in its Downloads folder. Open each one to unpack it. Each ZIP holds the chat folders.'
      : 'No ZIP file was made.'));
  }
  root.append(where);

  const next = el('section', null, 'card');
  next.append(el('h2', 'What to do next'));
  const steps = ['Open the folder and look through a few photos and videos to check them.'];
  if (r.kind === 'folder') steps.push('You can run the tool again on the same backup and the same folder. Files that are already there are skipped, so it carries on where it stopped.');
  steps.push('If you made a copy of the backup on the Desktop, move it to the Bin when you are done. It holds a copy of everything on your phone.');
  steps.push('Your iPhone and your backup were not changed.');
  steps.push(OTHERS_NOTE);
  steps.push(LOCAL_NOTE);
  next.append(list('ul', steps));
  root.append(next);

  const actions = el('div', null, 'actions');
  if (stopped && session.backup) actions.append(linkButton('Go back and save the rest', '#/progress'));
  const again = linkButton('Choose another backup', '#/pick', stopped ? 'secondary' : '');
  const home = linkButton('Back to the start', '#/', 'secondary');
  for (const a of [again, home]) a.addEventListener('click', clearBackup);
  actions.append(again, home);
  root.append(actions);
}
