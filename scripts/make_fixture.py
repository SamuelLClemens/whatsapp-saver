#!/usr/bin/env python3
"""Build a fake iPhone backup from invented chats into fixture-out/ (gitignored).

Deterministic: running it twice gives identical bytes. Uses only the standard library.
No real name, number, chat or media appears here: every chat, jid and file is invented.

Output (all inside fixture-out/):
  backup/Manifest.db            index, table Files(fileID, domain, relativePath, flags, file)
  backup/<xx>/<fileID>          every file, fileID = SHA-1 of "domain-relativePath"
  wal-flag.sqlite               a tiny database whose header says WAL mode (flag test only)
  expected.json                 the correct answer the reader must reproduce

Format assumptions (from docs/PLAN.md facts F1 and F2, not yet measured on a real backup) are
listed in docs/slices/S3.md. Slice S2 corrects them.
"""
import calendar
import hashlib
import json
import shutil
import sqlite3
import sys
import time
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
OUT = ROOT / "fixture-out"
WA = "AppDomainGroup-group.net.whatsapp.WhatsApp.shared"
EPOCH = 978307200  # seconds from 1970-01-01 to 2001-01-01
SCHEMA_PAGE = 512

# kind is declared by hand here, so the test does not just repeat the reader's own table.
KINDS = {
    "jpg": "photo", "png": "photo", "mp4": "video", "opus": "audio", "pdf": "document",
    "docx": "document", "bin": "other",
}
CYCLE = ["jpg", "mp4", "opus", "pdf", "jpg", "png", "jpg", "docx"]

# (name, jid, number of media, start time as (Y, M, D, h, m, s), name stored in the database)
CHATS = [
    ("Alice Example", "15550100001@s.whatsapp.net", 110, (2026, 1, 3, 8, 15, 0)),
    ("Weekend Hikers", "15550100002-1700000000@g.us", 60, (2025, 11, 28, 17, 40, 5)),
    ("Zoë Ñandú 北京", "15550100003@s.whatsapp.net", 40, (2026, 2, 14, 23, 59, 30)),
    ('Fish/Chips: 50%? "best"', "15550100004@s.whatsapp.net", 12, (2026, 3, 1, 0, 0, 0)),
    (None, "15550100005@s.whatsapp.net", 5, (2024, 12, 31, 23, 59, 58)),  # no name: jid is used
]


def sha1(s):
    return hashlib.sha1(s.encode("utf-8")).hexdigest()


def backup_path(file_id):
    return file_id[:2] + "/" + file_id


def secs_since_2001(y, mo, d, h, mi, s):
    return calendar.timegm((y, mo, d, h, mi, s, 0, 0, 0)) - EPOCH


def file_bytes(tag, n):
    head = ("FIXTURE-MEDIA " + tag + " ").encode("ascii")
    return head + bytes((i * 31 + n) % 251 for i in range(20 + (n * 7) % 300))


def safe_part(s, limit=None):
    out = "".join("_" if (c in '\\/:*?"<>|' or ord(c) < 32) else c for c in s)
    if limit:
        out = out[:limit]
    out = out.strip(" ").rstrip(". ").strip(" ")
    return out if out not in ("", ".", "..") else "_"


