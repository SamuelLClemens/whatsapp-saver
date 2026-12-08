// Done screen: what was saved, skipped and failed, where the files are, what to do next.
import { el, list, linkButton, plural, fmtBytes, OTHERS_NOTE, LOCAL_NOTE } from '../lib/dom.js';
import { session, clearBackup } from '../lib/session.js';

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
