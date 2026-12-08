#!/usr/bin/env python3
"""Build a fake iPhone backup from invented chats into fixture-out/ (gitignored).

Deterministic: running it twice gives identical bytes, with one exception: SQLite picks the salts of
a write-ahead log at random, so the -wal and -shm files (and the WAL cases) differ between runs while
every row read from them stays the same. Uses only the standard library.
No real name, number, chat or media appears here: every chat, jid and file is invented.

Output (all inside fixture-out/):
  backup/Manifest.db            index, table Files(fileID, domain, relativePath, flags, file)
  backup/<xx>/<fileID>          every file, fileID = SHA-1 of "domain-relativePath"
  wal-flag.sqlite               a tiny database whose header says WAL mode (flag test only)
  wal-cases/<case>.sqlite(-wal) small WAL databases (docs/wal.md); their answers come from sqlite3
  manifest-without-wal.db       Manifest.db without its ChatStorage.sqlite-wal row (a backup that left it out)
  expected.json                 the correct answer the reader must reproduce

ChatStorage.sqlite is in WAL mode, like the chat app's, and its newest part lives only in its -wal file
(slice ZS-P1, docs/wal.md): chat WAL_CHAT with its messages and media, and the name of chat RENAMED.
The -wal is written by SQLite itself (not by code here), so it is an independent check of the reader.

With --encrypted the same invented chats are written to fixture-out-enc/ as an ENCRYPTED backup
(slice S6): Manifest.plist with a key bag, an encrypted Manifest.db, every file encrypted under
its own key, plus a large file for random-access tests, an XML copy of Manifest.plist, and a
key bag at the real round counts. The password is an invented test value (TEST_PASSWORD below).
Needs the `openssl` command for AES-CBC (LibreSSL or OpenSSL); the AES block code used for key
wrapping is in this file and is checked against published test vectors on every run.

Format assumptions (from docs/PLAN.md facts F1 and F2, not yet measured on a real backup) are
listed in docs/slices/S3.md. Slice S2 corrects them.
"""
import calendar
import hashlib
import json
import plistlib
import shutil
import sqlite3
import struct
import subprocess
import sys
import time
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
OUT_PLAIN = ROOT / "fixture-out"
OUT_ENC = ROOT / "fixture-out-enc"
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


WAL_CHAT = 5   # this chat, its messages and its media rows exist only in the -wal file
RENAMED = 3    # this chat has an older name in the database file; the -wal holds the newest name
OLD_NAME = "Old name before an edit"


def open_wal_db(path, page_size):
    """A new database in WAL mode that never checkpoints by itself (so data stays in the -wal)."""
    db = sqlite3.connect(str(path))
    db.execute("PRAGMA page_size=%d" % page_size)
    if db.execute("PRAGMA journal_mode=WAL").fetchone()[0] != "wal":
        sys.exit("sqlite3 did not switch to WAL mode")
    db.execute("PRAGMA wal_autocheckpoint=0")
    return db


def snapshot(path):
    """The database, -wal and -shm bytes as they are now. Call it while the connection is still open:
    closing the last connection checkpoints the WAL into the file and deletes it."""
    return {x: (Path(str(path) + x).read_bytes() if Path(str(path) + x).exists() else b"") for x in ("", "-wal", "-shm")}


def oracle(files, query, wal=True):
    """Ask sqlite3 itself what a copy of the files holds (the database alone when wal is False).
    Runs on a throwaway copy, without the -shm, as a reader of a backup would see it."""
    import tempfile
    with tempfile.TemporaryDirectory() as d:
        p = Path(d) / "copy.sqlite"
        p.write_bytes(files[""])
        if wal and files["-wal"]:
            Path(str(p) + "-wal").write_bytes(files["-wal"])
        try:
            c = sqlite3.connect(str(p))
            try:
                return c.execute(query).fetchall()
            finally:
                c.close()
        except sqlite3.DatabaseError:
            return None


def remove_db(path):
    for x in ("", "-wal", "-shm", "-journal"):
        q = Path(str(path) + x)
        if q.exists():
            q.unlink()


