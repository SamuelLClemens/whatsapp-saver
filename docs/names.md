# Output names and the names marker (slice ZS-NAMES-D, 2026-12-16)

Design step before ZS-NAMES (idea I23). It changes no name. It gives every output folder a small marker that says
which naming scheme made it, so a later release can change the names without breaking resume of earlier output.

## The problem
Resume works by name: a file that already exists at the same path with the same size is skipped. If a release
changes a name, an earlier folder is no longer recognised and the next run copies every file again beside the old
ones. The helper and the web page also name some files differently today (below), so a folder made by one route
and finished by the other can already double up.

## Where the two routes differ today (read from the code, 2026-12-16)
| Case | Mac helper (`helper/save-media.sh`) | Web page (`site/js/backup/chat-media.js`) |
|---|---|---|
| Characters replaced | `/` `:`, control characters, NEL, LS, PS | also `\ * ? " < > |` |
| Chat name length | 60 characters | 100 characters |
| Trimming | leading dot becomes `_` | leading spaces, trailing dots and spaces cut; `.` and `..` become `_` |
| Chat called "Unsorted" | folder `Unsorted (chat)` | not renamed |
| File with no date | `<chat>/No date/Undated <k>.ext` | `Unsorted/<original name>` |
| Chat with no name | partner name, else id, else `Chat <pk>` | the name the reader finds |
| Duplicate numbering order | by media row, then file id | by input order |
| Clock | local time (`localtime`) | local time (the screen passes `timeZone: 'local'`) |

Aligning these is ZS-NAMES. Each row needs a case in the invented fixture and a route-list comparison, so it is not
done here.

## The marker
- File `.zimsaved-names` at the top of the output folder. One line: `zimsaved names scheme=N` (N is 1 to 6 digits).
  It holds no chat name, number or path.
- Today every release writes `scheme=1`: the names described above, unchanged.
- A folder with no marker counts as scheme 1. That covers every folder made before this release. The marker is
  added on the next real run; nothing in the folder is renamed, moved or deleted.
- A marker with a scheme this release does not know (for example 2, written by a later release), a marker that
  cannot be read, a marker that is a link or not a regular file: the run stops before copying anything, with a plain
  message and exit 1 in the helper, and an error on the page. Names of two schemes are never mixed in one folder.
- A dry run (`--dry-run`) and a check (`--verify`) read the marker and refuse the same cases but never write it.
- The helper writes it through a `.part` file and `mv`, mode 600, as the ledger does. The page writes it with the
  browser's file API. The ZIP route has no folder and no marker.
- The marker starts with a dot, so the Photos importer (top level folders only, no dot names) does not see it, and
  `--verify` works from the plan, not from a listing, so it does not count it. Tests hold both.

## How ZS-NAMES will use it (not built)
1. Add scheme 2: one definition of the names, used by both routes, with the rows of the table above decided.
2. A new, empty folder gets `scheme=2`. A folder marked `scheme=1` (or unmarked) keeps using scheme 1 names, so
   resume works; the person may choose a new folder to move to scheme 2. Nothing is renamed automatically.
3. Scheme 1 code stays in both routes for as long as earlier folders may exist.

## Options weighed
- Marker with a scheme number (chosen): small, easy to test, the same in both routes. Cost: scheme 1 code stays.
- A ledger keyed by the backup file id (stable across any renaming): resume would survive any rename, but a second,
  large file per folder would have to be kept in step with the files, and a person who moves or renames a file breaks it.
  Not chosen now; reopen if schemes multiply.
- Rename old files on the next run: rejected. The tool never changes what is already saved.

## Proof
`scripts/test_helper.py` (marker written, owner-only, no names in it; second run leaves it; unmarked folder counts as
scheme 1 and nothing is renamed; scheme 2, unreadable text and a link are refused with nothing copied; dry run and
check do not write it), `scripts/test_save.js` (same on the browser writer shape), and the flow test
(`tools/flow-test/run-chrome.py`: the marker is in every folder the page writes).
