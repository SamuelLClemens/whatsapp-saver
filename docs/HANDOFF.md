# Handoff: 2026-12-17

## Shipped
- ZS-AUDIT-1217 (docs only) | `feat/zs-audit-1217` | PR number in the merge commit. Report `docs/AUDIT-2026-12-17.md`: 16 of 16 criteria, overall 5.9 (Design 6.0, UX 4.8, Code 7.0). It replaces `docs/SCORE-2026-12-14.md`, which was too generous.

## Verified
- Audited `main` at d94907b (PR 48). 16 of 16 guards; 17 of 17 local test runs (flow 124, a11y 228, update 95, decrypt 167). The 512 MiB memory test runs in CI only.
- Headless Chrome at 375 and 1440 px, screenshots in `docs/audit-shots/2026-12-17/`. C1 to C3 are measured on this computer only, not on a live address.

## Not done / known issues
- Not deployed, and never run on a real backup. Walkthrough ready: `docs/WALKTHROUGH-DEPLOY.md`.
- Next slices, no owner needed: ZS-FLOW1, ZS-SAFE1, ZS-DONE1 (`docs/PLAN.md`, "Next slices from the audit of 2026-12-17"). Older: ZS-NAMES scheme 2 (`docs/names.md`), I24 (Ubuntu skips), I25 (cancel check flake, unproven).

## Open decisions (need the owner, in the owner desk file)
1. First run on the owner's own backup (U1 to U6, U8) | recommended: first of all.
2. Cloudflare Pages connection and subdomain (G3) | recommended: `zimsaved.zimpost.com`.
3. Notice texts and counsel wording (D21, ZT-1 to ZT-4, ZS-O-WORDS) | questions only.
4. Maker name and contact on the site (ZS-O-WHO) | recommended: "A ZimPost tool".
5. CI-only test tool (ZS-XBROWSER); deleting old worktrees and merged branches.

## Next session prompt
> Model: Sonnet. Effort: medium.
> Open in: /Users/zim/Claude Code/Whatsapp-saver.
> Read CLAUDE.md and docs/HANDOFF.md. Run /slice for slice ZS-FLOW1: the main path holds together.
> Done when: every line of its "Done when" in docs/PLAN.md is measured at 375 and 1440 px, `check.py` is all ok and the PR is merged. Out of scope: ZS-SAFE1, ZS-DONE1, new languages.
