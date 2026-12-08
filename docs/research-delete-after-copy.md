# Research: copy everything off the phone, then remove it (slice ZS-DELETE)

Date: 2026-12-08. Research and a written plan only. No code changed, no real phone or backup read,
nothing measured on a device. Backlog items B8 and B9 in `docs/PLAN.md` ask this question.

How facts are labelled (owner rule: at least 3 independent sources, links, date read):
- CONFIRMED: three or more independent sources agree.
- ESTIMATED: fewer than three, or sources are indirect. The reasoning is given.
- UNKNOWN: no source found, or only a measurement on a real phone can answer it.

"Read" column: every link below was found on 2026-12-08. Where a page was read in full by a fetch it
says READ. Where only a search result summary of the page was seen it says SEEN (summary only). A
SEEN source counts as one source but the claim should be re-read at the page before it ships on a screen.
The WhatsApp help pages served to the fetch tool in Hebrew and were cut off, so most WhatsApp help
claims are SEEN, not READ.

## 1. Can a computer tool get all of the chat app's media off the phone?

### 1.1 iPhone

| Route | What it covers | What it misses | Status in this tool |
|---|---|---|---|
| Local Finder backup (cable, "Back Up Now") | The chat database and the media files that are on the phone at that moment | Media deleted from the phone or never downloaded; media the app keeps only in iCloud; the person must make the backup first | BUILT (web page and Mac helper, slices S3 to S6) |
| The app's own "Export chat" | One chat at a time, text plus an attached subset of media | Not bulk; a cap on the number of media items (see 1.3); not a backup | Not used |
| Phone file access over a cable (Finder file sharing, AFC) | Only apps that opt in to file sharing, and the phone's Media (photo) folder | The chat app's own container is not exposed | Not used |
| "Save to Photos" in the app, then copy from Photos | Media saved since the setting was on | Older media; the setting is per app and may be off | Not used |
| Cloud backup (iCloud) | A cloud copy | Not readable by a computer tool; out of scope (plan) | Not used |

Facts and sources:

- F-D1 CONFIRMED. A Finder backup of an iPhone is made by the person with a cable and "Back Up Now", is stored on
  the Mac, and the chat app's media sit inside it under one backup domain. This is already F1 and F2 in `docs/PLAN.md`
  (four sources each). Apple's own page for the first half:
  https://support.apple.com/en-us/HT211229 (SEEN), https://support.apple.com/108796 (SEEN).
  Open-source readers for the second half: https://github.com/KnugiHK/Whatsapp-Chat-Exporter ,
  https://github.com/jsharkey13/iphone_backup_decrypt , https://github.com/dnicolson/ios .
  Read on 2026-12-08 for the Apple pages; the other three were read on 2026-12-04.
