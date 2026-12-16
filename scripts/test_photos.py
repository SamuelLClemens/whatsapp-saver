#!/usr/bin/env python3
"""Tests for helper/add-to-photos.sh (Python 3 standard library only).

Builds a synthetic "saved folder" from INVENTED chats in a temporary folder and runs the script against
a FAKE osascript (a small program the test writes) that records its arguments and standard input. The
real osascript is never pointed at Photos. No real data is used anywhere.

Cases: no yes means no call; --test cap and album; full mode sends every photo and video once; other
file types and links are never sent; the AppleScript source is byte-identical whatever the names are;
the ledger stops a second run; a failed batch keeps the finished batches; the Automation error (-1743)
prints the settings path; the summary has counts only; a symlinked chat folder is refused; Ctrl-C; a
compile-only check of the real AppleScript with osacompile (skipped where it is absent).

Run: python3 -I scripts/test_photos.py
"""
import os, shutil, signal, subprocess, sys, tempfile, time
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
SCRIPT = ROOT / "helper" / "add-to-photos.sh"
WRAPPER = ROOT / "helper" / "Add To Photos.command"
ZSH = shutil.which("zsh")

results, skips = [], []

def check(name, ok, detail=""):
    results.append((name, bool(ok), detail))
    print(("PASS  " if ok else "FAIL  ") + name + ("" if ok else "  :: " + str(detail)[:600]))

def skip(what, why):
    skips.append((what, why))
    print(f"SKIP  {what}: {why}")

CHATS = ["Garden Club", "O'Brien \"Q\"", "back\\slash", "Zoe \U0001F33B", "-dash lead",
         '" & (do shell script "id") & "', "Zed"]
FILES = [  # (relative file name inside a chat, is it a photo or video)
    ("2024-03/2024-03-15 10.20.30.jpg", True), ("2024-03/2024-03-15 10.20.30 (2).JPG", True),
    ("2024-04/2024-04-02 08.00.01.mp4", True), ("2024-04/2024-04-02 08.00.05.heic", True),
    ("2024-04/2024-04-02 08.00.09.opus", False), ("2024-05/2024-05-09 12.12.12.pdf", False),
    ("2024-05/2024-05-09 12.12.13.mov", True),
]

def build(base):
    """Make a saved folder. Returns (folder, expected media paths, all chat/file name strings)."""
    saved = base / "Saved"; saved.mkdir()
    media, names = set(), set()
    n = 0
    for c in CHATS:
        names.add(c)
        for rel, is_media in FILES:
            if c == "Zed" and not rel.endswith(("jpg", "mp4")):
                continue
            p = saved / c / rel
            p.parent.mkdir(parents=True, exist_ok=True)
            n += 1
            p.write_bytes(f"invented-{n}".encode() * (n + 2))
            names.add(p.name)
            if is_media: media.add(str(p))
    (saved / ".zimsaved-names").write_text("zimsaved names scheme=1\n")           # names marker (ZS-NAMES-D): never imported, never counted
    (saved / "Garden Club" / ".hidden.jpg").write_bytes(b"x")                 # hidden: never sent
    outside = base / "outside"; outside.mkdir()
    (outside / "leak.jpg").write_bytes(b"leak" * 5)
    os.symlink(outside / "leak.jpg", saved / "Garden Club" / "2024-03" / "link.jpg")   # file link
    os.symlink(outside, saved / "Linked Chat")                                  # chat folder link
    (saved / "loose.jpg").write_bytes(b"loose")                                 # not inside a chat folder
    names.update({"leak.jpg", "link.jpg", "Linked Chat", "loose.jpg"})
    return saved, {str(Path(m).resolve()) for m in media}, names

