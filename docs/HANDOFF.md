# Handoff: 2026-12-18

## Shipped
- ZS-DONE1 | `feat/zs-done1` | PR number in the merge commit. Done is one result card with one filled button (the reminder for next month), then "Check your copy" told once and "Good to know", side by side from 1,024 px. Saving shows one counter. Headings take the focus without a frame, guide numbers sit inside the step, the desktop column is 768 px, and the not-found page explains itself. Details: "ZS-DONE1 as built" in `docs/PLAN.md`.
- Before it: ZS-SAFE1 (PR 51), ZS-FLOW1 (PR 50), ZS-AUDIT-1217 (PR 49, `docs/AUDIT-2026-12-17.md`, overall 5.9).

## Verified
- `tools/flow-test/run-flow1.py --repeat 3` (headless Chrome, real clicks, 375 and 1440 px): 199 of 199. Done at 375 px is 1,939 px tall (3,334 in the audit). One filled button on Done and Stopped. One counter on Saving. Guide numbers 12 px clear. At 1,440 px the main button holds one line and the two cards are both 498 px. Worst layout shift 0.025. 1,394 requests, all same origin.
- run-chrome 144, a11y 228 (light and dark), update 95, decrypt 167, helper 24, password 12, WAL 26, and every script test passed. 16 of 16 guards, lint 0.
- C12 by the ten points: 9.5 of 10, so C12 9 (evidence in `docs/PLAN.md`). C6 and C15 are not scored again.

## Not done / known issues
- Not deployed, and never run on a real backup. Walkthrough ready: `docs/WALKTHROUGH-DEPLOY.md`.
- The Done height limit is 2,000 px for the Mac font. On a wider font (Linux in CI) the test raises it by the measured width of a sample line, at most 12 percent.
- The other audit scores have not been measured again since ZS-FLOW1.
- I30: `helper/save-media.sh` does not yet match the new safety words.
- I29: the `parse` guard misses real syntax errors in a module (`node --check` on a `.js` file).
- I31: one layout shift of 0.267 on Choose at 375 px in 1 of 7 runs under heavy load. Watch only.
- After a stopped save the person must choose the backup again, and type its password if it has one.
- "Same look everywhere" is still half: the password box is its own kind of box.
- Older: ZS-NAMES scheme 2 (`docs/names.md`), I24 (Ubuntu skips), I25 (cancel check flake, unproven).

## Open decisions (need the owner, in the owner desk file)
1. First run on the owner's own backup (U1 to U6, U8) | recommended: first of all.
2. Cloudflare Pages connection and subdomain (G3) | recommended: `zimsaved.zimpost.com`.
3. Notice texts and counsel wording (D21, ZT-1 to ZT-4, ZS-O-WORDS, "Free up the phone") | questions only.
4. Maker name and contact on the site (ZS-O-WHO) | recommended: "A ZimPost tool".
5. CI-only test tool (ZS-XBROWSER); deleting old worktrees and merged branches.

## Next session prompt
> Model: Sonnet. Effort: medium.
> Open in: /Users/zim/Claude Code/Whatsapp-saver.
> Read CLAUDE.md and docs/HANDOFF.md. The three audit slices are done. Fix I30: the helper (`helper/save-media.sh`) says the same safety words as the web page (saved copies have no password; turn "Encrypt local backup" and Full Disk Access back afterwards). Then fix I29: the `parse` guard checks a `.mjs` copy.
> Done when: `scripts/test_helper.py` checks both sentences, `check.py` catches a planted syntax error in a module, all guards pass and the PR is merged. Out of scope: new languages, the look, deploy.
