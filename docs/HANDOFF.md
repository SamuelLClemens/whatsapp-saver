# Handoff: 2026-12-16 (week of 2026-12-14, all buildable slices shipped; ZS-NAMES-D added)

## Where things stand
- Score: `docs/SCORE-2026-12-14.md`: 13 of 16 scored, average 7.15 (C1, C2 UNKNOWN, C8 N/A). Measurements: `docs/MEASURE-2026-12-14.md`. Plan: bottom of `docs/PLAN.md`.
- Merged this week: PRs 33 to 43 (score and plan; ZS-FIX1; ZS-MEASURE and ZS-UX1; ZS-DOCS; ZS-HDR and ZS-M2; ZS-UX2; ZS-SYN; ZS-GUARDS and ZS-LINT; ZS-WALK; ZS-PWD and ZS-B7; ZS-UPDATE and ZS-T16). Main held 893db1c when written.
- Guards: `python3 scripts/check.py` 15 of 15. Browser tests (local and CI): flow 122, a11y 228, helper page 24, update 95, password and WAL tests. Headers: 8 of 8 served by a local server.
- NOT DEPLOYED: no host exists, so live headers, Lighthouse and phone proof are UNKNOWN. Walkthrough ready: `docs/WALKTHROUGH-DEPLOY.md`.

## Open, needs the owner (owner desk file, sections "Zimsaved")
First real-backup run (U1 to U6, U8); Cloudflare Pages connection and subdomain (G3); notice texts and counsel wording (D21, ZT-1 to ZT-4); CI-only test tool (ZS-XBROWSER); languages; deleting old worktrees and merged branches.

## Not done, no owner step
ZS-I18N-A shipped (strings in `site/js/strings.js`, guard `strings`, 16 guards; flow 124, a11y 228; cancel runs 40 of 40). ZS-NAMES-D shipped (PR 47): names marker `.zimsaved-names` (`scheme=1`) in both routes, design and the helper/web difference table in `docs/names.md`, no name changed. ZS-NAMES (scheme 2: align the table rows, new empty folders get scheme 2) is now buildable. Proof: helper test 84, test_save.js 41, flow 124 (375 and 1440 px, no visible change), Photos 50. ZS-I18N-A lifts no score while C8 is open. 4 Ubuntu helper-test skips remain (I24). Flake fix unproven over many runs (I25).

## Next session prompt
> Model: Sonnet. Effort: medium. Open in: Whatsapp-saver. Read CLAUDE.md and docs/HANDOFF.md. Check the owner desk file for answers, then build the slice they unlock (ZS-DEPLOY, ZS-REAL, ZS-NOTICES, ZS-XBROWSER, ZS-I18N), or ZS-NAMES (scheme 2, `docs/names.md`). Done when `check.py` is all ok and the PR is merged.
