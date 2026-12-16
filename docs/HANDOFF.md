# Handoff: 2026-12-14 (score, plan, ZS-FIX1, ZS-MEASURE, ZS-UX1)

## Where things stand
- Score: `docs/SCORE-2026-12-14.md` (12 of 16 criteria scored, average 6.92; C1, C2, C3 UNKNOWN, C8 N/A). Measurements: `docs/MEASURE-2026-12-14.md`. Plan to reach 9: bottom of `docs/PLAN.md`.
- Shipped this week: score and plan (PR 33), ZS-FIX1 (PR 34: note names `zimsaved-work`, secret scan and note guards, CI concurrency and timeouts, retry after an aborted write), ZS-MEASURE and ZS-UX1 (PR 35: start buttons on the first phone screen).
- Earlier: ZS-UPD1 update delivery proven on old copies, ZS-DEPLOY-DOC, ZS-ZIP64, ZS-PWD, ZS-GUARDS, ZS-DEL1 copy report, ZS-P1 to ZS-P7, S1 to S8a.
- Guards: `python3 scripts/check.py` 15 of 15 (parse-extra and lint added by ZS-GUARDS and ZS-LINT, claims by ZS-T16, 2026-12-16). Browser tests (local and CI): flow 88, a11y 228, helper page 24, update 95 (ZS-UPDATE, `docs/UPDATE-PROOF-2026-12-16.md`).

## Open, needs the owner (owner desk file, "Zimsaved master, 2026-12-14")
First run on a real backup (U1 to U6, U8); hosting walkthrough (G3); notice texts OK (D21) and counsel wording; CI-only test tool for WebKit, Firefox and Lighthouse (ZS-XBROWSER); languages; deleting the old worktree and merged branches.

## Not done, no owner step
Held back on purpose (decision for the owner): ZS-NAMES. Making the helper and the web page write the same names would rename files for people who already saved with either route, so a second run would save duplicates. ZS-I18N-A moves strings only and lifts no score while the language decision (C8) is open. ZS-DEL2 needs the owner's OK on texts.

## Known
- The cancel-timing flake was reproduced once in CI; cause inferred (stray empty entry after an aborted write), retry added, not proven over many runs.
- Real backup, Safari, Firefox, phone, VoiceOver: unproven. Nothing is deployed.

## Next session prompt
> Model: Sonnet. Effort: medium. Open in: Whatsapp-saver. Read CLAUDE.md and docs/HANDOFF.md. Check the owner desk file for answers (real backup run, hosting, notices, CI test tool, languages). Build the slice they unlock: ZS-XBROWSER, ZS-DEPLOY, ZS-NOTICES or ZS-I18N. Done when `check.py` is all ok and the PR is merged.
