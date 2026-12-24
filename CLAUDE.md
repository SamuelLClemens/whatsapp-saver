# Whatsapp-saver (project CLAUDE.md)

@docs/PLAYBOOK.md

Single source of truth for this repo. Global rules in `~/.claude/CLAUDE.md` also apply.
Plan and slice roadmap: `docs/PLAN.md`. Last session: `docs/HANDOFF.md`.
The name people see is "Zimsaved" (owner, 2026-12-05, plan D11); "Whatsapp-saver" stays the
repository and folder name. The word "WhatsApp" is kept out of the tool's own names; where it stays and why is in `docs/naming.md`. It is not a public app: it is a ZimPost tool, by invite only (D9).

## What it is
A free, private tool that copies the media WhatsApp has already saved on an iPhone (photos,
videos, voice notes, documents) onto the person's own computer, sorted by chat and date. It
reads a local backup of the iPhone that the person makes with Finder. It is its own project
and its own site, linked from ZimPost the same way ZimplyTax is. Two routes, both planned:
- Web page: the person picks the backup folder on the page and everything runs in the browser.
- Mac helper: a file to double-click that does the same job without a browser.
Media comes first. Chat text is a later, smaller goal. iPhone first; Android and Windows later.

## Privacy promise (the product, not a feature)
- No server and no server functions. Nothing read from a backup leaves the device. No analytics,
  no fonts or scripts from other hosts.
- CSP enforces it: `connect-src 'self'`, no inline scripts. Changing the CSP needs an entry in
  `docs/PLAN.md` decisions with the reason. `scripts/check.py` fails on outside `fetch`,
  `XMLHttpRequest`, `sendBeacon`, `WebSocket` and `EventSource`.
- A backup password is typed each time, used in memory and never stored or logged.
- The tool only reads the backup. It never changes, moves or deletes anything in it, and it
  never touches the phone.
- Never put real backup data in fixtures, tests, logs, screenshots, issues or commits: no real
  names, numbers, chat titles, file names or media. Fixtures are built by a script from invented
  chats. Probe scripts print counts and sizes only.

## Layout (plain ES modules, no build step)
- `site/` is the only folder that gets published (Cloudflare Pages, output `site`, no build
  command). Docs, scripts, the helper source and CI stay outside it. Everything the site serves is in it.
- `site/index.html` loads `js/app.js` (router, at most 300 lines).
- `site/js/screens/<name>.js`: one module per screen. `site/js/lib/`: shared helpers.
- `site/js/backup/`: the pure backup reader. No DOM, no storage, no network. Files in, list out.
- `site/js/vendor/`: self-hosted third-party code, each folder with a `SHA256SUMS` file
  (exempt from size limits; versions recorded in `docs/PLAN.md`).
- `site/css/tokens.css` (colour, type, spacing, radius, light and dark) and `site/css/app.css`.
- `site/sw.js` reads `site/asset-manifest.json`; its `version` names the cache.
- `helper/`: the Mac helper, a plain zsh script using only what macOS ships (slice S5).
- Repo root: `scripts/check.py` (guards), `scripts/build-manifest.py`.

## Hard rules
- Never commit to `main` (the kickoff commit was the one exception). Branch `feat/*`, PR, then
  Claude merges its own PR once CI is green and cleans up (owner rule, 2026-12-04). Never bypass
  a check. A PR with no CI run is not green.
- Proof before promises. The facts about the backup format come from open-source code, not from
  Apple or WhatsApp. A claim counts only after it is measured on a real backup (slice S2) or has
  three independent sources. `docs/PLAN.md` labels each fact CONFIRMED, UNVERIFIED or ESTIMATED.
- The site says "Test version" on every screen until the gates in `docs/PLAN.md` are signed.
  ZimPost does not link to it before that.
- Honest copy: say what the tool cannot do (media deleted from the phone or never downloaded is
  not in a backup; view-once media is not saved). Never promise that everything is recovered.
- Every shipped file change ships a new manifest: `python3 scripts/build-manifest.py` (`site/helper/` changes the version but is not precached).
- Update delivery: a visible version line, an update check on return to the page, a redirect
  from every past start address, and the manifest guard. An update never interrupts a running
  copy: no automatic reload while a copy is in progress.
- No source file over 1,500 lines or 100 KB. One module per screen.
- No em dashes anywhere (use a comma, colon, period or " - ").
- Legal, trademark, terms-of-service, disclaimer and liability questions: the owner decides; Claude gives
  no legal advice and presents the options neutrally.
- Owner steps (GitHub, Cloudflare, domain, Apple) are done by the owner, one tiny step per
  message with the exact link and a table of field and value. Claude never types or sees
  passwords or keys.
- The project is free to build and to use (decision D8): no Apple Developer Program, no paid
  signing, no paid service. Any cost at all needs a new owner decision first.

## Verify (proof, not claims)
- Guards: `python3 scripts/check.py` (parse, size, bytes, manifest, network, dashes, vendor, shell,
  helper, data, note, secrets, parse-extra, lint, claims, strings, contrast, release: 18 guards). `python3 scripts/lint.py` prints the lint findings (count must be 0). The secrets guard reads the tree and the whole git history and prints the
  file or commit and the pattern name, never the value.
  Must pass before a PR.
- Parse-check edited JS: `jsc -m FILE` (Node is at `~/.local/bin/node`, not on the PATH; `jsc` lives at
  `/System/Library/Frameworks/JavaScriptCore.framework/Versions/A/Helpers/jsc`). Node runs in CI.
  `node --check FILE.js` passes a broken module: pipe it, `node --input-type=module --check - <FILE` (the `parse` guard does this).
- Serve: the `.claude/launch.json` entry `whatsapp-saver` (port 8766).
- Screens: headless Chrome over CDP at 1440 and 375 px, light and dark. The browser pane is
  always hidden and cannot measure layout. Headless Chrome here needs `--no-sandbox` and a
  profile outside `/private/tmp`; drivers live in `~/Library/Caches/nomadic-audit/`.
- Privacy proof: the network log of a full run shows only same-origin requests.
- Reader proof: a full run on the fixture backup lists every fixture file with its chat and date.
- The fixture's `ChatStorage.sqlite-wal` bytes change every run (random WAL salts); the rows do not.
  Compare decoded rows, never WAL bytes. A tool that reads the chat database must read its `-wal`.
- `run-flow1.py --shots` pictures hold the first window only; measure lower parts with a check, not by eye.
- Real proof: the owner runs it on their own backup. Report counts and sizes, never content.

## Git
- Stage named files only. Check `git branch --show-current` and `git status` before committing.
- `git fetch` before any claim about merge or PR state. Delete branches after merge.
- `site/asset-manifest.json` is a shared hot line: branches that change shipped files are stacked.
- No AI-attribution lines in commits or PR text.