- F-D2 ESTIMATED. A program on the computer cannot reach the chat app's container on a normal (not jailbroken) iPhone
  over a cable. Reasoning: iOS confines each app to its own sandbox
  (https://developer.apple.com/library/archive/documentation/FileManagement/Conceptual/FileSystemProgrammingGuide/FileSystemOverview/FileSystemOverview.html , SEEN;
  https://developer.apple.com/documentation/security/app-sandbox , SEEN);
  the cable file service (AFC) reaches only the phone's Media folder, and "house arrest" only reaches apps that expose
  files (https://github.com/libimobiledevice/ifuse , https://man.archlinux.org/man/extra/libimobiledevice/afcclient.1.en ,
  https://libimobiledevice.org/docs/libimobiledevice/latest , all SEEN). No page says "the chat app is not exposed" in
  so many words, so this is ESTIMATED. A real test on a test phone (invented chat) would turn it into a measured fact.
  Project decision D1 (2026-12-04) already rests on the same reasoning.
- F-D3 ESTIMATED. "Save to Photos" copies only media received while it is on. The project already holds this as F7
  (UNVERIFIED). One official help page was reached (https://faq.whatsapp.com/5503646096388294, READ but the article body
  was cut off), third-party guides disagree on the iPhone label
  ("Save to Camera Roll" versus "Save to Photos"): https://www.macrumors.com/how-to/stop-whatsapp-saving-images-in-iphone-camera-roll/ ,
  https://www.tomsguide.com/how-to/how-to-disable-whatsapp-saving-pictures-to-camera-roll (SEEN).

### 1.2 Android

| Route | What it covers | What it misses |
|---|---|---|
| Cable in file-transfer mode (MTP), copy the media folder | Ordinary files under `Android/media/com.whatsapp/WhatsApp/Media`, and older phones' `WhatsApp/Media` | Files are not sorted by chat (names only); chat database not readable (it is in the app's private area); large folders may copy with a few files missing |
| The app's "Export chat" | As on iPhone | As on iPhone |
| Local backup the app writes on the phone | The app's own backup files | Encrypted by the app; not a media source |

- F-D4 ESTIMATED (2 forum reports plus 2 official pages that fit, none stating it outright). Newer Android versions keep
  the media under `Android/media/com.whatsapp/WhatsApp/Media`, readable over a cable. Sources:
  https://forum.fairphone.com/t/fp5-cannot-access-wa-media-folder/118716 (SEEN: the media folder can be reached and copied),
  https://r1.community.samsung.com/t5/apps-services/pindahkan-file2-dari-whatsapp-ke-kkmputer/td-p/19222339 (SEEN: copy the image and video folders by cable),
  https://support.google.com/nexus/answer/2840804 (SEEN: set the phone to file transfer),
  https://developer.android.com/about/versions/11/privacy/storage (SEEN: from Android 11 `Android/data` and `Android/obb`
  are closed to other apps and to pickers; the pages name those two folders, not `Android/media`).
  This is the same as F8 in the plan. Not CONFIRMED because no official page names the WhatsApp folder.
- F-D5 ESTIMATED. A cable copy can miss files: one forum report shows 5,512 files copied of 5,527 on the phone
  (https://forum.fairphone.com/t/fp5-cannot-access-wa-media-folder/118716, SEEN). One report only, so a verified-copy step
  (section 3) is needed on every route.
- F-D6 UNKNOWN. What Android versions or makers hide the `Android/media` folder from the computer. Needs a test per phone.

### 1.3 The app's own export (both phones)

- F-D7 ESTIMATED. The export is one chat at a time and the media cap is reported as 10,000 messages with media and 40,000
  without, but the official page does not state a number, and reports conflict. Official page READ:
  https://faq.whatsapp.com/1180414079177245 (the web and desktop version only: "does not include media" on that route; the mobile
  section was not in the text served). Third party: https://dev.to/chattopdf/whatsapp-chat-export-complete-guide-iphone-android-zip-pdf-2026-10lo ,
  https://www.imyfone.com/whatsapp/how-to-export-more-than-40000-whatsapp-messages/ ,
  https://flaviocopes.com/apps/tutorials/whatsapp-export-attach-media-or-without/ (all SEEN, the numbers differ in wording).

### 1.4 What the tool does today

- Reads a local Finder backup of an iPhone (plain or encrypted) in the browser (Chrome and Edge save to a folder, other
  browsers give ZIP parts) or with the Mac helper. Output sorted by chat and date. Only reads the backup; never connects to the
  phone (`CLAUDE.md`, privacy promise). Android and Windows are backlog items B2 and B3.
- A re-run skips files already saved (tests S4, S5). There is no verification report today and no delete of any kind.

## 2. After a verified copy: can the media be removed from the phone?

Rule that stays true for every route: a Finder backup is a copy. Deleting a file in the backup, or on the computer, changes
nothing on the phone.