def wal_cases(out):
    """Small databases for the reader's WAL edge cases. The answer for each is read by sqlite3."""
    d = out / "wal-cases"
    d.mkdir()
    cases = {}

    def keep(name, files, query):
        for x, b in files.items():
            if b or x == "":
                (d / (name + ".sqlite" + x)).write_bytes(b)
        rows = oracle(files, query)
        cases[name] = {"rows": rows, "aloneRows": oracle(files, query, wal=False),
                       "walBytes": len(files["-wal"]), "fileBytes": len(files[""]), "query": query}

    # 1. the table exists only in the WAL; the page size differs from ChatStorage's (1024, not 512)
    p = d / "work.sqlite"
    db = open_wal_db(p, 1024)
    db.execute("CREATE TABLE T (Z_PK INTEGER PRIMARY KEY, V TEXT)")
    db.executemany("INSERT INTO T VALUES (?,?)", [(i, "only in the WAL %d" % i) for i in range(1, 31)])
    db.commit()
    keep("only-wal", snapshot(p), "SELECT count(*), max(V) FROM T")
    db.close(); remove_db(p)

    # 2. a transaction that never committed: SQLite spills its pages into the WAL without a commit frame
    db = open_wal_db(p, 512)
    db.execute("CREATE TABLE T (Z_PK INTEGER PRIMARY KEY, V TEXT)")
    db.executemany("INSERT INTO T VALUES (?,?)", [(i, "checkpointed %d" % i) for i in range(1, 21)])
    db.commit()
    db.execute("PRAGMA wal_checkpoint(TRUNCATE)")
    db.executemany("INSERT INTO T VALUES (?,?)", [(i, "committed in the WAL %d" % i) for i in range(21, 31)])
    db.commit()
    db.execute("PRAGMA cache_size=10")
    db.execute("PRAGMA cache_spill=10")
    db.execute("BEGIN")
    db.executemany("INSERT INTO T VALUES (?,?)", [(i, "never committed %d %s" % (i, "y" * 80)) for i in range(31, 3000)])
    files = snapshot(p)
    if len(files["-wal"]) < 20 * 536:
        sys.exit("wal case 'uncommitted': SQLite did not spill the open transaction into the -wal")
    keep("uncommitted", files, "SELECT count(*), max(Z_PK) FROM T")
    db.rollback(); db.close(); remove_db(p)

    # 3. a WAL reused after a checkpoint: new salts, one new commit, old frames of the same page behind it
    db = open_wal_db(p, 512)
    db.execute("CREATE TABLE T (Z_PK INTEGER PRIMARY KEY, V TEXT)")
    db.executemany("INSERT INTO T VALUES (?,?)", [(i, "row %d" % i) for i in range(1, 11)])
    db.commit()
    for n in range(1, 21):
        db.execute("UPDATE T SET V = ? WHERE Z_PK = 1", ("older edit %d" % n,))
        db.commit()
    db.execute("PRAGMA wal_checkpoint(PASSIVE)")
    db.execute("UPDATE T SET V = 'newest edit' WHERE Z_PK = 1")
    db.commit()
    keep("restarted", snapshot(p), "SELECT V FROM T WHERE Z_PK = 1")
    db.close(); remove_db(p)
    return cases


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


# ---- encrypted mode (slice S6): test-only crypto helpers ----------------------------------------
# Everything below is for building the ENCRYPTED fixture. Nothing here is shipped to the site.

TEST_PASSWORD = "fixture-test-password-not-real"   # invented test value, never a real password
FIXTURE_DPIC = 2000          # small round counts so tests are fast (real backups: 10,000,000 / 10,000)
FIXTURE_ITER = 200
REAL_DPIC = 10000000
REAL_ITER = 10000
FILE_CLASSES = [3, 4, 1]     # protection classes given to files, in rotation
MANIFEST_CLASS = 3


def det(tag, n=32):
    """Deterministic 'random' bytes from a tag, so two runs give identical fixtures."""
    out = b""
    i = 0
    while len(out) < n:
        out += hashlib.sha256(("%s/%d" % (tag, i)).encode()).digest()
        i += 1
    return out[:n]


