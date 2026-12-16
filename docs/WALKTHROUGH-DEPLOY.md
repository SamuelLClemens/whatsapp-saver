# Walkthrough: put Zimsaved on Cloudflare Pages (slice ZS-WALK, for ZS-DEPLOY and gate G3)

Written 2026-12-16. Nothing here has been done yet: no account, DNS record or deployment was touched.
The owner does every step in the owner's own accounts, one step per message, with Claude. The owner types any
password or code personally. Claude never asks for one, never sees one and never types one.
Dashboard labels were read on Cloudflare's own pages (see Sources). Cloudflare renames buttons often: if a screen
differs, stop, send Claude a screenshot with the page address only, and Claude corrects this file.

## Stop rule (decision D8: nothing costs money)
If any screen shows a price, asks for a card, or says "upgrade", "paid" or "trial", stop and tell Claude. The plan is Free.
Free limits (Cloudflare): 500 builds a month, 20,000 files per site, 25 MiB per file, 100 custom domains per project.
Zimsaved has no build and far fewer files than that.

## Settings the project requires (fixed, not a choice)
| Setting | Value | Why | Source in this repo |
|---|---|---|---|
| Build command | empty | nothing is built | `CLAUDE.md` Layout; `docs/ops.md` B step 6 |
| Build output directory | `site` | only that folder is published | `CLAUDE.md` Layout; `docs/ops.md` B step 7 |
| Production branch | `main` | releases are merged `main` | `docs/ops.md` B step 5 |
| Environment variables | none | never add a secret | `docs/ops.md` B step 8 |
| Plan | Free | decisions D8 and D15 | `docs/PLAN.md` |

## Open decision for the owner (also on the owner desk)
The ZimPost subdomain name is not chosen (`docs/PLAN.md` D15 says only "a ZimPost subdomain").
| Choice | Name | Note |
|---|---|---|
| Recommended | `zimsaved.zimpost.com` | Same pattern as `zimplytax.zimpost.com`; matches decision D11 (the name is Zimsaved) |
| Alternative | `saved.zimpost.com` | Shorter, but the name on screen is Zimsaved |
Project name in step 3 below: `zimsaved`. The address `zimsaved.pages.dev` also exists once the project is made (step 5).
Do not run step 6 until the owner has said the name in chat.

## Step 1. Sign in to Cloudflare
| Field | Value |
|---|---|
| Link | https://dash.cloudflare.com/ |
| Account | the owner's own Cloudflare account (free). No account yet: Sign up, free, the owner types the email and password |
| Action | Log in. The owner types the password and any code |
You should see: the Cloudflare dashboard with a left menu. If it asks for a plan or a card, stop (Stop rule).

## Step 2. Open Workers and Pages, then the Pages link
| Field | Value |
|---|---|
| Where | Left menu, Workers & Pages |
| Click | Create application. At the bottom, the link to Pages (Get started, or Continue to Pages) |
You should see: a page titled for Pages with the choice "Import an existing Git repository".
If it looks different: Cloudflare now prefers Workers Builds for new Git apps, so the page may lead with Workers. Use the small Pages link at the bottom. If none exists, stop and tell Claude (ESTIMATED, see Sources).

## Step 3. Connect the GitHub repository
| Field | Value |
|---|---|
| Click | Import an existing Git repository, then GitHub |
| GitHub window | Sign in on GitHub yourself if asked. Install the Cloudflare app on the one repository `whatsapp-saver` only (Only select repositories) |
| Repository | `whatsapp-saver` |
| Click | Begin setup |
You should see: the page "Set up builds and deployments". If `whatsapp-saver` is not listed: the GitHub app was not given that repository; repeat the GitHub window and tick it.

## Step 4. Fill in the build settings
| Field | Value |
|---|---|
| Project name | `zimsaved` |
| Production branch | `main` |
| Framework preset | None |
| Build command | leave empty |
| Build output directory | `site` |
| Root directory (advanced) | leave empty |
| Environment variables | none |
Do not click Save and Deploy yet. Send Claude the words "step 4 filled" and read the table back once.
You should see: every field as above, with no red message. A branch missing from the list means it is not pushed to GitHub.

## Step 5. Save and deploy, then read the first deployment
| Field | Value |
|---|---|
| Click | Save and Deploy, then Continue to project |
| Wait | the deployment row says Success |
You should see: the address `zimsaved.pages.dev` with the Zimsaved home screen and the words "Test version".
If the deployment fails: no build command exists, so the likely cause is a wrong output folder. Settings, Build, check `site`, then Deployments, Retry.
Claude then reads that address with `python3 -I scripts/check_headers.py --url https://zimsaved.pages.dev` after the owner says yes (read-only, one request per path).