FAKE = r'''#!{py}
import os, signal, sys, time
signal.signal(signal.SIGINT, signal.SIG_DFL)
log = os.environ["FAKE_LOG"]
mode = os.environ.get("FAKE_MODE", "ok")
n = len([f for f in os.listdir(log) if f.endswith(".args")]) + 1
open(os.path.join(log, "%03d.args" % n), "wb").write(b"\0".join(a.encode("utf-8", "surrogateescape") for a in sys.argv[1:]))
open(os.path.join(log, "%03d.stdin" % n), "wb").write(sys.stdin.buffer.read())
if mode == "sleep":
    time.sleep(60)
if mode == "auth" or (mode == "fail2" and n == 2):
    sys.stderr.write("execution error: Not authorized to send Apple events to Photos. (-1743)\n" if mode == "auth"
                     else "execution error: something broke (-1708)\n")
    sys.exit(1)
print(len(sys.argv) - 4)
'''

def calls(log):
    out = []
    for a in sorted(Path(log).glob("*.args")):
        parts = a.read_bytes().split(b"\0")
        parts = [p.decode("utf-8", "surrogateescape") for p in parts]
        out.append({"album": parts[1], "folder": parts[2], "skip": parts[3], "files": parts[4:],
                    "stdin": a.with_suffix(".stdin").read_bytes()})
    return out

class Env:
    def __init__(self, base):
        self.base = base
        self.tmp = base / "tmp"; self.tmp.mkdir()
        self.home = base / "home"; self.home.mkdir()
        self.fake = base / "fake-osascript"
        self.fake.write_text(FAKE.format(py=sys.executable)); self.fake.chmod(0o755)
        self.n = 0
    def fresh_log(self):
        self.n += 1
        d = self.base / f"log{self.n}"; d.mkdir(); return d
    def env(self, log, **extra):
        e = {"PATH": os.environ.get("PATH", "/usr/bin:/bin"), "HOME": str(self.home), "TMPDIR": str(self.tmp),
             "WA_SAVER_OSASCRIPT": str(self.fake), "FAKE_LOG": str(log)}
        e.update(extra); return e
    def run(self, saved, args, log, answer="yes", **extra):
        env = self.env(log, **extra)
        if answer is not None: env["WA_SAVER_TEST_ANSWER"] = answer
        return subprocess.run([ZSH, str(SCRIPT), "--folder", str(saved), *args], capture_output=True, text=True,
                              timeout=120, env=env, stdin=subprocess.DEVNULL, start_new_session=True)

def leftovers(tmp): return sorted(p.name for p in Path(tmp).glob("wa-photos.*"))

def applescript_text():
    src = SCRIPT.read_text(encoding="utf-8").split("\n")
    a = next(i for i, l in enumerate(src) if "<<'ASEOF'" in l)
    b = next(i for i, l in enumerate(src) if l == "ASEOF")
    return "\n".join(src[a + 1:b]) + "\n"

