# Handoff: 2026-12-08 (ZS-NAME)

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
