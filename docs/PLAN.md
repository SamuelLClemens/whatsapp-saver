# Whatsapp-saver: plan

Created 2026-12-04 by `/kickoff`. Rules: `CLAUDE.md`. Last session: `docs/HANDOFF.md`.

## Goal
One sentence: a person gets every photo, video, voice note and document that WhatsApp has
already saved on their iPhone onto their own computer, sorted by chat and date, without sending
anything to anyone.

Primary user: an ordinary iPhone owner who is not technical. First real user: the owner.

## Interview answers (owner, 2026-12-04)
| Question | Answer |
|---|---|
| Which phone first | iPhone |
| Where the media ends up | Computer, or phone, or both |
| How to start the Mac helper | Double-click a file |
| What the first version copies | Media. Chat text can come too, but it is less the purpose |
| Where it lives | Its own project, on ZimPost as a tool, like ZimplyTax |
| How the public tool works | Both: a web page and a Mac helper file |
| Code home | Private GitHub repo, set up like ZimplyTax (approved) |
| Folder name | Whatsapp-saver |
| Cost | Free, like every project. No 99 USD Apple membership (owner, 2026-12-04) |

## Out of scope for version 1
- Android and Windows (backlog B2, B3). Chat text (backlog B1).
- Anything that changes the phone, the backup or WhatsApp itself.
- Recovering media that was deleted from the phone or never downloaded: a backup does not hold it.
- Cloud backups (iCloud). Only a local backup on the person's computer.

## Decisions
| No. | Date | Decision | Reason |
|---|---|---|---|
| D1 | 2026-12-04 | Read a local Finder backup; no phone app | Apple does not let one app read another app's files, so a phone-only tool cannot reach the media |
| D2 | 2026-12-04 | Build both routes: web page and Mac helper | Owner's choice. The web page installs nothing; the helper covers cases the browser cannot |
| D3 | 2026-12-04 | No server, nothing uploaded, CSP `connect-src 'self'` | Same promise as ZimplyTax; the media includes other people's photos and messages |
| D4 | 2026-12-04 | Own repo and own site; ZimPost only links to it | Owner: "it will live in zimpost as a tool like zimplytax" |
| D5 | 2026-12-04 | `site/` layout, guards and CI copied from ZimplyTax | One shape across the owner's tools |
| D6 | 2026-12-04 | A real-backup test (S2) comes before any reader code | Three key facts are unverified (see U1 to U7) |
| D7 | 2026-12-04 | Media first; chat text is backlog | Owner's answer |
| D8 | 2026-12-04 | No Apple Developer Program, no signing, no notarization. The helper is a plain shell script, offered two free ways: a line to paste into Terminal, and a `.command` file to double-click | Owner: the projects are free and there is no 99 USD for it. A pasted line is not stopped by Gatekeeper (F9), and Terminal needs Full Disk Access on either route, so signing would remove one prompt at most |
| D9 | 2026-12-05 | Not a public app. It is a ZimPost tool, and ZimPost is by invite only | Owner: "this is not a public app this is for zimpost and zimpost is by invite only" |
| D10 | 2026-12-05 | The owner makes every decision, legal ones included. Claude lists options without advice and records the answer | Owner: "i make all decisions" |
| D11 | 2026-12-05 | The name is "Zimsaved" (replaces the working name on every screen) | Owner's own answer in the interview |
| D12 | 2026-12-05 | Every screen and the helper page show "Not affiliated with or endorsed by WhatsApp or Meta" | Owner's answer |
| D13 | 2026-12-05 | A short note says the saved files include what other people sent, and to keep them private | Owner's answer |
| D14 | 2026-12-05 | The open-source reference (WhatsApp-Chat-Exporter) gets a one-line credit with a link | Owner's answer |
| D15 | 2026-12-05 | Reached from inside ZimPost only, shown to signed-in invited people, like ZimplyTax. Hosted on a free Cloudflare Pages project at a ZimPost subdomain | Owner's answers (access, hosting) |
| D16 | 2026-12-05 | The real-backup test is the next session. The "Test version" banner comes off after the owner's own run works by the web page and by the helper | Owner's answers |
| D17 | 2026-12-05 | No Mac runner in CI; helper and browser tests stay local. The look is signed as built. The commit email stays as it is while the repository is private | Owner's answers |
| D19 | 2026-12-08 | The word "WhatsApp" leaves the tool's own names (folders, scripts, files, screens). It stays only where the tool must name what it reads, and in one plain line (see `docs/naming.md`). Older output folders keep working. Not reviewed by a lawyer | Owner: "remove the name whatsapp from the app and check to make sure this will work" |
| D20 | 2026-12-08 | The short note about other people's photos stays as it is. One new plain note tells the user that other accounts on the same Mac can open the saved folders and that a temporary working copy can stay behind after a forced stop. Permissions and cleanup are not changed. Owner decision, not reviewed by a lawyer | Owner: "Keep the short note"; "Tell the user only" |
| D21 | 2026-12-08 | The owner reads and approves the notice texts before the "Test version" banner comes off | Owner: "I read and OK them" |
| D18 | 2026-12-05 | The 5 finished worktrees and 7 local branches are deleted | Owner approved the list in `docs/audit-2026-12-05.md` |
| D22 | 2026-12-25 | Zimsaved is finished for the owner and family, after Mekonging in the queue. Order at its turn: the owner's real backup run, fix what it shows, publish, then only faults are fixed | Owner's answers, relayed by the CEO chat |
| D23 | 2026-12-25 | After a successful real backup run the site may go live at an unadvertised link. Anyone who has the link can open it | Owner's form answer, relayed by the CEO chat |
| D24 | 2026-12-25 | The maker name on the site is "A ZimPost tool" (answers ZS-O-WHO). Not built yet | Owner's answer, relayed by the CEO chat |
| D25 | 2026-12-25 | The eight old local branches `feat/zs-*` may be deleted after a check that each one is in `main`. Checked 2026-12-26: all eight tips equal the head of a merged PR (18, 34 to 37, 41, 44, 45). Deleted at the project's turn | Owner's form answer, relayed by the CEO chat |

