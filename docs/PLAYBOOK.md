# Playbook: Zimsaved (folder Whatsapp-saver)

Loaded every session through `@docs/PLAYBOOK.md` in `CLAUDE.md`. Procedures only; facts and
rules stay in `CLAUDE.md`, the roadmap in `docs/PLAN.md`, the last session in `docs/HANDOFF.md`.
Keep under 80 lines. Change it in the same PR that changes the procedure.

## 1. Start of session
1. Model and effort question first (global rule 2). No reads before the answer.
2. Read plan limits. Weekly use above 70 percent: say so in one line.
3. Read `docs/HANDOFF.md` and only the slice entry in `docs/PLAN.md`.
4. `git fetch`, `git branch --show-current`, `git status`. Branch `feat/*`, never `main`.

## 2. Run it locally
Launch entry `whatsapp-saver` in `.claude/launch.json` (port 8766).
Node is at `~/.local/bin/node`, not on PATH.

## 3. Before any push (local, in this order)
1. `python3 scripts/check.py` (16 guards) and `python3 scripts/lint.py` (finding count must be 0).
2. Parse-check edited JS: `jsc -m FILE`. `node --check` passes a broken module in a `.js` file: check a copy named `.mjs`.
3. Reader proof: a full run on the fixture backup lists every fixture file with its chat and date.
4. Privacy proof: the network log of a full run shows only same-origin requests.
5. Real screen at 1440 and 375 px, light and dark (headless Chrome over CDP, `--no-sandbox`, profile outside `/private/tmp`).

## 4. Release or deploy
- Any shipped file change: `python3 scripts/build-manifest.py`.
- The site says "Test version" on every screen until the gates in `docs/PLAN.md` are signed. ZimPost does not link to it before that.
- Free to build and use (D8): any cost needs a new owner decision first.

## 5. Push, PR, merge
1. One push per finished slice (global rule 5b).
2. PR green and mergeable (`git fetch`, `gh pr view`; a PR with no CI run is not green), then `gh pr merge N --squash --delete-branch`.
3. `git checkout main && git pull --ff-only && git fetch -p`; delete merged local branches.
4. No AI-attribution lines in commits or PR text. `site/asset-manifest.json` is a hot line: stack branches.

## 6. Traps seen before
- Fixture `ChatStorage.sqlite-wal` bytes change every run: compare decoded rows, never WAL bytes.
- A tool that reads the chat database must read its `-wal`.
- `run-flow1.py --shots` pictures hold the first window only.
- Never put real backup data (names, numbers, chat titles, files) in fixtures, logs, screenshots or commits. Probe scripts print counts and sizes only.
- The tool only reads the backup; it never changes anything in it.

## 7. Needs the owner
- Real proof: the owner runs it on their own backup; report counts and sizes, never content.
- GitHub, Cloudflare, domain, Apple steps: the owner, one tiny step per message, exact link, field and value table.
- Legal, trademark, terms, liability: Omer Hanegbi or Omri Siri.

## 8. End of session
Run `/handoff`. Add any new lesson to section 6, not to a chat message.
