# Handoff: 2026-12-08

## Shipped
- ZS-P1: the web reader replays `ChatStorage.sqlite-wal` (audit finding F1) | `feat/zs-p1-wal-reader` |
  [PR 18](https://github.com/SamuelLClemens/whatsapp-saver/pull/18)
  - New `site/js/backup/sqlite-wal.js`, a pure WAL reader. `openSqlite(source, { wal })` reads pages from the WAL first.
  - The list screen shows an alert when replay is impossible:
    - `unreadable`: the `-wal` is listed but missing, damaged or failed to read;
    - `absent`: the database is in WAL mode, but the backup lists no `-wal`.
  - Design and rejected options: `docs/wal.md`.
- Earlier slices (S1 to S8a, audit PR 14): see git history and `docs/PLAN.md`.

## Verified
- `scripts/test_reader.js`: 76 of 76 under `jsc` on this Mac, and 76 of 76 under Node in CI (Ubuntu).
  - 31 checks are new. They compare the replay with sqlite3 and cover the damaged-WAL cases, the three edge cases and every warning path.
- The fixture now writes one whole chat and one chat rename into the `-wal` only, checked by sqlite3.
  - CI built it on Ubuntu, so the spill guard of the uncommitted case held there too.
- `tools/flow-test/run-wal.py`: 22 of 22 in headless Chrome over CDP, at 375 and 1280 px, light and dark, over four backup folders (WAL replayed, missing, damaged, not listed).
  - It also checks overflow, a same-origin network log and console errors.
  - I viewed the 375 dark "not listed" screenshot and the 1280 light "missing" one: the alert is first on the list and easy to read.
- Browser flow test: 70 of 70; only the local origin was requested (635 requests).
- Decrypt test: 153 of 153. `test_helper.py`: 41 of 41. `check.py`: all guards ok.
- CI `guards` on PR 18: pass (34 s).

## Not done / known issues
- U5 is still UNVERIFIED: whether a real Finder backup includes `ChatStorage.sqlite-wal`. Only the owner's own run can answer it.
- B7 in `docs/PLAN.md`: the Mac helper copies the `-wal` when it is present, but says nothing when it is missing or damaged.
- A false "absent" warning can appear after a clean checkpoint. This is the accepted cost (`docs/wal.md`).
- Nothing is deployed. Nothing has run on a real backup (U1 to U6 and U8 are open).
- The browser tests run only on this Mac. ZS-P2, which moves them into CI, is a separate session.

## Open decisions (need the owner)
1. The real-backup run, which now also answers U5 | recommended: run it when convenient, using the steps in `docs/feasibility.md`. Report only whether the red warning appears above "What was found".
2. G3 hosting walkthrough (decision D15) | still to do.
3. Helper tests on a macOS runner | they cost free minutes; no runner is added until the owner decides.

## Next session prompt
> Model: Sonnet. Effort: medium.
> Open in: /Users/zim/Claude Code/Whatsapp-saver.
> Read CLAUDE.md and docs/HANDOFF.md. Build backlog item B7: the Mac helper
> (`helper/save-whatsapp-media.sh`) warns in plain words when `ChatStorage.sqlite-wal` is
> missing or damaged, matching the web wording in `site/js/screens/progress.js`, with
> cases in `scripts/test_helper.py`.
> Done when: `test_helper.py` passes with the new cases, `check.py` is green, the PR is merged.
> Out of scope: replaying the WAL in the helper beyond what sqlite3 does; real backups.
