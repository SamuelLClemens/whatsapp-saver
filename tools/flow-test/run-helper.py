#!/usr/bin/env python3
"""Test of the Mac helper screen (slice S5b) in headless Chrome, plus Route A end to end. Local only, never published.

Part 1 serves site/ on 127.0.0.1 as the web root (the way production does) and drives /#/helper at 375 and 1440 px
in light and dark: no box leaves the window sideways (measured from box edges), the command lines hold the page
origin, Copy puts the exact line on the clipboard (and the fallback selects it when copying is refused), each
fingerprint equals the SHA-256 of the bytes served at its URL, the ZIP link returns the file on disk, the home
screen link reaches the screen, no request leaves 127.0.0.1, no uncaught exception.
Part 2 runs the exact pasted form  curl -fsSL http://127.0.0.1:PORT/helper/<script> | zsh -s -- <options>  on INVENTED
backups: the served save script against the web fixture (python3 scripts/make_fixture.py first) and against the
helper test's own invented backup, and the served photos script against a FAKE osascript (the real one is never used).
Screenshots: ~/Library/Caches/nomadic-audit/shots-s5b (outside the repo). Needs the stdlib CDP driver at
~/Library/Caches/nomadic-audit/cdp.py and the tool sandbox off (--no-sandbox). Exit 0 only when all pass.
"""
import base64, hashlib, importlib.util, json, os, shutil, subprocess, sys, tempfile, unicodedata, urllib.request
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent / "lib"))
import cdp  # noqa: E402

ROOT = Path(__file__).resolve().parent.parent.parent
SITE = ROOT / "site"
SHOTS = cdp.CACHE_DIR / "shots-s5b"
SAVE, PHOTOS, ZIP = "save-media.sh", "add-to-photos.sh", "zimsaved-helper.zip"
failures = total = 0

def check(name, ok, detail=""):
    global failures, total
    total += 1; failures += (not ok)
    print(("ok   - " if ok else "FAIL - ") + name + ("" if ok or not detail else ": " + str(detail)[:400]))

def load_module(name, path):
    spec = importlib.util.spec_from_file_location(name, path)
    m = importlib.util.module_from_spec(spec); spec.loader.exec_module(m); return m

def fetch(url):
    with urllib.request.urlopen(url, timeout=10) as r:
        return r.read()

def sha(b): return hashlib.sha256(b).hexdigest()

OVERFLOW = """(() => { const w = document.documentElement.clientWidth; let n = 0;
  for (const e of document.querySelectorAll('body *')) {
    if (e.classList.contains('sr-only') || e.classList.contains('skip') || e.closest('[hidden]')) continue;
    const r = e.getBoundingClientRect(); if (r.width === 0 && r.height === 0) continue;
    if (r.right > w + 0.5 || r.left < -0.5) n++; }
  return n; })()"""

class Page:
    def __init__(self, base):
        self.base = base; self.net = []; self.cons = []
        self.chrome, self.profile, self.own, self.c = cdp.start_chrome()
        for m in ("Page.enable", "Network.enable", "Runtime.enable"):
            self.c.call(m)
    def stop(self): cdp.stop_chrome(self.chrome, self.profile, self.own)
    def drain(self):
        for e in self.c.events:
            m, p = e.get("method"), e.get("params", {})
            if m == "Network.requestWillBeSent": self.net.append(p["request"]["url"])
            elif m == "Runtime.exceptionThrown":
                self.cons.append("exception: " + str(p["exceptionDetails"].get("text")) + " " + str(p["exceptionDetails"].get("exception", {}).get("description", ""))[:200])
        self.c.events.clear()
    def ev(self, expr): return self.c.value("(async () => { " + expr + " })()", wait=True)
    def until(self, cond, timeout=20):
        import time
        end = time.time() + timeout
        while time.time() < end:
            if self.c.value("(() => { try { return !!(" + cond + "); } catch (e) { return false; } })()") is True: return True
            self.c.sleep(100)
        return False
    def load(self, h="#/helper"):
        self.c.call("Page.navigate", url="about:blank"); self.c.sleep(100)
        self.c.call("Page.navigate", url=self.base + h)
        self.until("document.readyState === 'complete' && document.querySelector('h1')")
        self.c.sleep(200)

