# Handoff: 2026-12-24

## Shipped
- I30 and I29 | `feat/zs-i30-i29` | PR 61, `4b015ba`. The Mac helper now says the web page's safety sentences: saved copies have no password, tick "Encrypt local backup" again, turn Terminal off under Full Disk Access (claim K17). The `parse` guard pipes each file to `node --input-type=... --check -`, so a broken module fails. `site/helper/` files now change the manifest version and stay out of the precache.
- Before it: ZS-DONE1, ZS-SAFE1 (PR 51), ZS-FLOW1 (PR 50), ZS-AUDIT-1217 (PR 49).

## Verified
- Local, Node 22: 18 of 18 guards, lint 0, helper tests 95, build-helper 22, photos 50, reader 78, decrypt 167, save 42, verify 21, guard and header tests pass.
- Headless Chrome: flow 144, flow1 113 (one run), a11y 228, update 104, decrypt 167, helper 24, password 12, WAL 26, 512 MiB memory test.

## Not done / known issues
- Not deployed, and never run on a real backup, the helper included. Walkthrough ready: `docs/WALKTHROUGH-DEPLOY.md`.
- I31: one layout shift of 0.267 on Choose at 375 px in 1 of 7 runs under heavy load. Watch only.
- After a stopped save the person must choose the backup again, and type its password if it has one.
- "Same look everywhere" is still half: the password box is its own kind of box.
- Older: ZS-NAMES scheme 2 (`docs/names.md`), I24 (Ubuntu skips), I25 (cancel check flake, unproven).

- Branch `zs-d3-brand-home` (brand mark and Home hero) is pushed but not merged: backlog ZS-D3 in `docs/PLAN.md`.

## Playbook changes
- 2026-12-26: section 9, the decisions of 2026-12-25, two open threads, and the note that the repository is public.
- Section 4 item 2: the command that parse-checks a module with Node.

## Open decisions (need the owner, in the owner desk file)
1. First run on the owner's own backup (U1 to U6, U8) | decided: first step at the project's turn, after Mekonging (D22).
2. Cloudflare Pages connection and subdomain (G3) | going live is allowed after a successful run (D23); the address is still open.
3. Notice texts and counsel wording (D21, ZT-1 to ZT-4, ZS-O-WORDS, "Free up the phone") | questions only.
4. Maker name: decided, "A ZimPost tool" (D24, not built). Contact on the site: still open.
5. CI-only test tool (ZS-XBROWSER); deleting old worktrees and the merged `claude/*` branches (the eight `feat/zs-*` are approved, D25).

## Next session prompt
> Model: Sonnet. Effort: medium.
> Open in: /Users/zim/Claude Code/Whatsapp-saver.
> Read CLAUDE.md and docs/HANDOFF.md. No slice is ready without the owner: the next step is the first run on the owner's own backup (open decision 1). Walk the owner through it one tiny step at a time and record counts and sizes only.
> Done when: the results for U1 to U6 and U8 are written in `docs/PLAN.md`. Out of scope: new languages, the look, deploy.