def _make_sbox():
    sbox = [0] * 256
    p = q = 1
    while True:
        p = p ^ ((p << 1) & 0xFF) ^ (0x1B if p & 0x80 else 0)
        q ^= q << 1
        q ^= q << 2
        q ^= q << 4
        q &= 0xFF
        if q & 0x80:
            q ^= 0x09
        rot = lambda x, s: ((x << s) | (x >> (8 - s))) & 0xFF
        sbox[p] = q ^ rot(q, 1) ^ rot(q, 2) ^ rot(q, 3) ^ rot(q, 4) ^ 0x63
        if p == 1:
            break
    sbox[0] = 0x63
    return sbox


SBOX = _make_sbox()


def _xt(a):
    return ((a << 1) ^ 0x1B) & 0xFF if a & 0x80 else a << 1


class AES:
    """AES block encryption only (FIPS 197); enough for RFC 3394 key wrapping."""

    def __init__(self, key):
        nk = len(key) // 4
        self.nr = nk + 6
        w = [list(key[4 * i:4 * i + 4]) for i in range(nk)]
        rcon = 1
        for i in range(nk, 4 * (self.nr + 1)):
            t = list(w[i - 1])
            if i % nk == 0:
                t = [SBOX[b] for b in t[1:] + t[:1]]
                t[0] ^= rcon
                rcon = _xt(rcon)
            elif nk > 6 and i % nk == 4:
                t = [SBOX[b] for b in t]
            w.append([a ^ b for a, b in zip(w[i - nk], t)])
        self.rk = [sum(w[4 * r:4 * r + 4], []) for r in range(self.nr + 1)]

    def encrypt_block(self, block):
        s = [b ^ k for b, k in zip(block, self.rk[0])]
        for r in range(1, self.nr + 1):
            s = [SBOX[b] for b in s]
            s = [s[((c + rr) % 4) * 4 + rr] for c in range(4) for rr in range(4)]  # shift rows
            if r != self.nr:
                t = []
                for c in range(4):
                    a = s[4 * c:4 * c + 4]
                    x = a[0] ^ a[1] ^ a[2] ^ a[3]
                    t += [a[0] ^ x ^ _xt(a[0] ^ a[1]), a[1] ^ x ^ _xt(a[1] ^ a[2]),
                          a[2] ^ x ^ _xt(a[2] ^ a[3]), a[3] ^ x ^ _xt(a[3] ^ a[0])]
                s = t
            s = [b ^ k for b, k in zip(s, self.rk[r])]
        return bytes(s)


def aes_key_wrap(kek, key):
    """RFC 3394 AES key wrap."""
    n = len(key) // 8
    a = b"\xA6" * 8
    r = [key[8 * i:8 * i + 8] for i in range(n)]
    aes = AES(kek)
    for j in range(6):
        for i in range(n):
            b = aes.encrypt_block(a + r[i])
            a = bytes(x ^ y for x, y in zip(b[:8], (n * j + i + 1).to_bytes(8, "big")))
            r[i] = b[8:]
    return a + b"".join(r)


def openssl_cbc(key, data, iv=b"\x00" * 16, pad=True):
    """AES-256-CBC with the openssl command: PKCS7 padding added here, the command runs -nopad."""
    if pad:
        n = 16 - len(data) % 16
        data = data + bytes([n]) * n
    r = subprocess.run(["openssl", "enc", "-aes-256-cbc", "-nopad", "-K", key.hex(), "-iv", iv.hex()],
                       input=data, stdout=subprocess.PIPE, stderr=subprocess.PIPE, check=True)
    return r.stdout