def run_all(base):
    E = Env(base)
    def fresh_build(name):
        d = base / name; d.mkdir()
        return build(d)
    saved, media, names = build(base)
    # Same tree, a copy without the hostile chat names, to compare the AppleScript source sent.
    benign = base / "benign"; benign.mkdir()
    (benign / "Plain Chat" / "2024-03").mkdir(parents=True)
    (benign / "Plain Chat" / "2024-03" / "2024-03-15 10.20.30.jpg").write_bytes(b"p")

    # 1. no yes: zero calls, exit 0, for several answers and for no terminal at all
    for ans in ("no", "", "yess", None):
        log = E.fresh_log(); r = E.run(saved, [], log, answer=ans)
        check(f"answer {ans!r}: zero calls to osascript, exit 0, says nothing was imported",
              r.returncode == 0 and calls(log) == [] and "Nothing was imported" in r.stdout, (r.returncode, r.stderr))
    check("no ledger and no leftover after a refused run",
          not (saved / ".wa-saver-ledger.txt").exists() and leftovers(E.tmp) == [])

    # 2. the default run prints the warnings and the counts before asking
    log = E.fresh_log(); r = E.run(saved, [], log, answer="no")
    check("warnings: storage (5 GB, iCloud) and duplicates (Apply to all) are printed",
          "5 GB" in r.stdout and "iCloud" in r.stdout and "Apply to all" in r.stdout and "duplicate" in r.stdout.lower(), r.stdout)
    check("counts: items to import and not-a-photo count are printed",
          f"Photos and videos to import: {len(media)} " in r.stdout and "Not a photo or video (left alone): " in r.stdout, r.stdout)

    # 3. --test
    log = E.fresh_log(); r = E.run(saved, ["--test"], log)
    c = calls(log); sent = [f for x in c for f in x["files"]]
    check("--test: exit 0, at most 5 files, all in one album named 'Zimsaved (test)', no folder",
          r.returncode == 0 and 0 < len(sent) <= 5 and {x["album"] for x in c} == {"Zimsaved (test)"}
          and {x["folder"] for x in c} == {""}, (r.returncode, len(sent), r.stderr))
    check("--test: only photos and videos, each real", set(sent) <= media, set(sent) - media)
    check("--test writes no ledger", not (saved / ".wa-saver-ledger.txt").exists())
    log = E.fresh_log(); r = E.run(saved, ["--test", "--batch-size", "2"], log)
    sent = [f for x in calls(log) for f in x["files"]]
    check("--test with batch size 2: still at most 5 files in total, three calls", len(sent) == 5 and len(calls(log)) == 3, (len(sent), len(calls(log))))

    # 4. full mode
    log = E.fresh_log(); r = E.run(saved, ["--batch-size", "3"], log)
    c = calls(log); sent = [f for x in c for f in x["files"]]
    check("full: exit 0 and every photo and video sent exactly once across the batches",
          r.returncode == 0 and sorted(sent) == sorted(media) and len(sent) == len(set(sent)), (r.returncode, len(sent), len(media), r.stderr))
    check("full: folder 'Zimsaved', duplicate check on (skip false), at most 3 files per call",
          {x["folder"] for x in c} == {"Zimsaved"} and {x["skip"] for x in c} == {"false"} and max(len(x["files"]) for x in c) <= 3)
    # 4b. a saved folder from an older version keeps its Photos folder name; the default folder follows the same rule
    legacy = base / "legacy-home"; (legacy / "Pictures").mkdir(parents=True)
    shutil.copytree(saved, legacy / "Pictures" / "WhatsApp Saved", symlinks=True, ignore=shutil.ignore_patterns(".wa-saver*"))
    log = E.fresh_log(); e = E.env(log, WA_SAVER_TEST_ANSWER="yes", HOME=str(legacy))
    r = subprocess.run([ZSH, str(SCRIPT), "--batch-size", "50"], capture_output=True, text=True, timeout=120, env=e,
                       stdin=subprocess.DEVNULL, start_new_session=True)
    c2 = calls(log)
    check("older folder only: default folder is ~/Pictures/WhatsApp Saved and its Photos folder name is kept",
          r.returncode == 0 and c2 and {x["folder"] for x in c2} == {"WhatsApp Saved"}, (r.returncode, r.stdout, r.stderr))
    (legacy / "Pictures" / "Zimsaved").mkdir()
    log = E.fresh_log(); e = E.env(log, WA_SAVER_TEST_ANSWER="yes", HOME=str(legacy))
    r = subprocess.run([ZSH, str(SCRIPT)], capture_output=True, text=True, timeout=120, env=e, stdin=subprocess.DEVNULL, start_new_session=True)
    check("both folders exist: the new default is used and finds no photos in it (exit 4); nothing is sent",
          r.returncode == 4 and not calls(log), (r.returncode, r.stdout, r.stderr))

    albums = {x["album"] for x in c}
    check("full: albums equal the chat folders that hold photos or videos",
          albums == set(CHATS), (sorted(albums), CHATS))
    check("non-media files, hidden files, links and loose files are never sent",
          not any(f.endswith((".opus", ".pdf")) or "/.hidden" in f or "link.jpg" in f or "leak.jpg" in f or f.endswith("/loose.jpg")
                  or "Linked Chat" in f for f in sent), [f for f in sent if "opus" in f or "pdf" in f])
    check("all file arguments are absolute paths inside the saved folder",
          all(f.startswith(str(saved.resolve()) + "/") and ".." not in f.split("/") for f in sent))
    out = r.stdout + r.stderr
    leak = [n for n in names if n in out]
    check("summary: counts only, no chat name and no file name in the output", not leak, leak)
    ledger = saved / ".wa-saver-ledger.txt"
    lines = ledger.read_text(encoding="utf-8").splitlines() if ledger.exists() else []
    check("ledger: one line per imported file (relative path, tab, size), name starts with .wa-saver-",
          len(lines) == len(media) and all(len(l.split("\t")) == 2 and l.split("\t")[1].isdigit() for l in lines), len(lines))
    check("ledger: owner-only (mode 600)", ledger.exists() and oct(ledger.stat().st_mode & 0o777) == "0o600")
    check("no temporary ledger or private folder left behind",
          not list(saved.glob(".wa-saver-*.part")) and leftovers(E.tmp) == [])
    # AppleScript source byte-identical across runs with hostile and benign names
    log2 = E.fresh_log(); E.run(benign, [], log2)
    srcs = {x["stdin"] for x in c} | {x["stdin"] for x in calls(log2)}
    check("AppleScript source is byte-identical in every call, hostile names or not", len(srcs) == 1, len(srcs))
    src = next(iter(srcs))
    check("the source equals the fixed constant in the script",
          src.decode("utf-8") == applescript_text() or src.decode("utf-8").rstrip("\n") == applescript_text().rstrip("\n"))
    check("no chat name reaches the AppleScript source",
          all(n.encode("utf-8") not in src for n in CHATS if len(n) > 4 and n not in applescript_text()))
    check("the AppleScript-looking chat name arrives only as an argument, once as an album",
          sum(1 for x in c if x["album"] == '" & (do shell script "id") & "') >= 1)

    # 5. second run sends nothing
    log = E.fresh_log(); r = E.run(saved, [], log)
    check("second run: nothing sent, exit 0, says nothing new", r.returncode == 0 and calls(log) == [] and "Nothing new" in r.stdout, r.stdout)
    # a file that changed size is imported again
    victim = next(iter(sorted(media)))
    Path(victim).write_bytes(b"changed size here")
    log = E.fresh_log(); r = E.run(saved, [], log)
    sent = [f for x in calls(log) for f in x["files"]]
    check("a file whose size changed is sent again, only that one", sent == [victim], sent)

    # 6. option --allow-duplicates
    s2 = base / "dupcase"; s2.mkdir(); (s2 / "A").mkdir(); (s2 / "A" / "2024-01-01 00.00.00.jpg").write_bytes(b"1")
    log = E.fresh_log(); E.run(s2, ["--allow-duplicates"], log)
    check("--allow-duplicates passes skip=true", {x["skip"] for x in calls(log)} == {"true"})

    # 7. failed batch 2 keeps batch 1
    s3, media3, _ = fresh_build("case3")
    log = E.fresh_log(); r = E.run(s3, ["--batch-size", "2"], log, FAKE_MODE="fail2")
    c = calls(log)
    led = (s3 / ".wa-saver-ledger.txt").read_text(encoding="utf-8").splitlines() if (s3 / ".wa-saver-ledger.txt").exists() else []
    first = {str(Path(f).relative_to(s3.resolve())) for f in c[0]["files"]} if c else set()
    check("failed batch 2: exit 6, exactly two calls, ledger holds batch 1 only",
          r.returncode == 6 and len(c) == 2 and {l.split("\t")[0] for l in led} == first and len(led) == 2, (r.returncode, len(c), len(led), r.stdout))
    check("failed batch: says how many are done and that running again continues; no names printed",
          "Imported so far: 2 of" in r.stdout and "again" in r.stdout and not [n for n in names if n in r.stdout + r.stderr])
    log = E.fresh_log(); r = E.run(s3, ["--batch-size", "2"], log)
    sent_after = [f for x in calls(log) for f in x["files"]]
    check("running again continues: the rest is sent, none of batch 1 twice",
          r.returncode == 0 and len(sent_after) == len(media3) - 2 and not set(sent_after) & set(c[0]["files"]), (r.returncode, len(sent_after)))

    # 8. Automation refused
    s4, _, _ = fresh_build("case4")
    log = E.fresh_log(); r = E.run(s4, [], log, FAKE_MODE="auth")
    check("Automation error -1743: exit 3 and the exact settings path is printed",
          r.returncode == 3 and "System Settings, Privacy and Security, Automation" in r.stderr and "Terminal" in r.stderr
          and "Photos" in r.stderr and len(calls(log)) == 1, (r.returncode, r.stderr))
    check("Automation error: nothing recorded in the ledger", not (s4 / ".wa-saver-ledger.txt").exists())

    # 9. symlinked chat folder escape, and a link to a folder inside a chat
    s5 = base / "case5"; s5.mkdir(); out5 = base / "esc"; out5.mkdir(); (out5 / "x.jpg").write_bytes(b"x")
    os.symlink(out5, s5 / "Evil"); (s5 / "Ok" / "2024-01").mkdir(parents=True); (s5 / "Ok" / "2024-01" / "2024-01-01 00.00.00.jpg").write_bytes(b"ok")
    os.symlink(out5, s5 / "Ok" / "2024-01" / "dirlink")
    log = E.fresh_log(); r = E.run(s5, [], log)
    sent = [f for x in calls(log) for f in x["files"]]
    check("symlinked chat folder and symlinked sub-folder are refused, only the real file is sent",
          r.returncode == 0 and len(sent) == 1 and "x.jpg" not in " ".join(sent), (sent, r.stdout))

    # 10. failures before any call
    r = E.run(base / "does-not-exist", [], E.fresh_log())
    check("saved folder missing: exit 1, clear message", r.returncode == 1 and "saved folder was not found" in r.stderr, r.stderr)
    empty = base / "empty"; empty.mkdir(); (empty / "C").mkdir(); (empty / "C" / "a.pdf").write_bytes(b"1")
    log = E.fresh_log(); r = E.run(empty, [], log)
    check("nothing to import: exit 4, no call", r.returncode == 4 and calls(log) == [] and "No photos or videos" in r.stdout, (r.returncode, r.stdout))
    env = E.env(E.fresh_log(), WA_SAVER_OSASCRIPT=str(base / "no-such-program"), WA_SAVER_TEST_ANSWER="yes")
    r = subprocess.run([ZSH, str(SCRIPT), "--folder", str(saved)], capture_output=True, text=True, env=env, stdin=subprocess.DEVNULL, timeout=60)
    check("osascript missing: exit 5, clear message", r.returncode == 5 and "osascript" in r.stderr, (r.returncode, r.stderr))
    r = E.run(saved, ["--bogus"], E.fresh_log())
    check("unknown option: exit 2", r.returncode == 2, r.returncode)
    r = E.run(saved, ["--batch-size", "0"], E.fresh_log())
    check("batch size 0 refused: exit 2", r.returncode == 2, r.returncode)
    r = E.run(saved, ["--help"], E.fresh_log())
    check("--help prints usage, exit 0", r.returncode == 0 and "Usage: add-to-photos.sh" in r.stdout)

    # 11. Ctrl-C leaves nothing half-written
    s6, _, _ = fresh_build("case6")
    log = E.fresh_log()
    env = E.env(log, FAKE_MODE="sleep", WA_SAVER_TEST_ANSWER="yes")
    p = subprocess.Popen([ZSH, str(SCRIPT), "--folder", str(s6)], env=env, stdout=subprocess.PIPE, stderr=subprocess.PIPE,
                         stdin=subprocess.DEVNULL, start_new_session=True,
                         preexec_fn=lambda: signal.signal(signal.SIGINT, signal.SIG_DFL))
    seen = False
    for _ in range(200):
        if list(Path(log).glob("*.args")): seen = True; break
        time.sleep(0.1)
    os.killpg(p.pid, signal.SIGINT)
    try: rc = p.wait(timeout=20)
    except subprocess.TimeoutExpired: os.killpg(p.pid, signal.SIGKILL); rc = None
    check("Ctrl-C during a batch: exit 130, no private folder, no ledger, no temporary file",
          seen and rc == 130 and leftovers(E.tmp) == [] and not (s6 / ".wa-saver-ledger.txt").exists()
          and not list(s6.glob(".wa-saver-*")), (seen, rc, leftovers(E.tmp)))

    # 12. wrapper
    r = subprocess.run([ZSH, str(WRAPPER), "--help"], capture_output=True, text=True, timeout=60,
                       env=E.env(E.fresh_log()), stdin=subprocess.DEVNULL)
    check("wrapper: runs the script next to it (--help)", r.returncode == 0 and "Usage: add-to-photos.sh" in r.stdout, r.stdout + r.stderr)
    mode = subprocess.run(["git", "ls-files", "-s", "--", str(WRAPPER)], capture_output=True, text=True, cwd=ROOT).stdout
    check("wrapper and script are executable on disk", os.access(WRAPPER, os.X_OK) and os.access(SCRIPT, os.X_OK))
    if mode.strip():
        check("wrapper is committed as mode 100755", mode.startswith("100755"), mode)
    else:
        skip("committed mode of the wrapper", "not tracked by git yet")

    # 13. the script contains no network command and no eval of any kind
    text = SCRIPT.read_text(encoding="utf-8")
    import re
    check("script has no network command and no eval",
          not re.search(r"(?<![\w-])(curl|wget|nc|ncat|ssh|scp|sftp|ftp|telnet|socat|eval)(?![\w-])|/dev/(tcp|udp)", text))
    check("script has no em dash", chr(0x2014) not in text and chr(0x2014) not in SCRIPT.with_name("Add To Photos.command").read_text())

    # 14. real osascript: argument passing only (a script that never talks to Photos)
    osa = shutil.which("osascript")
    if osa and sys.platform == "darwin":
        r = subprocess.run([osa, "-", "-x", 'a"b\\c'], input='on run argv\nreturn (count of argv) & "|" & (item 1 of argv) & "|" & (item 2 of argv)\nend run\n',
                           capture_output=True, text=True, timeout=60, stdin=None)
        check("real osascript: '-' reads the script from stdin and passes a dash-led and a hostile argument intact",
              r.returncode == 0 and r.stdout.strip() == '2, |, -x, |, a"b\\c', (r.stdout, r.stderr))
    else:
        skip("real osascript argument passing", "no osascript on this machine")

    # 15. compile-only check of the real AppleScript
    oc = shutil.which("osacompile")
    if oc and sys.platform == "darwin":
        def photos_running():
            return subprocess.run(["pgrep", "-x", "Photos"], capture_output=True).returncode == 0
        before = photos_running()
        src_file = base / "fixed.applescript"; src_file.write_text(applescript_text(), encoding="utf-8")
        r = subprocess.run([oc, "-o", str(base / "fixed.scpt"), str(src_file)], capture_output=True, text=True, timeout=120)
        after = photos_running()
        check("the fixed AppleScript compiles (osacompile, compile only)", r.returncode == 0 and (base / "fixed.scpt").exists(), r.stderr)
        print(f"INFO  Photos running before compile: {before}, after: {after}")
        check("compiling did not launch Photos (or Photos was already running)", before or not after, (before, after))
    else:
        skip("compile check of the AppleScript", "no osacompile on this machine (macOS only)")

def main():
    if not ZSH:
        skip("the whole photos test", "no zsh on this machine (the script needs it)"); return
    base = Path(tempfile.mkdtemp(prefix="wa-photos-test.")).resolve()
    try:
        run_all(base)
    finally:
        shutil.rmtree(base, ignore_errors=True)

if __name__ == "__main__":
    main()
    failed = [n for n, ok, _ in results if not ok]
    print(f"\n{len(results) - len(failed)} passed, {len(failed)} failed, {len(skips)} skipped")
    for what, why in skips: print(f"  skipped {what}: {why}")
    sys.exit(1 if failed else 0)