def part1(port):
    base = "http://127.0.0.1:%d/" % port
    SHOTS.mkdir(parents=True, exist_ok=True)
    pg = Page(base)
    try:
        pg.load()
        check("the page is visible (document.hidden is false)", pg.c.value("document.hidden") is False)
        check("route /helper shows its heading", pg.c.value("document.querySelector('h1').textContent") == "Use the Mac helper instead")
        pg.until("!document.querySelector('.hash').textContent.includes('loading')")
        # the four screen variants
        rows = []
        for width, scheme in ((375, "light"), (375, "dark"), (1440, "light"), (1440, "dark")):
            pg.c.call("Emulation.setDeviceMetricsOverride", width=width, height=900, deviceScaleFactor=1, mobile=False)
            pg.c.call("Emulation.setEmulatedMedia", media="", features=[{"name": "prefers-color-scheme", "value": scheme}])
            pg.load()
            pg.until("!document.querySelector('.hash').textContent.includes('loading')")
            h = pg.c.value("document.documentElement.scrollHeight")
            data = pg.c.call("Page.captureScreenshot", format="png", clip={"x": 0, "y": 0, "width": width, "height": min(int(h), 6000), "scale": 1}, captureBeyondViewport=True)["data"]
            (SHOTS / ("helper-%d-%s.png" % (width, scheme))).write_bytes(base64.b64decode(data))
            rows.append((width, scheme, pg.c.value("document.hidden"), pg.c.value(OVERFLOW)))
        check("helper screen at 375 and 1440 px, light and dark: visible, and no box leaves the window sideways", all(r[2] is False and r[3] == 0 for r in rows), rows)
        pg.c.call("Emulation.setDeviceMetricsOverride", width=375, height=900, deviceScaleFactor=1, mobile=False)
        pg.load()
        pg.until("!document.querySelector('.hash').textContent.includes('loading')")
        # command lines
        origin = base.rstrip("/")
        want = {
            "cmd-save": "curl -fsSL %shelper/%s | zsh" % (base, SAVE),
            "cmd-photos-test": "curl -fsSL %shelper/%s | zsh -s -- --test" % (base, PHOTOS),
            "cmd-photos": "curl -fsSL %shelper/%s | zsh" % (base, PHOTOS),
            "cmd-hash": "curl -fsSL %shelper/%s | shasum -a 256" % (base, SAVE),
        }
        got = {k: pg.c.value("document.getElementById(%s).textContent" % json.dumps(k)) for k in want}
        check("each command line holds the page origin and is exactly the expected line", got == want and all(origin in v for v in got.values()), got)
        # copy
        pg.c.call("Browser.grantPermissions", permissions=["clipboardReadWrite", "clipboardSanitizedWrite"], origin=origin)
        pg.c.call("Emulation.setFocusEmulationEnabled", enabled=True)
        ok_all = True; detail = []
        for k, line in want.items():
            pg.c.value("document.getElementById(%s).click()" % json.dumps(k + "-copy"))
            pg.c.sleep(300)
            clip = pg.ev("try { return await navigator.clipboard.readText(); } catch (e) { return 'ERR ' + e.message; }")
            msg = pg.c.value("document.getElementById(%s).parentElement.querySelector('.msg').textContent" % json.dumps(k))
            if clip != line or not msg.startswith("Copied"): ok_all = False; detail.append((k, clip, msg))
        check("Copy puts the exact line on the clipboard for all four lines and says Copied", ok_all, detail)
        pg.c.value("navigator.clipboard.writeText = () => Promise.reject(new Error('refused'))")
        pg.c.value("document.getElementById('cmd-save-copy').click()"); pg.c.sleep(300)
        sel = pg.c.value("getSelection().toString()")
        msg = pg.c.value("document.getElementById('cmd-save').parentElement.querySelector('.msg').textContent")
        check("when copying is refused the line is selected and the page says so", sel == want["cmd-save"] and "selected" in msg, (sel, msg))
        # fingerprints, links, bytes
        hashes = pg.c.value("Object.fromEntries([...document.querySelectorAll('.hash')].map(e => [e.dataset.file, e.textContent]))")
        served = {n: fetch(base + "helper/" + n) for n in (SAVE, PHOTOS, ZIP)}
        check("each fingerprint on the page equals the SHA-256 of the bytes served at that URL", hashes == {n: sha(b) for n, b in served.items()}, hashes)
        check("served scripts equal helper/ and the served ZIP equals the file on disk",
              served[SAVE] == (ROOT / "helper" / SAVE).read_bytes() and served[PHOTOS] == (ROOT / "helper" / PHOTOS).read_bytes() and served[ZIP] == (SITE / "helper" / ZIP).read_bytes())
        links = pg.c.value("({zip: document.getElementById('zip-link').href, dl: document.getElementById('zip-link').download, read: [...document.querySelectorAll('.hashrow a')].map(a => a.href)})")
        check("the ZIP link points at the served ZIP, and the read links at the two scripts",
              links["zip"] == base + "helper/" + ZIP and links["dl"] == ZIP and links["read"] == [base + "helper/" + SAVE, base + "helper/" + PHOTOS], links)
        text = pg.c.value("document.body.innerText")
        hosts = set(h for h in __import__("re").findall(r"https?://([^/\s]+)", text))
        check("the only network address in the page text is the page's own origin", hosts == {"127.0.0.1:%d" % port}, hosts)
        check("the page has no inline script or style", pg.c.value("document.querySelectorAll('script:not([src]), [style]').length") == 0)
        # home link
        pg.load("#/")
        pg.until("document.querySelector('a[href=\"#/helper\"]')")
        pg.c.value("document.querySelector('a[href=\"#/helper\"]').click()"); pg.c.sleep(300)
        check("the home screen link reaches the helper screen", pg.c.value("location.hash") == "#/helper" and pg.until("document.getElementById('cmd-save')"))
        pg.drain()
        bad = [u for u in pg.net if not u.startswith(origin + "/") and not u.startswith("data:") and not u.startswith("blob:")]
        check("no request leaves 127.0.0.1 (%d requests)" % len(pg.net), not bad and len(pg.net) > 0, bad[:3])
        check("no uncaught exception", not pg.cons, pg.cons[:3])
    finally:
        pg.stop()

