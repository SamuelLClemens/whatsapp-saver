#!/usr/bin/env python3
"""Read-only probe of an iPhone Finder backup. Prints counts and sizes only.

Usage:
  python3 -I scripts/probe_backup.py            # looks in the MobileSync backup folder
  python3 -I scripts/probe_backup.py PATH       # probes one backup folder (for example a Finder copy)
  python3 -I scripts/probe_backup.py --self-test

Privacy rules (the product): nothing is written, nothing is sent anywhere, and no name, number,
chat title, file name or path component from a backup is ever printed. Folder and extension
names are printed only when they appear on a fixed allow-list of generic names; everything
else is counted as "other". Values of ZMEDIALOCALPATH are shown only as a shape (letters
become a, digits become 9).
"""
import collections, errno, os, plistlib, re, sqlite3, sys, tempfile, time
from pathlib import Path
from urllib.parse import quote

DEFAULT_ROOT = Path.home() / "Library/Application Support/MobileSync/Backup"
DOMAIN = "AppDomainGroup-group.net.whatsapp.WhatsApp.shared"
KNOWN_FOLDERS = {"Message", "Media", "Library", "Documents", "Profile", "Backup", "Contacts",
                 "Stickers", "Avatar", "Logs", "Caches", "Sessions", "Cache"}
KNOWN_EXT = {"jpg", "jpeg", "png", "gif", "webp", "heic", "mp4", "mov", "m4a", "opus", "aac",
             "mp3", "caf", "pdf", "doc", "docx", "xls", "xlsx", "ppt", "pptx", "txt", "zip",
             "vcf", "sqlite", "db", "plist", "json", "thumb", "bin"}
FDA_MESSAGE = ("This app is not allowed to read the backup folder. Give the app that runs this "
               "script Full Disk Access in System Settings, Privacy and Security, then run it again.")


class NeedsAccess(Exception):
    pass


class Encrypted(Exception):
    pass


def ro_connect(path):
    """Read-only, immutable: never creates -wal or -shm files and never writes."""
    uri = "file:" + quote(str(path)) + "?mode=ro&immutable=1"
    return sqlite3.connect(uri, uri=True)


def is_perm(e):
    return isinstance(e, PermissionError) or getattr(e, "errno", None) in (errno.EPERM, errno.EACCES)


def find_backups(root):
    try:
        subs = sorted(p for p in root.iterdir() if p.is_dir())
    except OSError as e:
        if is_perm(e):
            raise NeedsAccess()
        raise
    return [p for p in subs if (p / "Manifest.db").exists() or (p / "Manifest.plist").exists()]


def shape(value):
    return re.sub(r"[0-9]", "9", re.sub(r"[A-Za-z]", "a", value))