def crypto_self_test():
    """Published vectors: FIPS 197 C.1 and C.3, RFC 3394 4.1, 4.3, 4.6, NIST SP 800-38A F.2.5."""
    h = bytes.fromhex
    pt = h("00112233445566778899aabbccddeeff")
    assert AES(h("000102030405060708090a0b0c0d0e0f")).encrypt_block(pt) == h("69c4e0d86a7b0430d8cdb78070b4c55a")
    kek256 = h("000102030405060708090a0b0c0d0e0f101112131415161718191a1b1c1d1e1f")
    assert AES(kek256).encrypt_block(pt) == h("8ea2b7ca516745bfeafc49904b496089")
    kek128 = kek256[:16]
    assert aes_key_wrap(kek128, pt) == h("1fa68b0a8112b447aef34bd8fb5a7b829d3e862371d2cfe5")
    assert aes_key_wrap(kek256, pt) == h("64e8c3f9ce0f5ba263e9777905818a2a93c8191e7d6e8ae7")
    key256 = pt + h("000102030405060708090a0b0c0d0e0f")
    assert aes_key_wrap(kek256, key256) == h(
        "28c9f404c4b810f4cbccb35cfb87f8263f5786e2d80ed326cbc7f0e71a99f43bfb988b9b7a02dd21")
    k = h("603deb1015ca71be2b73aef0857d77811f352c073b6108d72d9810a30914dff4")
    iv = h("000102030405060708090a0b0c0d0e0f")
    two = h("6bc1bee22e409f96e93d7e117393172a" "ae2d8a571e03ac9c9eb76fac45af8e51")
    want = h("f58c4c04d6e5f1ba779eabfb5f7bfbd6" "9cfc4e967edb808d679f777bc6702c7d")
    assert openssl_cbc(k, two, iv=iv, pad=False) == want
    # the openssl command and the code above agree on one raw block
    r = subprocess.run(["openssl", "enc", "-aes-256-ecb", "-nopad", "-K", kek256.hex()], input=pt,
                       stdout=subprocess.PIPE, stderr=subprocess.PIPE, check=True)
    assert r.stdout == AES(kek256).encrypt_block(pt)


def tlv(tag, data):
    return tag + struct.pack(">I", len(data)) + data


def u32(n):
    return struct.pack(">I", n)


def password_key(password, dpsl, dpic, salt, iterations):
    k1 = hashlib.pbkdf2_hmac("sha256", password.encode("utf-8"), dpsl, dpic, 32)
    return hashlib.pbkdf2_hmac("sha1", k1, salt, iterations, 32)


def make_keybag(password, dpic, iterations, class_keys, tag):
    """BackupKeyBag bytes. class_keys: {class number: 32-byte key}. One class (7) is asymmetric
    (KTYP 1, with a PBKY) so the reader's skip of such keys is exercised."""
    salt, dpsl = det(tag + "/salt", 20), det(tag + "/dpsl", 20)
    kek = password_key(password, dpsl, dpic, salt, iterations)
    out = tlv(b"VERS", u32(5)) + tlv(b"TYPE", u32(1)) + tlv(b"UUID", det(tag + "/uuid", 16))
    out += tlv(b"HMCK", det(tag + "/hmck", 40)) + tlv(b"WRAP", u32(0)) + tlv(b"SALT", salt)
    out += tlv(b"ITER", u32(iterations)) + tlv(b"DPWT", u32(1)) + tlv(b"DPIC", u32(dpic)) + tlv(b"DPSL", dpsl)
    for clas in sorted(class_keys):
        out += tlv(b"UUID", det("%s/class%d" % (tag, clas), 16)) + tlv(b"CLAS", u32(clas)) + tlv(b"WRAP", u32(2))
        if clas == 7:
            out += tlv(b"KTYP", u32(1)) + tlv(b"WPKY", aes_key_wrap(kek, class_keys[clas])) + tlv(b"PBKY", det(tag + "/pbky", 32))
        else:
            out += tlv(b"KTYP", u32(0)) + tlv(b"WPKY", aes_key_wrap(kek, class_keys[clas]))
    return out


