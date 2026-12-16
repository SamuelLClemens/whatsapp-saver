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
