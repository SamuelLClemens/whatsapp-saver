// Mac helper screen: two free routes (a line pasted into Terminal, or a zipped .command file), honest about
// every prompt macOS shows. Addresses are built from the page's own address, so the page names no other host.
import { el, list, linkButton, button, fmtBytes, OTHERS_NOTE, LOCAL_NOTE } from '../lib/dom.js';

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
  const copy = button('Copy', 'secondary copy');
  copy.id = id + '-copy';
  const status = el('p', null, 'msg');
  status.hidden = true;
  status.setAttribute('role', 'status');
  copy.addEventListener('click', async () => {
    try {
      await navigator.clipboard.writeText(line);
      status.textContent = 'Copied. Paste it into Terminal.';
      status.className = 'msg ok';
    } catch (err) {
      const range = document.createRange();
      range.selectNodeContents(box);
      const sel = getSelection();
      sel.removeAllRanges();
      sel.addRange(range);
      status.textContent = 'This browser did not allow copying. The line is selected: press Command and C to copy it.';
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
    const a = el('a', 'Read this script in your browser (opens in a new tab)');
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
      h.textContent = 'not available';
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
    el('h1', 'Use the Mac helper instead'),
    el('p', 'The helper does the same job as the browser tool, in Terminal on a Mac. It costs nothing, and there is nothing to install or sign up for. It copies the photos, videos and files of your chat app out of the Finder backup into folders by chat and month.'),
  );

  const when = el('section', null, 'card');
  when.append(
    el('h2', 'When to use it'),
    el('p', 'Use the helper if you prefer not to use the browser tool. It needs a backup WITHOUT a password. If the backup has a password, it stops and says so. To make one without: connect the iPhone, open Finder, select the iPhone, untick "Encrypt local backup" (Finder asks for the password), then choose Back Up Now.'),
    el('p', 'A backup that has a password can only go through the browser tool.'),
  );
  when.append(linkButton('Open the browser tool', '#/pick', 'secondary'));
  root.append(when);

  const before = el('section', null, 'card');
  before.append(
    el('h2', 'Before you start'),
    el('p', 'Terminal needs permission to read the backup folder. Open System Settings, Privacy and Security, Full Disk Access, and turn on Terminal. Then quit Terminal and open it again. macOS asks for this itself when a program reads the backup; it is not a fault of the helper.'),
  );
  root.append(before);

  const sums = loadSums();

  root.append(el('h2', 'Step 1. Save the media'));
  root.append(el('h3', 'Route A (recommended): paste one line into Terminal'));
  root.append(list('ol', [
    'Open Terminal (in Applications, in the Utilities folder).',
    'Copy the line below, paste it into Terminal and press Return.',
    'Wait for the counts. The helper then opens the folder "Zimsaved" in your Pictures folder.',
  ]));
  root.append(commandBox('cmd-save', 'curl -fsSL ' + url(SAVE) + ' | zsh', 'Command for step 1'));
  root.append(el('p', 'macOS shows no "unidentified developer" message on this route, because curl in Terminal does not mark the script as downloaded.'));

  root.append(el('h3', 'Route B: a file to double-click'));
  const b = el('div');
  b.append(list('ol', [
    'Download the ZIP file below and double-click it to unpack it.',
    'Open the folder "Zimsaved Helper" and double-click "Save Media.command".',
    'macOS blocks it the first time, because the file is not signed. On macOS 15, open System Settings, Privacy and Security, and press "Open Anyway". On macOS 14 and earlier, Control-click the file and choose Open.',
  ]));
  const dl = el('a', 'Download the helper (ZIP)', 'btn');
  dl.href = url(ZIP);
  dl.download = ZIP;
  dl.id = 'zip-link';
  b.append(dl);
  root.append(b);
  root.append(el('p', 'We measured on macOS 13.7.8: the unpacked file keeps its executable bit, carries the download flag, and macOS refuses it ("no usable signature") until you allow it once. The wording of the message on macOS 14 and 15 is not yet checked by us.', 'hint'));

  root.append(el('h2', 'Step 2 (optional). Send the photos and videos to the Photos app'));
  root.append(el('p', 'This puts the photos and videos into the Photos app on the Mac. If iCloud Photos is on, iCloud carries them to your iPhone. Do the test run first: it adds at most five items to one album named "Zimsaved (test)". Look at it in Photos, then run the full version.'));
  root.append(el('h3', 'Test run'));
  root.append(commandBox('cmd-photos-test', 'curl -fsSL ' + url(PHOTOS) + ' | zsh -s -- --test', 'Command for the test run'));
  root.append(el('h3', 'Full run'));
  root.append(commandBox('cmd-photos', 'curl -fsSL ' + url(PHOTOS) + ' | zsh', 'Command for the full run'));
  root.append(el('p', 'Both ask you to type yes before anything is imported. The first time, macOS may ask whether Terminal may control Photos. If it does, choose Allow. If you double-click instead, the ZIP above also holds "Add To Photos.command" (the same Open Anyway step applies).'));
  const warn = el('div', null, 'note');
  warn.append(
    el('p', 'Storage: the items are copied into your Photos library. With iCloud Photos on, they count against your iCloud storage (5 GB on the free tier), and syncing stops when it is full.'),
    el('p', 'Duplicates: the chat app often saved the same pictures to the camera roll already. Photos may ask what to do with each duplicate. Tick "Apply to all" in that window.'),
  );
  root.append(warn);
  root.append(el('p', 'This step has not yet been tried on a real Photos library. Try the test run first and look at the result before you trust it.', 'msg'));

  const check = el('section', null, 'card');
  check.append(
    el('h2', 'Check before you run'),
    el('p', 'Read a script before you run it, and compare its fingerprint (SHA-256). To print the fingerprint of what you would receive, paste the line below. It must equal the one shown here.'),
    commandBox('cmd-hash', 'curl -fsSL ' + url(SAVE) + ' | shasum -a 256', 'Command that prints the fingerprint'),
  );
  const hl = el('ul', null, 'hashes');
  hl.append(
    hashRow(SAVE, 'step 1 script', sums, true),
    hashRow(PHOTOS, 'step 2 script', sums, true),
    hashRow(ZIP, 'the ZIP', sums, false),
  );
  check.append(hl);
  check.append(el('p', 'For the step 2 script, use the same line with add-to-photos.sh in place of save-media.sh. For the ZIP, run shasum -a 256 on the downloaded file.', 'hint'));
  check.append(el('p', 'What the fingerprint shows: the file you received is the file this page describes. It is not a signature, and it does not prove who wrote the page.', 'hint'));
  root.append(check);

  const does = el('section', null, 'card');
  does.append(
    el('h2', 'What the helper does and does not do'),
    list('ul', [
      'It only reads the backup. It never writes, moves or deletes anything in it, and it never touches your phone.',
      'It makes no network call and uses only tools that ship with macOS. The only network use is the line you paste, which fetches the script from this site.',
      'It never overwrites a file. A file with the same name and other content is kept, and the new one gets a number.',
      'It prints counts only, never chat names or file names.',
      'It cannot open a backup that has a password, and it cannot save media that is not in the backup.',
      'Step 2 sends only photos and videos (jpg, jpeg, png, heic, gif, mp4 and mov). Voice notes and documents stay where they are.',
      OTHERS_NOTE,
      LOCAL_NOTE,
    ]),
  );
  root.append(does);

  const actions = el('div', null, 'actions');
  actions.append(linkButton('Back', '#/', 'secondary'));
  root.append(actions);
}