def file_record(rel, size, clas, key_blob, number):
    """The Files.file value: an NSKeyedArchiver binary plist, built like the real ones."""
    uid = plistlib.UID
    record = {
        "LastModified": 1700000000 + number, "Flags": 0, "GroupID": 501, "ProtectionClass": clas,
        "Birth": 1700000000, "UserID": 501, "InodeNumber": 1000 + number, "Mode": 33188,
        "LastStatusChange": 1700000000, "RelativePath": uid(2), "Size": size, "$class": uid(4),
    }
    objects = ["$null", record, rel]
    if key_blob is not None:
        record["EncryptionKey"] = uid(len(objects))
        objects.append({"NS.data": key_blob, "$class": uid(len(objects) + 2)})
    objects.append({"$classname": "MBFile", "$classes": ["MBFile", "NSObject"]})
    if key_blob is not None:
        objects.append({"$classname": "NSMutableData", "$classes": ["NSMutableData", "NSData", "NSObject"]})
    plist = {"$archiver": "NSKeyedArchiver", "$version": 100000, "$top": {"root": uid(1)}, "$objects": objects}
    return plistlib.dumps(plist, fmt=plistlib.FMT_BINARY)


def large_bytes():
    """2,100,011 bytes, not a multiple of 16: for the random-access test."""
    return b"".join(hashlib.sha256(b"large-%d" % i).digest() for i in range(65626))[:2100011]


def write_encryption_extras(out, class_keys, manifest_key):
    """Manifest.plist (binary), the same content as XML, and a key bag at the real round counts."""
    import datetime
    keybag = make_keybag(TEST_PASSWORD, FIXTURE_DPIC, FIXTURE_ITER, class_keys, "fixture")
    manifest_blob = struct.pack("<I", MANIFEST_CLASS) + aes_key_wrap(class_keys[MANIFEST_CLASS], manifest_key)
    plist = {
        "IsEncrypted": True, "BackupKeyBag": keybag, "ManifestKey": manifest_blob,
        "Version": "10.0", "SystemDomainsVersion": "24.0", "WasPasscodeSet": True,
        "Date": datetime.datetime(2026, 1, 2, 3, 4, 5),
        # Values only for the plist parser tests: every kind of scalar, a long list, non-ASCII text.
        "FixtureExtras": {
            "ints": [0, 1, -2, 255, 256, 70000, 2 ** 40, -(2 ** 40)], "real": 1.5, "empty": "", "nothing": b"",
            "text": "Zo\u00eb \u5317\u4eac \U0001F600 <&>", "long": ["item %d" % i for i in range(40)],
            "nested": {"a": {"b": {"c": [True, False]}}},
        },
    }
    (out / "backup" / "Manifest.plist").write_bytes(plistlib.dumps(plist, fmt=plistlib.FMT_BINARY))
    (out / "Manifest-xml.plist").write_bytes(plistlib.dumps(plist, fmt=plistlib.FMT_XML))
    # One key bag at the real round counts (about ten seconds of PBKDF2 here), with a probe: a key
    # wrapped under class 3 and one block encrypted under it, so a test can prove the right key came out.
    real = make_keybag(TEST_PASSWORD, REAL_DPIC, REAL_ITER, class_keys, "real")
    probe_key = det("probe/key")
    plain = b"keybag-probe-ok!"
    (out / "keybag-real.json").write_text(json.dumps({
        "dpic": REAL_DPIC, "iter": REAL_ITER, "keybag": real.hex(), "class": 3,
        "wrappedKey": aes_key_wrap(class_keys[3], probe_key).hex(),
        "cipher": openssl_cbc(probe_key, plain, pad=False).hex(), "plain": plain.decode("ascii"),
    }, indent=1, sort_keys=True) + "\n")


