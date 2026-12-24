# Claims ledger (slice ZS-T16, 2026-12-16)

Every sentence of product copy that states a fact about the iPhone backup, Apple, macOS, Gatekeeper or iCloud is listed here
with its status. The status comes from the facts table in `docs/PLAN.md` (F1 and onward): CONFIRMED means 3 independent
sources agree or it was measured on a real backup or Mac; ESTIMATED and UNVERIFIED are as defined there. The guard `claims`
in `scripts/check.py` reads this table.

## Table
Columns: id, file, fragment (exact text in the file), fact (id in `docs/PLAN.md`, or `-` for a statement about our own checking),
status, shown as. Shown as: `hedge: <text>` (a sentence in the same file that tells the reader the claim is not proven) or
`gap` (no hedge on screen: an open item, see "Open gaps").

| id | file | fragment | fact | status | shown as |
|---|---|---|---|---|---|
| K1 | site/js/screens/helper.js | Open System Settings, Privacy and Security, Full Disk Access, and turn on Terminal | F4 | CONFIRMED | - |
| K2 | site/js/screens/helper.js | macOS shows no "unidentified developer" message on this route | F9 | CONFIRMED | - |
| K3 | site/js/screens/helper.js | because the file is not signed | F11 | CONFIRMED | - |
| K4 | site/js/screens/helper.js | On macOS 15, open System Settings, Privacy and Security, and press "Open Anyway" | F6 | CONFIRMED | - |
| K5 | site/js/screens/helper.js | On macOS 14 and earlier, Control-click the file and choose Open | F10 | ESTIMATED | hedge: not yet checked by us |
| K6 | site/js/screens/helper.js | We measured on macOS 13.7.8: the unpacked file keeps its executable bit, carries the download flag | F9 | CONFIRMED | - |
| K7 | site/js/screens/helper.js | on macOS 14 and 15 is not yet checked by us | - | DISCLOSURE | - |
| K8 | site/js/screens/helper.js | If iCloud Photos is on, iCloud should then carry them to your iPhone | F14 | UNVERIFIED | hedge: We have not tried that yet, so look on the iPhone after the test run |
| K9 | site/js/screens/helper.js | macOS may ask whether Terminal may control Photos | F15 | ESTIMATED | hedge: We have not seen that question on a real Mac yet |
| K10 | site/js/screens/helper.js | the same Open Anyway step applies | F6 | CONFIRMED | - |
| K11 | site/js/screens/helper.js | With iCloud Photos on, they should count against your iCloud storage (5 GB on the free tier, according to Apple) | F13 | ESTIMATED | hedge: We have not tried this with a real library yet |
| K12 | helper/save-media.sh | open System Settings, Privacy and Security, Full Disk Access, turn on Terminal | F4 | CONFIRMED | - |
| K13 | helper/add-to-photos.sh | With iCloud Photos on, they should count against | F13 | ESTIMATED | hedge: We have not tried this with a real library yet |
| K14 | helper/add-to-photos.sh | your iCloud storage (5 GB on the free tier, according to Apple) | F13 | ESTIMATED | hedge: We have not tried this with a real library yet |
| K15 | helper/add-to-photos.sh | Open System Settings, Privacy and Security, Automation, find Terminal, and turn on Photos | F15 | ESTIMATED | hedge: We have not seen this setting on a real Mac yet |
| K16 | site/js/screens/helper.js | If you turned on Terminal under Full Disk Access: open System Settings, Privacy and Security, Full Disk Access, and turn Terminal off again | F4 | CONFIRMED | - |
| K17 | helper/save-media.sh | If you turned on Terminal under Full Disk Access: open System Settings, Privacy and Security, Full Disk Access, and turn Terminal off again | F4 | CONFIRMED | - |

## Privacy sentences (slice ZS-D1, 2026-12-19)
The sentences about what the tool does with the person's data, with the code or test that proves each one. Ids start with P so the
guard does not read these rows (it reads K rows only). Proof is a test or a code line; UNPROVEN means no test or code proves it.
Owner decisions of 2026-12-19 (Claude gives no legal advice): "Nothing leaves your device" is kept and qualified with the static-host
caveat (P1, P10); the line "Not affiliated with or endorsed by WhatsApp or Meta" and the word WhatsApp are kept as they are.

