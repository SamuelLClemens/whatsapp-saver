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
