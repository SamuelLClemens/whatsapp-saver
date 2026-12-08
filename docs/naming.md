# Naming: where the word "WhatsApp" stays (slice ZS-NAME, 2026-12-08)

Owner direction, 2026-12-08: "remove the name whatsapp from the app and check to make sure this will work".
The word is gone from the tool's own names. This file lists every place it stays and why, and what older
users keep. Owner decision, not reviewed by a lawyer.

## Renamed
| Before | After |
|---|---|
| `helper/save-whatsapp-media.sh` (and the copy in `site/helper/`) | `helper/save-media.sh` |
| `helper/Save WhatsApp Media.command` | `helper/Save Media.command` |
| default output folder `~/Pictures/WhatsApp Saved` | `~/Pictures/Zimsaved` |
| Photos folder `WhatsApp Saved`, test album `WhatsApp Saved (test)` | `Zimsaved`, `Zimsaved (test)` |
| browser ZIP parts `WhatsApp media part N.zip` | `Zimsaved media part N.zip` |
| suggested folder "WhatsApp media" | "Zimsaved media" |
| `site/js/backup/whatsapp.js`, `listWhatsAppMedia` | `chat-media.js`, `listChatMedia` |
| service worker cache prefix `whatsapp-saver-` | `zimsaved-` |
| screen texts, helper messages, web manifest description | "chat app" wording |

## Where the word stays, and why
| Where | Why |
|---|---|
| `WA_DOMAIN` (`AppDomainGroup-group.net.whatsapp.WhatsApp.shared`) in `helper/save-media.sh`, `site/js/backup/chat-media.js`, `scripts/make_fixture.py`, `scripts/probe_backup.py`, tests | The backup stores the chat app's files under this exact name. The tool cannot find the media without it. |
| `net.whatsapp.WhatsApp.plist`, `...WhatsAppSMB.shared` and `@s.whatsapp.net` / `@g.us` ids in `scripts/make_fixture.py` and tests | Invented fixture data that copies the real identifier shapes, so the tests match what a real backup holds. |
| `ZWAMEDIAITEM`, `ZWACHATSESSION`, `ZWAMESSAGE` (table names, "WA" only) | Names inside the chat database that the tool has to match. They do not contain the word. |
| Footer line in `site/index.html` | The one plain line: "The media comes from the WhatsApp app on your iPhone. Zimsaved is not affiliated with or endorsed by WhatsApp or Meta." (decision D12). |
| Credit link "WhatsApp-Chat-Exporter" in `site/js/screens/home.js` | The real name and address of the open-source project the format was learned from (decision D14). |
| `.gitignore` entry `WhatsApp Saved/` | Keeps an older output folder out of commits. |
| `WhatsApp Saved` in `helper/save-media.sh` and `helper/add-to-photos.sh` | The name of the folder earlier versions made. The tool looks for it so nothing is orphaned (below). |
| `whatsapp-saver-` in `site/sw.js` | The cache name of earlier releases, deleted when the new worker starts (below). |
| Repository, folder and project name "Whatsapp-saver", `.claude/launch.json` entry, GitHub address | The owner kept these (CLAUDE.md). They are not shown to users. |
| `CLAUDE.md`, `docs/` (history, facts, slice notes) | Documentation of the format and of earlier work. Older slice files keep the names of their time. |
| Names that hold "wa" only (`WA_SAVER_*` test hooks, `wa-saver.*` and `wa-photos.*` temporary folders, `.wa-saver-ledger.txt`, `.wa-saver.*.part`) | Not the word. Kept on purpose: the ledger of an earlier run must still be read, and the cleanup of leftover working copies must still find the old folders. |

## Older users: nothing is lost or orphaned
- Output folder: with no `--out`, `save-media.sh` uses `~/Pictures/Zimsaved`. If `~/Pictures/WhatsApp Saved` exists and
  `~/Pictures/Zimsaved` does not, it keeps using the old folder, moves and renames nothing, skips what is already
  there, and says so in plain words. If both exist, the new one is used, the old one is left untouched, and the tool says so.
  `--out` always wins.
- `add-to-photos.sh` follows the same rule. For an old folder it keeps the Photos folder name `WhatsApp Saved`, so earlier
  albums stay together; its ledger `.wa-saver-ledger.txt` is unchanged, so nothing is imported twice.
- Service worker: the new worker deletes caches with the old prefix when it activates.
- Scripts already downloaded under the old name keep working as they are. Nothing was deployed before this change
  (`docs/HANDOFF.md`), so no public address changes.
- Tests: `scripts/test_helper.py` (older folder only, second run skips everything, both folders) and
  `scripts/test_photos.py` (older folder keeps its Photos folder name).