## Gates (nothing goes public before these)
- G1 DECIDED by the owner on 2026-12-05 (D9 to D14); the text changes are slice S8a below.
  Original wording: the public name and address (a name with "WhatsApp" in it is a trademark question),
  WhatsApp's terms, and the disclaimer wording. Goes to Omer Hanegbi or Omri Siri. Claude gives
  no advice on it. Until signed: working name only, "Test version" on every screen, no link
  from ZimPost.
- G2 Money: CLOSED on 2026-12-04 by decision D8. The owner pays nothing; the helper ships
  unsigned through the two free routes. No slice may add a cost without a new owner decision.
- G3 Hosting: DECIDED 2026-12-05 (D15): Cloudflare Pages at a ZimPost subdomain, linked from
  inside ZimPost only. The owner steps (a walkthrough) are still to do.

## The leader: what was taken from it
iMazing is the leader for this job. Taken from it: work from a local backup (its own or an
existing Finder backup), offer a bulk "export attachments" for photos, videos, audio and
documents, and organise by chat. Not taken: paid subscription, chat export to PDF or Excel.
Source: https://imazing.com/guides/how-to-export-whatsapp-chats-from-iphone-to-your-computer-as-pdf-excel-csv-or-rsmf
The free open-source reference is WhatsApp-Chat-Exporter (MIT licence), read for the format only:
https://github.com/KnugiHK/WhatsApp-Chat-Exporter

## Facts and sources (research of 2026-12-04)
Status: CONFIRMED means three or more independent sources agree. UNVERIFIED means fewer, or
no first-hand test. None of these ship as a claim before slice S2 measures them.

- F1 CONFIRMED. A Mac keeps iPhone backups in `~/Library/Application Support/MobileSync/Backup/<device id>`.
  Files have hashed names (SHA-1 of "domain-relativePath", inside a folder named by the first
  two characters) and `Manifest.db` (SQLite, table `Files`: fileID, domain, relativePath, flags,
  file) is the index. Windows has two possible folders. Apple publishes no path.
  https://github.com/jsharkey13/iphone_backup_decrypt , https://github.com/KnugiHK/Whatsapp-Chat-Exporter ,
  https://github.com/dnicolson/ios , https://dariusf.github.io/ios-backups
- F2 CONFIRMED from code, not from WhatsApp. WhatsApp's data is in the backup domain
  `AppDomainGroup-group.net.whatsapp.WhatsApp.shared`: `ChatStorage.sqlite` plus media under
  `Message/Media/`. Mapping a file to its chat and date uses `ZWAMEDIAITEM.ZMEDIALOCALPATH`,
  `ZWAMESSAGE.ZMESSAGEDATE` (seconds since 2001-01-01, add 978307200) and
  `ZWACHATSESSION.ZPARTNERNAME` / `ZCONTACTJID`.
  https://github.com/KnugiHK/WhatsApp-Chat-Exporter/blob/main/Whatsapp_Chat_Exporter/ios_media_handler.py ,
  https://github.com/KnugiHK/WhatsApp-Chat-Exporter/blob/main/Whatsapp_Chat_Exporter/ios_handler.py ,
  https://medium.com/@Med1um1/extracting-whatsapp-messages-from-backups-with-code-examples-49186de94ab4 ,
  https://isc.sans.edu/diary/21363
- F3 CONFIRMED. An encrypted backup has `IsEncrypted`, a keybag and `ManifestKey` in
  `Manifest.plist`. Keys come from the password by PBKDF2-SHA256 (10,000,000 rounds) then
  PBKDF2-SHA1 (10,000 rounds); keys are AES-wrapped; files and `Manifest.db` are AES-CBC.
  Browsers offer PBKDF2, AES-KW and AES-CBC in WebCrypto.
  https://github.com/jsharkey13/iphone_backup_decrypt , https://github.com/dunhamsteve/ios ,
  https://www.oreilly.com/library/view/practical-mobile-forensics/9781788839198/6c69c5a8-5226-4211-916e-9a56fd7bdd2c.xhtml ,
  https://developer.mozilla.org/en-US/docs/Web/API/SubtleCrypto/wrapKey
  Large videos: measured by slice ZS-P4 (2026-12-08, `docs/memory.md`): files are decrypted and
  copied in 1 MiB pieces and peak memory stays flat up to 3 GiB in Chrome. Safari and Firefox
  are not measured (ESTIMATED). The key step may still take a long time.
- F4 CONFIRMED. Terminal needs Full Disk Access to read the backup folder. Chrome and Edge
  refuse to open anything under `~/Library` or Application Support with the folder picker
  (`showDirectoryPicker`).
  https://github.com/KnugiHK/Whatsapp-Chat-Exporter , https://discussions.apple.com/thread/256152634 ,
  https://chromium.googlesource.com/chromium/src/+/main/chrome/browser/file_system_access/chrome_file_system_access_permission_context.cc ,
  https://developer.mozilla.org/en-US/docs/Web/API/Window/showDirectoryPicker
- F5 CONFIRMED. `showDirectoryPicker` and writing to a chosen folder work in Chrome and Edge
  only. Safari and Firefox do not have them. `input webkitdirectory` (read only) works in all three.
  https://caniuse.com/mdn-api_window_showdirectorypicker ,
  https://developer.chrome.com/docs/capabilities/web-apis/file-system-access ,
  https://developer.mozilla.org/en-US/docs/Web/API/Window/showDirectoryPicker
- F6 CONFIRMED. A downloaded, unsigned file on macOS 15 or later opens only through System
  Settings, Privacy and Security, "Open Anyway". A stock Mac has no Python (`/usr/bin/python3`
  asks to install developer tools). Signing and notarizing needs the Apple Developer Program,
  99 USD per year.
  https://support.apple.com/en-lb/guide/mac-help/mchleab3a043/15.0/mac/15.5 ,
  https://eclecticlight.co/2024/10/01/living-without-notarization/ ,
  https://www.idownloadblog.com/2024/08/07/apple-macos-sequoia-gatekeeper-change-install-unsigned-apps-mac/ ,
  https://developer.apple.com/programs/ , https://docs.python.org/3/using/mac.html
