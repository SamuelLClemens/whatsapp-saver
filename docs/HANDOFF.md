# Handoff: 2026-12-04

## Shipped
- Project kickoff | `CLAUDE.md`, `docs/PLAN.md`, guards, CI file, `.gitignore`, launch entry |
  first commit on `main` (the one direct commit, authorised by the kickoff).

## Verified
- `python3 scripts/check.py`: every guard ok on the skeleton; the parse guard fails on a file
  with a syntax error and passes again once it is removed.
- The pinned action commits in `.github/workflows/guards.yml` match GitHub's tags (checked
  with `gh api` on 2026-12-04).
- Facts in `docs/PLAN.md` carry their source links; each is labelled CONFIRMED or UNVERIFIED.

## Not done / known issues
- No site yet: `site/` is empty until slice S1. No feature code exists.
- Nothing is measured on a real backup. Unknowns U1 to U8 in the plan wait for slice S2.
- The ZimPost plan does not list this tool yet. Add it when ZimPost runs its own `/kickoff`.

## Open decisions (need the owner)
1. G1 Legal: public name, address and disclaimer (a name containing "WhatsApp" is a trademark
   question) | goes to Omer Hanegbi or Omri Siri; Claude gives no advice on it.
2. G2 Money: closed on 2026-12-04. The owner pays nothing; the helper ships unsigned by two
   free routes (decision D8 in the plan).
3. G3 Hosting: Cloudflare Pages project and address | owner steps in S1.
4. Look and feel | default in the plan; set with the owner in S1.

## Next session prompt
> Model: Sonnet. Effort: medium.
> Open in: /Users/zim/Claude Code/Whatsapp-saver (not the workspace root).
> Read CLAUDE.md and docs/HANDOFF.md, then run /slice for S1 "Skeleton that deploys" in docs/PLAN.md.
> Done when: the preview address shows the home screen with a version line and the "Test version"
> banner, guards are green in CI, and a reload works offline.
> Out of scope: any backup-reading code. Start no other sessions.
