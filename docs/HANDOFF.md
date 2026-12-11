# Handoff: 2026-12-11 (ZS-UPD1 update delivery)

## Shipped (ZS-UPD1)
- `tools/update-test/run-chrome.py` (in `browser-tests.yml`, checkout now `fetch-depth: 0`): installs real older releases from git history (b17f3bb, ee3f58d), serves the current one, proves find-on-return, no self-reload, version line, only own caches removed, no user data in the release cache, canaries survive in localStorage, sessionStorage, IndexedDB, OPFS and an unrelated cache. 65 of 65 locally; 3 busy checks fail without the fix.
- Fix: a busy page (typed text or an open backup) is never reloaded, also not by another tab's update (`site/js/lib/update.js`, `app.js`, note in `index.html`).
- `docs/update-delivery.md`: guarantees and the past-address list. No address ever moved, no redirect added. Live hosts and a real phone: not verified (owner desk steps written).

# Handoff: 2026-12-09 (ZS-DEL1 verified-copy report)

## Shipped (ZS-DEL1)
- Both routes read every copy again, hash it and the backup source with SHA-256, and write `Zimsaved copy report.csv` (`path,bytes,sha256`, sorted by path bytes) with the proven files only. Web: `site/js/lib/sha256.js`, `report.js`, done-screen card `#copy-check`. Helper: pass after every run, plus `--verify` (check only). Exit 1 when anything is not proven. No phone contact, no deletion.
- Limits: the ZIP route cannot be checked (said on screen). Unticked kinds are called out. Route lists match except the known `?` and `"` fold and numbering order.
- Verified (invented fixtures): `test_verify.js` 21/21 (jsc), `test_helper.py` 67/67, web flow 78/78, Route A 24/24, a11y 228/228, build_helper 22/22, photos 50/50, `check.py` 10/10. Not run: Node-only tests (CI), screenshots of the new card at 375 px, real backup.

## Next
- ZS-DEL2 (needs owner OK on texts, SEEN claims re-read, counsel on wording). Gate: check card says every copy matches, or helper exits 0 with "Every copy was read again".

# Handoff: 2026-12-08 (ZS-P7 accessibility)

## Shipped (ZS-P7)
- `tools/a11y-test/run-chrome.py`: measures names, tap targets (44 px), text contrast (WCAG AA), focus rings, heading order and a keyboard-only walk of the whole flow, on 10 states at 375 and 1440 px, light and dark. Runs in CI (`browser-tests.yml`). No axe or Lighthouse was added (nothing downloaded).
- Fixes: helper "Read this script" links now 48 px tall and say they open in a new tab; progress bars named; copy boxes marked as groups.
- Before: 204 of 218 checks (helper links 27.9 px tall; checkbox box 24 px, its 48 px row is the target; the keyboard walk could not be run until a test bug was fixed). After: 228 of 228. Lowest contrast 5.23 (need 4.5). Keyboard walk: 22 of 22 (home, folder, password, list, save, done; focus lands on each new heading).
- Invented fixtures only. Real iPhone, Safari and VoiceOver checks are on the owner desk file.

## Previous handoff (ZS-NAME)

## Shipped
- ZS-NAME: the word "WhatsApp" is out of the tool's own names | branch `claude/zs-name-removal-2afb35`
  - Script `save-media.sh`, wrapper `Save Media.command`, default folder `~/Pictures/Zimsaved`, Photos folder `Zimsaved`,
    ZIP parts `Zimsaved media part N.zip`, module `site/js/backup/chat-media.js` (`listChatMedia`), cache prefix `zimsaved-`.
  - Every place where the word stays, and why: `docs/naming.md` (backup domain, fixtures, one footer line, the credit link, old names kept for old users).
  - Older users: an existing `~/Pictures/WhatsApp Saved` is kept in use (nothing moved), both-folders case tells the user, old Photos folder name kept, old caches deleted.
  - New plain note on the home, done and helper pages (other accounts on the Mac, leftover working copy). Permissions and cleanup unchanged. The "Test version" banner stays.
  - Notice texts for the owner: `reports/week-2026-12-08/legal-interview/zs-notice-texts-plain.md`. Backlog B8 (the owner's goal) and B9 (research: delete from the phone) are in `docs/PLAN.md`.
- Earlier: ZS-P1 to ZS-P4 (WAL replay, browser tests in CI, helper cleanup, memory measure), S1 to S8a.

## Verified (before on `d1f85e1`, after on this branch; invented fixtures only, no real backup)
- `check.py`: 10 of 10 guards, before and after. `test_reader.js` (jsc): 76 of 76 both times.
- `test_helper.py`: 47, now 50 (3 new older-folder cases). `test_photos.py`: 48, now 50 (2 new). `test_build_helper.py`: 22 of 22.
- Helper run on the plain fixture: 228 files, same names inside the folder, same SHA-256 list, same counts before and after.
- Browser: flow 70 of 70, helper page 22 of 22, WAL 22 of 22, decrypt 153 of 153, memory test (see PR text for the figures).
- `test_decrypt.js` and `test_save.js` need Node and run in CI only (no Node on this Mac).
- Screens at 1440 and 375 px: see PR text.

## Not done / known issues
- U5 and the real-backup run are still open (only the owner's own run answers them). B7 (helper warns on a missing `-wal`) is still open.
- B9 is research only: nothing built, nothing known about deleting from the phone.
- The "Test version" banner comes off only after the owner approves the notice texts (D21).

## Open decisions (need the owner)
1. Read and approve the notice texts (file above); item 3, 6 and 12 are new or reworded.
2. G3 hosting walkthrough (D15). 3. Helper tests on a macOS runner (free minutes, no runner added yet).

## Next session prompt
> Model: Sonnet. Effort: medium. Open in: /Users/zim/Claude Code/Whatsapp-saver.
> Read CLAUDE.md and docs/HANDOFF.md. Build backlog item B7: the Mac helper (`helper/save-media.sh`) warns in plain
> words when `ChatStorage.sqlite-wal` is missing or damaged, matching the web wording in `site/js/screens/progress.js`,
> with cases in `scripts/test_helper.py`. Done when `test_helper.py` passes, `check.py` is green, the PR is merged.
> Out of scope: replaying the WAL in the helper beyond what sqlite3 does; real backups.