- F9 CONFIRMED (4 sources) and MEASURED on this Mac (macOS 13.7.8, 2026-12-04). The quarantine
  flag is added by the downloading app; `curl` in Terminal does not add it, so Gatekeeper does
  not stop a script started by a pasted line. Measured: the fetched file carried only
  `com.apple.provenance` and ran when piped to `zsh`. The same Mac ships `/bin/zsh`,
  `/usr/bin/sqlite3` (3.39.5), `shasum`, `plutil` and `curl`, so the helper needs nothing installed.
  One source calls piping a download into a shell poor practice: the page must let the person
  read the script first and show its SHA-256.
  https://developer.apple.com/forums/thread/706442 , https://eclecticlight.co/2025/12/08/who-decides-to-quarantine-files/ ,
  https://scriptingosx.com/2022/04/launching-scripts-2-launching-scripts-from-finder/ ,
  https://eclecticlight.co/2020/10/29/quarantine-and-the-quarantine-flag/
- F10 CONFIRMED. From macOS 15 the Control-click, Open shortcut no longer opens unsigned
  downloads; the person uses System Settings, Privacy and Security, "Open Anyway". That it still
  works on macOS 14 and earlier is ESTIMATED (the change is described as new in macOS 15).
  https://developer.apple.com/news/?id=saqachfa , https://mjtsai.com/blog/2024/07/05/sequoia-removes-gatekeeper-contextual-menu-override ,
  https://www.macrumors.com/2024/08/06/macos-sequoia-gatekeeper-security-change/ ,
  https://eclecticlight.co/2024/08/10/gatekeeper-and-notarization-in-sequoia/
- F11 CONFIRMED. Free "ad hoc" signing does not satisfy Gatekeeper and cannot be notarized; a
  Developer ID needs the paid programme. There is no free way to remove the warning from a
  downloaded file, only free ways around the download (F9).
  https://developer.apple.com/forums/thread/722039 , https://developer.apple.com/forums/thread/128166 ,
  https://developer.apple.com/support/developer-id
- F12 ESTIMATED. Routes looked at and not taken. A shared Shortcut with a shell action: reports say it
  fails even with "Allow Running Scripts" on (ESTIMATED, 2 forum threads). A Homebrew tap: the
  person must install Homebrew first. A Script Editor file: no source found.
  https://developers.apple.com/forums/thread/689436
- F7 UNVERIFIED. WhatsApp's own options: "Save to Photos" (believed to act on new media only,
  no WhatsApp source found), "Export chat" with media (one chat at a time; the limits quoted
  online come from third-party sites), no official bulk media export found.
- F8 UNVERIFIED (3 sources, none official). Android keeps the media as ordinary files in
  `Android/media/com.whatsapp/WhatsApp/Media`. https://forum.fairphone.com/t/fp5-cannot-access-wa-media-folder/118716
- F13 ESTIMATED (2026-12-16, 3 pages, one publisher). Every Apple Account gets 5 GB of free iCloud storage; the copy also says
  syncing stops when it is full (Apple's page for that second part was not read). Sources are all Apple's own pages, so they
  are not independent; an Apple Support Community thread says the 5 GB is per account.
  https://www.apple.com/icloud/ , https://support.apple.com/guide/icloud/mm3d17a80e23/icloud , https://www.apple.com/by/icloud/
- F14 UNVERIFIED. With iCloud Photos on, photos added to the Photos app on a Mac reach the iPhone. No source recorded in this
  repository; the screen says it as a fact.
- F15 ESTIMATED (1 source, `docs/slices/S7.md`). The first run of a script that drives Photos makes macOS ask whether Terminal may
  control Photos; a refusal is changed under System Settings, Privacy and Security, Automation.

## Unknowns that slice S2 must measure
- U1 Is the owner's backup encrypted (Finder's "Encrypt local backup" box)?
- U2 How many files are in a real backup, and how big are `Manifest.db` and `ChatStorage.sqlite`?
- U3 Can Safari or Chrome read the real backup folder through `input webkitdirectory`, or is it blocked?
- U4 Does a Finder copy of the backup folder (outside `~/Library`) read without Full Disk Access,
  in a browser and in Terminal?
- U5 What does `ZMEDIALOCALPATH` look like on current WhatsApp, and does the database ship
  with a `-wal` file?
  Slice ZS-P1 (2026-12-08, audit finding F1): the web reader now replays `ChatStorage.sqlite-wal`
  and shows a warning when it is listed but missing or damaged (`docs/wal.md`). Whether a real
  backup holds the file, and how much is in it, is still open.
- U6 How long does a browser take to list the folder (the count from U2)?
- U7 Does the built-in `/usr/bin/sqlite3` read `Manifest.db`? If yes, the helper needs no Python.
- U8 Does WhatsApp's own "end-to-end encrypted backup" setting change what a Finder backup holds?
- U9 (for S5b) Does a `.command` file keep its executable bit when downloaded inside a `.zip`,
  and what exactly does macOS 13, 14 and 15 show when it is double-clicked? No source found: test it.
  MEASURED 2026-12-04 on macOS 13.7.8: the bit is kept by Archive Utility, `ditto` and `unzip`;
  the unpacked file inherits the quarantine flag; `spctl` rejects it ("no usable signature"), so
  the person allows it once. The wording of the prompt on macOS 14 and 15 is still open.

## Look and tokens
Default until slice S1 sets them with the owner: plain, calm and friendly, light and dark,
large touch targets, one accent colour, the same family feel as the ZimPost tools. All colours,
type sizes, spacing and radius live in `site/css/tokens.css`. No inline styles.

## Slice roadmap (one session each)
### S1 Skeleton that deploys
- Goal: an empty but real site, live on a preview address, that can update itself.
- Files: `site/index.html`, `site/css/tokens.css`, `site/css/app.css`, `site/js/app.js`,
  `site/js/screens/home.js`, `site/js/lib/update.js`, `site/sw.js`, `site/manifest.webmanifest`,
  `site/asset-manifest.json`, `site/_headers` (CSP).
- Done when: the preview address shows the home screen with a version line and the "Test
  version" banner; guards are green in CI; a reload works offline.
- Verify: headless Chrome at 375 and 1440, light and dark; the network log shows same-origin
  requests only; the owner is walked through the Cloudflare Pages steps (G3).