## Step 6. Add the custom domain (needs the owner's yes in chat: this changes DNS)
| Field | Value |
|---|---|
| Where | the project, Custom domains |
| Click | Set up a custom domain |
| Domain | the name chosen above, for example `zimsaved.zimpost.com` |
| Click | Continue |
Next screen depends on where the DNS of zimpost.com lives (UNKNOWN: ask the owner, Claude does not assume):
| Case | What Cloudflare asks | Who does it |
|---|---|---|
| zimpost.com DNS is on this Cloudflare account | Activate domain: Cloudflare adds the record itself | the owner clicks Activate |
| zimpost.com DNS is at another host | add a CNAME for the subdomain pointing to `zimsaved.pages.dev`, after step 6 is started in Cloudflare (a CNAME alone gives error 522) | the owner, at that host, after sending Claude the exact record for review |
Also check CAA records at the DNS host: if any exist they must allow letsencrypt.org, pki.goog and ssl.com.
You should see: the domain with status Initializing, then Active. If it stays stuck for over an hour, stop and tell Claude (the time is not stated by Cloudflare: ESTIMATED).

## Step 7. Confirm HTTPS
| Field | Value |
|---|---|
| Link | `https://` followed by the chosen name, in a private window |
| Look | the padlock, and the home screen with "Test version" and the version line in the footer |
You should see: no certificate warning. If a warning appears, wait ten minutes and retry once; then stop. Do not click "proceed anyway".

## Step 8. Checks Claude runs afterwards (read-only)
Run only after the owner says yes in chat for the named address.
```bash
python3 -I scripts/check_headers.py --url https://HOST
```
Expected: `ok`, 8 of 8 headers from `site/_headers` (the privacy promise: the CSP is unchanged, no outside host). Then a Lighthouse run
(Chrome DevTools, Lighthouse tab, mobile, private window, five runs, report the median) with a score file outside the repo; no analytics or tag is ever added to get a score.
Last, a real phone: open the address, run the flow on a fixture or the owner's backup, and confirm the update line works.

## Step 9. Keep the banner and the privacy promise
The site says "Test version" on every screen until the gates in `docs/PLAN.md` are signed. ZimPost links to the address only after that.
Nothing in the dashboard may be added: no Web Analytics, no Pages Functions, no environment variable, no Access policy that sets cookies on the site.
Settings, Build, Branch control: switch preview deployments off (Preview branch: None) so no second copy of the site exists.

## Rollback and unpublish
| Goal | Click path |
|---|---|
| Go back to a good release | Workers & Pages, the project, Deployments, three dots on the last good Production row, Rollback to this deployment, confirm |
| Stop new releases going out | Settings, Build, Branch control, switch off Enable automatic production branch deployments |
| Take the site down | Custom domains: remove the domain (delete the DNS record first), then Settings, General, Delete project. This also removes `zimsaved.pages.dev` |
After any rollback Claude runs step 8 and records the event in `docs/HANDOFF.md`. Rollback restores files, not dashboard settings.
Only successful production deployments that still exist can be a target.

## Sources (Cloudflare's own pages, last changed 2026-11-28 to 2026-11-30)
| Fact | Page |
|---|---|
| Create from Git, labels, fields, delete project | https://developers.cloudflare.com/pages/get-started/git-integration/ |
| Build fields, blank build command for no framework | https://developers.cloudflare.com/pages/configuration/build-configuration/ |
| Custom domain steps, CNAME, CAA | https://developers.cloudflare.com/pages/configuration/custom-domains/ |
| Rollback labels | https://developers.cloudflare.com/pages/configuration/rollbacks/ |
| Free limits | https://developers.cloudflare.com/pages/platform/limits/ |
| Branch control, previews | https://developers.cloudflare.com/pages/configuration/git-integration/ and https://developers.cloudflare.com/pages/configuration/preview-deployments/ |
| `_headers` | https://developers.cloudflare.com/pages/configuration/headers/ |
Labels: CONFIRMED means the label is on the page above (one official source per fact; the pages are one vendor, not three independent sources,
so every label is also checked by the owner at the "you should see" line). ESTIMATED: the Pages link location after Cloudflare's move to Workers Builds,
certificate timing, zero cost of bandwidth (no price appears on the pages read; the Stop rule covers it), and where the zimpost.com DNS lives.