def probe(bk):
    """Return a dict of counts and sizes for one backup folder."""
    r = {}
    try:
        with open(bk / "Manifest.plist", "rb") as f:
            plist = plistlib.load(f)
    except OSError as e:
        if is_perm(e):
            raise NeedsAccess()
        plist = {}
    r["is_encrypted"] = plist.get("IsEncrypted")
    if r["is_encrypted"]:
        raise Encrypted()
    mdb = bk / "Manifest.db"
    try:
        r["manifest_db_bytes"] = mdb.stat().st_size
        t0 = time.perf_counter()
        con = ro_connect(mdb)
        cur = con.cursor()
        r["total_files"] = cur.execute("SELECT COUNT(*) FROM Files").fetchone()[0]
        rows = cur.execute("SELECT fileID, relativePath FROM Files WHERE domain=?", (DOMAIN,)).fetchall()
    except OSError as e:
        if is_perm(e):
            raise NeedsAccess()
        raise
    except sqlite3.OperationalError as e:
        if "unable to open" in str(e) or "not authorized" in str(e):
            raise NeedsAccess()
        raise
    folders, exts = collections.Counter(), collections.Counter()
    chat_id, wal, shm = None, False, False
    for fid, rp in rows:
        rp = rp or ""
        if rp == "ChatStorage.sqlite":
            chat_id = fid
        elif rp == "ChatStorage.sqlite-wal":
            wal = True
        elif rp == "ChatStorage.sqlite-shm":
            shm = True
        top = rp.split("/", 1)[0] if "/" in rp else "(root)"
        folders[top if top in KNOWN_FOLDERS or top == "(root)" else "other"] += 1
        ext = rp.rsplit(".", 1)[1].lower() if "." in rp.rsplit("/", 1)[-1] else "(none)"
        exts[ext if ext in KNOWN_EXT or ext == "(none)" else "other"] += 1
    r["listing_seconds"] = time.perf_counter() - t0
    con.close()
    r["wa_rows"] = len(rows)
    r["wa_folders"] = dict(folders.most_common())
    r["wa_exts"] = dict(exts.most_common())
    r["chat_wal"], r["chat_shm"] = wal, shm
    r["chat_bytes"] = None
    if chat_id:
        cf = bk / chat_id[:2] / chat_id
        if cf.exists():
            r["chat_bytes"] = cf.stat().st_size
            c2 = ro_connect(cf)
            for key, tbl in (("sessions", "ZWACHATSESSION"), ("messages", "ZWAMESSAGE"),
                             ("media_items", "ZWAMEDIAITEM")):
                try:
                    r[key] = c2.execute(f"SELECT COUNT(*) FROM {tbl}").fetchone()[0]
                except sqlite3.OperationalError:
                    r[key] = None
            try:
                shapes = collections.Counter(
                    shape(v) for (v,) in c2.execute(
                        "SELECT ZMEDIALOCALPATH FROM ZWAMEDIAITEM WHERE ZMEDIALOCALPATH IS NOT NULL"))
                r["path_shapes"] = shapes.most_common(5)
                r["path_shape_kinds"] = len(shapes)
            except sqlite3.OperationalError:
                r["path_shapes"], r["path_shape_kinds"] = None, None
            c2.close()
    return r


def report(r):
    p = print
    p(f"  IsEncrypted: {r['is_encrypted']}")
    p(f"  Total files in Manifest.db: {r['total_files']}")
    p(f"  Manifest.db size: {r['manifest_db_bytes']} bytes")
    p(f"  Rows in the WhatsApp shared domain: {r['wa_rows']}")
    p(f"  By top folder: {r['wa_folders']}")
    p(f"  By extension: {r['wa_exts']}")
    p(f"  ChatStorage.sqlite size: {r['chat_bytes']} bytes; -wal present: {r['chat_wal']}; -shm present: {r['chat_shm']}")
    for k in ("sessions", "messages", "media_items"):
        p(f"  Rows, {k}: {r.get(k)}")
    p(f"  ZMEDIALOCALPATH shapes (a=letter, 9=digit), distinct: {r.get('path_shape_kinds')}")
    for s, n in (r.get("path_shapes") or []):
        p(f"    {n} x {s}")
    p(f"  Listing took: {r['listing_seconds']:.3f} s")


def run(args):
    if args:
        targets = [Path(args[0]).expanduser()]
        print(f"Probing one folder given on the command line.")
    else:
        try:
            targets = find_backups(DEFAULT_ROOT)
        except NeedsAccess:
            print(FDA_MESSAGE)
            return 2
        except FileNotFoundError:
            print("Backups found: 0 (the backup folder does not exist).")
            return 0
        print(f"Backups found: {len(targets)}")
    for i, bk in enumerate(targets, 1):
        print(f"Backup {i}:")
        try:
            report(probe(bk))
        except NeedsAccess:
            print(FDA_MESSAGE)
            return 2
        except Encrypted:
            print("  IsEncrypted: True. This backup is encrypted. Stopping (S6 handles encrypted backups).")
        except (OSError, sqlite3.Error) as e:
            print(f"  Could not read this folder: {type(e).__name__}")
    return 0