- Status: code MERGED 2026-12-04 (PR 4, `b17f3bb`), 42 of 42 screen checks in the session's
  report (`docs/slices/S1.md`), CI green. Not deployed: the Cloudflare Pages steps (G3) wait
  for the owner, so no preview address exists yet.

### S2 Real-backup test
- Goal: turn U1 to U8 into measured values on the owner's Mac. Nothing from the backup enters the repo.
- Files: `scripts/probe_backup.py` (read-only, prints counts and sizes only),
  `tools/pick-test/index.html` (a local test page, never published), `docs/feasibility.md`.
- Done when: every unknown has a measured value or "blocked" with the reason, and the plan
  records how the web page takes the backup (direct pick, or "copy it first with Finder").
- Verify: the probe output (counts only) is pasted into `docs/feasibility.md`. The owner makes
  the backup in a walkthrough, one step per message.
- Status: tools MERGED 2026-12-04 (PR 2, `7e1a83b`). U7 is measured (yes, on synthetic data).
  U1 to U6 and U8 still wait for the owner's run; the walkthrough is in `docs/feasibility.md`.

### S3 Fixture and reader core
- Goal: code that reads a backup and lists every WhatsApp media file with its chat and date.
- Files: `scripts/make_fixture.py` (builds a fake backup from invented chats), `site/js/backup/manifest.js`,
  `site/js/backup/chat-media.js`, `site/js/backup/sqlite-read.js`, `scripts/test_reader.js`.
- Done when: the reader lists every fixture file correctly and the tests pass in CI.
- Verify: `scripts/test_reader.js` output.
- Status: MERGED 2026-12-04 (PR 1, `2f0125b`), 45 of 45 checks under `jsc` and in CI. The
  SQLite reader is the project's own small read-only one: no vendor file, so no hash to pin.

### S4 Web flow, plain and encrypted backups
- Goal: guide, pick, progress, done. Output named like `Chat name/2026-11/2026-11-30 14.05.12.jpg`.
- Files: `site/js/screens/guide.js`, `pick.js`, `progress.js`, `done.js`, `site/js/lib/save.js`.
- Done when: a full run on the plain and the encrypted fixture works in headless Chrome, and the
  owner completes a run on their own backup. Saving uses the folder picker in Chrome and Edge
  and ZIP parts as the download fallback elsewhere. Until S2 is measured, the guide covers both
  cases: a direct pick, and "copy the folder out of `~/Library` with Finder first".
- Verify: screens at 375 and 1440; network log with zero outside requests; owner's counts.
- Status: MERGED 2026-12-04 (PR 10, `ae9a429`). Browser test `tools/flow-test/run-chrome.py`:
  70 of 70 checks in headless Chrome, run by the builder and again by the parent session (plain
  and encrypted fixture to a folder, second run skips all, cancel and resume, ZIP parts, 40
  screenshots at 375 and 1440, no outside request). Writer tests 24 of 24 under Node in CI.
  The browser test is local only (not in CI). ZIP parts are 256 MiB; a file of 4 GiB or more is
  written as ZIP64 (ZS-ZIP64, PR 30; 5 GiB invented file read back by `unzip -t` and Python zipfile). Not verified: a real backup, real folder dialogs, Safari and Firefox
  (`docs/slices/S4.md`). The owner's own run is still open.

### S5 Mac helper (free route, decision D8)
- Goal: copy the media to `~/Pictures/Zimsaved/` (before ZS-NAME: `~/Pictures/WhatsApp Saved/`, still used when it exists) and open it, with nothing to buy or install.
- S5a script: `helper/save-media.sh` (zsh plus built-in
  `sqlite3`, no network call, read-only on the backup), `helper/Save Media.command`
  (double-click wrapper), `scripts/test_helper.py`, a `shell` guard in `scripts/check.py`.
- S5b page (after S1 and S5a merge): `site/js/screens/helper.js` with two honest routes.
  Route A, recommended: open Terminal, paste one line, press Return (no Gatekeeper prompt).
  Route B: download the zipped `.command` file, double-click, then "Open Anyway" once
  (Control-click, Open on macOS 14 and earlier). Both routes show the Full Disk Access steps.
  The page shows the script's SHA-256 and a link to read the script before running it.
- Done when: it runs on the synthetic backup in tests and on the owner's Mac by both routes.
- Verify: `zsh -n` parse check in the guards; a run log with counts only.
- Status: S5a MERGED 2026-12-04 (PR 6, `e0bf746`), 41 of 41 helper checks on this Mac (macOS
  13.7.8). CI installs zsh and runs the helper test since PR 7 (`52d72dd`): 40 passed, 2 skipped
  on Ubuntu (no `xattr`, no `plutil`). The plain-backup route only: an encrypted backup stops
  with the steps to make a plain one. S5b MERGED 2026-12-04 (PR 12, `282dde3`): route `/helper`,
  served copies of both scripts and a ZIP under `site/helper/` (built and checked by
  `scripts/build-helper.py`, guard `helper`), SHA-256 list, `site/_headers`. Helper page test
  22 of 22 in headless Chrome on this Mac (local only), `test_build_helper.py` 22 of 22 (CI: 20
  passed, 2 skipped). Not verified: any real backup, the Gatekeeper wording on macOS 14 and 15,
  the Full Disk Access prompt, and that the host applies `_headers`. Known difference: the
  helper keeps `?` and `"` in a chat folder name where the web tool writes `_`, and the two
  number same-second files in a different order.

### S6 Encrypted backups
- Goal: the web flow opens an encrypted backup with the person's password.
- Files: `site/js/backup/bplist.js`, `keybag.js`, `decrypt.js` (no worker yet: WebCrypto
  does the heavy work off the main thread; add one in S4 only if a real backup stalls the page),
  `scripts/make_fixture.py --encrypted`, `scripts/test_decrypt.js`, `tools/decrypt-test/`.
- Done when: known-answer tests pass and a full fixture run works. The password is never stored.
- Status: reader MERGED 2026-12-04 (PR 5, `2cc4994`), 153 of 153 checks under Node in CI and in
  headless Chrome (`docs/slices/S6.md`). The password screen is part of S4. Not yet tried on a
  real encrypted backup.

### S7 To the phone
- Goal: get the saved folder into the phone's photo library (import into Photos on the Mac so
  iCloud Photos carries it), with a clear warning about duplicates and storage.
