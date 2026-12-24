#!/usr/bin/env python3
"""Tests for helper/save-media.sh (Python 3 standard library only).

Builds a synthetic iPhone backup from INVENTED chats in a temporary folder, runs the helper on it
and compares the output tree with the expected one. No real backup data is used anywhere.

Cases: a group chat, non-ASCII and emoji name, a name with / and :, an empty name, odd names (leading
dot, quote, newline, very long, "Unsorted", ".."), two files in the same second, no extension, a
message without a date, a message without a chat, an unreferenced media file (also with ".." in its
manifest path and a repeated file name), a missing file, a reference that tries to leave the output
folder, an encrypted Manifest.plist, a dry run, a second run, an existing different file, the free
space check, an unreadable folder, a backup chosen by default, a run started by pipe, Ctrl-C
clean-up, and that the backup is byte-for-byte and listing-for-listing unchanged at the end.

Skips (said out loud, never silent): no zsh, no sqlite3 command. Where the macOS tools plutil and xattr are
missing (the Ubuntu CI runner) the test uses stand-ins instead of skipping (ZS-SYN): a small plutil stand-in
written into the sandbox (it converts a binary plist to XML with the Python plistlib module, the same call
shape the helper makes), and Python os.listxattr for the backup-unchanged comparison. A stand-in proves the
helper's code path, not that Apple's real plutil output matches; the real tool runs on a Mac.
Run: python3 -I scripts/test_helper.py
"""
import hashlib, os, plistlib, re, shutil, signal, sqlite3, subprocess, sys, tempfile, time, unicodedata
from datetime import datetime, timedelta, timezone
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
HELPER = ROOT / "helper" / "save-media.sh"
WRAPPER = ROOT / "helper" / "Save Media.command"
ZSH = shutil.which("zsh")
DOMAIN = "AppDomainGroup-group.net.whatsapp.WhatsApp.shared"
TZNAME = "Etc/GMT-5"                      # UTC+5, no daylight saving: proves local time is used
LOCAL = timezone(timedelta(hours=5))
CORE = 978307200                          # seconds from 1970 to 2001

results = []
skips = []

def check(name, ok, detail=""):
    results.append((name, bool(ok), detail))
    print(("PASS  " if ok else "FAIL  ") + name + ("" if ok else "  :: " + str(detail)[:600]))

def skip(what, why):
    skips.append((what, why))
    print(f"SKIP  {what}: {why}")

# ---- the invented backup ----------------------------------------------------------------------
T1 = 1710498030                           # 2024-03-15 10:20:30 UTC
T2 = T1 + 20 * 86400
T3 = 1700000000                           # 2023-11-14 22:13:20 UTC, which is the 15th in UTC+5

def stamp(t): return datetime.fromtimestamp(t, LOCAL).strftime("%Y-%m-%d %H.%M.%S")
def month(t): return datetime.fromtimestamp(t, LOCAL).strftime("%Y-%m")

CHATS = {  # Z_PK: (jid, partner name)
    1: ("1203630001@g.us", "Garden Club"),
    2: ("5550101@s.whatsapp.net", "Zoë \U0001F33B Müller"),
    3: ("5550102@s.whatsapp.net", "Work/Plans: Q1"),
    4: ("5550103@s.whatsapp.net", None),
    5: ("", ""),
    6: ("5550106@s.whatsapp.net", ".hidden"),
    7: ("5550107@s.whatsapp.net", "O'Brien"),
    8: ("5550108@s.whatsapp.net", "Line1\nLine2\x07x"),
    9: ("5550109@s.whatsapp.net", "L" * 200),
    10: ("5550110@s.whatsapp.net", "Unsorted"),
    11: ("5550111@s.whatsapp.net", ".."),
    12: ("5550112@s.whatsapp.net", 'Odd [1] (2)] \\back `tick` $x "q" *?'),
}
# message pk -> (chat pk or None, unix time or None)
MSGS = {1: (1, T1), 2: (1, T1), 3: (1, T2), 4: (1, None), 5: (1, T1), 6: (2, T3), 7: (2, T1),
        8: (3, T1), 9: (4, T1), 10: (5, T1), 11: (6, T1), 12: (7, T1), 13: (8, T1), 14: (9, T1),
        15: (10, T1), 16: (11, T1), 17: (None, T1), 18: (2, T1), 19: (1, T1), 20: (1, T1), 21: (12, T1)}
# media item pk -> (message pk, local path as the chat app stores it, expected relative output or None)
G = "Garden Club"
Z = "Zoë \U0001F33B Müller"
MEDIA = {
    1: (1, "Media/g/a/u1.jpg", f"{G}/{month(T1)}/{stamp(T1)}.jpg"),
    2: (2, "Media/g/b/u2.JPG", f"{G}/{month(T1)}/{stamp(T1)} (2).jpg"),
    3: (3, "Media/g/c/u3.mp4", f"{G}/{month(T2)}/{stamp(T2)}.mp4"),
    4: (4, "Media/g/d/u4.jpg", f"{G}/No date/Undated 4.jpg"),
    5: (5, "Media/g/e/u5", f"{G}/{month(T1)}/{stamp(T1)}"),
    6: (6, "Media/z/a/u6.heic", f"{Z}/{month(T3)}/{stamp(T3)}.heic"),
    7: (7, "Media/z/b/u7.opus", f"{Z}/{month(T1)}/{stamp(T1)}.opus"),
    8: (8, "Media/w/a/u8.pdf", f"Work_Plans_ Q1/{month(T1)}/{stamp(T1)}.pdf"),
    9: (9, "Media/w/b/u9.jpg", f"5550103@s.whatsapp.net/{month(T1)}/{stamp(T1)}.jpg"),
    10: (10, "Media/w/c/u10.jpg", f"Chat 5/{month(T1)}/{stamp(T1)}.jpg"),
    11: (11, "Media/w/d/u11.jpg", f"_hidden/{month(T1)}/{stamp(T1)}.jpg"),
    12: (12, "Media/w/e/u12.jpg", f"O'Brien/{month(T1)}/{stamp(T1)}.jpg"),
    13: (13, "Media/w/f/u13.jpg", f"Line1_Line2_x/{month(T1)}/{stamp(T1)}.jpg"),
    14: (14, "Media/w/g/u14.jpg", f"{'L' * 60}/{month(T1)}/{stamp(T1)}.jpg"),
    15: (15, "Media/w/h/u15.jpg", f"Unsorted (chat)/{month(T1)}/{stamp(T1)}.jpg"),
    16: (16, "Media/w/i/u16.jpg", f"_./{month(T1)}/{stamp(T1)}.jpg"),
    17: (17, "Media/w/j/u17.jpg", f"Unsorted/{stamp(T1)}.jpg"),
    18: (18, "Media/z/c/gone.jpg", None),             # listed in the manifest, no file on disk
    19: (19, "../../../evil.jpg", None),              # tries to leave the folder, matches nothing
    20: (20, None, None),                             # no path at all
    21: (21, "Media/w/k/u21.jpg", f"Odd [1] (2)] \\back `tick` $x \"q\" *?/{month(T1)}/{stamp(T1)}.jpg"),
}
ON_DISK_EXTRA = {  # unreferenced media: manifest path -> expected output (decided below)
    "Message/Media/orphan/xyz.jpg": None,
    "Message/Media/other/xyz.jpg": None,
    "Message/Media/../../trick.png": "Unsorted/trick.png",
}

