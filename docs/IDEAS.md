# Zimsaved: ideas and undone items

Harvested 2026-12-09 (slice ZS-AUD-A) from the audit of 2026-12-08, the owner desk, the handoffs and the
sessions of this project. An entry leaves only when it has shipped (note the PR) or the owner drops it in
words. The slice roadmap and the delete-after-copy slices live in `docs/PLAN.md`; the plan to raise every
audit category is in `docs/AUDIT-2026-12-09.md`.

| No. | Item | Where it came from | Plan slice |
|---|---|---|---|
| I1 | The owner's first real-backup run (probe, plain, encrypted). The walkthrough session stopped at step 2 (Full Disk Access) on 2026-12-04 and never finished. Steps: `docs/feasibility.md`. Share counts only | session "first real runs walkthrough"; audit P5 | ZS-REAL |
| I2 | Real-device checks of ZS-P7: iPhone thumb reach and readability once hosted; Safari Tab walk (Option+Tab); VoiceOver on the home screen | owner desk, ZS-P7 | ZS-REAL, ZS-XBROWSER |
| I3 | Safari and Firefox memory on a large file is still ESTIMATED (Chrome only was measured) | `docs/memory.md`, audit F6 | ZS-XBROWSER |
| I4 | ~~A file of 4 GiB or more is refused on the ZIP route (no ZIP64)~~ SHIPPED: ZIP64 in `save.js`, PR 30 | `docs/PLAN.md` S4 status | ZS-ZIP64 |
| I5 | The helper keeps `?` and `"` in chat folder names where the web tool writes `_`; same-second files are numbered in a different order. Routes agree on the files and hashes but not on every name | `docs/PLAN.md` S5 status | ZS-NAMES |
| I6 | Size, network and dash guards do not read `scripts/`, `tools/`, `helper/` or CSS (audit F11) | audit 2026-12-08 | ZS-GUARDS |
| I7 | The password is a plain JavaScript string and cannot be wiped; only the encoded copy is zeroed. Shorten its life and say so honestly (audit F7) | audit F7 | ZS-PWD (shipped 2026-12-16, `docs/password.md`) |
| I8 | Saved media is unencrypted on disk, in folders named after chats. Owner-only permissions exist since ZS-P3. A plain note exists since ZS-NAME. Whether more is needed is a legal and owner question | audit F5, D20 | ZS-NOTICES (owner and counsel) |
| I9 | The helper still names its temporary folder `wa-saver.XXXXXXXX` (old name; the stale-folder sweep looks for it). Rename with the sweep matching both names | `helper/save-media.sh:158` | ZS-B7 (shipped: the helper already named it `zimsaved-work.*` since ZS-FIX1 and sweeps both names; `check_note()` agrees) |
| I10 | Update delivery has never run: no old copy has received a new version. A local proof (serve version 1, open, serve version 2, return to the page) is possible before any hosting | audit F8, category 10 | ZS-UPDATE |
| I11 | Lighthouse (accessibility and best practices) has never been run on the pages; the ZS-P7 test measures names, targets, contrast and keys but is not Lighthouse | audit rubric, ZS-P7 handoff | ZS-XBROWSER |
| I12 | Helper tests run on Ubuntu with skips (no `xattr`, no `plutil`); no macOS runner (D17). Reopen only on an owner decision, because macOS minutes cost more | audit, D17 | ZS-MACCI (owner) |
| I13 | Languages: English only. Whether others are wanted is the owner's decision (category 15). Chat names in any script are already handled | audit F13 | ZS-I18N (owner) |
| I14 | Contact addresses on notices use the ZimPost domain (owner, 2026-12-08); no address text has been placed in the tool yet | owner desk 2026-12-08 | ZS-NOTICES (owner) |
| I15 | Stale text in `CLAUDE.md`: "Nothing exists in it before slice S1" and "from slice S1 on"; the HANDOFF holds three stacked notes whose "Next" lines disagree (B7 in one, DEL2 in the other) | this audit | ZS-DOCS |
| I16 | Local leftovers: worktree `audit-2026-12-05-ec7b40` and branches `claude/audit-2026-12-05-ec7b40`, `claude/loving-kilby-53996c`, `claude/silly-elion-4de832`, `claude/zs-p7-a11y-0613b6`, `feat/zs-p1-wal-reader`. All merged or empty, but deletion needs the owner's yes | this audit; `git worktree list` | ZS-DOCS (owner approval) |
| I17 | Gatekeeper wording on macOS 14 and 15, and the Full Disk Access prompt, never seen (U9 part) | `docs/PLAN.md` U9 | ZS-REAL |
| I18 | A commit-author email address in history matters only if the repository ever becomes public | audit F12, D17 | none (owner, only if public) |
| I19 | `LOCAL_NOTE` in `site/js/lib/dom.js` tells users to look for folders starting with "wa-saver"; the helper now makes `zimsaved-work.*` (the sweep still removes both). Fix the note | harvest 2026-12-12, checked 2026-12-14 | ZS-FIX1 |
| I20 | A cancel-timing browser check failed once in CI; cause not reproduced. Make it deterministic | harvest 2026-12-12 | ZS-FIX1 |
| I21 | No secret scan in the guards or CI; no `concurrency` block and no `timeout-minutes` in `guards.yml` | score 2026-12-14 | ZS-FIX1 |
| I22 | Six criteria had no measurement on 2026-12-14 (C1, C2, C3, C11, C12, C15) | `docs/SCORE-2026-12-14.md` | ZS-MEASURE |
| I23 | Version marker so earlier output still resumes, then align the helper and web file names (design step before ZS-NAMES, which is held) | plan 2026-12-14, ZS-NAMES held | ZS-NAMES-D (shipped 2026-12-16, `docs/names.md`), then ZS-NAMES (scheme 2) |
| I24 | Of 4 tests that skip on the Ubuntu runner, the `unzip` unpack now runs on Linux (ZS-SKIPS, 2026-12-16). 3 remain: `ditto`, `osascript`, `osacompile` are Apple tools; a stand-in would not test them, so they stay local-only unless the owner approves a macOS CI job (billed at a higher rate on a private repository, decision D8) | ZS-SYN report 2026-12-16 | ZS-SKIPS done; owner decision for the rest |
| I25 | Prove the cancel-timing fix over many runs (one CI failure on PR 34, cause inferred, never proven; loaded-machine failures seen on the update test at load near 900) | ZS-FIX1, ZS-UPDATE reports | 40 of 40 passed 2026-12-16 (`--cancel-only --repeat N`); cause still unproven |
| I26 | Safari run through the Mac driver needs `safaridriver --enable`, a system change for the owner; Lighthouse is not installed and needs a download (owner yes) | ZS-M2, 2026-12-16 | ZS-XBROWSER |
| I27 | Six rows of `docs/CLAIMS.md` are ESTIMATED or UNVERIFIED and shown on screen without a hedge; the Control-click route on macOS 14 and earlier; facts with no trigger term are not covered by the claims guard | ZS-T16, 2026-12-16 | The six have a hedge since ZS-SAFE1 (2026-12-17); proof stays with ZS-REAL; the rest is open |
| I28 | Owner desk questions ZT-1 to ZT-4 (wording for Omer Hanegbi or Omri Siri; copy change OK; optional real-Mac check) and the `#/free-up` page existing before its steps are written | ZS-T16 and ZS-UX2 reports | ZS-DEL2, ZS-NOTICES |
| I29 | The `parse` guard misses real syntax errors in a module: `node --check FILE.js` returns 0 for a broken ES module (seen with a name declared twice in `pick.js`, 2026-12-17, Node 22.24); CI uses the same call. Feed the text to `node --input-type=module --check -` and add a planted-error test | ZS-FLOW1, 2026-12-17 | Shipped in `feat/zs-i30-i29` (2026-12-24) |
| I30 | An older text does not yet match the safety words of ZS-SAFE1: the Mac helper script tells a person with a locked backup only to untick "Encrypt local backup" (`helper/save-media.sh`), without naming the browser tool or the way back. (The guide sentence "Leaving the box empty is fine" was fixed in ZS-SAFE1.) | ZS-SAFE1, 2026-12-17 | Shipped in `feat/zs-i30-i29` (2026-12-24) |
| I31 | One layout shift of 0.267 on Choose at 375 px, within half a second of a click (the browser's own measure: 0), in 1 of 7 runs of `run-flow1.py` at a load average near 11.8; the moved element had already left the page. The rerun under the lock: 0 in 3 of 3. Watch whether CI ever shows it | ZS-SAFE1, 2026-12-18 | Not planned; watch only |
- Owner request, 2026-12-19: Invite-only tool that holds chat data: before any wider access run /security-review, check one user cannot see another's saved items, and keep chat content out of logs, URLs and analytics. Source: one video (tool radar, global rules section 11), ESTIMATED; vet any plugin before install and ask the owner first.

## Suggestions saved 2026-12-22 (not decisions)

From a tool and idea review. None is planned. What other apps do, and what each tool sends over the network, is
ESTIMATED. Nothing was installed. Check licence and fit again before using a tool.

- Offline browse page by chat and month (warn that it is unencrypted).
- "On this day" photos.
- Year scrubber for photos.
- Choose chats before copying.
- Size by chat: bars showing which chats are biggest.
- Choose a date range.
- Tools: ExifReader (MPL-2.0, date taken), ogg-opus-decoder (voice notes, may need a security rule change, licence per package file), PhotoSwipe (MIT, swipe viewer).
- A plain "What leaves your device" table.
- A "Report a wrong fact" button (to a dedicated address, never a personal one).
- A "New since your last visit" line, stored only on the device.