- S7a script: `helper/add-to-photos.sh`, `helper/Add To Photos.command`, `scripts/test_photos.py`.
  It asks for a typed `yes`, has a `--test` mode (five items, one test album), makes one Photos
  folder with one album per chat, sets each item's date from its file name and keeps a ledger
  so a second run imports nothing twice. Chat names and paths reach AppleScript as arguments
  only. S7b: the steps are on the helper page (shipped with S5b, PR 12).
- Done when: the owner sees a test album on their iPhone.
- Status: S7a MERGED 2026-12-04 (PR 9, `c9376cc`), 47 of 47 checks on this Mac, 44 passed and 2
  skipped in CI. No real import has run: a stand-in replaces `osascript` in the tests, and 12
  assumptions about Photos wait for the owner's first run (`docs/slices/S7.md`). MEASURED:
  `touch -t` to an earlier time moves the creation time too; the Photos dictionary has
  `import`, `make new album or folder` and a writable `date`.

### S8a Name and notices (decisions D11 to D14)
- Goal: the screens say "Zimsaved", carry the not-affiliated line, the note about other
  people's media and the credit line.
- Files: `site/index.html`, `site/manifest.webmanifest`, `site/js/screens/home.js`, `helper.js`,
  `done.js`, the helper scripts' visible text, `site/asset-manifest.json`, `CLAUDE.md`.
- Done when: no screen shows the working name; the three texts are visible at 375 and 1440 px;
  guards and the two browser tests pass. The repository and folder names do not change.
- Status: BUILT 2026-12-05 (branch `feat/s8a-zimsaved-name`). Guards 10 of 10, browser flow 70 of
  70, helper page 22 of 22, screenshots at 375 and 1440 px viewed. The download is now
  `zimsaved-helper.zip` with the folder "Zimsaved Helper". Left as they were, because they name
  what is saved and not the tool: the script names, the folder `WhatsApp Saved` and the ZIP part
  names. The service worker cache prefix also stays.

### S8 Launch
- Goal: gates G1 to G3 signed, public name and address set, ZimPost links to it.
- Verify: live check on a real phone and a real Mac; update delivery proven on an old copy.

### ZS-NAME The word "WhatsApp" leaves the tool's names (2026-12-08)
- Goal: folders, scripts, files and screens no longer carry the word; the tool still reads the real backup.
- Status: BUILT 2026-12-08 (branch `claude/zs-name-removal-2afb35`). List of every place where the word stays, and why: `docs/naming.md`.
  Script is now `save-media.sh`, wrapper `Save Media.command`, default folder `~/Pictures/Zimsaved`,
  Photos folder `Zimsaved`, ZIP parts `Zimsaved media part N.zip`, module `site/js/backup/chat-media.js`,
  cache prefix `zimsaved-`. Folders and caches of earlier versions still work (`docs/naming.md`).
- Notice texts for the owner to read: `reports/week-2026-12-08/legal-interview/zs-notice-texts-plain.md`.

## Backlog (an entry leaves only when shipped or dropped by the owner in words)
- ZS-D3 Brand mark, wordmark and Home hero: built, NOT merged. Branch `zs-d3-brand-home` (`0f6473a`, pushed, no PR);
  two design reviews gave 71 of 100 on 2026-12-19. It conflicts with `main` in `site/asset-manifest.json`. Later
  owner answer: one more design round, merge only at 85 or more. Never delete the branch before that is settled.
- ZS-O-WHO: put the maker name "A ZimPost tool" on the site (D24).
- Audit loop 2026-12-09: score, plan to raise every category and ideas harvested from sessions are in
  `docs/AUDIT-2026-12-09.md` and `docs/IDEAS.md` (I1 to I18). Slice ids there start with `ZS-`.
- B1 Chat text export (owner, 2026-12-04: "chats can too but that is less the purpose").
- B2 Windows: backup folders and a guide. B3 Android: a guide for the plain media folder.
- B4 A signed and notarized Mac app in place of the `.command` file. Parked: it needs the paid
  Apple programme, which the owner declined on 2026-12-04 (D8). Reopen only if that changes.
- B5 Link with the ZimPost Phone Checkup: "WhatsApp is filling your storage" leads here.
- B6 Save straight to the phone only (owner's "computer or phone or both"): needs S7 first.
- B7 Mac helper: say so when `ChatStorage.sqlite` is in WAL mode and its `-wal` is missing or
  damaged, as the web page does since ZS-P1 (`docs/wal.md`). Today the helper copies the `-wal`
  when it is there and carries on quietly when it is not.
- B8 THE OWNER'S GOAL (2026-12-08, in the owner's words): "remove the name whatsapp from the app and
  check to make sure this will work. but it should be able to take the whatsapp media from a phone and
  download it and delete it, if that is possible. goal is a tool that lets you download all the whatsapp
  media on the phone and download it to the computer". In short: download all the media from the phone to the
  computer and, if possible, delete it from the phone afterwards. The download half exists (both routes).
  The delete half is B9. Nothing is built for it.
- B9 RESEARCH: can the media be deleted from the phone after a verified copy? Nothing is built.
  - Known from the code today: the tool only reads the backup (Manifest.db is opened read-only) and never
    touches the phone (CLAUDE.md, privacy promise). Neither route has any connection to the phone, and a
    Finder backup is a copy, so deleting a file in it would not delete anything on the phone.
  - UNKNOWN (not measured, fewer than three sources): whether any way exists, without paid or signed software
    (D8), for a program on the computer to delete another app's media on an iPhone; whether the chat app offers
    its own supported way; what a delete would do to the chat history that points at the media; whether a
    deleted item is recoverable on the phone; what Apple or the chat app's terms say about it (a legal question:
    Omer Hanegbi or Omri Siri, not answered here).
  - RESEARCHED 2026-12-08 (slice ZS-DELETE): `docs/research-delete-after-copy.md`. Result: the supported way is the
    person using the app's own storage screen; a computer cannot reach the app's files on an iPhone (ESTIMATED);
    editing and restoring a backup is high risk and is not planned. Slices ZS-DEL1 to ZS-DEL6 below.
  - Safety condition, binding on any future design: never delete before the copy is verified (every file
    re-read from the computer and compared with the source), and only after the user's explicit yes, typed for
    that action. Changing the privacy promise ("never touches your phone") needs an owner decision first.