def fid_of(rel): return hashlib.sha1(f"{DOMAIN}-{rel}".encode()).hexdigest()
def body(n): return (f"invented-{n}-".encode()) * (n + 3)

def chat_db_bytes(tmp):
    """ChatStorage.sqlite with its -wal and -shm. The tables live only in the WAL, so a helper
    that copied the database file alone would find nothing."""
    d = Path(tempfile.mkdtemp(prefix="chatdb-", dir=tmp))
    p = d / "ChatStorage.sqlite"
    c = sqlite3.connect(p)
    c.execute("PRAGMA journal_mode=WAL"); c.execute("PRAGMA wal_autocheckpoint=0")
    c.executescript("""
        CREATE TABLE ZWACHATSESSION (Z_PK INTEGER PRIMARY KEY, ZCONTACTJID TEXT, ZPARTNERNAME TEXT);
        CREATE TABLE ZWAMESSAGE (Z_PK INTEGER PRIMARY KEY, ZCHATSESSION INTEGER, ZMESSAGEDATE REAL);
        CREATE TABLE ZWAMEDIAITEM (Z_PK INTEGER PRIMARY KEY, ZMESSAGE INTEGER, ZMEDIALOCALPATH TEXT, ZTITLE TEXT);
    """)
    c.executemany("INSERT INTO ZWACHATSESSION VALUES (?,?,?)", [(k, *v) for k, v in CHATS.items()])
    c.executemany("INSERT INTO ZWAMESSAGE VALUES (?,?,?)",
                  [(k, ch, None if t is None else t - CORE + 0.75) for k, (ch, t) in MSGS.items()])
    c.executemany("INSERT INTO ZWAMEDIAITEM VALUES (?,?,?,?)", [(k, m, lp, None) for k, (m, lp, _) in MEDIA.items()])
    c.commit()
    out = {n: (d / n).read_bytes() if (d / n).exists() else b"" for n in
           ("ChatStorage.sqlite", "ChatStorage.sqlite-wal", "ChatStorage.sqlite-shm")}
    c.close()
    lone = d / "alone.sqlite"; lone.write_bytes(out["ChatStorage.sqlite"])
    try:
        names = [r[0] for r in sqlite3.connect(f"file:{lone}?mode=ro&immutable=1", uri=True)
                 .execute("SELECT name FROM sqlite_master")]
    except sqlite3.DatabaseError:
        names = []
    out["_needs_wal"] = "ZWAMEDIAITEM" not in names and len(out["ChatStorage.sqlite-wal"]) > 0
    return out

def build_backup(dest, tmp, encrypted=False, binary_plist=False, with_chat_app=True, wal="present"):
    """Returns (backup folder, expected tree {relative path: bytes})."""
    dest = Path(dest); dest.mkdir(parents=True)
    rows, expected = [], {}                                   # (fileID, domain, relativePath, flags)
    def put(domain, rel, data, on_disk=True, flags=1):
        fid = fid_of(rel) if domain == DOMAIN else hashlib.sha1(f"{domain}-{rel}".encode()).hexdigest()
        rows.append((fid, domain, rel, flags, b"bplist00-invented"))
        if on_disk and flags == 1:
            (dest / fid[:2]).mkdir(exist_ok=True); (dest / fid[:2] / fid).write_bytes(data)
        return fid
    if with_chat_app:
        cdb = chat_db_bytes(tmp)
        put(DOMAIN, "ChatStorage.sqlite", cdb["ChatStorage.sqlite"])
        if wal == "present":
            put(DOMAIN, "ChatStorage.sqlite-wal", cdb["ChatStorage.sqlite-wal"])
        elif wal == "damaged":                                # listed and on disk, but the header is wrong
            put(DOMAIN, "ChatStorage.sqlite-wal", b"\x00" * 4 + cdb["ChatStorage.sqlite-wal"][4:])
        elif wal == "cut-short":                              # whole file but its last frame stops part way
            put(DOMAIN, "ChatStorage.sqlite-wal", cdb["ChatStorage.sqlite-wal"][:-100])
        elif wal == "file-missing":                           # listed in the index, file not in the backup
            put(DOMAIN, "ChatStorage.sqlite-wal", b"", on_disk=False)
        # wal == "absent": not listed at all
        put(DOMAIN, "ChatStorage.sqlite-shm", cdb["ChatStorage.sqlite-shm"])
        put(DOMAIN, "Message/Media", b"", on_disk=False, flags=2)
        for k, (_, lp, out) in MEDIA.items():
            if lp is None or lp.startswith(".."): continue
            rel = "Message/" + lp
            put(DOMAIN, rel, body(k), on_disk=(k != 18))
            if out: expected[out] = body(k)
        for n, (rel, out) in enumerate(ON_DISK_EXTRA.items(), start=100):
            put(DOMAIN, rel, body(n))
            if out: expected[out] = body(n)
        pair = sorted(((fid_of(r), 100 + i) for i, r in enumerate(ON_DISK_EXTRA) if r.endswith("xyz.jpg")))
        expected["Unsorted/xyz.jpg"] = body(pair[0][1])          # lower fileID gets the plain name
        expected["Unsorted/xyz (2).jpg"] = body(pair[1][1])
        put(DOMAIN, "Message/Other/note.txt", b"not media")       # not under Message/Media/
        put("AppDomain-other.example", "Message/Media/x/other.jpg", b"other app")   # other domain
    conn = sqlite3.connect(dest / "Manifest.db")
    conn.execute("CREATE TABLE Files (fileID TEXT PRIMARY KEY, domain TEXT, relativePath TEXT, flags INTEGER, file BLOB)")
    conn.executemany("INSERT INTO Files VALUES (?,?,?,?,?)", rows); conn.commit(); conn.close()
    fmt = plistlib.FMT_BINARY if binary_plist else plistlib.FMT_XML
    (dest / "Manifest.plist").write_bytes(plistlib.dumps({"IsEncrypted": encrypted, "Version": "10.0"}, fmt=fmt))
    (dest / "Info.plist").write_bytes(plistlib.dumps({"Device Name": "Invented Phone"}))
    (dest / "Status.plist").write_bytes(plistlib.dumps({"IsFullBackup": True}))
    return dest, expected

