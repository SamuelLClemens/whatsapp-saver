# Handoff: 2026-12-05

## Shipped (all on `main`, CI green)
- Kickoff | rules, plan, guards, CI | `c2d06b7`
- Plan: no Apple fee, free helper routes (decision D8) | PR 3 | `265951b`
- S3 fixture and backup reader | PR 1 | `2f0125b`
- S2 read-only probe, pick-test page, feasibility table | PR 2 | `7e1a83b`
- S1 site skeleton (router, service worker, update check, CSP) | PR 4 | `b17f3bb`
- S6 encrypted backup reader | PR 5 | `2cc4994`
- S5a Mac helper script, its test and the `shell` guard | PR 6 | `e0bf746`
- CI: zsh on the runner, so the helper test runs there | PR 7 | `52d72dd`
- S7a Photos import script and its test | PR 9 | `c9376cc`
- S4 web flow (guide, pick, password, save, done; folder and ZIP writers) | PR 10 | `ae9a429`
- S5b helper page (route `/helper`, served scripts, ZIP, SHA-256 list, `_headers`) | PR 12 | `282dde3`
- Audit 2026-12-05: `data` guard (10 guards now) | PR 14 | `e762fb3`; report `docs/audit-2026-12-05.md`

## In flight
- Nothing. Every slice that does not need the owner is built and merged.

## Verified
- On `main` at `2cc4994`: `scripts/check.py` 7 of 7 ok (8 of 8 with `shell` at `e0bf746`); `scripts/test_reader.js` 45 of 45 under
  `jsc`; `scripts/probe_backup.py --self-test` passed; PRs 1 to 5 merged and CI `guards` green
  (checked with `gh` after `git fetch`).
- S1 screens: 42 of 42 checks, and S6: 153 of 153 checks, are the building sessions' own runs
  (reports in `docs/slices/`) plus green CI. They were not run a second time.
- S5a at `104f56b` (the tree merged as `e0bf746`): `scripts/test_helper.py` 41 passed, 0 failed, 0 skipped on this Mac
  (macOS 13.7.8), run by the session and again by the parent; the script was read in full.
- Free route (D8): a file fetched with `curl` carries no quarantine flag (measured on this Mac,
  4 sources in the plan). U9 measured: a zipped `.command` keeps its executable bit, inherits
  the quarantine flag and is rejected as unsigned until allowed once.
- On `main` at `282dde3`, run by the parent session: `check.py` 9 of 9, `test_helper.py` 41 of
  41, `test_photos.py` 47 of 47, `test_build_helper.py` 22 of 22, browser flow test 70 of 70,
  helper page test 22 of 22; served scripts equal `helper/`, hashes equal `shasum`; 375 px
  screenshots of the flow and the helper page viewed.

## Not done / known issues
- Nothing is deployed. No preview address exists (gate G3).
- Nothing is measured on a real backup: U1 to U6 and U8 are open. Every reader and the helper
  have only seen invented fixture data. The real database layout may differ (17 assumptions
  are listed in `docs/slices/S5.md`).
- No real Photos import has run: 12 assumptions in `docs/slices/S7.md` wait for the owner's
  first run in `--test` mode.
- The browser tests are local only. Safari, Firefox and real folder dialogs are untested.
- Not verified on the helper page: the Gatekeeper wording on macOS 14 and 15, the Full Disk
  Access and Photos prompts, and that the host applies `site/_headers`.
- The helper and the web tool name some folders and same-second files differently (see S5).
- S8 (launch) is not started.
- The ZimPost plan does not list this tool yet.
- Finished worktrees under `.claude/worktrees/` (s1, s2, s3, s5, s6) and their local branches
  still exist. The owner approves the deletion list first.

## Open decisions (need the owner)
1. G1 Legal: public name, address and disclaimer (a name containing "WhatsApp" is a trademark
   question) | goes to Omer Hanegbi or Omri Siri; Claude gives no advice on it.
2. G3 Hosting: the Cloudflare Pages project and address | a walkthrough, one step per message.
3. The real-backup test | the owner makes a Finder backup and runs the probe; the steps are in
   `docs/feasibility.md`. It unblocks U1 to U6 and U8 and the "done" line of S4 and S5.
4. Helper tests in CI on a real Mac | a macOS runner counts against the free minutes of a
   private repository; until the owner decides, no macOS runner is added.
5. Look and feel | the default from the plan is in use.

## Next session prompt
> Model: Sonnet. Effort: medium.
> Open in: /Users/zim/Claude Code/Whatsapp-saver (not the workspace root).
> Read CLAUDE.md and docs/HANDOFF.md. Walk the owner through the first real runs, one tiny
> step per message: the probe (`docs/feasibility.md`), the web flow (`docs/slices/S4.md`), the
> helper by both routes (`docs/slices/S5b.md`), and the Photos script in `--test` mode
> (`docs/slices/S7.md`). Everything stays free: any cost needs a new owner decision first.
> Done when: the owner's counts are recorded (counts only) and U1 to U6 and U8 are answered.
> Out of scope: S8 until gates G1 and G3 are decided. No real data in any file or log.