# ---- self-test: invented data only ----
def build_synthetic(root):
    import hashlib
    bk = root / "synthetic-device"
    bk.mkdir()
    with open(bk / "Manifest.plist", "wb") as f:
        plistlib.dump({"IsEncrypted": False}, f)
    entries = []  # (domain, relpath, content)
    chat = bk / "_chat.sqlite"
    c = sqlite3.connect(chat)
    c.execute("CREATE TABLE ZWACHATSESSION (Z_PK INTEGER PRIMARY KEY, ZPARTNERNAME TEXT)")
    c.execute("CREATE TABLE ZWAMESSAGE (Z_PK INTEGER PRIMARY KEY, ZMESSAGEDATE REAL)")
    c.execute("CREATE TABLE ZWAMEDIAITEM (Z_PK INTEGER PRIMARY KEY, ZMEDIALOCALPATH TEXT)")
    c.executemany("INSERT INTO ZWACHATSESSION (ZPARTNERNAME) VALUES (?)", [("Invented A",), ("Invented B",)])
    c.executemany("INSERT INTO ZWAMESSAGE (ZMESSAGEDATE) VALUES (?)", [(1.0,)] * 5)
    media = ["Message/Media/ab12@s.whatsapp.net/1/2/X1.jpg", "Message/Media/ab12@s.whatsapp.net/1/2/X2.jpg",
             "Message/Media/cd34@s.whatsapp.net/3/4/X3.mp4"]
    c.executemany("INSERT INTO ZWAMEDIAITEM (ZMEDIALOCALPATH) VALUES (?)", [(m,) for m in media])
    c.commit(); c.close()
    data = chat.read_bytes(); chat.unlink()
    entries += [(DOMAIN, "ChatStorage.sqlite", data), (DOMAIN, "ChatStorage.sqlite-wal", b"w" * 10)]
    entries += [(DOMAIN, m, b"x" * (10 + i)) for i, m in enumerate(media)]
    entries += [("CameraRollDomain", "Media/DCIM/100APPLE/IMG_0001.JPG", b"y"), ("HomeDomain", "Library/a.plist", b"z")]
    m = sqlite3.connect(bk / "Manifest.db")
    m.execute("CREATE TABLE Files (fileID TEXT PRIMARY KEY, domain TEXT, relativePath TEXT, flags INTEGER, file BLOB)")
    for dom, rp, content in entries:
        fid = hashlib.sha1(f"{dom}-{rp}".encode()).hexdigest()
        (bk / fid[:2]).mkdir(exist_ok=True)
        (bk / fid[:2] / fid).write_bytes(content)
        m.execute("INSERT INTO Files VALUES (?,?,?,1,NULL)", (fid, dom, rp))
    m.commit(); m.close()
    return bk


def self_test():
    with tempfile.TemporaryDirectory(prefix="wa-probe-selftest-") as t:
        root = Path(t)
        bk = build_synthetic(root)
        before = sorted(p.name for p in bk.rglob("*"))
        found = find_backups(root)
        r = probe(bk)
        after = sorted(p.name for p in bk.rglob("*"))
        checks = {
            "one backup found": len(found) == 1,
            "not encrypted": r["is_encrypted"] is False,
            "total files 7": r["total_files"] == 7,
            "wa rows 5": r["wa_rows"] == 5,
            "folders": r["wa_folders"] == {"Message": 3, "(root)": 2},
            "extensions": r["wa_exts"] == {"jpg": 2, "mp4": 1, "sqlite": 1, "other": 1},
            "wal seen, shm not": r["chat_wal"] and not r["chat_shm"],
            "sessions 2": r["sessions"] == 2,
            "messages 5": r["messages"] == 5,
            "media items 3": r["media_items"] == 3,
            "top shape": r["path_shapes"][0][1] == 2 and r["path_shapes"][0][0].startswith("aaaaaaa/aaaaa/"),
            "no file written": before == after,
        }
        out = []
        for k, v in checks.items():
            out.append(f"{'ok  ' if v else 'FAIL'} {k}")
        print("\n".join(out))
        print("Probe output on the synthetic backup:")
        report(r)
        enc = root / "enc"; enc.mkdir()
        with open(enc / "Manifest.plist", "wb") as f:
            plistlib.dump({"IsEncrypted": True}, f)
        try:
            probe(enc); checks["encrypted stops"] = False
        except Encrypted:
            checks["encrypted stops"] = True
        print(f"{'ok  ' if checks['encrypted stops'] else 'FAIL'} encrypted stops")
        ok = all(checks.values())
    print("SELF-TEST " + ("PASSED" if ok else "FAILED"))
    return 0 if ok else 1


if __name__ == "__main__":
    a = sys.argv[1:]
    sys.exit(self_test() if a == ["--self-test"] else run(a))
