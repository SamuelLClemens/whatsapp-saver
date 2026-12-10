# Operations runbook: deploy, roll back, check it is up

Written 2026-12-10 (slice ZS-DEPLOY-DOC). Audit row: `docs/AUDIT-2026-12-09.md`, category 19.
Nothing in this file has been run against a live host: no host exists yet (see "Status").

## Status (what is and is not decided)
| Item | State | Where recorded |
|---|---|---|
| Host | Cloudflare Pages, free plan | Decision D15, `docs/PLAN.md` (2026-12-05) |
| Cloudflare Pages project | NOT CREATED. Owner step | `docs/PLAN.md` G3 |
| Address (ZimPost subdomain) | UNKNOWN. The name is not chosen | owner desk, 2026-12-10 |
| How a release reaches the host (Git connection or file upload) | UNKNOWN. Not chosen | owner desk, 2026-12-10 |
| Uptime watcher | UNKNOWN. Needs a free tool and an owner decision (D8: no cost) | owner desk, 2026-12-10 |

Fixed by the repository, whatever the answers above are: the published folder is `site/`, there is no build
command, the output folder is `site` (`CLAUDE.md`, "Layout"). The headers live in `site/_headers`.

## Words used
- Release: the state of `main` after a merged pull request, with a rebuilt `site/asset-manifest.json`.
- Deployment: one copy of a release on the host. Cloudflare keeps old deployments.
- Header check: `python3 -I scripts/check_headers.py`. It reads `site/_headers` and proves each declared header.

## A. Before any deploy (the builder session does this, not the owner)
1. `git fetch`, then confirm the pull request is merged and CI is green on `main`.
2. Run `python3 scripts/check.py` (must pass) and `python3 -I scripts/check_headers.py` (must print `ok`).
3. Confirm `site/asset-manifest.json` was rebuilt for any shipped file change (`python3 scripts/build-manifest.py`).

## B. One-time setup (owner steps, one step per message, done together with Claude)
The owner types every password and code personally. Claude never sees or types them.
| Step | Where | What |
|---|---|---|
| 1 | https://dash.cloudflare.com/ | Sign in with the owner's own Cloudflare account (free) |
| 2 | Left menu, Workers and Pages | Create, then Pages |
| 3 | Connect to Git, or Upload assets | UNKNOWN which. Decide first (owner desk) |
| 4 | Project name | UNKNOWN. Owner decides the name |
| 5 | Production branch | `main` (only if Git is chosen) |
| 6 | Build command | empty (nothing is built) |
| 7 | Build output directory | `site` |
| 8 | Environment variables | none. Never add a secret here |
| 9 | Custom domains, Set up a domain | the ZimPost subdomain, UNKNOWN. DNS is changed only after the owner's yes |
After step 9, the owner sends Claude the address. Claude then runs the live header check (section D).

## C. Deploy
Same steps for every release.
1. Merge the pull request into `main` (Claude does this after CI is green).
2. Git connection chosen: Cloudflare builds and publishes `main` on its own. Open https://dash.cloudflare.com/ then
   Workers and Pages, the project, Deployments, and wait for the newest row to say Success.
3. File upload chosen: the owner uploads the `site` folder in the same screen, Create deployment. UNKNOWN until chosen.
4. Run the live header check (section D, step 1).
5. Open the address in a private window. The footer shows the version line. Confirm it is the release just merged.
6. A copy already open on someone's phone updates on its next return to the page (update check; see `docs/PLAN.md`,
   update delivery). It never reloads while a copy is running.

## D. Check that it is up (manual, no cost)
1. Header check: `python3 -I scripts/check_headers.py --url https://ADDRESS` (read-only, one request per path).
   `ok` means every header in `site/_headers` arrives with its exact value. A line `header X is missing` means the host
   dropped it: roll back (section E) and tell the owner.
