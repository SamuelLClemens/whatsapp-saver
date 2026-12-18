# Handoff: 2026-12-18

## Shipped
- ZS-SAFE1 | `feat/zs-safe1` | PR number in the merge commit. Choose and Done say that the saved copies have no password. The helper page sends people with a password to the browser tool first, and a new card says how to put "Encrypt local backup" and Full Disk Access back. The six `gap` claims have a hedge. A save that ends, is stopped or fails closes the backup. A stopped ZIP run no longer counts files of the dropped ZIP as saved.
- Before it: ZS-FLOW1 (PR 50), ZS-AUDIT-1217 (PR 49, `docs/AUDIT-2026-12-17.md`, overall 5.9).

## Verified
- `tools/flow-test/run-flow1.py` with the new safety checks (headless Chrome, real clicks, 375 and 1440 px): 164 of 164 in 3 runs, worst layout shift 0.021 (limit 0.1), 1,394 requests, all same origin. Screenshots checked at 375 px: helper, put back, Choose, Stopped, Done.
- 16 of 16 guards; `docs/CLAIMS.md` 0 `gap` rows. Flow 139, helper 24, password 12, write-ahead log 26, accessibility 228, update 95, decrypt 167, all pass. Script tests: helper build 22, helper 84, photos 50, guards, headers, reader 78, save 42, verify 21, decrypt 167.

## Not done / known issues
- Not deployed, and never run on a real backup. Walkthrough ready: `docs/WALKTHROUGH-DEPLOY.md`.
- The audit scores are not measured again after ZS-FLOW1 and ZS-SAFE1.
- The hedges make the six claims honest, they do not prove them (`docs/CLAIMS.md`).
- C4, the words "never counted": check them when a host is chosen (ZS-DEPLOY).
- After a stopped save the person must choose the backup again, and type its password if it has one. This is the price of closing the backup.
- I29: the `parse` guard misses real syntax errors in a module (`node --check` on a `.js` file). Small, no owner needed.
- I31: one layout shift of 0.267 on Choose at 375 px in 1 of 7 local runs under heavy load; 0 in the rerun. Watch only.
- I30: `helper/save-media.sh` does not yet match the new safety words.
- The footer starts below the first window on every screen; the folder screen has about one empty window above it.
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
> Read CLAUDE.md and docs/HANDOFF.md. Run /slice for slice ZS-DONE1: a real finish.
> Done when: every line of its "Done when" in docs/PLAN.md is measured at 375 px, `check.py` is all ok and the PR is merged. Out of scope: new languages, the maker name, ZS-DEPLOY.
