# Playbook: Zimsaved (folder Whatsapp-saver)

Loaded every session through `@docs/PLAYBOOK.md` in `CLAUDE.md`. It is this project's working
tool: follow it, and add to it. Max 100 lines; move detail into a `docs/` file and link it.

## How to use it
- Start: it is already in context. Follow section 1, then the read map (section 2). Do not explore.
- During: the same turn the owner states an idea, decision or rule, write it down (section 9).
- A trap hit twice, or a command that took trial and error: one dated line in section 7.
- End: `/handoff` lists what changed in this file. The owner has the final say on every decision.

## 1. Start of session
1. Model and effort question first (global rule 2). No reads before the answer.
2. Read plan limits. Weekly use above 70 percent: say so in one line.
3. Read `docs/HANDOFF.md` and only the slice entry in `docs/PLAN.md`.
4. `git fetch`, `git branch --show-current`, `git status`. Branch `feat/*`, never `main`.

## 2. Read map (read only this, skip the rest)
- A slice: its entry in `docs/PLAN.md` (fact labels CONFIRMED, UNVERIFIED, ESTIMATED). Naming: `docs/naming.md`.
- The backup reader: `site/js/backup/`. The Mac helper: `helper/`.
- Skip: `site/js/vendor/`, `fixture-out*/` (generated).

## 3. Run it locally
Launch entry `whatsapp-saver` in `.claude/launch.json` (port 8766).
Node is at `~/.local/bin/node`, not on PATH.

## 4. Before any push (local, in this order)
1. `python3 scripts/check.py` (18 guards) and `python3 scripts/lint.py` (finding count must be 0).
2. Parse-check edited JS: `jsc -m FILE`. `node --check FILE.js` passes a broken module: use `node --input-type=module --check - <FILE`.
3. Reader proof: a full run on the fixture backup lists every fixture file with its chat and date.
4. Privacy proof: the network log of a full run shows only same-origin requests.
5. Real screen at 1440 and 375 px, light and dark (headless Chrome over CDP, `--no-sandbox`, profile outside `/private/tmp`).

## 5. Release or deploy
- Any shipped file change: `python3 scripts/build-manifest.py`.
- The site says "Test version" on every screen until the gates in `docs/PLAN.md` are signed. ZimPost does not link to it before that.
- Free to build and use (D8): any cost needs a new owner decision first.

## 6. Push, PR, merge
1. One push per finished slice (global rule 5b).
2. PR green and mergeable (`git fetch`, `gh pr view`; a PR with no CI run is not green), then `gh pr merge N --squash --delete-branch`.
3. `git checkout main && git pull --ff-only && git fetch -p`; delete merged local branches.
4. No AI-attribution lines in commits or PR text. `site/asset-manifest.json` is a hot line: stack branches.

## 7. Traps and lessons (dated, newest last)
- Entries before 2026-12-18 are undated.
- Fixture `ChatStorage.sqlite-wal` bytes change every run: compare decoded rows, never WAL bytes.
- A tool that reads the chat database must read its `-wal`.
- `run-flow1.py --shots` pictures hold the first window only.
- Never put real backup data (names, numbers, chat titles, files) in fixtures, logs, screenshots or commits. Probe scripts print counts and sizes only.
- The tool only reads the backup; it never changes anything in it.
- 2026-12-19: edges of fields and containers use `--border` (3:1 or more), never `--line` (decoration only); the contrast guard reads `site/css/tokens.css`. The release guard compares `site/` to `origin/main`: after any shipped change run `python3 scripts/build-manifest.py`.
- 2026-12-19: Invite-only tool that holds chat data: before any wider access run /security-review, check one user cannot see another's saved items, and keep chat content out of logs, URLs and analytics. Source: one video (tool radar, global rules section 11), ESTIMATED; vet any plugin before install and ask the owner first.

## 8. Needs the owner
- Real proof: the owner runs it on their own backup; report counts and sizes, never content.
- GitHub, Cloudflare, domain, Apple steps: the owner, one tiny step per message, exact link, field and value table.
- The owner decides everything. Legal, HR or contract points: Claude gives no advice, presents neutral options, and the decision is recorded with its date (section 9).

## 9. Keep list (never lose anything)
- Backlog file: `docs/PLAN.md`. Every idea or feature the owner mentions is written there in the same
  turn. An entry leaves only when it ships (note the PR) or the owner drops it in words.
- Decisions (date, decision):
  - 2026-12-18: every project has this playbook; the owner has the final say on every decision (global rules).
  - 2026-12-05 D11: the name people see is Zimsaved.
  - D9: by invite only, not a public app.
  - D8: free to build and to use; any cost needs a new owner decision.
  - 2026-12-22: old score and audit files live in the owner's private folder `reports/old-score-files-2026-12-22/zimsaved/`, not in this repository. A document that names one means that copy. Never commit a new score or audit report here.
  - 2026-12-25 D22 to D25 (`docs/PLAN.md`): for the owner and family; after Mekonging; real backup run, fixes, unadvertised link, then faults only; maker name "A ZimPost tool"; eight old `feat/zs-*` branches may go.
- Open threads: notice texts (D21, the owner reads them at the project's turn); unmerged brand branch `zs-d3-brand-home` (backlog ZS-D3).
- The repository is PUBLIC (checked 2026-12-26). D17 was written when it was private: no personal data in any file or commit.

## 10. End of session
Run `/handoff`. Put new lessons in section 7, new decisions in section 9, and name each change in
the handoff under "Playbook changes".
