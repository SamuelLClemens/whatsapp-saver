# Memory on large files (slice ZS-P4, 2026-12-08)

Audit finding F6: large videos might crash a browser tab. The risk was ESTIMATED, never measured.
This file records the measurement and what it changed.

## Method
- `python3 tools/memory-test/run-chrome.py [--mib N] [--limit-mib M] [scenario ...]`
- Per scenario: a fresh headless Chrome (158) loads `tools/memory-test/index.html`. The page builds one
  invented file of N MiB on the fly (nothing read from disk, nothing kept) and pushes it through the real
  code in `site/js/`. The driver reads the resident memory (RSS) of the whole Chrome process tree every
  100 ms.
- Growth = peak RSS during the run minus RSS just before it starts (page loaded, idle). The page also
  reports its own JS heap peak (`--enable-precise-memory-info`).
- Scenarios: `folder` (folder writer into a sink that discards), `zip` (ZIP writer; the finished part is
  dropped at once), `decrypt-folder` and `decrypt-zip` (the same, through the real decrypting source over
  invented AES-CBC data with a valid last block).
- Whole-file read check: any single `read()` larger than 2 MiB makes the run fail, so a code path that
  loads the whole file cannot pass unnoticed.

## Results (macOS, Chrome 158, one run each)
| Scenario | File | Baseline RSS | Peak RSS growth | Page JS heap peak |
|---|---|---|---|---|
| folder | 1 GiB | 557 MiB | 6 MiB | 3 MiB |
| zip | 1 GiB | 558 MiB | 8 MiB | 3 MiB |
| zip | 3 GiB (one part, held until the end) | 557 MiB | 3 MiB | 3 MiB |
| decrypt-folder | 1 GiB | 549 MiB | 62 MiB | 206 MiB (garbage, collected) |
| decrypt-zip | 1 GiB | 560 MiB | 0 MiB | 128 MiB |
| decrypt-zip | 3 GiB | 558 MiB | 13 MiB | 80 MiB |

Noise: single readings; the sampling step is 100 ms, so a short spike could be missed. Treat figures
under about 20 MiB as "flat".

## Finding
- No code path reads a whole media file. `save.js` and the decrypting source work in pieces of 1 MiB; the
  folder writer streams to disk and the ZIP writer copies each piece into a Blob.
- Peak memory does not grow with the file size in Chrome, up to 3 GiB. The ZIP part stays outside the
  tab's memory: Chrome keeps large Blobs on disk, so a 3 GiB part costs disk space (about the file size,
  in the browser profile's temp area), not memory.
- So F6 in its first form (a tab crashing on a large video) is not reproduced in Chromium. No code
  change was needed, and none was made.

## Not covered (still ESTIMATED)
- Safari and Firefox, the two browsers that use the ZIP writer in real life, were not measured: only
  Chrome is available here. Whether they also keep Blobs outside the tab is unknown.
- Free disk space is not checked before a ZIP part is built.
- Real iPhone videos were not used (rule: no real data). Invented bytes behave the same for memory.
- Folder writer: the figures use a sink that discards; Chrome's own file writing was not part of it.

## Keeping it true
CI runs the 512 MiB version with a limit of 150 MiB of growth (`browser-tests.yml`, step "Memory test").