## Delete-after-copy slices (from `docs/research-delete-after-copy.md`, 2026-12-08, safest first)
Backlog B8 and B9. Each is one session. None changes the phone except ZS-DEL4 to ZS-DEL6, which need an owner yes first.
- ZS-DEL1 Verified-copy report. Per file name, size and SHA-256 written into the output folder, plus a "verify" re-read
  of disk against the source, on the web page and in the helper. Done when both routes give the same list on the fixture
  and a damaged copy is caught. No phone contact.
  - SHIPPED 2026-12-09. Both routes write `Zimsaved copy report.csv` (`path,bytes,sha256`, sorted by the bytes of the path,
    UTF-8, `\n`) into the output folder, listing only the files proven identical to the backup. Web: after a run into a folder,
    `site/js/lib/report.js` reads every file again from the folder and from the backup, hashes both (`sha256.js`, 1 MiB steps)
    and compares size and hash; running again into the same folder is the web "verify" (a same-size different file is skipped
    by the writer and then caught). Helper: the same pass after every run, and `--verify` checks the copies without copying.
    Exit code 1 and "NOT every copy is proven" when anything differs, is unreadable, is missing or failed to copy.
    Limits, stated plainly: the ZIP route (Safari, Firefox) cannot read its downloads back, so it is not checked and the done
    screen says so. A run with a kind unticked says what the check does not cover. The two routes list the same files and the
    same SHA-256 values; names differ only by the known `?` and `"` fold and by the numbering order of files in one second.
    Tests: `scripts/test_verify.js` (21), `scripts/test_helper.py` (damaged, missing, refused cases), web flow test, Route A test.
    The gate for ZS-DEL2 is: the done screen's check card says every copy matches, or the helper prints "Every copy was read
    again and matches the backup." and exits 0.
- ZS-DEL2 "Free up the phone" page, shown only after ZS-DEL1 passes: the app's own storage steps (iPhone and Android), the
  Photos copies, and what a delete cannot undo. The person does it; the tool changes nothing. Needs the owner's OK on the
  texts, a re-read of the SEEN claims at the official pages, and counsel on the wording.
- ZS-DEL3 Android guide and cable-copy count check (backlog B3). Needs a test phone and an invented chat.
- ZS-DEL4 Measure on a test phone with an invented chat: chat after "Clear media", the Photos copy, recoverability.
  Needs the owner's yes. Turns F-D10 and F-D11 into measured facts.
- ZS-DEL5 Android delete by cable. Not planned; only after ZS-DEL4 and an owner decision.
- ZS-DEL6 Backup edit and restore. Parked, not recommended: high risk, changes the "only reads" promise. Owner and counsel first.

## Plan to reach 9 (week of 2026-12-14, from `docs/SCORE-2026-12-14.md`)
Phase 2 slices, one at a time, ordered by score gain for the effort. Rescue backups: none exist for this project. Every
slice: local guards, one push, PR, merge on green, then re-score the criterion touched. The 20-category plan in
`docs/AUDIT-2026-12-09.md` still holds for slices not repeated here.

| Order | Slice | Goal | Done when (measured) | Lifts |
|---|---|---|---|---|
| 1 | ZS-FIX1 | Fix the on-screen note that names the temporary folder `wa-saver` (the helper makes `zimsaved-work`, `site/js/lib/dom.js` `LOCAL_NOTE`; also `.wa-saver.$$.part` in `helper/save-media.sh`), with a guard test that the note and the helper agree. Add a local secret scan to `scripts/check.py` (history and tree, no values printed). Add `concurrency` and `timeout-minutes` to both workflows. Find and fix the flaky cancel-timing check | Guard test fails on a planted mismatch; secret scan finds a planted fake token and passes on the tree; 10 consecutive local runs of the cancel check pass; `check.py` all ok | C4, C9, C14, C16 |
| 2 | ZS-MEASURE | Real-screen proof, headless Chrome at 375 and 1440 px, screenshots kept outside the repo and named in the score file: taps and seconds from home to first saved file, wrong password and empty folder, back button, newest cards (copy check, notes), safe areas; side-by-side with iMazing (10 points of C12); onboarding seconds and next step (C15); a local Lighthouse run on the served `site/` folder (C1, C2) | Six UNKNOWN criteria have a dated number and a proof path in the score file | C6, C11, C12, C15, C1, C2 |
| 3 | ZS-DOCS | `docs/HANDOFF.md` one note and one Next line; stale lines in `CLAUDE.md` ("Nothing exists in it before slice S1", "from slice S1 on"); statuses; list stale branches and this worktree for the owner. Docs only: rides along with slice 1 or 2 | `CLAUDE.md` under 150 lines and true line by line | C13, hygiene |
| 4 | ZS-UX1 | First-visit pass from the ZS-MEASURE findings (`docs/MEASURE-2026-12-14.md`): home first action at 1,720 px of 2,201 px at 375 px must come within the first screen (under 800 px); the three notes move out of the main card; the repeated note stays once; icons or step pictures on the guide | Steps and seconds before and after; a11y test 228 of 228 or more; C11 and C12 at 8 or more | C11, C12, C15 |
| 5 | ZS-XBROWSER | WebKit and Firefox run of the flow and ZIP tests, Lighthouse in CI. Needs the owner's yes on a CI-only test tool | Flow passes in 3 engines; Lighthouse accessibility 95 or more on each screen | C2, C6, C9 |
| 6 | ZS-NAMES (HELD, see `docs/HANDOFF.md`: renaming breaks resume of earlier output), ZS-I18N-A (shipped, see below) | Helper and web agree on `?`, `"` and numbering; move all strings to one file (no new language) | Route lists identical on the fixture; zero literal English in screens | C13, C8 |
| 7 | ZS-DEL2 | "Free up the phone" page after the copy check passes. Needs owner OK on texts and counsel on wording | As in the delete-after-copy list | C7 |
| 8 | ZS-UX2 (shipped 2026-12-16) | Icons and a picture on each guide step, pressed and focus states, end screen with three next steps (check the copy, free up the phone link, calendar file). Measured in `docs/MEASURE-2026-12-14.md`; C12 9, C15 7. Wording about the phone is with counsel (owner desk). ZS-DEL2 still needs the steps themselves | Flow 122, a11y 228 | C12, C15 |