def stamp_name(chat, ts, ext):
    g = time.gmtime(int(ts // 1))
    folder = "%04d-%02d" % (g.tm_year, g.tm_mon)
    base = "%04d-%02d-%02d %02d.%02d.%02d" % (g.tm_year, g.tm_mon, g.tm_mday, g.tm_hour, g.tm_min, g.tm_sec)
    return safe_part(chat, 100) + "/" + folder + "/" + base, ("." + ext) if ext else ""


def main():
    if OUT.name != "fixture-out" or OUT.parent != ROOT:
        sys.exit("refusing to clean an unexpected folder")
    if OUT.exists():
        shutil.rmtree(OUT)
    (OUT / "backup").mkdir(parents=True)

    files = []        # (domain, relativePath, flags, bytes or None); None = row only, no file on disk
    items = []        # expected media items
    missing = []
    chat_rows = []    # (pk, jid, name)
    msg_rows = []     # (pk, session, date, text, from_me)
    media_rows = []   # (pk, message, local path, title, size)
    msg_pk = 0
    media_pk = 0
    counter = 0
    sizes = [100, 300, 70000, 5000000000, -300, 0, 1]

    for ci, (name, jid, n, start) in enumerate(CHATS, start=1):
        chat_rows.append((ci, jid, name))
        t0 = secs_since_2001(*start)
        chat_name = name if name else jid
        for k in range(n):
            counter += 1
            ext = CYCLE[(k + ci) % len(CYCLE)]
            # a text message first, then the media message, every few minutes
            msg_pk += 1
            tt = t0 + k * 421 + (0.5 if k % 9 == 0 and k else 0)
            msg_rows.append((msg_pk, ci, tt - 60, "invented text %d in chat %d, padded so that few rows fit on one small page %s" % (k, ci, "x" * 40), k % 2))
            msg_pk += 1
            if ci == 1 and k in (11, 13):
                tt = t0 + 11 * 421  # same second and same extension: tests duplicate numbering
            msg_rows.append((msg_pk, ci, tt, "photo" if k % 2 else None, (k + 1) % 2))
            tag = "%d-%d" % (ci, k)
            uid = sha1("uuid-" + tag)[:32].upper()
            uid = "%s-%s-%s-%s-%s" % (uid[:8], uid[8:12], uid[12:16], uid[16:20], uid[20:])
            local = "Media/%s/%s/%s/%s.%s" % (jid, uid[0].lower(), uid[1].lower(), uid, ext)
            rel = "Message/" + local
            data = file_bytes(tag, counter)
            media_pk += 1
            title = None
            if ci == 1 and k == 3:
                title = "Café " * 600  # 3000 characters: needs overflow pages
            size_col = sizes[counter % len(sizes)]
            row_kind = "present"
            if ci == 2 and k == 7:
                row_kind = "not-in-manifest"
            elif ci == 1 and k == 20:
                row_kind = "file-absent"
            elif ci == 3 and k == 5:
                row_kind = "no-path"
            media_rows.append((media_pk, msg_pk, None if row_kind == "no-path" else local, title, size_col))
            entry = {
                "relativePath": rel, "chatName": chat_name, "chatId": jid,
                "date": int(round((tt + EPOCH) * 1000)), "kind": KINDS[ext],
            }
            if row_kind == "present":
                files.append((WA, rel, 1, data))
                entry.update(backupPath=backup_path(sha1(WA + "-" + rel)), size=len(data))
                items.append(entry)
            elif row_kind == "file-absent":
                files.append((WA, rel, 1, None))
                entry["reason"] = "file-absent"
                missing.append(entry)
            elif row_kind == "not-in-manifest":
                entry["reason"] = "not-in-manifest"
                missing.append(entry)

    # Files on disk that no message references: they go to the chat "Unsorted".
    orphans = [
        ("Message/Media/15550100001@s.whatsapp.net/0/a/orphan-one.jpg", "photo"),
        ("Message/Media/15550100002-1700000000@g.us/b/c/orphan-two.mp4", "video"),
        ("Message/Media/15550100001@s.whatsapp.net/0/a/orphan-three", "other"),
        ("Message/Media/15550100001@s.whatsapp.net/1/2/orphan-one.jpg", "photo"),  # same base name
    ]
    for i, (rel, kind) in enumerate(orphans):
        data = file_bytes("orphan", 900 + i)
        files.append((WA, rel, 1, data))
        items.append({
            "relativePath": rel, "chatName": "Unsorted", "chatId": None, "date": None,
            "kind": kind, "backupPath": backup_path(sha1(WA + "-" + rel)), "size": len(data),
        })

    # Other WhatsApp files that are not media, and decoys in other domains.
    files.append((WA, "Message", 2, None))
    files.append((WA, "Message/Media", 2, None))
    files.append((WA, "Message/Profile/Photos/profile.jpg", 1, file_bytes("profile", 1)))
    files.append((WA, "Library/Preferences/net.whatsapp.WhatsApp.plist", 1, file_bytes("plist", 2)))
    files.append(("AppDomainGroup-group.net.whatsapp.WhatsAppSMB.shared", "ChatStorage.sqlite", 1,
                  b"DECOY: this is not a database"))
    files.append(("AppDomain-com.example.decoy", "Message/Media/decoy.jpg", 1, file_bytes("decoy", 3)))
    files.append(("AppDomain-com.example.decoy", "Documents/ChatStorage.sqlite", 1, b"DECOY"))
    for i in range(150):
        files.append(("CameraRollDomain", "Media/DCIM/100APPLE/IMG_%04d.JPG" % i, 1, None))

    # ChatStorage.sqlite
    cs = OUT / "ChatStorage.sqlite"
    db = sqlite3.connect(str(cs))
    db.execute("PRAGMA page_size=%d" % SCHEMA_PAGE)
    db.execute("PRAGMA journal_mode=DELETE")
    db.executescript("""
CREATE TABLE ZWACHATSESSION ( Z_PK INTEGER PRIMARY KEY, Z_ENT INTEGER, ZCONTACTJID VARCHAR, ZPARTNERNAME VARCHAR );
CREATE TABLE ZWAMESSAGE ( Z_PK INTEGER PRIMARY KEY, Z_ENT INTEGER, ZCHATSESSION INTEGER, ZISFROMME INTEGER, ZMESSAGEDATE TIMESTAMP, ZTEXT VARCHAR );
CREATE TABLE ZWAMEDIAITEM ( Z_PK INTEGER PRIMARY KEY, Z_ENT INTEGER, ZMESSAGE INTEGER, ZFILESIZE INTEGER, ZMEDIALOCALPATH VARCHAR, ZTITLE VARCHAR );
""")
    db.executemany("INSERT INTO ZWACHATSESSION VALUES (?,?,?,?)", [(p, 22, j, nm) for p, j, nm in chat_rows])
    db.executemany("INSERT INTO ZWAMESSAGE VALUES (?,?,?,?,?,?)", [(p, 9, s, fm, d, tx) for p, s, d, tx, fm in msg_rows])
    db.executemany("INSERT INTO ZWAMEDIAITEM VALUES (?,?,?,?,?,?)",
                   [(p, 8, m, sz, lp, ti) for p, m, lp, ti, sz in media_rows])
    db.commit()
    db.close()
    files.append((WA, "ChatStorage.sqlite", 1, cs.read_bytes()))
    cs.unlink()

    # Manifest.db
    mf = OUT / "Manifest.db"
    db = sqlite3.connect(str(mf))
    db.execute("PRAGMA page_size=1024")
    db.execute("PRAGMA journal_mode=DELETE")
    db.execute("CREATE TABLE Files (fileID TEXT PRIMARY KEY, domain TEXT, relativePath TEXT, flags INTEGER, file BLOB)")
    rows = []
    for domain, rel, flags, data in files:
        rows.append((sha1(domain + "-" + rel), domain, rel, flags, b"bplist00-fixture"))
    db.executemany("INSERT INTO Files VALUES (?,?,?,?,?)", rows)
    db.commit()
    db.close()

    written = []
    for domain, rel, flags, data in files:
        if data is None:
            continue
        p = backup_path(sha1(domain + "-" + rel))
        (OUT / "backup" / p).parent.mkdir(parents=True, exist_ok=True)
        (OUT / "backup" / p).write_bytes(data)
        written.append(p)
    shutil.move(str(mf), str(OUT / "backup" / "Manifest.db"))
    written.append("Manifest.db")

    # WAL flag database
    wal = OUT / "wal-flag.sqlite"
    db = sqlite3.connect(str(wal))
    db.execute("PRAGMA journal_mode=WAL")
    db.execute("CREATE TABLE T (a INTEGER)")
    db.execute("INSERT INTO T VALUES (1)")
    db.commit()
    db.close()
    for extra in ("-wal", "-shm"):
        p = Path(str(wal) + extra)
        if p.exists():
            p.unlink()

    # Expected answer
    def sort_key(e):
        return (e["chatName"], e["date"] if e["date"] is not None else 0, e["relativePath"])

    items.sort(key=sort_key)
    missing.sort(key=sort_key)
    names = []
    taken = set()
    for e in items:
        rel = e["relativePath"]
        base_name = rel.rsplit("/", 1)[-1]
        ext = base_name.rsplit(".", 1)[-1].lower() if "." in base_name else ""
        if e["date"] is None:
            stem = safe_part(base_name.rsplit(".", 1)[0] if "." in base_name else base_name)
            full, dot = "Unsorted/" + stem, ("." + ext) if ext else ""
        else:
            full, dot = stamp_name(e["chatName"], e["date"] / 1000.0, ext)
        cand, n = full + dot, 1
        while cand.lower() in taken:
            n += 1
            cand = "%s (%d)%s" % (full, n, dot)
        taken.add(cand.lower())
        names.append({"backupPath": e["backupPath"], "name": cand})

    titles = [t for _, _, _, t, _ in media_rows if t]
    expected = {
        "backupFiles": sorted(written),
        "manifestRows": len(rows),
        "manifestPageSize": 1024,
        "chatStoragePageSize": SCHEMA_PAGE,
        "tables": {
            "ZWACHATSESSION": len(chat_rows),
            "ZWAMESSAGE": len(msg_rows),
            "ZWAMEDIAITEM": len(media_rows),
        },
        "fileSizeSum": sum(r[4] for r in media_rows),
        "maxTitleLength": max(len(t) for t in titles),
        "noLocalPath": sum(1 for r in media_rows if r[2] is None),
        "items": items,
        "missing": missing,
        "names": names,
    }
    (OUT / "expected.json").write_text(json.dumps(expected, indent=1, ensure_ascii=True, sort_keys=True) + "\n")
    print("fixture ok: %d files on disk, %d items, %d missing, %d manifest rows"
          % (len(written), len(items), len(missing), len(rows)))


if __name__ == "__main__":
    main()