| Route | Possible? | Risk to chat history | Risk to the backup | Verdict |
|---|---|---|---|---|
| A. The person uses the app's own storage screen (Manage storage, Clear media for a chat) | Yes, supported by the app | Messages stay, media become unavailable in the chat (official text, SEEN) | None | SAFEST. Tool only shows the steps |
| B. The person deletes from the Photos app copies the app saved there | Yes | None for the chat | None | Safe, needs a separate step (the app's delete may not remove the Photos copy) |
| C. Phone file access from the computer (Android MTP delete in `Android/media/...`) | Technically yes on Android | UNKNOWN: the database still points at the files | None | NOT SAFE to build: effect on the chat is not measured |
| D. Phone file access on iPhone | No route found (F-D2) | n/a | n/a | Not possible, ESTIMATED |
| E. Edit the phone backup on the computer, then restore it to the phone | Technically possible with paid tools | HIGH: the restore replaces the phone's data with the backup's state | HIGH: a wrong edit makes the backup unrestorable | NOT RECOMMENDED. Described below, never built or tested |
| F. Do nothing; the person deletes by hand later | Yes | None | None | Fallback |

Facts and sources:

- F-D8 CONFIRMED (official page plus 3 third party). The chat app has its own supported way: Settings, Storage and data,
  Manage storage (per chat and global), with filters such as "larger than 5 MB" and "Clear chat, then Clear media files", which keeps
  the messages. Labels on iPhone differ by version ("Free up storage" is also reported).
  https://faq.whatsapp.com/5503646096388294 (SEEN via search summary; the fetch of the same page returned only navigation),
  https://9to5mac.com/2020/11/03/iphone-low-on-storage-its-now-easier-to-delete-whatsapp-media/ (SEEN),
  https://www.macrumors.com/how-to/review-delete-whatsapp-media/ (SEEN),
  https://which.co.uk/news/article/how-to-free-up-storage-on-whatsapp-aHyAV6x0n76r (SEEN). Exact iPhone menu labels: ESTIMATED.
- F-D9 CONFIRMED (the official page says it, 2 third party agree). Deleting media in the app may leave a copy in the phone's
  photo library, which must be removed separately.
  https://faq.whatsapp.com/5503646096388294 (SEEN), https://gulfnews.com/lifestyle/whatsapp-storage-still-full-after-deleting-photos-how-to-free-up-space-without-losing-chats-1.500685950 (SEEN),
  https://drfone.wondershare.com/whatsapp/whatsapp-storage-full-iphone.html (SEEN). A tool cannot know which Photos copies belong to which chat.
- F-D10 UNKNOWN. Whether a deleted media item can be recovered on the phone (Recently Deleted, a cloud backup, the app's own
  restore). No official text found. A cloud backup made before the delete may bring the media back on a restore, which is
  ESTIMATED from how backups work, not from a source.
- F-D11 UNKNOWN. What the chat shows for media whose file was removed outside the app (route C). Only a test on a test phone
  with an invented chat answers it.

### 2.1 Route E in detail (edit a backup and restore it): described, not to be built

What it would take: decrypt the backup (or require a plain one), delete the media rows in `Manifest.db` and the files, fix the
chat database rows that point at them, re-encrypt, put it back where Finder expects it, then restore it to the phone, which
replaces the phone's contents.

Dangers, with sources:
- The restore overwrites the phone with the backup's state. Everything made after the backup (new messages, photos, other
  apps' data) is lost unless a fresh backup was made first. Apple's restore pages: https://support.apple.com/en-us/HT211229 (SEEN, related page),
  and the vendor guide below. ESTIMATED as a whole, from how restore works.
- A wrong edit can make the backup unrestorable. iMazing, a leading paid tool, warns that some changes "might corrupt your backup,
  and prevent you from restoring it", and its repair tool lists missing files, hash mismatches and missing keys as breaking conditions:
  https://imazing.com/guides/how-to-edit-iphone-ipad-backup (SEEN), https://imazing.com/guides/repair-ios-backups-with-imazing (SEEN),
  https://www.github.com/mvt-project/mvt/discussions/316 (SEEN, size field in the index sometimes differs from the file).
- Encrypted backups: the index is itself encrypted and tied to a key set; editing needs the password and correct key handling
  (https://github.com/jsharkey13/iphone_backup_decrypt , https://www.elcomsoft.com/help/en/emfb/about_iphone_backup_security.html , SEEN).
- It needs to write into the backup folder, which breaks the tool's promise "only reads the backup" (`CLAUDE.md`) and
  needs an owner decision. Mature paid tools exist; a free, unsigned shell script is the wrong tool for this (D8).
- Conclusion (neutral): the damage if it goes wrong is the person's whole phone or chat history. Nothing here recommends building it.

## 3. What "verified copy" must mean before anything is removed

Proposed definition. Every step must pass, and a failed step stops the process with no delete offered.

1. Count: the number of media files the reader lists from the backup equals the number of files on the computer, per chat and in total.
   Files the backup lists but cannot be read are listed by name class and count, and block the delete step for that chat.
2. Size: each saved file's byte size equals the size of the source file.
3. Hash: SHA-256 of each saved file is computed from the computer's copy (re-read from disk, not from memory) and compared with
   the SHA-256 of the source bytes. The tool writes a list of file name and SHA-256 per run into the output folder.
4. Completeness: the report says, in plain words, what a backup cannot hold (deleted or never-downloaded media, view-once media)
   so "all media" is never claimed. Media on the phone that is newer than the backup is listed as "not yet in the copy": the
   person must make a new backup and run again first.
5. A second look by the person: the tool shows totals per chat and a few thumbnails, and the person opens the folder and confirms.
6. Typed yes for that exact action (as `B9` in `docs/PLAN.md` already requires), shown after the person has also made a second
   copy elsewhere (external disk or cloud of their choice) if they wish.
7. Time: the check is valid only for the run it was made in. Any later change to the folder or a new backup resets it.

Support for this structure: sizes and hashes are how the project already compares helper and web output (see `docs/HANDOFF.md`,
"same SHA-256 list"); Apple and Android sources above show why a count alone is not enough (F-D5 one report of a short copy).
Whether three independent sources exist for "hash plus count plus person's look" as best practice: UNKNOWN, this is a design
rule for the owner to accept, not a sourced fact.

## 4. Legal items, the owner decides. Not reviewed by a lawyer.

Neutral list. No advice, no conclusion. Counsel is Omer Hanegbi or Omri Siri. A short question for them is in the owner desk file.

1. The chat app's Terms of Service, "Acceptable Use Of Our Services": use only for legal, authorized and acceptable purposes; list items
   on "Harm To WhatsApp Or Our Users" including (a) reverse engineering or extracting code, (c) unauthorized access to the Services or
   systems, (f) collecting user information in an unauthorized manner, and on the global and UK versions (f) of "Legal And Acceptable Use":
   non-personal use. The UK version adds, to item (a), the words "unless an exception or limitation applies under applicable law".
   READ 2026-12-08: https://www.whatsapp.com/legal/terms-of-service (effective 2021-01-04),
   https://www.whatsapp.com/legal/terms-of-service-eea (effective 2026-08-17), https://www.whatsapp.com/legal/terms-of-service-uk (effective 2026-08-17).
   Whether reading a person's own local phone backup, or deleting their own media, is within or outside these terms is not stated in them.
2. The Terms, section "Licenses", "Your Rights": the user must have the necessary rights to the information. The saved media include what
   other people sent (decision D13 already has a plain note). Same URLs as item 1.
3. The Terms say the trademarks and logos may be used only with permission and in line with the Brand Guidelines. The brand page
   https://www.whatsapp.com/brand returned 404 on 2026-12-08; the Terms link to
   https://about.meta.com/brand/resources/whatsapp/whatsapp-brand (not read). Decision D19 and `docs/naming.md` already cover the names.
4. The privacy policy: messages are stored on the device and other users keep their own copies; deleting media on one phone does not
   delete other people's copies. READ 2026-12-08: https://www.whatsapp.com/legal/privacy-policy (effective 2021-01-04).
5. Anti-circumvention rules for reading an encrypted backup with the person's own password (the tool already does this for decryption):
   17 U.S.C. 1201, text READ 2026-12-08: https://www.law.cornell.edu/uscode/text/17/1201 (see (a)(1)(A), (a)(2), (c)(1), (f) interoperability,
   (i) personal data protection). EU side not read (eur-lex returned an empty page): Directive 2001/29/EC Article 6 and Directive 2009/24/EC
   Article 6, https://eur-lex.europa.eu/legal-content/EN/TXT/?uri=CELEX:32001L0029 , https://eur-lex.europa.eu/legal-content/EN/TXT/?uri=CELEX:32009L0024 (NOT READ).
6. Unauthorized-access law, if the tool is ever used on a phone or backup the user does not own: 18 U.S.C. 1030(a)(2) and (e)(6),
   READ 2026-12-08: https://www.law.cornell.edu/uscode/text/18/1030 . Relevant because the tool is for the person's own device (D9, by invite).
7. Personal-data law when the saved folder holds other people's photos and voice notes: GDPR Article 2(2)(c) household exemption and the
   case law on its limits (Rynes C-212/13, Lindqvist C-101/01). Text NOT READ at the official site (eur-lex empty). Secondary sources seen:
   https://www.legislation.gov.uk/eur/2016/679/article/2 , https://dataprotection.ie/en/faqs/general/what-household-exemption , https://gdpr-text.com/en/read/article-2/ .
   Israeli privacy and computer law: NOT FOUND in an English primary text; for counsel.
8. A delete feature adds the question of liability for lost data if a delete goes wrong or a copy turns out incomplete; and, for route E, damage to a
   phone or backup. Disclaimer wording is a question for counsel (as G1 in the plan).
9. Terms and rules of the phone makers (Apple, Google) about tools that change a phone's files are not read here. Not needed for routes A, B, F.

## 5. Summary for the owner (plain words)

1. The download half works for iPhone today, through a backup the person makes with Finder. Android is not built; a cable copy of one folder should work.
2. A program on the computer almost certainly cannot reach the chat app's files on an iPhone directly. That is a limit of the phone, not of our tool.
3. The safe way to remove media is the app's own storage screen, done by the person. Our tool can show the steps and the checks. It does not touch the phone.
4. Deleting by editing and restoring a backup could ruin a phone or a backup. I describe it, I do not build it.
5. Before any delete step, the tool must prove the copy: same count, same sizes, same fingerprints, and the person looks and types yes.
6. We do not know what the chat looks like after media are removed outside the app, or whether deleted media can come back. A test on a test phone with an invented chat answers it.
7. Legal points are listed in section 4 for the owner and counsel. Nothing is advised.
8. The "never touches your phone" promise stays true for every slice except the optional later steps, which need your decision.
9. Next step I propose: the verified-copy report (slice ZS-DEL1), which changes nothing on any phone.
10. Several WhatsApp help pages could not be read in full; those claims are marked SEEN and need a re-read before they appear on a screen.

## 6. Proposed slices (safest first; added to `docs/PLAN.md`)

| Slice | What | Touches the phone? | Needs |
|---|---|---|---|
| ZS-DEL1 | Verified-copy report: per file name, size and SHA-256 in the output folder, and a "verify" re-read that compares disk against the source, web and helper | No | Nothing |
| ZS-DEL2 | A plain "Free up the phone" page, shown only after ZS-DEL1 passes: the app's own storage steps for iPhone and Android, the Photos copies, and the plain list of what a delete cannot undo. The person does it | No (the person does it) | Owner OK on the texts; SEEN claims re-read at the official pages; counsel on wording |
| ZS-DEL3 | Android guide and cable-copy check (B3): folder path, MTP mode, count check | No (reads a cable folder the person copies) | A test phone, invented chat |
| ZS-DEL4 | Measure on a test phone with an invented chat: what the chat shows after Clear media; what happens to a Photos copy; whether a delete is recoverable | Yes, a test phone only | Owner yes and a test phone |
| ZS-DEL5 | Android delete by cable (route C) | Yes | Only after ZS-DEL4 and an owner decision; not planned |
| ZS-DEL6 | Backup edit and restore (route E) | Yes | Parked. Not recommended. Needs owner decision, counsel, and changes the "only reads" promise |