# ---- helpers ----------------------------------------------------------------------------------
def snapshot(folder):
    snap = {}
    for p in sorted(Path(folder).rglob("*")):
        st = p.lstat()
        digest = hashlib.sha256(p.read_bytes()).hexdigest() if p.is_file() else ""
        snap[str(p.relative_to(folder))] = (p.is_dir(), st.st_size if p.is_file() else 0, st.st_mode, st.st_mtime_ns, digest)
    xa = ""
    if shutil.which("xattr") and not FORCE_STANDINS:
        xa = subprocess.run(["xattr", "-lr", str(folder)], capture_output=True, text=True).stdout
    elif hasattr(os, "listxattr"):                            # no xattr command (Linux): ask the kernel through Python
        found = []
        for p in [Path(folder), *Path(folder).rglob("*")]:
            try:
                for n in os.listxattr(p, follow_symlinks=False):
                    found.append((str(p), n, os.getxattr(p, n, follow_symlinks=False)))
            except OSError as e:
                found.append((str(p), "error", str(e.errno)))
        xa = repr(sorted(found))
    return snap, xa

REPORT = "Zimsaved copy report.csv"
MARKER = ".zimsaved-names"
MARKER_TEXT = "zimsaved names scheme=1\n"

def tree(folder):
    """The media files of an output folder. The verified-copy report is not media: it has its own checks."""
    out = {}
    if not Path(folder).exists(): return out
    for p in sorted(Path(folder).rglob("*")):
        if p.is_file() and not (p.parent == Path(folder) and p.name in (REPORT, MARKER)):
            out[unicodedata.normalize("NFC", p.relative_to(folder).as_posix())] = p.read_bytes()
    return out

def csv_field(s): return '"' + s.replace('"', '""') + '"' if any(c in s for c in ',"\r\n') else s

def report_text(rows):
    """Reference for the verified-copy report (written independently of the helper): path,bytes,sha256,
    sorted by the UTF-8 bytes of the path, \\n line ends. site/js/lib/report.js writes the same format;
    scripts/test_verify.js holds the same golden text."""
    lines = ["path,bytes,sha256"]
    for path, size, sha in sorted(rows, key=lambda r: r[0].encode("utf-8")):
        lines.append(f"{csv_field(path)},{size},{sha}")
    return "\n".join(lines) + "\n"

GOLDEN_ROWS = [("b/2024-03/y.jpg", 5, "11" * 32), ('a, "quoted"/z.jpg', 7, "22" * 32),
               ("a/\u00e9.jpg", 0, "e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855"), ("a/z.jpg", 9, "33" * 32)]
GOLDEN = ('path,bytes,sha256\n"a, ""quoted""/z.jpg",7,' + "22" * 32 + "\na/z.jpg,9," + "33" * 32
          + "\na/\u00e9.jpg,0,e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855\nb/2024-03/y.jpg,5," + "11" * 32 + "\n")

def expected_report(expected):
    return report_text([(k, len(v), hashlib.sha256(v).hexdigest()) for k, v in expected.items()])

def norm_report(text):
    """Paths in NFC, so a file system that stores another normal form does not matter."""
    return unicodedata.normalize("NFC", text)

def norm(d): return {unicodedata.normalize("NFC", k): v for k, v in d.items()}

FORCE_STANDINS = os.environ.get("WA_TEST_STANDINS") == "1"   # on a Mac: rehearse the CI runner (stand-in plutil, no xattr command)
SHIM_DIR = None                           # set when plutil is missing: a folder holding a stand-in plutil

PLUTIL_SHIM = """#!{py}
# Test stand-in for macOS plutil (only: plutil -convert xml1 -o - -- FILE). Made by scripts/test_helper.py.
import plistlib, sys
a = sys.argv[1:]
if a[:4] != ["-convert", "xml1", "-o", "-"] or len(a) != 6 or a[4] != "--":
    sys.stderr.write("plutil stand-in: unsupported arguments\\n"); sys.exit(2)
try:
    data = plistlib.load(open(a[5], "rb"))
except Exception as e:
    sys.stderr.write("plutil stand-in: " + str(e) + "\\n"); sys.exit(1)
sys.stdout.buffer.write(plistlib.dumps(data, fmt=plistlib.FMT_XML))
"""

def make_plutil_shim(folder):
    folder = Path(folder); folder.mkdir(parents=True, exist_ok=True)
    f = folder / "plutil"
    f.write_text(PLUTIL_SHIM.replace("{py}", sys.executable)); f.chmod(0o755)
    return folder

def env_for(home, tmpdir, **extra):
    path = os.environ.get("PATH", "/usr/bin:/bin")
    if SHIM_DIR: path = f"{SHIM_DIR}:{path}"
    e = {"PATH": path, "HOME": str(home), "TMPDIR": str(tmpdir), "TZ": TZNAME}
    e.update(extra); return e

def run(args, home, tmpdir, stdin=None, script=HELPER, **extra):
    return subprocess.run([ZSH, str(script), *args], capture_output=True, text=True, timeout=120,
                          env=env_for(home, tmpdir, **extra), stdin=subprocess.DEVNULL if stdin is None else None,
                          input=stdin)

