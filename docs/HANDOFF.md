# Handoff: 2026-12-04 (evening)

## Shipped (all on `main`, CI green)
- Kickoff | rules, plan, guards, CI | `c2d06b7`
- Plan: no Apple fee, free helper routes (decision D8) | PR 3 | `265951b`
- S3 fixture and backup reader | PR 1 | `2f0125b`
- S2 read-only probe, pick-test page, feasibility table | PR 2 | `7e1a83b`
- S1 site skeleton (router, service worker, update check, CSP) | PR 4 | `b17f3bb`
- S6 encrypted backup reader | PR 5 | `2cc4994`
- S5a Mac helper script, its test and the `shell` guard | PR 6 | `e0bf746`

## In flight when this was written
- S5a follow-up: zsh on the CI runner, so the helper test runs in CI (requested, not merged).
- S4 web flow (guide, pick, password, save, done) | in build on `feat/s4-web-flow`.

## Verified
- On `main` at `2cc4994`: `scripts/check.py` 7 of 7 ok (8 of 8 with `shell` at `e0bf746`); `scripts/test_reader.js` 45 of 45 under
  `jsc`; `scripts/probe_backup.py --self-test` passed; PRs 1 to 5 merged and CI `guards` green
  (checked with `gh` after `git fetch`).
- S1 screens: 42 of 42 checks, and S6: 153 of 153 checks, are the building sessions' own runs
  (reports in `docs/slices/`) plus green CI. They were not run a second time.
- S5a at `104f56b` (the tree merged as `e0bf746`): `scripts/test_helper.py` 41 passed, 0 failed, 0 skipped on this Mac
  (macOS 13.7.8), run by the session and again by the parent; the script was read in full.
- Free route (D8): a file fetched with `curl` carries no quarantine flag (measured on this Mac,
  4 sources in the plan).

## Not done / known issues
- Nothing is deployed. No preview address exists (gate G3).
- Nothing is measured on a real backup: U1 to U6 and U8 are open. Every reader and the helper
  have only seen invented fixture data. The real database layout may differ (17 assumptions
  are listed in `docs/slices/S5.md`).
- The Ubuntu CI runner has no zsh, so at `e0bf746` the helper's 41 checks run on a Mac only.
- S5b (helper page with the paste line and the zipped `.command`, unknown U9), S7 (to the
  phone) and S8 (launch) are not started.
- The ZimPost plan does not list this tool yet.
- Finished worktrees under `.claude/worktrees/` (s1, s2, s3, s6) and their local branches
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
> Read CLAUDE.md and docs/HANDOFF.md. Run `git fetch` and check the S5a zsh follow-up and the S4 branch
> `feat/s4-web-flow`: confirm what merged, rerun the guards and tests on `main`, and update the
> status lines in docs/PLAN.md. Then run /slice for S5b "helper page" (after S4 and S5a are on
> `main`): `site/js/screens/helper.js`, the served script copy with its SHA-256, the zipped
> `.command`, and the test for U9.
> Done when: both routes work from a local server on this Mac with the synthetic backup, the
> page shows the script's SHA-256, and the guards are green in CI.
> Out of scope: S7, S8, any real backup data. Owner steps (decisions 1 to 3) are walkthroughs.