def zsh_pipe(url, args, env):
    cmd = "curl -fsSL '%s' | zsh -s -- %s" % (url, args)
    return subprocess.run(["/bin/bash", "-c", cmd], capture_output=True, text=True, env=env, timeout=180, stdin=subprocess.DEVNULL)

def part2(port):
    base = "http://127.0.0.1:%d/" % port
    th = load_module("test_helper", ROOT / "scripts" / "test_helper.py")
    tp = load_module("test_photos", ROOT / "scripts" / "test_photos.py")
    sandbox = Path(tempfile.mkdtemp(prefix="wa-routeA-"))
    try:
        home = sandbox / "home"; home.mkdir(); tmpd = sandbox / "tmp"; tmpd.mkdir()
        # A1: the helper test's own invented backup; compare with what test_helper.py expects
        backup, expected = th.build_backup(sandbox / "Backup" / "DEVICE-A", sandbox, binary_plist=bool(shutil.which("plutil")))
        expected = th.norm(expected)
        out = sandbox / "out-a"
        env = th.env_for(home, tmpd)
        r = zsh_pipe(base + "helper/" + SAVE, "--backup '%s' --out '%s' --no-open" % (backup, out), env)
        check("Route A, save script, helper-test backup: exit 0 and the tree equals test_helper.py's expected tree", r.returncode == 0 and th.tree(out) == expected, r.stdout + r.stderr)
        check("Route A, save script, helper-test backup: the verified-copy report equals the reference computed from the copied files",
              (out / th.REPORT).exists() and th.norm_report((out / th.REPORT).read_text(encoding="utf-8")) == th.expected_report(expected), r.stdout[-300:])
        check("Route A, save script: summary counts equal test_helper.py's (12 chats, 22 files, 21 copied, 2 missing)",
              all(w in r.stdout for w in ("Chats with media: 12", "Files in the backup: 22", "Copied: 21 (", "Missing from the backup: 2")), r.stdout)
        r2 = subprocess.run(["/bin/zsh", str(ROOT / "helper" / SAVE), "--backup", str(backup), "--out", str(sandbox / "out-local"), "--no-open"], capture_output=True, text=True, env=env, stdin=subprocess.DEVNULL)
        sizes = lambda s: [l for l in s.splitlines() if l.startswith(("Chats", "Files", "Copied", "Skipped", "Missing", "  "))]
        check("Route A output equals the output of the same script run from the file on disk (same text, same tree)",
              r.stdout.replace(str(out), "OUT") == r2.stdout.replace(str(sandbox / "out-local"), "OUT") and th.tree(sandbox / "out-local") == th.tree(out))
        # A2: the web fixture (UTC names, as the web test pins)
        fx = ROOT / "fixture-out"
        if (fx / "backup").is_dir():
            exp = json.loads((fx / "expected.json").read_text())
            names = {n["backupPath"]: n["name"] for n in exp["names"]}
            tree = {unicodedata.normalize("NFC", names[i["backupPath"]]): (fx / "backup" / i["backupPath"]).read_bytes() for i in exp["items"]}
            out2 = sandbox / "out-fx"
            r = zsh_pipe(base + "helper/" + SAVE, "--backup '%s' --out '%s' --no-open" % (fx / "backup", out2), th.env_for(home, tmpd, TZ="UTC"))
            got = th.tree(out2)
            # The web tool writes ? and " as _ in a chat folder name; the helper keeps them (macOS allows both). That is the
            # only difference in names, so compare with those two characters folded to _ on both sides.
            # The web tool and the helper may also number files that share a second in a different order, so the
            # numbering ( (2), (3) ) is dropped and the bytes under one name are compared as a sorted group.
            import re
            def fold(t):
                g = {}
                for k, v in t.items():
                    g.setdefault(re.sub(r" \(\d+\)(?=\.[^./]*$|$)", "", k.replace("?", "_").replace('"', "_")), []).append(hashlib.sha256(v).hexdigest())
                return {k: sorted(v) for k, v in g.items()}
            import csv, io
            rows = list(csv.reader(io.StringIO((out2 / th.REPORT).read_text(encoding="utf-8"), newline="")))
            rep_fold = {}
            for path_, size_, sha_ in rows[1:]:
                rep_fold.setdefault(re.sub(r" \(\d+\)(?=\.[^./]*$|$)", "", unicodedata.normalize("NFC", path_).replace("?", "_").replace('"', "_")), []).append(sha_)
            check("Route A, save script, web fixture: the verified-copy report lists the same files and SHA-256 as the web fixture's originals (same fold)",
                  rows[0] == ["path", "bytes", "sha256"] and len(rows) - 1 == len(tree) and {k: sorted(v) for k, v in rep_fold.items()} == fold(tree), (len(rows), r.stdout[-200:]))
            check("Route A, save script, web fixture: exit 0; %d files; names and bytes equal the fixture's expected tree (see the fold note)" % len(tree), r.returncode == 0 and fold(got) == fold(tree) and len(got) == len(tree),
                  (r.returncode, len(got), sorted(set(tree) - set(got))[:3], sorted(set(got) - set(tree))[:3], r.stderr[:200]))
        else:
            print("skip - web fixture not built (python3 scripts/make_fixture.py)")
        # A3: the photos script against the fake osascript
        pb = sandbox / "photos"; pb.mkdir()
        E = tp.Env(pb)
        saved, media, names_ = tp.build(pb)
        def piped(args, log, **extra):
            e = E.env(log, WA_SAVER_TEST_ANSWER="yes", **extra)
            return zsh_pipe(base + "helper/" + PHOTOS, "--folder '%s' %s" % (saved, args), e)
        log1 = E.fresh_log()
        r = piped("--test", log1)
        c1 = tp.calls(log1)
        check("Route A, photos script --test: exit 0, the FAKE osascript was called once, with 5 items from the invented folder, into the test album",
              r.returncode == 0 and len(c1) == 1 and len(c1[0]["files"]) == 5 and {str(Path(f).resolve()) for f in c1[0]["files"]} <= media and c1[0]["album"] == "Zimsaved (test)", (r.returncode, r.stdout[-300:], r.stderr[:200]))
        r2 = E.run(saved, ["--test"], E.fresh_log())
        check("the same --test run from the file on disk makes the same fake call (same arguments, same AppleScript)",
              tp.calls(E.base / ("log%d" % E.n)) == c1 and r.stdout == r2.stdout)
        log2 = E.fresh_log()
        r = piped("", log2)
        c2 = tp.calls(log2)
        sent = [str(Path(f).resolve()) for c in c2 for f in c["files"]]
        check("Route A, photos script, full run: exit 0, every invented photo and video sent exactly once through the FAKE osascript (%d items)" % len(media),
              r.returncode == 0 and len(c2) >= 1 and sorted(sent) == sorted(media) and len(sent) == len(set(sent)), (r.returncode, len(sent), len(media), r.stderr[:200]))
        check("the fake log is not empty and no summary names a chat or file", len(c2) >= 1 and not any(n in r.stdout + r.stderr for n in ("Garden", "Brien", "Zed", "leak")), r.stdout[-300:])
    finally:
        shutil.rmtree(sandbox, ignore_errors=True)

def main():
    port = cdp.free_port()
    server = subprocess.Popen([sys.executable, "-m", "http.server", str(port), "--bind", "127.0.0.1"], cwd=str(SITE), stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
    try:
        cdp.wait_http("http://127.0.0.1:%d/index.html" % port)
        part1(port)
        part2(port)
    finally:
        server.terminate()
    print("%d of %d checks passed" % (total - failures, total))
    return 0 if failures == 0 else 3

if __name__ == "__main__":
    sys.exit(main())