PREFIX = "zimsaved-work."                 # the helper's temporary folder; "wa-saver." is the old name, still swept
def work_dirs(tmpdir):
    """The helper's private working folders: inside its private parent, or (older versions) directly in the temp folder."""
    t = Path(tmpdir)
    return list(t.glob("zimsaved-private-*/" + PREFIX + "*")) + list(t.glob(PREFIX + "*"))
def leftovers(tmpdir): return sorted(p.name for p in work_dirs(tmpdir) + list(Path(tmpdir).glob("wa-saver.*")))

def web_text(name):
    """The two warning texts as site/js/screens/progress.js shows them (the sentences live in site/js/strings.js)."""
    import json
    src = (ROOT / "site" / "js" / "screens" / "progress.js").read_text(encoding="utf-8")
    m = re.search(r"'wal-warning';.*?\?\s*T\.(\w+)\s*:\s*T\.(\w+), 'error'", src, re.S)
    if not m:
        return None
    key = m.group(1 if name == "absent" else 2)
    strings = (ROOT / "site" / "js" / "strings.js").read_text(encoding="utf-8")
    t = re.search(r"^  " + key + r": (\".*\"),$", strings, re.M)
    return json.loads(t.group(1)) if t else None

def page_text(key):
    """One sentence from site/js/strings.js, as the web page shows it."""
    import json
    strings = (ROOT / "site" / "js" / "strings.js").read_text(encoding="utf-8")
    m = re.search(r"^  " + key + r": (\".*\"),$", strings, re.M)
    return json.loads(m.group(1)) if m else f"missing string {key}"

SECRETS = ["Garden", "Zoë", "Brien", "Plans", "5550101", "1203630001", "u1.jpg", "orphan", "trick", "hidden"]

def main():
    if not ZSH:
        skip("the whole helper test", "no zsh on this machine (the helper needs it)"); return
    if not shutil.which("sqlite3"):
        skip("the whole helper test", "no sqlite3 command on this machine (the helper needs it)"); return
    if not shutil.which("xattr") and not hasattr(os, "listxattr"):
        skip("xattr comparison of the backup folder", "neither the xattr command nor os.listxattr here; listing, sizes, modes, times and SHA-256 are still compared")
    has_plutil = True
    sandbox = Path(tempfile.mkdtemp(prefix="wa-helper-test-"))
    try:
        global SHIM_DIR
        if FORCE_STANDINS or not shutil.which("plutil"):      # CI runner: use the stand-in, say so, do not skip
            SHIM_DIR = make_plutil_shim(sandbox / "shim-bin")
            print("NOTE  no plutil here: binary Manifest.plist cases use a Python stand-in (proves the code path, not Apple's tool)")
        run_all(sandbox, has_plutil)
    finally:
        for p in sandbox.rglob("*"):
            try: p.chmod(0o755 if p.is_dir() else 0o644)
            except OSError: pass
        shutil.rmtree(sandbox, ignore_errors=True)

