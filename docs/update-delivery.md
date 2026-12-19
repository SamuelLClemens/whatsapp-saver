# Update delivery (slice ZS-UPD1)

Owner rule: every update reaches every installed copy, and an update never loses what the person typed, opened or stored.

## What is guaranteed
- Every release is named by `site/asset-manifest.json` (`version`, a hash of all shipped files). `scripts/check.py` fails when the manifest is stale, so a changed file always ships a new version.
- The page registers `sw.js?v=<version>`. The worker keeps one cache per release, `zimsaved-<version>`. `sw.js` and `asset-manifest.json` are sent with `Cache-Control: no-cache` (`site/_headers`).
- An installed copy checks the manifest when it starts and whenever the page becomes visible again. A newer release is installed in the background and waits. Nothing reloads by itself.
- The bar "A newer version is ready" appears. Reload happens only when the person presses the button.
- Busy page: if the page holds typed text (any text or password box with a value) or an open backup (`session.backup`, `session.listing`), the button does not reload. It shows "Not reloaded ..." and the typed text and the open backup stay. This also covers another open tab choosing the update: a busy tab is not reloaded by that tab's choice (the reload is offered for when the work is done). Idle tabs follow.
- A new release that cannot finish installing (for example one file fails to download) never replaces the running copy. The page says "The update could not finish" in plain words (`update_could_not_finish` in `site/js/strings.js`) and keeps working. A worker registered without `?v=` refuses to install, so no cache is created under a made-up name. Offline, an uncached file ends as a plain network error. Tested by the failed-install, bare-registration and offline-uncached scenarios of `tools/update-test/run-chrome.py`.
- Only the worker's own caches are deleted on activate: names starting `zimsaved-` (other releases) and `whatsapp-saver-` (the name before ZS-NAME). Any other cache is untouched.
- Storage: the app code uses no browser storage at all (no localStorage, sessionStorage, IndexedDB, origin private file system, cookies). Everything a person opens lives in memory and is gone on reload by design (see `site/js/lib/session.js`). The only stored data is the release cache, which holds shipped files only. Any future storage must be additive and must extend the test below.
- Limit, said plainly: a copy released before this slice (b17f3bb, ee3f58d, 7f02a19 and everything up to ZS-DEPLOY-DOC) runs its old update code once. It reloads when the person presses the button, whatever the page holds. Typed text and an open backup are protected from the first release that contains this slice onward. Nothing stored is at risk in either case, since nothing is stored.

## How the test proves it
`python3 tools/update-test/run-chrome.py` (headless Chrome over CDP, 127.0.0.1 only, invented data, runs in `browser-tests.yml`, needs full git history).
1. Older releases are taken from git history: the first release ever (b17f3bb) and the last before the rename (ee3f58d, cache prefix `whatsapp-saver-`). Each is installed for real (worker controls the page, cache filled).
2. Canaries are planted in every storage a page can have: localStorage, sessionStorage, IndexedDB, origin private file system, and an unrelated Cache Storage entry.
3. The current release is served. The test returns to the page (visibility event) and checks: update found, nothing reloaded by itself, the button reloads into the new version line, only `zimsaved-<new>` remains, that cache holds exactly the shipped files (no canary key), the controller is `sw.js?v=<new>`, every canary survived.
4. The same run is repeated current release to a changed next release (the normal case from now on).
5. Busy scenario: typed text, then an open backup, then another tab applying the update. The busy tab is never reloaded, its text stays; when the work is finished the button reloads it.
6. Static checks on git history: every manifest ever shipped, every registration path, every cache prefix, redirect files.
Negative control (2026-12-11): with the old `update.js` the three busy checks fail (62 of 65). With the fix: 65 of 65.

## Release 1 to release 2 proof (ZS-UPDATE, 2026-12-16)
The same test also serves a temp copy with one changed shipped file and a manifest rebuilt by `scripts/build-manifest.py`, at 375 and 1440 px, and records the observations in `docs/UPDATE-PROOF-2026-12-16.md` (95 of 95 checks). Local only: no live host, no phone.

## Past addresses (from git history)
| What | Value | Proved by |
|---|---|---|
| `start_url` | `./` in all 3 commits that touched the manifest | b17f3bb (first), ee3f58d, 7f02a19 |
| `scope` | `./` in the same 3 commits | same |
| Service worker path | `sw.js?v=<version>` registered from `site/js/lib/update.js` in every release | b17f3bb, ee3f58d, 7f02a19 |
| Cache name | `whatsapp-saver-<version>` until ee3f58d, `zimsaved-<version>` from 7f02a19 (old ones deleted) | `site/sw.js` history |
| Redirect files | none ever (`_redirects`: no commit on any branch) | `git log --all -- _redirects` |
| Hosting address | none moved / not hosted yet (owner decision, 2026-12-19). None recorded in the repository: the host is set in the hosting dashboard (G3, owner step), not in a file | `git grep` over all commits |
Conclusion: no start address ever moved inside the repository, so no redirect was added. UNKNOWN, not verifiable here: any address a copy was installed from on a live host before this date. If the owner moves the site to another host or path, a redirect from every past address is required before the move.

Owner decision, 2026-12-19: past addresses: none moved, not hosted yet. No redirect is needed today. Before any move to another host or path, a redirect from every past address is required (see the conclusion above).