- ZS-I18N-A shipped (2026-12-16, PR number in the merge commit): every sentence of the screens (215 strings) moved to `site/js/strings.js` (`T.key`); no language added. New guard `strings` (16 guards) fails on a literal sentence, a capitalised word, a text fragment with edge spaces or a `plural()` with literal words in a screen; it cannot see a lone lowercase word, so keep new text in `strings.js`. The claims guard and the note guard now read through `strings.js`. About 25 keys are fragments the screens join with a number or name (`done_every_one_of_the`, `common_of`); they become full templates when a language is chosen. Proof: flow 124 of 124, a11y 228 of 228 (same words on screen), `check.py` 16 of 16. Done-when "route lists identical on the fixture" belongs to ZS-NAMES, not this slice.
- I25 cancel check: `run-chrome.py --cancel-only --repeat N` repeats only the cancel section; 40 of 40 runs passed locally on 2026-12-16 (machine heavily loaded). The one CI failure on PR 34 stays unexplained, so this lowers the doubt and does not prove the cause.
- ZS-NAMES-D shipped (2026-12-16, PR number in the merge commit): the design step of the held ZS-NAMES (`docs/names.md`, idea I23). Both routes now write and read a names marker `.zimsaved-names` (`scheme=1`) in the output folder; no name changes. No marker counts as scheme 1; an unknown scheme, unreadable text or a link stops the run before copying; a dry run and a check never write it. The differences between helper and web names are listed in `docs/names.md` and stay for ZS-NAMES (scheme 2). Proof: helper test 84 of 84, `test_save.js`, flow test (the marker is in every folder the page writes), Photos test 50 of 50 (the marker is never imported).
- ZS-UPDATE and ZS-T16 shipped (2026-12-16, PR number in the merge commit): local proof of update delivery, release 1 to a rebuilt release 2 at 375 and 1440 px (`docs/UPDATE-PROOF-2026-12-16.md`, update test 95 of 95), and the `claims` guard (15 guards) with the ledger `docs/CLAIMS.md`; facts F13 to F15 added (iCloud and Automation claims that were on screen without a recorded status). Wording questions for counsel are in the owner desk file.
- ZS-GUARDS and ZS-LINT shipped (2026-12-16, PR number in the merge commit): `check.py` has 14 guards; the new `parse-extra` guard parses `scripts/` and `tools/` JS, every Python file, CSS and JSON, and `lint` runs `scripts/lint.py` (dead code, unreferenced files, unused CSS variables, duplicate ids, whitespace) with the count held at 0. Gap analysis, findings and decisions: `docs/MEASURE-2026-12-14.md`, section ZS-GUARDS and ZS-LINT.
- ZS-SYN shipped (2026-12-16, PR number in the merge commit): the 2 helper tests that skipped on Ubuntu (no `plutil`, no `xattr`) now run there on stand-ins (`plutil` written by the test with plistlib, `os.listxattr`); the invented encrypted backup (`make_fixture.py --encrypted`, `test_decrypt.js`) already ran in CI. A stand-in proves the code path, not that Apple's real tool or format matches: that stays ZS-REAL.
- ZS-PWD and ZS-B7 shipped (2026-12-16, PR number in the merge commit): the password is encoded to bytes at the field and the bytes are zeroed on every way out (`docs/password.md`, with the limit: strings and the browser's own copies cannot be wiped); proof is a Node test of the zeroed array and a Chrome heap-snapshot test with a positive control (`tools/flow-test/run-password.py`). The helper never takes a password. B7: the helper and the web page already warned on a missing or damaged `-wal` (ZS-P1, helper work of PR 24) and the helper already used `zimsaved-work.*` with a sweep of both names (ZS-FIX1, I9); this slice adds the "cut short" case to both (`docs/wal.md`). Temp folder not renamed again: `check_note()` and `LOCAL_NOTE` already agree on `zimsaved-work`.

- ZS-WALK shipped (2026-12-16, PR number in the merge commit): `docs/WALKTHROUGH-DEPLOY.md`, the owner walkthrough for Cloudflare Pages (sign in, connect the repository, build settings, subdomain, custom domain, HTTPS, header check, rollback, cost stop rule). It prepares these owner steps for ZS-DEPLOY (G3): sign in to Cloudflare, install the Cloudflare app on the repository only, choose the subdomain name (open, recommended `zimsaved.zimpost.com`), say where the zimpost.com DNS lives, yes to the DNS change, yes to the live header check. Nothing was deployed or changed at Cloudflare.

### Next slices from the audit of 2026-12-17 (`docs/AUDIT-2026-12-17.md`, overall 5.9)
One at a time, in this order. None needs the owner. ZS-FLOW1 shipped on 2026-12-17, ZS-SAFE1 and ZS-DONE1 on 2026-12-18 (PR numbers in the merge commits).

| Order | Slice | Goal | Done when (measured) | Lifts |
|---|---|---|---|---|
| 1 | ZS-FLOW1 | The main path holds together: every new screen opens at the top; leaving during a save asks first and says what happened; space is kept so pages do not jump (Saving, Done, password box); each screen has its own title; a read error says what went wrong instead of "No chat media found"; Home says a Mac is needed; move the selector `app_input_textarea` out of `site/js/strings.js` | At 375 and 1440 px, real clicks: scroll is 0 on arrival on every screen; layout shift 0.1 or less on every screen in 5 of 5 runs, with a limit in the browser test; a test for Back during a save; a planted read error shows its own message; 11 titles differ | C2, C6, C9, C11, C13 |
| 2 | ZS-SAFE1 | Honest safety words: the saved copies have no password (Choose and Done); the helper page leads people with a password to the browser tool first, and says to turn "Encrypt local backup" and Full Disk Access back afterwards; the six `gap` claims get a hedge or sources | `docs/CLAIMS.md` holds 0 `gap` rows; the three sentences are on screen at 375 px; the unlocked backup is dropped when a save is cancelled | C4, C14, C16 |
| 3 | ZS-DONE1 | A real finish: one clear success moment with one main action, the Terminal paragraph and "Check your copy" told once, one counter while saving, no field-like frame on headings, guide numbers clear of the text, a wider desktop layout | Done at 375 px under 2,000 px tall (3,334 now) with one filled button; one counter on Saving; C12 at 8 or more by the ten points | C6, C12, C15 |

- ZS-FLOW1 as built: the router (`site/js/app.js`) opens every screen at the top, sets the title from the heading, and asks before it leaves a running save (`session.askLeave`, a native `<dialog>`; "Stop saving" ends on the Stopped screen with the counts). Read errors have their own messages (no chat data, not complete, damaged, access lost, unknown). Space is kept for the password box, and the footer starts below the window.
- ZS-FLOW1 measured (`tools/flow-test/run-flow1.py`, also in CI, limit 0.1): 202 of 202 checks in 5 runs at 375 and 1440 px; largest layout shift 0.021, counting also the half second after a click that the browser's own measure leaves out; 15 titles. The same test on the old version passes 23 of 62. The scores C2, C6, C9, C11 and C13 are not scored again yet.
- ZS-SAFE1 as built: Choose and Done say that the saved copies have no password. The helper page sends people with a password to the browser tool first, and a new card "When you have finished: put the settings back" covers "Encrypt local backup" and Terminal under Full Disk Access. The six `gap` claims have a hedge on screen; their facts are not better proven (`docs/CLAIMS.md`, 0 `gap` rows). A save that ends, is stopped or fails closes the backup, so an unlocked one does not stay open; "Go back and save the rest" became "Choose the backup again". Also fixed: a stopped ZIP run counted files as saved although the unfinished ZIP was dropped.
- ZS-SAFE1 measured: `tools/flow-test/run-flow1.py` has new safety checks at 375 and 1440 px (the no-password sentence on Choose and Done, the helper advice and both 'put it back' sentences, the browser tool before the helper route, a stopped save closes the backup and says so, the same backup and folder again skip what was there): 164 of 164 in 3 runs, worst layout shift 0.021, all 1,394 requests to the same origin. `run-chrome.py` checks that a stop closes the backup and that a stopped ZIP run counts only the delivered parts: 139 of 139. `docs/CLAIMS.md`: 0 `gap` rows. C4, C14 and C16 are not scored again yet. Still open in C4: the words "never counted" must be checked when a host is chosen (ZS-DEPLOY). The guide no longer says that leaving "Encrypt local backup" empty is fine. `helper/save-media.sh` followed on 2026-12-24 (I30).
- ZS-DONE1 as built: Done is one result card (heading, "Your chat media is saved.", the counts, where the files are, one filled button "Download a reminder for next month"), then "Check your copy" told once and "Good to know", side by side from 1,024 px. The three sentences about who can see the copies are one, still starting with the no-password sentence; "run again next time" joined the reminder hint; "Back to the start" left Done (the header link goes home, and the backup is already closed when a run ends). When the copy is proven, "Free up the phone" is only its secondary button; otherwise the heading and "Not yet" stay. Stopped keeps one filled button, "Choose the backup again". Saving shows one counter (files, sizes, problems) painted with the bar; screen readers hear a calmer copy of it. The full Terminal paragraph is on the helper page only; Home and Done have one short sentence. Headings take the focus without a frame after a click or tap; with the keyboard in use they keep the focus ring (WCAG 2.4.7), because the accessibility test showed that Chrome can bring a keyboard user onto the heading. Guide numbers sit inside the step. From 640 px a button alone in its row takes the width of its words. The column is 48rem (768 px) from 1,024 px, with lines held near 70 characters and buttons of equal width. The not-found page has a sentence and one button.
- ZS-DONE1 measured (`run-flow1.py --repeat 3`, 199 of 199): Done at 375 px 1,939 px tall (3,334 in the audit), one filled button on Done and on Stopped at both widths, at 1,440 px the main button on one line and the two cards both 498 px tall, one counter on Saving, heading outline none with focus, guide numbers 12 px clear of the text above, worst layout shift 0.025, 1,394 requests all same origin. `run-chrome.py` 144 of 144, a11y 228 of 228 (light and dark), update 95, decrypt 167, helper 24, password 12, WAL 26. The height limit is for the Mac system font: the test measures a sample line (708 px on the Mac) and, on a wider font such as Linux in CI, raises the limit by the same ratio, at most 12 percent.
- C12 by the ten points after ZS-DONE1: type scale yes; contrast yes (a11y, light and dark); icon style yes; touch feedback yes; empty states yes (the not-found page now explains and offers one button); loading states yes (one counter); same look everywhere half (the result card adds a green edge, and the password box is still its own kind); spacing rhythm yes (guide numbers 12 px clear, wrapped buttons stack with a 12 px gap); colour hierarchy yes (helper page, ZS-SAFE1); alignment yes (768 px column, buttons of equal width). 9.5 of 10 points: C12 9. C6 and C15 are not scored again here.

Later, also from the audit: ZS-I18N-B (whole sentences instead of about 38 pieces, right-to-left layout, then the 6 further languages of the owner decision of
2026-12-17); choose by chat and by date with small previews; the helper page cut to one route; real Finder pictures in the guide; a "show password" control; a page description.

Behind the owner (code cannot lift these; the ceilings below hold until the owner acts):
- ZS-REAL, the first run on the owner's own backup: C7 5 to 8, C14 6 to 8, C16 7 to 9.
- ZS-DEPLOY, the Cloudflare Pages walkthrough: makes C1, C2, C3 measurable; C5 7 to 9 with a phone proof on the live host; HSTS, X-Frame-Options, COOP and CORP were added to `_headers` early (ZS-HDR, 2026-12-16, 8 of 8 locally); HSTS max-age 31536000 without includeSubDomains or preload, so it commits only the one host.
- ZS-NOTICES, the owner's OK on the texts and counsel on wording (questions only, Omer Hanegbi or Omri Siri): C10, C4, C7.
- Languages: decided 2026-12-17, 7 languages on every site, so C8 is scored again (2). Native readers come later.
Ceiling without any owner step: about 7 on C4, C6, C7, C9, C14 and C16; 9 on C13. A 9 on every criterion is not reachable
without the owner steps above. Honest estimate, not a measurement.