def main(encrypted=False):
    OUT = OUT_ENC if encrypted else OUT_PLAIN
    if OUT.name not in ("fixture-out", "fixture-out-enc") or OUT.parent != ROOT:
        sys.exit("refusing to clean an unexpected folder")
    if encrypted:
        if shutil.which("openssl") is None:
            sys.exit("--encrypted needs the openssl command")
        crypto_self_test()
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

    # Other chat-app files that are not media, and decoys in other domains.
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

    # ChatStorage.sqlite, in WAL mode: the older part is checkpointed into the file, the newest part
    # (chat WAL_CHAT and the name of chat RENAMED) exists only in the -wal file.
    cs = OUT / "ChatStorage.sqlite"
    remove_db(cs)
    db = open_wal_db(cs, SCHEMA_PAGE)
    db.executescript("""
CREATE TABLE ZWACHATSESSION ( Z_PK INTEGER PRIMARY KEY, Z_ENT INTEGER, ZCONTACTJID VARCHAR, ZPARTNERNAME VARCHAR );
CREATE TABLE ZWAMESSAGE ( Z_PK INTEGER PRIMARY KEY, Z_ENT INTEGER, ZCHATSESSION INTEGER, ZISFROMME INTEGER, ZMESSAGEDATE TIMESTAMP, ZTEXT VARCHAR );
CREATE TABLE ZWAMEDIAITEM ( Z_PK INTEGER PRIMARY KEY, Z_ENT INTEGER, ZMESSAGE INTEGER, ZFILESIZE INTEGER, ZMEDIALOCALPATH VARCHAR, ZTITLE VARCHAR );
""")
    session_of = {p: s for p, s, d, tx, fm in msg_rows}
    in_wal = lambda chat: chat == WAL_CHAT  # noqa: E731

    def write_rows(late):
        db.executemany("INSERT INTO ZWACHATSESSION VALUES (?,?,?,?)",
                       [(p, 22, j, OLD_NAME if p == RENAMED else nm) for p, j, nm in chat_rows if in_wal(p) == late])
        db.executemany("INSERT INTO ZWAMESSAGE VALUES (?,?,?,?,?,?)",
                       [(p, 9, s, fm, d, tx) for p, s, d, tx, fm in msg_rows if in_wal(s) == late])
        db.executemany("INSERT INTO ZWAMEDIAITEM VALUES (?,?,?,?,?,?)",
                       [(p, 8, m, sz, lp, ti) for p, m, lp, ti, sz in media_rows if in_wal(session_of[m]) == late])
        db.commit()

    write_rows(False)
    if db.execute("PRAGMA wal_checkpoint(TRUNCATE)").fetchone()[0] != 0:
        sys.exit("checkpoint of ChatStorage.sqlite did not complete")
    write_rows(True)
    renamed = [nm for p, j, nm in chat_rows if p == RENAMED][0]
    db.execute("UPDATE ZWACHATSESSION SET ZPARTNERNAME = ? WHERE Z_PK = ?", (renamed, RENAMED))
    db.commit()
    chat_files = snapshot(cs)
    db.close()
    remove_db(cs)
    # sqlite3 itself must see the newest part only with the -wal, or the fixture proves nothing
    count_q = "SELECT (SELECT count(*) FROM ZWAMEDIAITEM), (SELECT ZPARTNERNAME FROM ZWACHATSESSION WHERE Z_PK = %d)" % RENAMED
    with_wal, alone = oracle(chat_files, count_q), oracle(chat_files, count_q, wal=False)
    if with_wal != [(len(media_rows), renamed)] or alone is None or alone[0][0] >= len(media_rows) or alone[0][1] != OLD_NAME:
        sys.exit("ChatStorage fixture: the -wal does not hold the newest part as intended: %r %r" % (with_wal, alone))
    files.append((WA, "ChatStorage.sqlite", 1, chat_files[""]))
    files.append((WA, "ChatStorage.sqlite-wal", 1, chat_files["-wal"]))
    files.append((WA, "ChatStorage.sqlite-shm", 1, chat_files["-shm"]))
    if encrypted:
        # In the chat-app domain but outside Message/Media/, so it is not a media item.
        files.append((WA, "Message/large-test.bin", 1, large_bytes()))

    # Manifest.db
    mf = OUT / "Manifest.db"
    db = sqlite3.connect(str(mf))
    db.execute("PRAGMA page_size=1024")
    db.execute("PRAGMA journal_mode=DELETE")
    db.execute("CREATE TABLE Files (fileID TEXT PRIMARY KEY, domain TEXT, relativePath TEXT, flags INTEGER, file BLOB)")
    class_keys = {c: det("classkey/%d" % c) for c in range(1, 12)}
    manifest_key = det("manifestkey")
    # Sizes written into the index that do not match the stored file (known to happen for files that
    # change while the backup runs): a database, and one media file. The reader must use the padding.
    size_in_index = {(WA, "ChatStorage.sqlite"): None, (WA, "Message/Media/15550100002-1700000000@g.us/b/c/orphan-two.mp4"): 7}
    file_keys = {}

    def index_blob(domain, rel, flags, data, number):
        if not encrypted:
            return b"bplist00-fixture"
        fid = sha1(domain + "-" + rel)
        if flags != 1:
            return file_record(rel, 0, 0, None, number)
        clas = FILE_CLASSES[number % len(FILE_CLASSES)]
        key = det("filekey/" + fid)
        file_keys[fid] = key
        size = len(data) if data is not None else 1234
        if (domain, rel) in size_in_index:
            size = size_in_index[(domain, rel)] if size_in_index[(domain, rel)] is not None else size + 4096
        blob = struct.pack("<I", clas) + aes_key_wrap(class_keys[clas], key)
        return file_record(rel, size, clas, blob, number)

    rows = []
    for number, (domain, rel, flags, data) in enumerate(files):
        rows.append((sha1(domain + "-" + rel), domain, rel, flags, index_blob(domain, rel, flags, data, number)))
    db.executemany("INSERT INTO Files VALUES (?,?,?,?,?)", rows)
    db.commit()
    db.close()

    written = []
    for domain, rel, flags, data in files:
        if data is None:
            continue
        p = backup_path(sha1(domain + "-" + rel))
        (OUT / "backup" / p).parent.mkdir(parents=True, exist_ok=True)
        stored = openssl_cbc(file_keys[sha1(domain + "-" + rel)], data) if encrypted else data
        (OUT / "backup" / p).write_bytes(stored)
        written.append(p)
    if encrypted:
        (OUT / "backup" / "Manifest.db").write_bytes(openssl_cbc(manifest_key, mf.read_bytes()))
        mf.unlink()
        write_encryption_extras(OUT, class_keys, manifest_key)
        written.append("Manifest.plist")
        (OUT / "large-plain.bin").write_bytes(large_bytes())
    else:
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

    cases = {} if encrypted else wal_cases(OUT)
    if not encrypted:
        # the same index without the -wal row: the reader must warn, since the newest part may be lost
        nowal = OUT / "manifest-without-wal.db"
        shutil.copyfile(str(OUT / "backup" / "Manifest.db"), str(nowal))
        db = sqlite3.connect(str(nowal))
        if db.execute("DELETE FROM Files WHERE domain = ? AND relativePath = 'ChatStorage.sqlite-wal'", (WA,)).rowcount != 1:
            sys.exit("manifest-without-wal.db: the -wal row was not found")
        db.commit()
        db.close()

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
        "chatStorageWal": {
            "walChat": WAL_CHAT, "renamedChat": RENAMED, "oldName": OLD_NAME, "newName": renamed,
            "mediaRowsWithoutWal": alone[0][0], "walBytes": len(chat_files["-wal"]),
            "walChatId": [j for p, j, nm in chat_rows if p == WAL_CHAT][0],
            "walOnlyItems": sum(1 for e in items if e["chatId"] == [j for p, j, nm in chat_rows if p == WAL_CHAT][0]),
        },
        "walCases": cases,
        "items": items,
        "missing": missing,
        "names": names,
    }
    if encrypted:
        expected["encryption"] = {
            "testPassword": TEST_PASSWORD, "dpic": FIXTURE_DPIC, "iter": FIXTURE_ITER,
            "manifestClass": MANIFEST_CLASS, "fileClasses": FILE_CLASSES,
            "large": {"domain": WA, "relativePath": "Message/large-test.bin", "size": len(large_bytes()),
                      "backupPath": backup_path(sha1(WA + "-Message/large-test.bin")), "plainFile": "large-plain.bin"},
            "staleSizes": ["ChatStorage.sqlite", "Message/Media/15550100002-1700000000@g.us/b/c/orphan-two.mp4"],
        }
    (OUT / "expected.json").write_text(json.dumps(expected, indent=1, ensure_ascii=True, sort_keys=True) + "\n")
    print(("encrypted " if encrypted else "") + "fixture ok: %d files on disk, %d items, %d missing, %d manifest rows"
          % (len(written), len(items), len(missing), len(rows)))


if __name__ == "__main__":
    main("--encrypted" in sys.argv[1:])
