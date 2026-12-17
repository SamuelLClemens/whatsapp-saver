# Handoff: 2026-12-17

## Shipped
- ZS-FLOW1 | `feat/zs-flow1` | PR number in the merge commit. Screens open at the top, each has its own title, leaving a save asks first, read errors say what went wrong, pages do not jump, Home says a Mac is needed, the selector is out of `strings.js`.
- Before it: ZS-AUDIT-1217 (PR 49), report `docs/AUDIT-2026-12-17.md`, overall 5.9.

## Verified
- New test `tools/flow-test/run-flow1.py` (headless Chrome, real clicks, 375 and 1440 px): 202 of 202 in 5 runs, largest layout shift 0.021 (limit 0.1). The old version passes 23 of 62, so the test sees the faults.
- 16 of 16 guards. Flow 124, helper 24, password 12, write-ahead log 26, accessibility 228, update 95, decrypt 167: all pass. The 512 MiB memory test runs in CI only.

## Not done / known issues
- Not deployed, and never run on a real backup. Walkthrough ready: `docs/WALKTHROUGH-DEPLOY.md`.
- The audit scores are not measured again after ZS-FLOW1.
- I29: the `parse` guard misses real syntax errors in a module (`node --check` on a `.js` file). Small, no owner needed.
- The footer (version line, "nothing leaves this device", "not affiliated" notice) now starts below the first window on every screen, so short screens need a scroll to see it. The update bar is at the top and is not affected.
- The folder screen has about one empty window above its footer; the space keeps the page still when the password box opens.
- The Saving screen shows two counters that can differ: ZS-DONE1.
- Older: ZS-NAMES scheme 2 (`docs/names.md`), I24 (Ubuntu skips), I25 (cancel check flake, unproven).

## Open decisions (need the owner, in the owner desk file)
1. First run on the owner's own backup (U1 to U6, U8) | recommended: first of all.
2. Cloudflare Pages connection and subdomain (G3) | recommended: `zimsaved.zimpost.com`.
3. Notice texts and counsel wording (D21, ZT-1 to ZT-4, ZS-O-WORDS) | questions only.
4. Maker name and contact on the site (ZS-O-WHO) | recommended: "A ZimPost tool".
5. CI-only test tool (ZS-XBROWSER); deleting old worktrees and merged branches.

## Next session prompt
> Model: Sonnet. Effort: medium.
> Open in: /Users/zim/Claude Code/Whatsapp-saver.
> Read CLAUDE.md and docs/HANDOFF.md. Run /slice for slice ZS-SAFE1: honest safety words.
> Done when: every line of its "Done when" in docs/PLAN.md is measured at 375 px, `check.py` is all ok and the PR is merged. Out of scope: ZS-DONE1, new languages.