2. Page check: open the address. The home screen loads and says "Test version".
3. Host status: https://www.cloudflarestatus.com/ (Cloudflare's own status page).
4. Automatic watcher: UNKNOWN. A free external uptime tool needs an owner decision and an account. Until then, steps 1 to 3
   are run by hand after every deploy and once a week.

## E. Roll back
1. Open https://dash.cloudflare.com/ then Workers and Pages, the project, Deployments.
2. Find the last row that was good (a successful production deployment from before the bad release).
3. Row menu (three dots), Rollback to this deployment, confirm. ESTIMATED: see sources below.
4. Run the header check (section D) and open the address.
5. If the Git connection is on, the next push to `main` deploys again. Fix `main` with a new pull request that reverts the bad
   change, so the host and the repository agree again.
6. Record the event in `docs/HANDOFF.md`: time, bad release, good release, cause.
Rollback restores the files, not settings. A header or project setting changed in the dashboard stays as it is.

## F. If the check fails
| Symptom | First thing to read |
|---|---|
| `rule /x points at no file` | `site/_headers` names a file that is gone: fix the path or the rule |
| `CSP ... allows` | someone widened the policy. A CSP change needs an entry in `docs/PLAN.md` decisions |
| `header X is missing` on live only | host dropped it: compare with `site/_headers`, check the deployment is the newest |
| `HTTP 404` on live | wrong address, or the project has no production deployment yet |

## What `scripts/check_headers.py` proves and does not prove
- Proves: the file declares a strong CSP (the privacy promise in `CLAUDE.md`), nosniff, no-referrer and a Permissions-Policy that
  keeps camera, microphone and geolocation off; every path rule points at a real file; the rules stay inside Cloudflare's limits;
  a local server that applies the rules the documented way delivers every declared header.
- Does not prove: that Cloudflare applies the file. Only the `--url` mode proves that, and only after a deploy.
- Header meanings, for the reader: CSP limits what the page may load; nosniff stops the browser guessing file types;
  no-referrer sends no address to other sites; Permissions-Policy switches device features off.
  Sources (3 agree): https://developer.mozilla.org/en-US/docs/Web/HTTP/Headers/Content-Security-Policy ,
  https://developer.mozilla.org/en-US/docs/Web/HTTP/Headers/X-Content-Type-Options ,
  https://developer.mozilla.org/en-US/docs/Web/HTTP/Headers/Permissions-Policy and
  https://developer.mozilla.org/en-US/docs/Web/HTTP/Headers/Referrer-Policy (MDN, one page per header; OWASP Secure Headers
  Project https://owasp.org/www-project-secure-headers/ agrees).

## Sources and labels for host facts
| Fact | Label | Sources |
|---|---|---|
| `_headers`: path line then indented `Name: value`; up to 100 rules; 2,000 characters per line; rules apply in file order; equal names are joined with a comma; not applied to Pages Functions responses | CONFIRMED (official page, three search results agree on the limits) | https://developers.cloudflare.com/pages/configuration/headers/ |
| Rollback: Deployments list, menu on a successful production deployment, Rollback to this deployment; production is a pointer to an immutable deployment | ESTIMATED. One official page for the sibling product (Workers) and two third-party guides agree on the menu; the official Pages page was not read in this session | https://github.com/cloudflare/cloudflare-docs/blob/production/src/content/docs/workers/configuration/versions-and-deployments/rollbacks.mdx , https://github.com/vibe-md/vibe.md/blob/main/skills/deploy/CLOUDFLARE-PAGES.md , https://radugin.com/posts/2024-04-28/cloudflare-cleanup-page-deployments/ |
| Rollback does not restore a secret changed between deployments | ESTIMATED (one third-party guide) | https://github.com/vibe-md/vibe.md/blob/main/skills/deploy/CLOUDFLARE-PAGES.md |
| Dashboard button names | UNKNOWN. Cloudflare changes labels. The first real run (ZS-DEPLOY) must confirm and correct this file |  |
