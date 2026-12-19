// Mac helper screen: two free routes (a line pasted into Terminal, or a zipped .command file), honest about
// every prompt macOS shows. Addresses are built from the page's own address, so the page names no other host.
import { el, list, linkButton, button, fmtBytes, OTHERS_NOTE, LOCAL_NOTE } from '../lib/dom.js';
import { T } from '../strings.js';

const SAVE = 'save-media.sh';
const PHOTOS = 'add-to-photos.sh';
const ZIP = 'zimsaved-helper.zip';

/** Address of a served helper file: the page's own origin, never a literal host. */
const url = (name) => new URL('helper/' + name, location.href).href;

/** A line to copy: a wrapping box plus a Copy button and a status line. id is used by the tests. */
function commandBox(id, line, label) {
  const wrap = el('div', null, 'cmd');
  const box = el('code', line, 'codebox');
  box.id = id;
  box.tabIndex = 0;
  box.setAttribute('role', 'group');
  box.setAttribute('aria-label', label);
  const copy = button(T.helper_copy, 'secondary copy');
  copy.id = id + '-copy';
  const status = el('p', null, 'msg');
  status.hidden = true;
  status.setAttribute('role', 'status');
  copy.addEventListener('click', async () => {
    try {
      await navigator.clipboard.writeText(line);
      status.textContent = T.helper_copied_paste_it_into;
      status.className = 'msg ok';
    } catch (err) {
      const range = document.createRange();
      range.selectNodeContents(box);
      const sel = getSelection();
      sel.removeAllRanges();
      sel.addRange(range);
      status.textContent = T.helper_this_browser_did_not;
      status.className = 'msg';
    }
    status.hidden = false;
  });
  wrap.append(box, copy, status);
  return wrap;
}

function hashRow(name, what, sums, readable) {
  const row = el('li', null, 'hashrow');
  row.append(el('strong', name));
  row.append(el('span', ' ' + what, 'hint'));
  const h = el('code', 'loading', 'codebox hash');
  h.dataset.file = name;
  row.append(h);
  const size = el('span', null, 'hint');
  row.append(size);
  if (readable) {
    const a = el('a', T.helper_read_this_script_in);
    a.href = url(name);
    a.target = '_blank';
    a.rel = 'noopener';
    row.append(a);
  }
  sums.then((s) => {
    if (s && s[name]) {
      h.textContent = s[name].sha256;
      size.textContent = fmtBytes(s[name].bytes);
    } else {
      h.textContent = T.helper_not_available;
    }
  });
  return row;
}

/** checksums.json from the same site. Offline or missing: null, and the page says so. */
function loadSums() {
  return fetch(url('checksums.json'), { cache: 'no-store' })
    .then((r) => (r.ok ? r.json() : null))
    .catch(() => null);
}

export function render(root) {
  root.append(
    el('h1', T.helper_use_the_mac_helper),
    el('p', T.helper_the_helper_does_the),
  );

  const when = el('section', null, 'card');
  const first = el('div', null, 'actions');
  first.append(linkButton(T.helper_open_the_browser_tool, '#/pick'));
  when.append(
    el('h2', T.helper_when_to_use_it),
    el('p', T.helper_a_backup_that_has),
    first,
    el('p', T.helper_use_the_helper_if),
    el('p', T.helper_to_make_one_without),
  );
  root.append(when);

  const before = el('section', null, 'card');
  before.append(
    el('h2', T.helper_before_you_start),
    el('p', T.helper_terminal_needs_permission_to),
  );
  root.append(before);

  const sums = loadSums();

  root.append(el('h2', T.helper_step_1_save_the));
  root.append(el('h3', T.helper_route_a_recommended_paste));
  root.append(list('ol', [
    T.helper_open_terminal_in_applications,
    T.helper_copy_the_line_below,
    T.helper_wait_for_the_counts,
  ]));
  root.append(commandBox('cmd-save', 'curl -fsSL ' + url(SAVE) + ' | zsh', T.helper_command_for_step_1));
  root.append(el('p', T.helper_macos_shows_no_unidentified));

  root.append(el('h3', T.helper_route_b_a_file));
  const b = el('div');
  b.append(list('ol', [
    T.helper_download_the_zip_file,
    T.helper_open_the_folder_zimsaved,
    T.helper_macos_blocks_it_the,
  ]));
  const dl = el('a', T.helper_download_the_helper_zip, 'btn');
  dl.href = url(ZIP);
  dl.download = ZIP;
  dl.id = 'zip-link';
  b.append(dl);
  root.append(b);
  root.append(el('p', T.helper_we_measured_on_macos, 'hint'));

  root.append(el('h2', T.helper_step_2_optional_send));
  root.append(el('p', T.helper_this_puts_the_photos));
  root.append(el('h3', T.helper_test_run));
  root.append(commandBox('cmd-photos-test', 'curl -fsSL ' + url(PHOTOS) + ' | zsh -s -- --test', T.helper_command_for_the_test));
  root.append(el('h3', T.helper_full_run));
  root.append(commandBox('cmd-photos', 'curl -fsSL ' + url(PHOTOS) + ' | zsh', T.helper_command_for_the_full));
  root.append(el('p', T.helper_both_ask_you_to));
  const warn = el('div', null, 'note');
  warn.append(
    el('p', T.helper_storage_the_items_are),
    el('p', T.helper_duplicates_the_chat_app),
  );
  root.append(warn);
  root.append(el('p', T.helper_this_step_has_not, 'msg'));

  const back = el('section', null, 'card');
  back.id = 'put-back';
  back.append(
    el('h2', T.helper_when_finished),
    el('p', T.helper_put_back_only),
    list('ul', [T.helper_encrypt_again, T.helper_terminal_off_again]),
  );
  root.append(back);

  const check = el('section', null, 'card');
  check.append(
    el('h2', T.helper_check_before_you_run),
    el('p', T.helper_read_a_script_before),
    commandBox('cmd-hash', 'curl -fsSL ' + url(SAVE) + T.helper_shasum_a_256, T.helper_command_that_prints_the),
  );
  const hl = el('ul', null, 'hashes');
  hl.append(
    hashRow(SAVE, 'step 1 script', sums, true),
    hashRow(PHOTOS, 'step 2 script', sums, true),
    hashRow(ZIP, T.helper_the_zip, sums, false),
  );
  check.append(hl);
  check.append(el('p', T.helper_for_the_step_2, 'hint'));
  check.append(el('p', T.helper_what_the_fingerprint_shows, 'hint'));
  root.append(check);

  const does = el('section', null, 'card');
  does.append(
    el('h2', T.helper_what_the_helper_does),
    list('ul', [
      T.helper_it_only_reads_the,
      T.helper_it_makes_no_network,
      T.helper_it_never_overwrites_a,
      T.helper_it_prints_counts_only,
      T.helper_it_keeps_a_temporary,
      T.helper_it_cannot_open_a,
      T.helper_step_2_sends_only,
      OTHERS_NOTE,
      LOCAL_NOTE,
    ]),
  );
  root.append(does);

  const actions = el('div', null, 'actions');
  actions.append(linkButton(T.guide_back, '#/', 'secondary'));
  root.append(actions);
}
