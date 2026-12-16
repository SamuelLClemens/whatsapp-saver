# The chat database's write-ahead log (slice ZS-P1, 2026-12-08)

## The problem
SQLite in WAL mode does not write new data into the database file at once. It appends the
changed pages to a second file, `ChatStorage.sqlite-wal`, and copies them back later (a
"checkpoint"). Until then the newest messages and media rows exist only in the `-wal` file.

Before this slice the web reader opened `ChatStorage.sqlite` alone. Measured on a synthetic
database (50 rows checkpointed, 30 newer rows only in the WAL): the reader returned 50 rows,
`sqlite3` returned 80. The page then said only "The newest messages may be missing from this
list", which does not say what to do, and it also fired when there was nothing missing.

The Mac helper copies the `-wal` beside the database and lets the system `sqlite3` read both
(`scripts/test_helper.py`), so the two routes could list different files from one backup.

## Options
1. Warn only: detect WAL mode plus a `-wal` file and tell the person that recent media may be
   missing. Cheap, but WhatsApp keeps its database in WAL mode, so the warning would appear on
   most real runs and the list would still be short. The person cannot fix it: a new backup has
   a WAL too.
2. Replay the WAL in the reader: read the `-wal` the way SQLite does when it recovers a WAL
   without its `-shm` index, and read each page from the newest committed copy.

## Decision: replay, and warn loudly only when replay is impossible
Option 2 is the only one that never shows incomplete data silently and also gives the full list.
The format is small and public (sqlite.org "Database File Format", section "The Write-Ahead
Log"), and the reader already reads one page at a time, so the change is one page lookup.

How it reads the WAL (`site/js/backup/sqlite-wal.js`, pure, no DOM, no network):
- Header: magic `0x377f0682` (little-endian checksums) or `0x377f0683` (big-endian), version
  3007000, a page size equal to the database's, and a header checksum that matches.
- Frames are read in order, a few at a time (never more than 64 KB per read). A frame counts
  only if its salts equal the header's and its running checksum matches. The scan stops at the
  first frame that fails.
- Only frames up to the last commit frame (a nonzero "database size" field) are used. Frames of
  a transaction that never committed are ignored, as SQLite ignores them.
- The newest committed copy of a page wins. The page count is the last commit's database size,
  so a WAL can add pages beyond the end of the database file, and page 1 (the table list) can
  come from the WAL.
- The `-shm` file is never needed and never read.
- A WAL with no valid frame is normal (it is reused after a checkpoint, with new salts) and is
  not a warning.

When the page shows a warning (the list is still shown, with what could be read):
- `ChatStorage.sqlite-wal` is listed in the backup but its file is not there, or
- the WAL cannot be read: a wrong magic, version or page size, a bad header checksum, a file
  too short for its header, or a read or decryption error, or
- the database header says WAL mode but the backup lists no `ChatStorage.sqlite-wal` at all.
  The reader cannot tell a WAL that was checkpointed and removed from one the backup left out,
  so it warns in both cases, with its own wording ("does not include" rather than "could not be
  read"). A false warning after a clean checkpoint is the accepted cost: a short list that looks
  complete is worse.
The note is shown first on the list screen, marked as an alert, and says what to do: make a new
backup with Finder and choose the new folder; what is listed can still be saved. The Mac helper
is not offered as a way out: it reads the same `-wal` file, so it cannot recover a missing one.

## Status of the facts
- CONFIRMED (format): the WAL layout and recovery rules above are from the public SQLite file
  format document and are checked here against real `sqlite3` output: the fixtures' WAL files
  are written by Python's `sqlite3` module, not by code in this repository.
- UNVERIFIED: that a real iPhone backup includes `ChatStorage.sqlite-wal`, and how much it
  holds (unknown U5 in `docs/PLAN.md`). Only the owner's run on a real backup can confirm it.

## Fixtures
`scripts/make_fixture.py` keeps the main fixture's `ChatStorage.sqlite` in WAL mode, written by
SQLite itself: chat 5 with its messages and media, and the newest name of chat 3, live only in the
`-wal`. The files are copied while the connection is still open, because closing the last
connection checkpoints and deletes the WAL. The script asks `sqlite3` to confirm that the file
alone misses those rows and that the file with its `-wal` holds them.
Small extra cases in `fixture-out/wal-cases/`, each with the answer `sqlite3` read from it:
- `only-wal`: the table and page 1 exist only in the WAL (page size 1024).
- `uncommitted`: a transaction SQLite spilled into the WAL and never committed.
- `restarted`: a WAL reused after a checkpoint, so frames with old salts sit behind a new commit.

`scripts/test_reader.js` damages copies in memory for the rest: a bad magic number, a bad header
checksum, a WAL shorter than its header, a damaged last frame, and a `-wal` listed but absent.
`tools/flow-test/run-wal.py` shows the list screen with the WAL replayed, missing and damaged.
SQLite picks the WAL salts at random, so the WAL bytes differ between runs; every row the reader
returns is the same.

## Cut short (slice ZS-B7, 2026-12-16)
A `-wal` file is a 32-byte header plus whole frames of (24 + page size) bytes. A last frame that stops part way
means the copy was cut short (a write that did not finish). Both routes now say so, in the same "could not be
read" wording, and still list what could be read: the web reader sets `stats.cutShort` and the list screen shows
its warning; the helper checks the size against the page size in the header (bytes 8 to 11) and prints the
same text. It never blocks saving. Tested with a fixture whose `-wal` ends 100 bytes early
(`scripts/test_helper.py` build case `cut-short`, `tools/flow-test/run-wal.py`,
`scripts/test_reader.js`). Not warned: a whole WAL with frames after the last commit (SQLite ignores them too).
