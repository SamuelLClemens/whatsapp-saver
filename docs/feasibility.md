# Feasibility: measured values for U1 to U8

Slice S2. Counts and sizes only; nothing from a real backup is recorded here.
Measured 2026-12-04 on macOS 13.7.8 from a Claude Code session (not from the owner's Terminal).

| No. | Unknown | Measured value |
|---|---|---|
| U1 | Is the owner's backup encrypted? | Waits for the owner (probe prints `IsEncrypted`) |
| U2 | File count, `Manifest.db` and `ChatStorage.sqlite` sizes | Waits for the owner |
| U3 | Can Safari or Chrome read the real folder with `input webkitdirectory`? | Waits for the owner (pick-test page) |
| U4 | Does a Finder copy read without Full Disk Access, in a browser and in Terminal? | Waits for the owner |
| U5 | Shape of `ZMEDIALOCALPATH`; is there a `-wal` file? | Waits for the owner (probe prints shapes and `-wal` flag) |
| U6 | Browser time to list the folder | Waits for the owner (pick-test page) |
| U7 | Does `/usr/bin/sqlite3` read `Manifest.db`? | Yes. `/usr/bin/sqlite3` exists, version 3.39.5 (2022-10-14). With `-readonly` it counted 5 rows in the WhatsApp domain of the self-test `Manifest.db` (synthetic data, exit code 0). Not yet tried on a real backup. |
| U8 | Does WhatsApp's end-to-end encrypted backup setting change what a Finder backup holds? | Waits for the owner |

Extra measurement: can this session read the MobileSync folder? **Blocked.** Listing
`~/Library/Application Support/MobileSync/Backup` raises `PermissionError` (errno 1,
operation not permitted): the app running this session has no Full Disk Access. The probe
prints one sentence saying so and exits with code 2. No access was granted or worked around.

## Owner walkthrough (later, one tiny step per line)

### A. Make an unencrypted Finder backup
1. Connect the iPhone to the Mac with its cable. Unlock the phone and tap "Trust".
2. Open Finder. In the left sidebar, click the iPhone under "Locations".
3. On the "General" tab, under "Backups", choose "Back up all of the data on your iPhone to this Mac".
4. Make sure "Encrypt local backup" is NOT ticked.
5. Click "Back Up Now" and wait until it finishes.

### B. Run the probe
1. Open System Settings, then Privacy and Security, then Full Disk Access.
2. Switch on Terminal (add it with the plus button if it is not listed). Quit and reopen Terminal.
3. In Terminal, run this from the project folder:

```bash
python3 -I scripts/probe_backup.py
```

4. Copy the whole output (counts only, no names) and send it to Claude.

### C. Make a Finder copy (for the U4 test)
1. In Finder, press Shift+Command+G and paste the path in the table below.
2. Drag the newest folder (long name of letters and digits) onto the Desktop while holding Option, so it is copied.

| Field | Value |
|---|---|
| Go to folder | `~/Library/Application Support/MobileSync/Backup` |

3. Run the probe on the copy (replace the path with the copy's path):

```bash
python3 -I scripts/probe_backup.py ~/Desktop/COPY_FOLDER_NAME
```

### D. Pick-test page
1. In Terminal, start a local page server (leave it running):

```bash
cd tools/pick-test && python3 -m http.server 8767 --bind 127.0.0.1
```

2. Open `http://127.0.0.1:8767/` in Safari. Use "Choose with a file input" and pick the Finder copy. Write down what the page shows.
3. Repeat in Safari with the real folder under `~/Library` (expect it to be blocked or empty).
4. Open the same address in Chrome. Use "Choose with showDirectoryPicker" on the Finder copy, then on the real folder (Chrome is expected to refuse it). Also try "Choose with a file input" in Chrome on both.
5. Send the five lines the page shows for each try (they hold counts and times only).