| id | file | sentence (shortened) | proof |
|---|---|---|---|
| P1 | site/js/strings.js (`home_there_is_no_server`) | No server receives your backup. The page itself is served by a static host | The page makes only same-origin requests: CSP `connect-src 'self'` in `site/_headers` and `site/index.html`; guard `network` in `scripts/check.py` (`check_network`); the network log in `tools/flow-test/run-chrome.py` ("only same-origin requests"). The static host is named in `docs/ops.md`. Limit: a compromised host could ship different code, which the person cannot check |
| P2 | site/js/strings.js (`home_there_is_no_server`) | your backup is read on your own computer and is never uploaded, shared | Same proof as P1 (no outside call exists in the code; the CSP blocks one). Web route only |
| P3 | site/js/strings.js (`home_there_is_no_server`) | ... never ... counted | UNPROVEN. The code holds no analytics (guard `network`), but the static host's own request logs are not examined |
| P4 | site/js/strings.js (`home_there_is_no_server`, `free_this_tool_only_reads`) | The tool only reads the backup. It never changes it and never touches your phone | Web: `showDirectoryPicker({ mode: 'read' })` at `site/js/screens/pick.js:295`; no device code exists. Helper: `scripts/test_helper.py` ("backup folder unchanged after every run", listing, sizes, modes, times, SHA-256, xattr) |
| P5 | site/js/strings.js (`helper_it_makes_no_network`) | It makes no network call and uses only tools that ship with macOS | Guard `shell` in `scripts/check.py` bans curl, wget, nc, ssh, eval and the like in `helper/*.sh`. The line the person pastes fetches the script from this site: that is said in the same sentence |
| P6 | site/js/strings.js (`helper_it_never_overwrites_a`) | It never overwrites a file | `scripts/test_helper.py` ("run 2: tree unchanged and no file was rewritten") |
| P7 | site/js/strings.js (`helper_it_prints_counts_only`) | It prints counts only, never chat names or file names | `scripts/test_helper.py` (run output holds none of the invented names, numbers or file names in `SECRETS`) |
| P8 | site/js/strings.js (`helper_it_keeps_a_temporary`), helper/save-media.sh header | While it runs, the helper keeps a temporary copy of the chat database (`ChatStorage.sqlite` and its `-wal` file) in a private folder on your Mac, removed when it finishes or is stopped | Folder in a parent of mode 700, made by mktemp, mode 700: `scripts/test_helper.py` ("terminate" and "Ctrl-C" checks read the modes while it runs). Removed on success, failure, Ctrl-C and TERM: same file ("private temporary folder removed", "failure", "terminate", "Ctrl-C", "no private temporary folder left behind by any run"). Left only after SIGKILL or a power loss: swept at the next start when over an hour old ("sweep" checks); said on screen in `dom_other_user_accounts_on` |
| P9 | site/js/strings.js (`pick_this_backup_is_protected`) | The password is used on this computer only. It is not stored | `tools/flow-test/run-password.py` (V8 heap snapshot after unlock holds no copy) and `docs/password.md`. Limit stated there: the JavaScript heap in Chrome on invented data; a JavaScript string and the browser's own copies cannot be wiped, so the claim stays "not stored", never "erased" |
| P10 | site/js/strings.js (`home_nothing_leaves_your_device`, `home_there_is_no_server`), site/index.html footer | Nothing leaves your device. Qualified: the page itself is served by a static host; no server receives your backup | Same proof and limit as P1 and P2 for the web route; the helper's only network use is the pasted line (P5). Wording decided by the owner 2026-12-19 |

## What the guard covers
- Every `- F<n>` fact in `docs/PLAN.md` carries a status word (CONFIRMED, ESTIMATED or UNVERIFIED) right after its id.
- Every row above: the fragment still occurs in its file (a reworded sentence must be re-checked), the status is valid, the fact exists
  and agrees (CONFIRMED needs a CONFIRMED fact with 3 distinct source links or the word MEASURED; ESTIMATED and UNVERIFIED need the
  word in the fact), and an ESTIMATED or UNVERIFIED row names a hedge that exists in the file or is marked `gap`.
- Unmarked claims: in `site/js/screens/*.js`, `site/js/lib/dom.js`, `site/index.html`, `helper/*.sh` and `helper/*.command`, every
  occurrence of a trigger term (`macOS <number>`, Gatekeeper, notarization, "not signed", "unidentified developer", Open Anyway,
  Control-click, Full Disk Access, Privacy and Security, Automation, "control Photos", iCloud, "executable bit", "download flag")
  must lie inside a fragment above. A new sentence with such a term and no row fails the guard.

## What the guard does not cover
- Facts that use none of the trigger terms (for example the Finder menu words in the guide, "Encrypt local backup", file
  type and size limits, how WhatsApp stores media). Those stay labelled in `docs/PLAN.md` only; extend the trigger list when one is found.
- Whether a status is true: the guard checks that a status exists and agrees with the facts table, not that the sources were read.
- `site/helper/` (a build copy of `helper/`, held equal by the manifest guard) and docs other than `docs/PLAN.md`.
- Legal, terms-of-service and disclaimer wording: not judged here. Questions for Omer Hanegbi or Omri Siri are in the owner desk file.

## Open gaps
No row is marked `gap` (ZS-SAFE1, 2026-12-17). The six that were (K8, K9, K11, K13, K14, K15) now carry a hedge on screen. The
facts behind them are no better proven than before:
- K8, F14 UNVERIFIED: no source. A test with a real iPhone and iCloud Photos settles it.
- K9, K15, F15 ESTIMATED: one source (`docs/slices/S7.md`); not seen on a real Mac.
- K11, K13, K14, F13 ESTIMATED: Apple's own pages agree, but they are one publisher. The copy names Apple.
- K5, F10: the Control-click route on macOS 14 and earlier. The on-screen hint says the message wording is unchecked; it does not
  say the route itself is unchecked, so the hedge is partial. Honest reading: ESTIMATED.
