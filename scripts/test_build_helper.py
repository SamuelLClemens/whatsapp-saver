#!/usr/bin/env python3
"""Tests for scripts/build-helper.py (Python 3 standard library only). Invented data only.

Checks: the served scripts equal the sources; checksums.json matches the bytes; the zip holds exactly the four
expected names under one folder with mode 0755 in external_attr; on macOS the zip unpacked by /usr/bin/unzip and
/usr/bin/ditto keeps the executable bit on disk; a rebuild is byte-identical; editing a temporary copy of a source
makes the stale test fail (and the real tree is never touched).
Run: python3 -I scripts/test_build_helper.py
"""
import hashlib, importlib.util, json, os, shutil, subprocess, sys, tempfile, zipfile
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
spec = importlib.util.spec_from_file_location("build_helper", ROOT / "scripts" / "build-helper.py")
B = importlib.util.module_from_spec(spec); spec.loader.exec_module(B)
SERVED = ROOT / "site" / "helper"
failed = 0
passed = 0
skipped = 0

def check(name, ok, detail=""):
    global failed, passed
    passed += bool(ok); failed += (not ok)
    print(("PASS  " if ok else "FAIL  ") + name + ("" if ok else "  :: " + str(detail)[:600]))

def skip(what, why):
    global skipped
    skipped += 1
    print(f"SKIP  {what}: {why}")

def sha(p): return hashlib.sha256(Path(p).read_bytes()).hexdigest()

def main():
    for n in B.SCRIPTS:
        check(f"served copy of {n} is byte-identical to helper/{n}", (SERVED / n).read_bytes() == (ROOT / "helper" / n).read_bytes())
    sums = json.loads((SERVED / "checksums.json").read_text())
    check("checksums.json lists the two scripts and the zip, and nothing else", sorted(sums) == sorted(B.SCRIPTS + [B.ZIP_NAME]), sorted(sums))
    for n, v in sums.items():
        p = SERVED / n
        check(f"checksums.json: {n} has the right SHA-256 and size", p.is_file() and v == {"sha256": sha(p), "bytes": p.stat().st_size}, v)

    zp = SERVED / B.ZIP_NAME
    want = sorted(f"{B.FOLDER}/{n}" for n in B.SCRIPTS + B.WRAPPERS)
    with zipfile.ZipFile(zp) as z:
        infos = z.infolist()
        check("zip: exactly the four expected names, in one folder, sorted", [i.filename for i in infos] == want, [i.filename for i in infos])
        check("zip: every entry has mode 0755 and Unix attributes", all(i.external_attr >> 16 == 0o100755 and i.create_system == 3 for i in infos),
              [(i.filename, oct(i.external_attr >> 16)) for i in infos])
        check("zip: stored, with the fixed date", all(i.compress_type == zipfile.ZIP_STORED and i.date_time == B.DATE for i in infos))
        check("zip: no bad CRC", z.testzip() is None)
        check("zip: every file equals its source", all(z.read(f"{B.FOLDER}/{n}") == (ROOT / "helper" / n).read_bytes() for n in B.SCRIPTS + B.WRAPPERS))

    # unpack with the real tools (macOS only)
    for tool, argv in (("/usr/bin/unzip", ["/usr/bin/unzip", "-q", "-o", str(zp), "-d"]), ("/usr/bin/ditto", ["/usr/bin/ditto", "-x", "-k", str(zp)])):
        if not os.path.exists(tool):
            skip(f"unpack with {tool}", "tool absent on this machine"); continue
        if tool.endswith("unzip") and sys.platform != "darwin":
            skip("unpack with /usr/bin/unzip", "not macOS"); continue
        d = Path(tempfile.mkdtemp(prefix="wa-zip-"))
        try:
            r = subprocess.run(argv + [str(d)], capture_output=True, text=True)
            files = [d / B.FOLDER / n for n in B.SCRIPTS + B.WRAPPERS]
            check(f"{os.path.basename(tool)}: unpacks, and all four files are executable on disk",
                  r.returncode == 0 and all(f.is_file() and os.access(f, os.X_OK) for f in files), (r.returncode, r.stderr))
        finally:
            shutil.rmtree(d, ignore_errors=True)

    # rebuild identity
    check("a rebuild in memory gives identical bytes (zip and checksums)", B.expected() == B.expected() and B.expected()[B.ZIP_NAME] == zp.read_bytes())
    check("the stale test passes on the real tree", B.stale() == [], B.stale())

    # stale detection on a temporary copy
    t = Path(tempfile.mkdtemp(prefix="wa-stale-"))
    try:
        shutil.copytree(ROOT / "helper", t / "helper"); shutil.copytree(SERVED, t / "site" / "helper")
        check("temporary copy: not stale before the edit", B.stale(t / "helper", t / "site" / "helper") == [])
        with open(t / "helper" / "save-whatsapp-media.sh", "ab") as f: f.write(b"# edited\n")
        bad = B.stale(t / "helper", t / "site" / "helper")
        check("temporary copy: editing a source makes the stale test fail for the script, the zip and the checksums",
              len(bad) == 3 and all("stale" in b for b in bad), bad)
        (t / "site" / "helper" / "checksums.json").unlink()
        check("temporary copy: a missing served file is reported", any("checksums.json: missing" in b for b in B.stale(t / "helper", t / "site" / "helper")))
        # the command line: without --write it exits 1 when stale (run the real script against the real tree: exit 0)
        r = subprocess.run([sys.executable, "-I", str(ROOT / "scripts" / "build-helper.py")], capture_output=True, text=True)
        check("build-helper.py without --write exits 0 on the real tree", r.returncode == 0, r.stdout + r.stderr)
    finally:
        shutil.rmtree(t, ignore_errors=True)
    # a real rebuild with --write in a temporary root gives the same bytes as the committed files
    t = Path(tempfile.mkdtemp(prefix="wa-rebuild-"))
    try:
        (t / "scripts").mkdir(); shutil.copy(ROOT / "scripts" / "build-helper.py", t / "scripts"); shutil.copytree(ROOT / "helper", t / "helper")
        script = [sys.executable, "-I", str(t / "scripts" / "build-helper.py")]
        r0 = subprocess.run(script, capture_output=True, text=True)
        check("temporary root: without --write and with no served files, exit 1", r0.returncode == 1, r0.stdout)
        subprocess.run(script + ["--write"], capture_output=True, text=True)
        check("temporary root: --write gives the same four files, byte for byte, as the committed ones",
              all((t / "site" / "helper" / n).read_bytes() == (SERVED / n).read_bytes() for n in list(B.expected())), "differs")
        check("temporary root: after --write, exit 0", subprocess.run(script, capture_output=True).returncode == 0)
    finally:
        shutil.rmtree(t, ignore_errors=True)
    print(f"\n{passed} passed, {failed} failed, {skipped} skipped")
    return 1 if failed else 0

if __name__ == "__main__":
    sys.exit(main())
