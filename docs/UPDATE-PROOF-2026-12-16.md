# Update delivery proof, release 1 to release 2 (slice ZS-UPDATE, 2026-12-16)

Scope: LOCAL proof on one Mac. No live host exists (nothing is deployed), no real phone was used, only headless Chrome.
Counts and observations only; all data is invented.

## How it was run
`python3 -I tools/update-test/run-chrome.py` (127.0.0.1 only, one fresh Chrome profile per scenario). Result: 95 of 95 checks passed
(65 from ZS-UPD1, which are unchanged, plus 30 new in the `proof-375` and `proof-1440` scenarios).
- Release 1: a copy of the current `site/` (version `a26cc3a35d`), served, installed (service worker controls the page, cache filled).
- Release 2: a second temp copy, outside the repository, with one shipped file changed (`css/app.css`, one comment line appended) and
  the manifest rebuilt by the project's own builder (`scripts/build-manifest.py`, pointed at the copy): version `ce578af8ab`.
  The real `site/` was not touched. The same server origin switches from release 1 to release 2.
- The scenario runs at a 375 px window and at a 1440 px window.

## Observed (same at both widths)
| Step | Observation |
|---|---|
| Release 1 open | Version line reads `Version a26cc3a35d` and is visible (non-zero box). The update bar is hidden |
| Text typed, release 2 goes live, person returns to the page | The update bar appears: "A newer version is ready." with a "Reload now" button. At 375 px the bar spans 0 to 375 px and the button is inside the window |
| Two seconds later | No automatic reload: the same page object is still running, the version line still reads release 1 |
| "Reload now" pressed with typed text in a box | No reload. The text is intact. The reason is shown: "Not reloaded: something you typed or a backup you opened would be lost. Finish first, then press the button again." |
| Text cleared, a backup listing held in memory (the state of a copy in progress), "Reload now" pressed | No reload |
| Work finished, "Reload now" pressed | The page reloads and the version line reads `Version ce578af8ab`. The controlling worker is `sw.js?v=ce578af8ab`. Only cache `zimsaved-ce578af8ab` is left |
| Stored data | Five planted canaries (localStorage, sessionStorage, IndexedDB, origin private file system, an unrelated Cache Storage entry) all survived |
Input that was kept: the typed text stayed in the page through every refused reload. After the reload it is gone by design, because the app stores
nothing (`docs/update-delivery.md`); the person had chosen to reload after clearing it. No input was lost against the person's will.

## Redirect from past start addresses
None is owed and none exists. Every manifest ever shipped (3 commits) has `start_url` and `scope` `./`, every release registered `sw.js`, and no
`_redirects` file was ever committed (static checks in the same run, all passed). Not verifiable here: any address a copy was installed from on a
live host, because none exists.

## Not proven
- A real phone, Safari, Firefox, the Home Screen install and any live host (Cloudflare Pages): UNKNOWN.
- A copy that is really running (the flow test covers the copy itself; this proof sets the same in-memory state that a running copy holds, `session.backup` or `session.listing`).
- The 375 px window is an emulated size in desktop Chrome, not a phone.