def run_all(sandbox, has_plutil):
    home = sandbox / "home"; home.mkdir()
    tmpd = sandbox / "tmp"; tmpd.mkdir()
    backup, expected = build_backup(sandbox / "Backup" / "DEVICE-A", sandbox, binary_plist=has_plutil)
    expected = norm(expected)
    check("fixture: the chat tables exist only in the WAL (so copying the WAL is required)",
          chat_db_bytes(sandbox)["_needs_wal"])
    check("fixture: wrapper and script are executable files", os.access(WRAPPER, os.X_OK) and os.access(HELPER, os.X_OK),
          "run: chmod +x helper/*.sh helper/*.command and commit the mode")
    before = snapshot(backup)

    # 1. the full run
    out1 = sandbox / "out1"
    r = run(["--backup", str(backup), "--out", str(out1), "--no-open"], home, tmpd)
    got = tree(out1)
    r0 = r
    check("run 1: exit code 0", r.returncode == 0, r.stdout + r.stderr)
    check("run 1: output tree equals the expected tree (names and bytes)", got == expected,
          f"missing {sorted(set(expected) - set(got))}; extra {sorted(set(got) - set(expected))}; "
          f"wrong bytes {[k for k in expected if k in got and got[k] != expected[k]]}")
    for want in ("Chats with media: 12", "Files in the backup: 22", "Copied: 21 (", "Skipped (already saved): 0",
                 "Missing from the backup: 2", "photo 17", "video 1", "audio 1", "document 1", "other 1"):
        check(f"run 1: summary says '{want}'", want in r.stdout, r.stdout)
    check("run 1: no chat names, numbers or file names in the output",
          not any(s in r.stdout + r.stderr for s in SECRETS), r.stdout)
    check("run 1: nothing was written outside the output folder (no evil.jpg anywhere)",
          not list(sandbox.rglob("evil.jpg")))
    check("run 1: no stray part files", not [p for p in out1.rglob("*.part")])
    check("run 1: private temporary folder removed", leftovers(tmpd) == [], leftovers(tmpd))
    one = out1 / f"{G}/{month(T1)}/{stamp(T1)}.jpg"
    check("run 1: file time is the message time in local time",
          one.exists() and abs(one.stat().st_mtime - T1) < 1, one.stat().st_mtime if one.exists() else "missing")

    # 2. second run: nothing copied twice
    ino = {k: (p.stat().st_ino, p.stat().st_mtime_ns) for k in expected for p in [out1 / k]}
    r = run(["--backup", str(backup), "--out", str(out1), "--no-open"], home, tmpd)
    check("run 2: exit 0, Copied 0, Skipped 21", r.returncode == 0 and "Copied: 0 (" in r.stdout
          and "Skipped (already saved): 21" in r.stdout, r.stdout + r.stderr)
    check("run 2: tree unchanged and no file was rewritten", tree(out1) == expected and
          ino == {k: (p.stat().st_ino, p.stat().st_mtime_ns) for k in expected for p in [out1 / k]})

    # 2b. the verified-copy report and the check mode (slice ZS-DEL1)
    check("report format: the Python reference gives the golden text that test_verify.js also holds",
          report_text(GOLDEN_ROWS) == GOLDEN)
    rep1 = out1 / REPORT
    check("run 1: the report exists, is mode 600 and equals the reference computed from the copied files",
          rep1.exists() and (rep1.stat().st_mode & 0o777) == 0o600
          and norm_report(rep1.read_text(encoding="utf-8")) == expected_report(expected),
          rep1.read_text(encoding="utf-8")[:400] if rep1.exists() else "missing")
    for want in ("Verified, identical to the backup: 21", "Checked against the backup (SHA-256): 21",
                 "Every copy was read again and matches the backup.", "Report: " + REPORT):
        check(f"run 1: says '{want}'", want in r0.stdout, r0.stdout)
    for key in ("dom_copies_no_password", "helper_when_finished", "helper_put_back_only", "helper_encrypt_again",
                "helper_terminal_off_again"):
        check(f"run 1: says the web page's safety sentence {key}", page_text(key) in r0.stdout, r0.stdout)
    check("run 1: nothing but the media tree and the report is in the folder (no part files)",
          sorted(p.name for p in out1.iterdir() if p.is_file()) == sorted([MARKER, REPORT]))
    check("run 2: the report is unchanged by a second run", norm_report(rep1.read_text(encoding="utf-8")) == expected_report(expected))
    rv = run(["--backup", str(backup), "--out", str(out1), "--verify", "--no-open"], home, tmpd)
    check("verify mode: exit 0, copies nothing, every file matches", rv.returncode == 0 and "Check only: nothing was copied." in rv.stdout
          and "Verified, identical to the backup: 21" in rv.stdout and "No copy found in the folder: 0" in rv.stdout and tree(out1) == expected,
          rv.stdout + rv.stderr)
    # a damaged copy: one byte changed, same size (so the size check alone would pass it)
    out2b = sandbox / "out2b"
    shutil.copytree(out1, out2b)
    dmg = out2b / f"{G}/{month(T1)}/{stamp(T1)}.jpg"
    raw = bytearray(dmg.read_bytes()); raw[3] ^= 1; dmg.write_bytes(bytes(raw))
    rd = run(["--backup", str(backup), "--out", str(out2b), "--verify", "--no-open"], home, tmpd)
    want_rows = [(k, len(v), hashlib.sha256(v).hexdigest()) for k, v in expected.items() if k != unicodedata.normalize("NFC", f"{G}/{month(T1)}/{stamp(T1)}.jpg")]
    check("damaged copy (one byte, same size): verify exits 1 and says one file differs and the copies are not proven",
          rd.returncode == 1 and "Different from the backup: 1" in rd.stdout and "Verified, identical to the backup: 20" in rd.stdout
          and "NOT every copy is proven" in rd.stdout and "Every copy was read again" not in rd.stdout, rd.stdout + rd.stderr)
    check("damaged copy: the damaged file is left out of the report", norm_report((out2b / REPORT).read_text(encoding="utf-8")) == report_text(want_rows))
    check("damaged copy: the helper did not repair or touch it", dmg.read_bytes() == bytes(raw))
    # a missing copy
    out2c = sandbox / "out2c"
    shutil.copytree(out1, out2c)
    gone = out2c / f"{G}/{month(T1)}/{stamp(T1)}.jpg"; gone.unlink()
    rm_ = run(["--backup", str(backup), "--out", str(out2c), "--verify", "--no-open"], home, tmpd)
    check("missing copy: verify exits 1 and says no copy was found for one file",
          rm_.returncode == 1 and "No copy found in the folder: 1" in rm_.stdout and "NOT every copy is proven" in rm_.stdout, rm_.stdout)
    check("missing copy: verify never creates the file", not gone.exists())
    # verify needs a folder; --verify with --dry-run is refused
    rn = run(["--backup", str(backup), "--out", str(sandbox / "no-such-folder"), "--verify", "--no-open"], home, tmpd)
    check("verify with no output folder: refused, nothing created", rn.returncode == 1 and not (sandbox / "no-such-folder").exists(), rn.stdout + rn.stderr)
    rb = run(["--backup", str(backup), "--out", str(out1), "--verify", "--dry-run"], home, tmpd)
    check("verify with --dry-run: refused with exit 2", rb.returncode == 2, rb.stdout + rb.stderr)
    # a dry run proves nothing, so it must not claim to
    # the output with a damaged copy must not leak names or file names either
    check("verify output holds no chat names, numbers or file names", not any(s_ in rd.stdout + rd.stderr + rv.stdout for s_ in SECRETS))

    # 2c. the names marker (slice ZS-NAMES-D): scheme 1 is written, a folder with none counts as scheme 1,
    # a scheme this version does not know is refused, a linked or unreadable marker is refused
    mk = out1 / MARKER
    check("names marker: written by run 1, owner-only, holds the scheme and no chat names",
          mk.is_file() and mk.read_text() == MARKER_TEXT and (mk.stat().st_mode & 0o777) == 0o600
          and not any(s_ in mk.read_text() for s_ in SECRETS) and not list(out1.glob(MARKER + "*.part")))
    mk_before = mk.stat().st_mtime_ns
    check("names marker: a second run leaves it as it is", mk.stat().st_mtime_ns == mk_before)
    out2m = sandbox / "out2m"
    shutil.copytree(out1, out2m); (out2m / MARKER).unlink()
    r = run(["--backup", str(backup), "--out", str(out2m), "--no-open"], home, tmpd)
    check("names marker: an earlier folder with no marker counts as scheme 1 (all skipped, marker added, nothing renamed)",
          r.returncode == 0 and "Skipped (already saved): 21" in r.stdout and (out2m / MARKER).read_text() == MARKER_TEXT
          and tree(out2m) == expected, r.stdout + r.stderr)
    out2n = sandbox / "out2n"
    shutil.copytree(out1, out2n); (out2n / MARKER).write_text("zimsaved names scheme=2\n")
    snap_n = tree(out2n)
    r = run(["--backup", str(backup), "--out", str(out2n), "--no-open"], home, tmpd)
    check("names marker: scheme 2 is refused with exit 1, nothing copied, marker untouched",
          r.returncode == 1 and "different version" in r.stderr and tree(out2n) == snap_n
          and (out2n / MARKER).read_text() == "zimsaved names scheme=2\n", r.stdout + r.stderr)
    out2o = sandbox / "out2o"
    shutil.copytree(out1, out2o); (out2o / MARKER).write_text("garbage\n")
    r = run(["--backup", str(backup), "--out", str(out2o), "--no-open"], home, tmpd)
    check("names marker: unreadable text is refused with exit 1", r.returncode == 1 and "cannot be read" in r.stderr, r.stdout + r.stderr)
    out2l = sandbox / "out2l"
    shutil.copytree(out1, out2l); (out2l / MARKER).unlink(); os.symlink(str(sandbox / "elsewhere"), str(out2l / MARKER))
    r = run(["--backup", str(backup), "--out", str(out2l), "--no-open"], home, tmpd)
    check("names marker: a link is refused with exit 1 and its target is not created",
          r.returncode == 1 and "link" in r.stderr and not (sandbox / "elsewhere").exists(), r.stdout + r.stderr)
    out2d = sandbox / "out2d"
    shutil.copytree(out1, out2d); (out2d / MARKER).unlink()
    run(["--backup", str(backup), "--out", str(out2d), "--dry-run", "--no-open"], home, tmpd)
    run(["--backup", str(backup), "--out", str(out2d), "--verify", "--no-open"], home, tmpd)
    check("names marker: a dry run and a check do not write it", not (out2d / MARKER).exists())

    # 3. dry run writes nothing
    out3 = sandbox / "out3"
    r = run(["--backup", str(backup), "--out", str(out3), "--no-open", "--dry-run"], home, tmpd)
    check("dry run: exit 0, says nothing was written, output folder not created",
          r.returncode == 0 and "Dry run: nothing was written." in r.stdout and not out3.exists()
          and "Would copy: 21 (" in r.stdout and "Verified" not in r.stdout, r.stdout + r.stderr)

    # 4. an existing different file is kept, the new one gets a numbered name
    out4 = sandbox / "out4"; target = out4 / f"{G}/{month(T1)}/{stamp(T1)}.jpg"
    target.parent.mkdir(parents=True); target.write_bytes(b"the person's own file")
    r = run(["--backup", str(backup), "--out", str(out4), "--no-open"], home, tmpd)
    t4 = tree(out4)
    check("existing different file: kept untouched", target.read_bytes() == b"the person's own file", r.stdout + r.stderr)
    base4 = f"{G}/{month(T1)}/{stamp(T1)}"
    check("existing different file: the backup's copies sit beside it under numbered names",
          t4.get(unicodedata.normalize("NFC", base4 + " (2).jpg")) == body(1)
          and t4.get(unicodedata.normalize("NFC", base4 + " (2) (2).jpg")) == body(2), sorted(t4))
    r2 = run(["--backup", str(backup), "--out", str(out4), "--no-open"], home, tmpd)
    check("existing different file: a re-run copies nothing more", "Copied: 0 (" in r2.stdout and tree(out4) == t4, r2.stdout)

    # 5. started by pipe: the script arrives on standard input
    out5 = sandbox / "out5"
    r = subprocess.run([ZSH, "-s", "--", "--backup", str(backup), "--out", str(out5), "--no-open"],
                       input=HELPER.read_text(), capture_output=True, text=True, timeout=120, env=env_for(home, tmpd))
    check("piped from stdin: same output tree", r.returncode == 0 and tree(out5) == expected, r.stdout + r.stderr)

    # 6. encrypted backup: clean stop
    variants = [("xml", False)] + ([("binary", True)] if has_plutil else [])
    for label, binary in variants:
        enc, _ = build_backup(sandbox / f"enc-{label}" / "DEVICE-E", sandbox, encrypted=True, binary_plist=binary)
        out6 = sandbox / f"out6-{label}"
        r = run(["--backup", str(enc), "--out", str(out6), "--no-open"], home, tmpd)
        check(f"encrypted ({label} plist): stops with exit 4 and explains how to make an unencrypted backup",
              r.returncode == 4 and "encrypted backup" in r.stderr and "Encrypt local backup" in r.stderr
              and not out6.exists(), r.stdout + r.stderr)
        check(f"encrypted ({label} plist): names the browser tool and the way back",
              "browser tool" in r.stderr and "Turn the box on again afterwards." in r.stderr
              and page_text("helper_terminal_off_again") in r.stderr, r.stderr)
    check("encrypted: no temporary folder left behind", leftovers(tmpd) == [])

    # 7. no chat-app data in the backup
    nowa, _ = build_backup(sandbox / "nowa" / "DEVICE-N", sandbox, with_chat_app=False)
    r = run(["--backup", str(nowa), "--out", str(sandbox / "out7"), "--no-open"], home, tmpd)
    check("backup without chat-app data: plain message, exit 1", r.returncode == 1 and "no chat-app data" in r.stderr, r.stderr)

    # 7b. the advice stays true when nothing is saved: media blobs gone, then no media rows at all
    empty, _ = build_backup(sandbox / "empty" / "DEVICE-0", sandbox)
    where = "domain = 'AppDomainGroup-group.net.whatsapp.WhatsApp.shared' AND flags = 1 AND relativePath NOT LIKE '%ChatStorage%'"
    db = sqlite3.connect(empty / "Manifest.db")
    for (fid,) in db.execute(f"SELECT fileID FROM Files WHERE {where}").fetchall():
        (empty / fid[:2] / fid).unlink(missing_ok=True)
    r = run(["--backup", str(empty), "--out", str(sandbox / "out7b"), "--no-open"], home, tmpd)
    check("nothing saved: says how to put the settings back, not that saved copies exist",
          "Copied: 0 (" in r.stdout and page_text("helper_when_finished") in r.stdout
          and page_text("dom_copies_no_password") not in r.stdout, r.stdout + r.stderr)
    db.execute(f"DELETE FROM Files WHERE {where}"); db.commit(); db.close()
    r = run(["--backup", str(empty), "--out", str(sandbox / "out7c"), "--no-open"], home, tmpd)
    check("no media found: says how to put the settings back",
          r.returncode == 0 and "No media files were found" in r.stdout
          and page_text("helper_encrypt_again") in r.stdout and page_text("helper_terminal_off_again") in r.stdout,
          r.stdout + r.stderr)

    # 8. free space check
    out8 = sandbox / "out8"
    r = run(["--backup", str(backup), "--out", str(out8), "--no-open"], home, tmpd, WA_SAVER_TEST_FREE_KB="1")
    check("too little free space: exit 5, plain message, nothing created",
          r.returncode == 5 and "not enough free space" in r.stderr and not out8.exists(), r.stdout + r.stderr)

    # 9. unreadable folder (a permissions stand-in for a missing Full Disk Access grant)
    if os.geteuid() == 0:
        skip("unreadable folder case", "running as root, permissions do not apply")
    else:
        locked = sandbox / "locked"; locked.mkdir(); locked.chmod(0)
        r = run(["--backup", str(locked), "--out", str(sandbox / "out9"), "--no-open"], home, tmpd)
        locked.chmod(0o755)
        check("unreadable folder: one plain sentence about Full Disk Access, exit 3",
              r.returncode == 3 and "Full Disk Access" in r.stderr and "Turn Terminal off there again" in r.stderr and len(r.stderr.strip().splitlines()) == 1,
              r.stdout + r.stderr)
    r = run(["--backup", str(sandbox / "no-such-folder"), "--out", str(sandbox / "out9b"), "--no-open"], home, tmpd)
    check("missing folder: says it was not found", r.returncode == 1 and "not found" in r.stderr, r.stderr)

    # 10. default backup (newest) and default output folder, under a fake home
    fh = sandbox / "fakehome"; root = fh / "Library" / "Application Support" / "MobileSync" / "Backup"
    old, _ = build_backup(root / "OLD", sandbox, with_chat_app=False)
    shutil.copytree(backup, root / "NEW")
    now = time.time(); os.utime(root / "OLD", (now - 5000, now - 5000)); os.utime(root / "NEW", (now, now))
    r = run(["--no-open"], fh, tmpd)
    dflt = fh / "Pictures" / "Zimsaved"
    check("defaults: newest backup read, copied to ~/Pictures/Zimsaved", r.returncode == 0 and tree(dflt) == expected
          and not (fh / "Pictures" / "WhatsApp Saved").exists() and "earlier run" not in r.stdout, r.stdout + r.stderr)

    # 10b. a folder from an older version (ZS-NAME): kept in use, nothing moved, earlier copies skipped
    fh2 = sandbox / "fakehome2"; root2 = fh2 / "Library" / "Application Support" / "MobileSync" / "Backup"
    shutil.copytree(backup, root2 / "NEW")
    oldf = fh2 / "Pictures" / "WhatsApp Saved"; oldf.mkdir(parents=True)
    r = run(["--no-open"], fh2, tmpd)
    check("older folder only: it is used (not the new name), same files as a fresh run, and the user is told",
          r.returncode == 0 and tree(oldf) == expected and not (fh2 / "Pictures" / "Zimsaved").exists()
          and "already have from an earlier run" in r.stdout, r.stdout + r.stderr)
    r = run(["--no-open"], fh2, tmpd)
    check("older folder, second run: every file skipped as already saved, nothing copied twice",
          r.returncode == 0 and "Copied: 0 " in r.stdout and f"Skipped (already saved): {len(expected)}" in r.stdout
          and tree(oldf) == expected, r.stdout + r.stderr)
    fh3 = sandbox / "fakehome3"; root3 = fh3 / "Library" / "Application Support" / "MobileSync" / "Backup"
    shutil.copytree(backup, root3 / "NEW")
    (fh3 / "Pictures" / "WhatsApp Saved").mkdir(parents=True); (fh3 / "Pictures" / "WhatsApp Saved" / "keep.txt").write_text("mine")
    (fh3 / "Pictures" / "Zimsaved").mkdir()
    r = run(["--no-open"], fh3, tmpd)
    check("both folders exist: the new one is used, the older one is untouched, and the user is told",
          r.returncode == 0 and tree(fh3 / "Pictures" / "Zimsaved") == expected
          and [p.name for p in (fh3 / "Pictures" / "WhatsApp Saved").iterdir()] == ["keep.txt"]
          and "left as it is" in r.stdout, r.stdout + r.stderr)

    # 11. Ctrl-C: the private folder is removed
    ctmp = sandbox / "ctmp"; ctmp.mkdir()
    p = subprocess.Popen([ZSH, str(HELPER), "--backup", str(backup), "--out", str(sandbox / "out11"), "--no-open"],
                         env=env_for(home, ctmp, WA_SAVER_TEST_SLEEP="60"), stdout=subprocess.PIPE, stderr=subprocess.PIPE,
                         stdin=subprocess.DEVNULL, start_new_session=True,
                         preexec_fn=lambda: signal.signal(signal.SIGINT, signal.SIG_DFL))
    seen = False
    for _ in range(150):
        d = work_dirs(ctmp)
        if d and (d[0] / "ChatStorage.sqlite").exists(): seen = True; break
        time.sleep(0.1)
    mode = oct((work_dirs(ctmp) or [ctmp])[0].stat().st_mode & 0o777)
    os.killpg(p.pid, signal.SIGINT)
    try: rc = p.wait(timeout=20)
    except subprocess.TimeoutExpired: os.killpg(p.pid, signal.SIGKILL); rc = None
    check("Ctrl-C: private folder existed with mode 700 while running", seen and mode == "0o700", (seen, mode))
    check("Ctrl-C: helper stops with 130 and removes the private folder, output folder not created",
          rc == 130 and leftovers(ctmp) == [] and not (sandbox / "out11").exists(), (rc, leftovers(ctmp)))

    # 11a. terminate (SIGTERM): the private folder is removed too, and its parent is owner-only
    ttmp = sandbox / "ttmp"; ttmp.mkdir()
    p = subprocess.Popen([ZSH, str(HELPER), "--backup", str(backup), "--out", str(sandbox / "out11t"), "--no-open"],
                         env=env_for(home, ttmp, WA_SAVER_TEST_SLEEP="60"), stdout=subprocess.PIPE, stderr=subprocess.PIPE,
                         stdin=subprocess.DEVNULL, start_new_session=True)
    seen = False
    for _ in range(150):
        d = work_dirs(ttmp)
        if d and (d[0] / "ChatStorage.sqlite").exists(): seen = True; break
        time.sleep(0.1)
    parents = list(ttmp.glob("zimsaved-private-*"))
    pmode = oct(parents[0].stat().st_mode & 0o777) if parents else None
    os.killpg(p.pid, signal.SIGTERM)
    try: rc = p.wait(timeout=20)
    except subprocess.TimeoutExpired: os.killpg(p.pid, signal.SIGKILL); rc = None
    check("terminate: the copy of the chat database sat in a parent folder with mode 700 while running", seen and pmode == "0o700", (seen, pmode))
    check("terminate: helper stops with 143 and removes the private folder",
          rc == 143 and leftovers(ttmp) == [] and not (sandbox / "out11t").exists(), (rc, leftovers(ttmp)))

    # 11b. owner-only permissions, and the sweep of stale private folders (ZS-P3)
    stmp = sandbox / "stmp"; stmp.mkdir()
    old_d = stmp / "wa-saver.OLDOLD01"; old_d.mkdir(); (old_d / "ChatStorage.sqlite").write_bytes(b"x")
    old_n = stmp / (PREFIX + "OLDNEW01"); old_n.mkdir(); (old_n / "ChatStorage.sqlite").write_bytes(b"x")
    new_d = stmp / "wa-saver.NEWNEW01"; new_d.mkdir()
    keep_f = stmp / "wa-saver.FILE0001"; keep_f.write_bytes(b"x")
    target = sandbox / "sweep-target"; target.mkdir(); (target / "keep.txt").write_bytes(b"x")
    link = stmp / "wa-saver.LINK0001"; link.symlink_to(target)
    t_old = time.time() - 3 * 3600
    os.utime(old_d, (t_old, t_old)); os.utime(old_n, (t_old, t_old)); os.utime(keep_f, (t_old, t_old)); os.utime(target, (t_old, t_old))
    out11b = sandbox / "out11b"
    r = run(["--backup", str(backup), "--out", str(out11b), "--no-open"], home, stmp)
    check("sweep: a stale private folder (over an hour old, old or new name) is removed at start", r.returncode == 0 and not old_d.exists() and not old_n.exists(),
          r.stdout + r.stderr)
    check("sweep: a recent folder, a plain file and a link are left alone",
          new_d.exists() and keep_f.exists() and link.is_symlink() and (target / "keep.txt").exists())
    check("sweep: this run's own folder is gone after success",
          leftovers(stmp) == ["wa-saver.FILE0001", "wa-saver.LINK0001", "wa-saver.NEWNEW01"], leftovers(stmp))
    files = [q for q in out11b.rglob("*") if q.is_file()]
    dirs = [out11b] + [q for q in out11b.rglob("*") if q.is_dir()]
    fm = sorted({oct(q.stat().st_mode & 0o777) for q in files}); dm = sorted({oct(q.stat().st_mode & 0o777) for q in dirs})
    check("permissions: every saved file is 600 and every folder 700 (owner only)",
          files and fm == ["0o600"] and dm == ["0o700"], (fm, dm, len(files)))
    check("permissions: no stray .part file is left", not list(out11b.rglob(".wa-saver.*.part")))
    # a failed run (bad output path) also leaves no private folder behind
    ftmp = sandbox / "ftmp"; ftmp.mkdir()
    blocker = sandbox / "blocker"; blocker.write_bytes(b"x")
    r = run(["--backup", str(backup), "--out", str(blocker), "--no-open"], home, ftmp)
    check("failure: a failed run leaves no private folder", r.returncode != 0 and leftovers(ftmp) == [], (r.returncode, leftovers(ftmp)))

    # 12. the wrapper passes arguments to the script from its own folder
    r = subprocess.run([ZSH, str(WRAPPER), "--help"], capture_output=True, text=True, timeout=60,
                       env=env_for(home, tmpd), stdin=subprocess.DEVNULL)
    check("wrapper: runs the script next to it (--help)", r.returncode == 0 and "Usage: save-media.sh" in r.stdout,
          r.stdout + r.stderr)

    # 12b. WAL mode with the -wal file absent, missing or damaged (ZS-B7)
    wtxt = {k: web_text(k) for k in ("absent", "damaged")}
    check("WAL texts: both warning texts were found in progress.js", all(wtxt.values()), wtxt)
    check("WAL present: no warning on the normal fixture", wtxt["absent"] not in r0.stdout and wtxt["damaged"] not in r0.stdout)
    for case, key, label in (("absent", "absent", "listed nowhere"), ("file-missing", "damaged", "listed but its file is missing"),
                             ("damaged", "damaged", "bad header"), ("cut-short", "damaged", "last frame cut short")):
        wb, _ = build_backup(sandbox / "Backup" / ("WAL-" + case), sandbox, binary_plist=False, wal=case)
        rw = run(["--backup", str(wb), "--out", str(sandbox / ("outw-" + case)), "--no-open"], home, tmpd)
        other = "damaged" if key == "absent" else "absent"
        # The fixture keeps its tables only in the WAL, so without it the helper then stops with its
        # layout message; the warning must come first, once, in the web page's words.
        check(f"WAL {label}: the helper says the web page's text, exactly once, before anything else",
              rw.stdout.count(wtxt[key]) == 1 and wtxt[other] not in rw.stdout
              and rw.stdout.startswith(wtxt[key]), rw.stdout + rw.stderr)
        check(f"WAL {label}: no private temporary folder left", leftovers(tmpd) == [], leftovers(tmpd))

    # 13. option errors
    r = run(["--bogus"], home, tmpd)
    check("unknown option: exit 2", r.returncode == 2, r.stderr)

    check("no private temporary folder left behind by any run (success, failure or stop)", leftovers(tmpd) == [], leftovers(tmpd))

    # 14. last: the backup is unchanged, byte for byte and listing for listing
    after = snapshot(backup)
    check("backup folder unchanged after every run (listing, sizes, modes, times, SHA-256, xattr)", after == before,
          [k for k in set(before[0]) | set(after[0]) if before[0].get(k) != after[0].get(k)][:5])
    check("backup folder has no new -wal, -shm or other file beside Manifest.db",
          sorted(os.listdir(backup)) == sorted(k for k in before[0] if "/" not in k))

if __name__ == "__main__":
    main()
    failed = [n for n, ok, _ in results if not ok]
    print(f"\n{len(results) - len(failed)} passed, {len(failed)} failed, {len(skips)} skipped")
    for what, why in skips: print(f"  skipped {what}: {why}")
    sys.exit(1 if failed else 0)
