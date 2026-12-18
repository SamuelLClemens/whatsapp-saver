// Done screen: one result at the top (what was saved, where it is, one main action), then the check of the copies and notes.
import { el, list, button, linkButton, setMessage, plural, fmtBytes } from '../lib/dom.js';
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
  const v = r.verify;
  const any = r.saved + r.skipped > 0;
  // ZS-UX2: "Free up the phone" is offered only after every copy was read back and matched.
  // The wording about the phone is pending counsel review (owner desk, 2026-12-08); the page it links to gives no delete steps.
  const proven = !stopped && !!v && !v.stopped && v.checked > 0 && v.ok === v.checked && r.failed === 0;
  // ZS-DONE1: one success moment at the top with one filled button. The reminder is the main action of a finished run
  // that saved something; otherwise "Choose the backup again" or "Choose another backup" at the bottom is.
  const remindMain = !stopped && any;

  const hero = el('section', null, 'card hero');
  hero.classList.toggle('proven', proven);
  hero.id = 'result';
  const title = stopped ? T.done_stopped : (r.failed && !any ? T.done_nothing_could_be_saved : T.done_finished);
  hero.append(proven ? headingWithIcon('h1', title, 'check') : el('h1', title));
  if (stopped) {
    const zip = r.kind === 'zip';
    hero.append(
      el('p', !zip ? T.done_the_run_was_stopped : (r.parts ? T.done_stopped_some_zips : T.done_stopped_no_zip)),
      el('p', zip ? T.done_save_rest_zip : T.done_save_rest_folder),
      el('p', r.encrypted ? T.done_backup_closed_password : T.done_backup_closed),
    );
  } else if (any) {
    hero.append(el('p', T.done_your_chat_media_is, 'lead'));
  }

  const dl = el('dl', null, 'stats');
  const add = (k, val, id) => {
    const dd = el('dd', val);
    if (id) dd.id = id;
    dl.append(el('dt', k), dd);
  };
  add(T.done_saved, String(r.saved) + (r.bytes ? ' (' + fmtBytes(r.bytes) + ')' : ''), 'n-saved');
  add(T.done_skipped_already_there, String(r.skipped), 'n-skipped');
  add(T.done_failed, String(r.failed), 'n-failed');
  if (stopped) add(T.done_not_handled, String(Math.max(0, r.total - r.saved - r.skipped - r.failed)), 'n-left');
  hero.append(dl);
  const reasons = Object.keys(r.reasons);
  if (reasons.length) {
    hero.append(el('p', T.done_why_some_files_failed));
    hero.append(list('ul', reasons.map((k) => plural(r.reasons[k], T.common_file, T.common_files) + ': ' + (WHY[k] || WHY.other))));
  }

  const where = el('p', null, 'with-icon where');
  where.append(icon('folder'), document.createTextNode(r.kind === 'folder'
    ? T.done_in_the_folder_you + (r.folderName ? ', "' + r.folderName + '"' : '') + T.done_inside_it
    : (r.parts ? T.done_your_browser_saved + plural(r.parts, T.done_zip_file, T.done_zip_files) + T.done_named_zimsaved_media_part : T.done_no_zip_file_was)));
  hero.append(where);

  if (remindMain) {
    const remind = button(T.done_download_the_reminder_ics);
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
    const act = el('div', null, 'actions');
    act.append(remind);
    hero.append(act, remindMsg, el('p', T.done_remind_hint + (r.kind === 'folder' ? T.done_you_can_run_the : ''), 'hint'));
  }
  root.append(hero);

  // ZS-DONE1: "Check your copy" is told once: the check of the copies, what to look at, and when the phone may be freed.
  const cards = el('div', null, 'done-grid');
  if (!stopped || v) {
    const chk = el('section', null, 'card');
    chk.id = 'copy-check';
    chk.append(headingWithIcon('h2', T.done_check_of_the_copies, 'verify'));
    if (!v) {
      if (r.kind === 'zip' && r.parts) chk.append(el('p', T.done_this_page_cannot_read));
    } else if (v.stopped) {
      chk.append(el('p', T.done_the_check_was_stopped));
    } else if (proven) {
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
    if (v && v.reportWritten) chk.append(el('p', T.done_the_list_of_checked + REPORT_NAME + '".', 'hint'));
    if (any && !proven) chk.append(el('p', T.done_open_the_folder_and));
    const free = el('div', null, 'free');
    free.id = 'step-free';
    // When proven, the button names the step, so it needs no heading of its own
    if (proven) {
      free.append(el('p', T.done_once_you_are_sure));
      free.append(linkButton(T.done_read_the_guide_free, '#/free-up', 'secondary'));
    } else {
      free.append(el('h3', T.done_free_up_heading), el('p', T.done_not_yet_free_up));
    }
    chk.append(free);
    cards.append(chk);
  }

  const know = el('section', null, 'card');
  know.append(headingWithIcon('h2', T.done_good_to_know, 'info'));
  const notes = [];
  // ZS-DONE1: who can see the copies, said once (the sentence starts with dom_copies_no_password, which tests look for)
  if (any) notes.push(T.dom_copies_no_password + ' ' + T.done_privacy_more);
  notes.push(T.done_if_you_made_a);
  if (!proven) notes.push(T.done_your_iphone_and_your);
  know.append(list('ul', notes));
  cards.append(know);
  root.append(cards);

  const actions = el('div', null, 'actions');
  const again = linkButton(stopped ? T.done_choose_backup_again : T.done_choose_another_backup, '#/pick', remindMain ? 'secondary' : '');
  again.addEventListener('click', clearBackup);
  actions.append(again); // the header link goes home; the backup was already closed when the run ended
  root.append(actions);
}
