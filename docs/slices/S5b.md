# Slice S5b: the helper page

Status: built and tested on invented data only. No real backup, no real Photos library, no real Gatekeeper prompt on macOS 14 or 15.

## What was built
- `site/js/screens/helper.js`, route `/helper` (lazy import in `app.js`), button "Use the Mac helper instead" on `home.js`. Sections: when to use it (plain backup only, link to the browser tool), Full Disk Access, step 1 (Route A paste line with Copy, Route B ZIP), step 2 (test run, full run, storage and duplicates warnings, "not yet tried on a real Photos library"), check before you run (read links, SHA-256, `curl ... | shasum -a 256`), what the helper does and does not do.
- Addresses come from `new URL('helper/<file>', location.href)`: the page's own origin, no literal host. Hashes are read at run time from `helper/checksums.json`; offline they show "not available" (no exception).
- `scripts/build-helper.py` (`--write`, or exit 1 when stale) writes `site/helper/`: both scripts (byte copies), `whatsapp-saver-helper.zip` (folder `WhatsApp Saver Helper/`, four files, mode 0755, stored not deflated so zlib builds cannot differ, fixed date, sorted names, no directory entries), `checksums.json`.
- `site/_headers`: the two `.sh` files are `text/plain` (so the "read it" link shows text, not a download; `nosniff` is set); all four helper files `no-cache`.
- `site/css/app.css`: `.codebox` (wraps, no sideways overflow), `.cmd`, `.hashes`, `h3`.
- Not in the offline cache: `build-manifest.py` INCLUDE does not list `helper/`, and I left it so. Terminal's curl never passes the service worker, the fingerprints must match what is served now (not a cached copy), and a 35 KB ZIP would load for every visitor.

## MEASURED (macOS 13.7.8)
- A zipped `.command` file keeps its executable bit when unpacked by Archive Utility, `ditto` and `unzip`; it inherits the download flag; Gatekeeper rejects it ("no usable signature") until allowed once.
- `unzip` and `ditto` on this Mac both unpack our ZIP with all four files executable (tested in `test_build_helper.py`).
- Route A (`curl -fsSL URL | zsh -s -- ...`, served by `python3 -m http.server` from `site/`): the save script on the helper test's backup gives the expected tree (12 chats, 22 files, 21 copied, 2 missing) and the same output as the file on disk. On the web fixture it writes 228 files with the same bytes as the web tool. Two differences from the web tool, both pre-existing and not bugs of the route: the helper keeps `?` and `"` in a chat folder name (the web tool writes `_`), and files sharing a second may take ` (2)` in a different order. The photos script via the pipe, with the FAKE osascript, makes the same call as the file on disk (5 items into the test album), and the full run sends all 32 invented photos and videos once.

## Guard changes
- New check `helper` in `check.py`: the served files must equal a fresh build. Reason: a stale hash or ZIP would contradict the script in the repo.
- `shell` now also scans `site/helper/*.sh` (network and `eval` ban, `zsh -n`): people run those bytes straight from the web.
- `network`, `bytes`, `size`, `dashes`, `manifest` needed no change (the page text holds the word `curl`, and `network` does not look for it; the fetch is relative).

## Tests
- `scripts/test_build_helper.py`: 22 passed, 0 failed, 0 skipped on this Mac (macOS runs unzip and ditto; Ubuntu skips unzip and ditto if absent). New last step in `guards.yml`.
- `tools/flow-test/run-helper.py`: 22 of 22 (screen at 375 and 1440 px, light and dark, document.hidden false, no sideways overflow; command lines; Copy and the refused-copy fallback; fingerprints equal served bytes; ZIP link; home link; 80 requests all to 127.0.0.1; no exception; Route A). Screenshots: `~/Library/Caches/nomadic-audit/shots-s5b/`. Needs `make_fixture.py` built first and Chrome; local only.
- Unchanged and rerun: `check.py` all ok; `test_helper.py` 41; `test_photos.py` 47.

## Not verified
- The real Gatekeeper wording on macOS 14 and 15, and that Control-click, Open still works on 14.
- The Full Disk Access prompt, and "Terminal wants to control Photos" (one source).
- A real backup, a real Photos library, a real iCloud sync to the iPhone.
- Cloudflare honouring the `_headers` rules (the local server ignores them).
- Safari and Firefox on the page; the Copy button was run in Chrome only.

## Owner steps for the first real run
Route A: 1. Make an unencrypted Finder backup. 2. Turn on Full Disk Access for Terminal, quit and reopen it. 3. On the page, press Copy for step 1, paste into Terminal, press Return. 4. Report counts only.
Route B: 1. Download the ZIP, double-click it. 2. Double-click "Save WhatsApp Media.command". 3. When macOS blocks it: macOS 15, System Settings, Privacy and Security, Open Anyway; earlier, Control-click, Open. Write down the exact words macOS shows. 4. Report counts only.
Step 2: run the test line first, look at the album "WhatsApp Saved (test)" in Photos and on the iPhone, then the full line.
