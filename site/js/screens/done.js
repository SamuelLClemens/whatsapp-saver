// Done screen: what was saved, skipped and failed, where the files are, what to do next.
import { el, list, button, linkButton, setMessage, plural, fmtBytes, OTHERS_NOTE, LOCAL_NOTE } from '../lib/dom.js';
import { icon, headingWithIcon } from '../lib/icons.js';
import { makeIcs, ICS_NAME } from '../lib/ics.js';
import { downloadBlob } from '../lib/save.js';
import { session, clearBackup } from '../lib/session.js';
import { REPORT_NAME } from '../lib/report.js';
import { T } from '../strings.js';

const WHY = {
  damaged: T.done_why_damaged,
  'no room': T.done_why_no_room,
  blocked: T.done_why_blocked,
  other: T.done_why_other,
};

export function render(root) {
  const r = session.result;
  if (!r) {
    location.hash = '#/';
    return;
  }
  const stopped = r.cancelled;
  root.append(el('h1', stopped ? T.done_stopped : (r.failed && r.saved + r.skipped === 0 ? T.done_nothing_could_be_saved : T.done_finished)));
  if (stopped) {
    const zip = r.kind === 'zip';
    root.append(
      el('p', !zip ? T.done_the_run_was_stopped : (r.parts ? T.done_stopped_some_zips : T.done_stopped_no_zip)),
      el('p', zip ? T.done_save_rest_zip : T.done_save_rest_folder),
      el('p', r.encrypted ? T.done_backup_closed_password : T.done_backup_closed),
    );
  } else {
    root.append(el('p', T.done_your_chat_media_is));
  }

  const card = el('section', null, 'card');
  card.append(headingWithIcon('h2', T.done_the_numbers, 'check'));
  const dl = el('dl', null, 'stats');
  const add = (k, v, id) => {
    const dt = el('dt', k);
    const dd = el('dd', v);
    if (id) dd.id = id;
    dl.append(dt, dd);
  };
  add(T.done_saved, String(r.saved) + (r.bytes ? ' (' + fmtBytes(r.bytes) + ')' : ''), 'n-saved');
  add(T.done_skipped_already_there, String(r.skipped), 'n-skipped');
  add(T.done_failed, String(r.failed), 'n-failed');
  if (stopped) add(T.done_not_handled, String(Math.max(0, r.total - r.saved - r.skipped - r.failed)), 'n-left');
  card.append(dl);
  const reasons = Object.keys(r.reasons);
  if (reasons.length) {
    card.append(el('p', T.done_why_some_files_failed));
    card.append(list('ul', reasons.map((k) => plural(r.reasons[k], T.common_file, T.common_files) + ': ' + (WHY[k] || WHY.other))));
  }
  root.append(card);

  const v = r.verify;
  if (v || (!stopped && r.kind === 'zip' && r.parts)) {
    const chk = el('section', null, 'card');
    chk.id = 'copy-check';
    chk.append(el('h2', T.done_check_of_the_copies));
    if (!v) {
      chk.append(el('p', T.done_this_page_cannot_read));
    } else if (v.stopped) {
      chk.append(el('p', T.done_the_check_was_stopped));
    } else if (v.checked > 0 && v.ok === v.checked && r.failed === 0) {
      chk.append(el('p', T.done_every_one_of_the + plural(v.ok, T.common_file, T.common_files) + T.done_saved_in_this_run));
    } else {
      const bad = v.checked - v.ok;
      const m = el('p');
      m.setAttribute('role', 'alert');
      const parts = [];
      if (bad) parts.push(plural(bad, T.done_file_does, T.done_files_do) + T.done_not_match_the_backup + v.mismatched + T.done_different + v.unreadable + T.done_that_could_not_be);
      if (r.failed) parts.push(plural(r.failed, T.common_file, T.common_files) + T.done_could_not_be_saved);
      m.textContent = parts.join(T.done_and) + T.done_copies_not_proven;
      chk.append(m);
    }
    if (v && v.notIncluded > 0) chk.append(el('p', plural(v.notIncluded, T.done_file_in_backup_was, T.done_files_in_backup_were) + T.done_not_saved_in_this + (v.notIncluded === 1 ? T.done_it_is : T.done_they_are) + T.done_not_covered));
    if (v && v.reportWritten) chk.append(el('p', T.done_the_list_of_checked + REPORT_NAME + '".'));
    root.append(chk);
  }

  const where = el('section', null, 'card');
  where.append(headingWithIcon('h2', T.done_where_the_files_are, 'folder'));
  if (r.kind === 'folder') {
    where.append(el('p', T.done_in_the_folder_you + (r.folderName ? ', "' + r.folderName + '"' : '') + T.done_inside_it));
  } else {
    where.append(el('p', r.parts
      ? T.done_your_browser_saved + plural(r.parts, T.done_zip_file, T.done_zip_files) + T.done_named_zimsaved_media_part
      : T.done_no_zip_file_was));
  }
  if (r.saved + r.skipped > 0) where.append(el('p', T.dom_copies_no_password));
  root.append(where);

  // ZS-UX2: three next steps. "Free up the phone" is offered only after every copy was read back and matched.
  // The wording about the phone is pending counsel review (owner desk, 2026-12-08); the page it links to gives no delete steps.
  const proven = !stopped && !!v && !v.stopped && v.checked > 0 && v.ok === v.checked && r.failed === 0;
  const next = el('section', null, 'next');
  next.id = 'next-steps';
  next.append(el('h2', T.done_three_next_steps));

  const s1 = el('div', null, 'card next-step');
  s1.append(headingWithIcon('h3', T.done_1_check_your_copy, 'verify'));
  s1.append(el('p', proven
    ? T.done_the_check_above_matched
    : T.done_open_the_folder_and));
  next.append(s1);

  const s2 = el('div', null, 'card next-step');
  s2.id = 'step-free';
  s2.append(headingWithIcon('h3', T.done_2_free_up_the, 'space'));
  if (proven) {
    s2.append(el('p', T.done_once_you_are_sure));
    s2.append(linkButton(T.done_read_the_guide_free, '#/free-up', 'secondary'));
  } else {
    s2.append(el('p', T.done_not_yet_free_up));
  }
  next.append(s2);

  const s3 = el('div', null, 'card next-step');
  s3.id = 'step-again';
  s3.append(headingWithIcon('h3', T.done_3_save_again_next, 'calendar'));
  s3.append(el('p', T.done_new_chats_and_photos));
  const remind = button(T.done_download_the_reminder_ics, 'secondary');
  remind.id = 'remind';
  remind.prepend(icon('calendar'));
  const remindMsg = el('p', null, 'msg');
  remindMsg.setAttribute('role', 'status');
  remindMsg.hidden = true;
  remind.addEventListener('click', () => {
    const uid = (crypto.randomUUID ? crypto.randomUUID() : String(Date.now()) + Math.random().toString(16).slice(2));
    downloadBlob(new Blob([makeIcs(new Date(), uid)], { type: 'text/calendar' }), ICS_NAME, 1000);
    setMessage(remindMsg, T.done_the_reminder + ICS_NAME + T.done_was_handed_to_your, 'ok');
  });
  s3.append(remind, remindMsg);
  next.append(s3);
  root.append(next);

  const know = el('section', null, 'card');
  know.append(headingWithIcon('h2', T.done_good_to_know, 'info'));
  const notes = [];
  if (r.kind === 'folder') notes.push(T.done_you_can_run_the);
  notes.push(T.done_if_you_made_a);
  notes.push(T.done_your_iphone_and_your);
  notes.push(OTHERS_NOTE);
  notes.push(LOCAL_NOTE);
  know.append(list('ul', notes));
  root.append(know);

  const actions = el('div', null, 'actions');
  const again = linkButton(stopped ? T.done_choose_backup_again : T.done_choose_another_backup, '#/pick');
  const home = linkButton(T.done_back_to_the_start, '#/', 'secondary');
  for (const a of [again, home]) a.addEventListener('click', clearBackup);
  actions.append(again, home);
  root.append(actions);
}
