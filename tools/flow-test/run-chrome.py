#!/usr/bin/env python3
"""End-to-end test of the web flow (slice S4) in headless Chrome. Local only, never published.

Serves the repo root on 127.0.0.1, seeds the origin private file system (OPFS) with the invented fixture
backups, replaces showDirectoryPicker (test browser only, see page-helpers.js) with OPFS folders, and drives
the real screens: pick, password, list, save, done. Checks saved trees against the fixture by SHA-256, the
ZIP fallback by unpacking with Python's zipfile, the error states, and takes screenshots at 375 and 1440 px
in light and dark. Needs both fixtures built first:
  python3 scripts/make_fixture.py && python3 scripts/make_fixture.py --encrypted
Needs the stdlib CDP driver tools/lib/cdp.py (in the repo) and the tool sandbox off (--no-sandbox).
Screenshots go to ~/Library/Caches/nomadic-audit/shots-s4 (outside the repo). Exit code 0 only when all pass.
"""
import hashlib
import json
import shutil
import subprocess
import sys
import tempfile
import time
import zipfile
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent / "lib"))
import cdp  # noqa: E402

ROOT = Path(__file__).resolve().parent.parent.parent
HELPERS = (Path(__file__).resolve().parent / "page-helpers.js").read_text()
SHOTS = cdp.CACHE_DIR / "shots-s4"
PASSWORD = "fixture-test-password-not-real"  # the invented test value of the encrypted fixture
WRONG = "not-the-password-either"           # invented

failures = 0
total = 0


def check(name, ok, detail=""):
    global failures, total
    total += 1
    if not ok:
        failures += 1
    print(("ok   - " if ok else "FAIL - ") + name + ("" if ok or not detail else ": " + str(detail)))


def sha(path):
    return hashlib.sha256(Path(path).read_bytes()).hexdigest()


def expected_tree(fixture):
    """{ output name: "sha:size" } from the fixture's originals (the plain fixture holds every original)."""
    exp = json.loads((ROOT / fixture / "expected.json").read_text())
    names = {n["backupPath"]: n["name"] for n in exp["names"]}
    tree = {}
    for it in exp["items"]:
        data = (ROOT / "fixture-out" / "backup" / it["backupPath"]).read_bytes()
        tree[names[it["backupPath"]]] = hashlib.sha256(data).hexdigest() + ":" + str(len(data))
    return exp, tree


class Run:
    def __init__(self, port):
        self.port = port
        self.base = "http://127.0.0.1:%d/" % port
        self.net = []
        self.cons = []
        self.script_id = None
        self.chrome = self.profile = self.own = self.c = None
        self.downloads = Path(tempfile.mkdtemp(prefix="dl-", dir=str(cdp.CACHE_DIR)))

    def start(self):
        self.chrome, self.profile, self.own, self.c = cdp.start_chrome()
        for m in ("Page.enable", "Network.enable", "Runtime.enable"):
            self.c.call(m)
        self.c.call("Emulation.setTimezoneOverride", timezoneId="UTC")
        self.c.call("Page.setDownloadBehavior", behavior="allow", downloadPath=str(self.downloads))

    def stop(self):
        if self.chrome:
            cdp.stop_chrome(self.chrome, self.profile, self.own)
        shutil.rmtree(self.downloads, ignore_errors=True)

    def inject(self, no_picker=False):
        if self.script_id:
            self.c.call("Page.removeScriptToEvaluateOnNewDocument", identifier=self.script_id)
        src = ("window.__noPicker = true;\n" if no_picker else "") + HELPERS
        self.script_id = self.c.call("Page.addScriptToEvaluateOnNewDocument", source=src)["identifier"]

    def load(self, path="site/index.html#/"):
        self.c.call("Page.navigate", url="about:blank")
        self.c.sleep(100)
        self.c.call("Page.navigate", url=self.base + path)
        self.until("document.readyState === 'complete' && !!window.__t")
        self.c.sleep(300)

    def drain(self):
        for e in self.c.events:
            m, p = e.get("method"), e.get("params", {})
            if m == "Network.requestWillBeSent":
                self.net.append(p["request"]["url"])
            elif m == "Runtime.exceptionThrown":
                self.cons.append("exception: " + str(p["exceptionDetails"].get("text")) + " " + str(p["exceptionDetails"].get("exception", {}).get("description", ""))[:200])
            elif m == "Runtime.consoleAPICalled" and p.get("type") in ("error", "warning"):
                self.cons.append(p["type"] + ": " + " ".join(str(a.get("value", a.get("description", ""))) for a in p.get("args", []))[:200])
            elif m == "Log.entryAdded" and p["entry"].get("level") == "error":
                self.cons.append("log error: " + p["entry"].get("text", "")[:200])
        self.c.events.clear()

    def ev(self, expr):
        return self.c.value("(async () => { " + expr + " })()", wait=True)

    def until(self, cond, timeout=30):
        end = time.time() + timeout
        while time.time() < end:
            v = self.c.value("(async () => { try { return !!(" + cond + "); } catch (e) { return false; } })()", wait=True)
            if v is True:
                return True
            self.c.sleep(100)
        return False

    def hash(self):
        return self.c.value("location.hash")

    def go(self, h):
        self.c.value("location.hash = %s" % json.dumps(h))
        self.c.sleep(150)

    def click(self, sel):
        return self.c.value("(() => { const e = document.querySelector(%s); if (!e) return false; e.click(); return true; })()" % json.dumps(sel))

    def set_up(self, inn, out, delay=0):
        self.c.value("Object.assign(window.__t, { inName: %s, outName: %s, delay: %d })" % (json.dumps(inn), json.dumps(out), delay))

    def tree(self, name):
        """The files of a written folder. The names marker (ZS-NAMES-D) is taken out and kept in self.markers."""
        t = json.loads(self.c.value("__t.tree(%s).then(JSON.stringify)" % json.dumps(name), wait=True))
        if not hasattr(self, "markers"):
            self.markers = {}
        self.markers[name] = t.pop(".zimsaved-names", None)
        return t

    def text(self, sel):
        return self.c.value("__t.text(%s)" % json.dumps(sel))

    def wait_downloads(self, want, timeout=60, pattern="*.zip"):
        end = time.time() + timeout
        while time.time() < end:
            done = sorted(self.downloads.glob(pattern))
            if len(done) >= want and not list(self.downloads.glob("*.crdownload")):
                self.c.sleep(300)
                return sorted(self.downloads.glob(pattern))
            self.c.sleep(300)
        return sorted(self.downloads.glob(pattern))


def seed(run):
    plain = json.loads((ROOT / "fixture-out" / "expected.json").read_text())["backupFiles"]
    enc = json.loads((ROOT / "fixture-out-enc" / "expected.json").read_text())["backupFiles"]
    for dest, base, files in (("in-plain", "fixture-out/backup/", plain), ("in-enc", "fixture-out-enc/backup/", enc)):
        run.c.value("__t.seed(%s, %s, %s)" % (json.dumps(dest), json.dumps("/" + base), json.dumps(files)), wait=True)
    # the nested copy: same files under in-parent/0123abcd
    run.c.value("""(async () => {
      const root = await navigator.storage.getDirectory();
      const plain = await root.getDirectoryHandle('in-plain');
      const top = await root.getDirectoryHandle('in-parent', { create: true });
      const sub = await top.getDirectoryHandle('0123abcd', { create: true });
      async function copy(from, to) {
        for await (const [n, e] of from.entries()) {
          if (e.kind === 'file') {
            const w = await (await to.getFileHandle(n, { create: true })).createWritable();
            await w.write(await e.getFile()); await w.close();
          } else await copy(e, await to.getDirectoryHandle(n, { create: true }));
        }
      }
      await copy(plain, sub);
      return true;
    })()""", wait=True)
    run.c.value("(async () => { await __t.writeFile('in-notbackup', 'notes.txt', 'just some text'); await __t.writeFile('in-notbackup', 'a/b.bin', 'xx'); await __t.makeDir('in-empty'); return true; })()", wait=True)
    run.c.value("(async () => { await __t.writeFile('in-badplist', 'Manifest.db', 'not a database'); await __t.writeFile('in-badplist', 'Manifest.plist', 'not a plist'); return true; })()", wait=True)


def pick_plain_folder(run, inn, out, delay=0):
    run.set_up(inn, out, delay)
    run.go("#/pick")
    run.until("document.querySelector('#pick-folder')")
    run.click("#pick-folder")


def reach_progress(run, timeout=60):
    return run.until("location.hash === '#/progress' && document.querySelector('#save')", timeout)


def tick_all(run):
    run.c.value("document.querySelectorAll('.kinds input').forEach(b => { if (!b.disabled && !b.checked) { b.checked = true; b.dispatchEvent(new Event('change')); } })")


def save_and_wait(run, timeout=120):
    run.click("#save")
    # the route changes before the Done module has loaded and drawn (see stat below): wait for the result card too
    return run.until("location.hash === '#/done'", timeout) and run.until("!!document.getElementById('result')", 15)


def closed(run):
    """No open backup and no list is left in the page (an unlocked backup must not stay open after a stop)."""
    return run.ev("const { session } = await import('./js/lib/session.js'); return session.backup === null && session.listing === null;") is True


def stat(run, id_):
    # the route changes before the screen module has loaded and drawn: wait for the element (harness race, seen at load)
    run.until("!!document.getElementById(%s)" % json.dumps(id_), 15)
    return run.text("#" + id_)


def report_for(tree):
    """Reference for the verified-copy report, written independently of site/js/lib/report.js: path,bytes,sha256
    sorted by the UTF-8 bytes of the path (same format as the helper's report and scripts/test_verify.js)."""
    def field(p):
        return '"' + p.replace('"', '""') + '"' if any(c in p for c in ',"\r\n') else p
    lines = ["path,bytes,sha256"]
    for p in sorted(tree, key=lambda k: k.encode("utf-8")):
        sha_, size = tree[p].split(":")
        lines.append("%s,%s,%s" % (field(p), size, sha_))
    return "\n".join(lines) + "\n"


def num(s):
    return int(str(s).split()[0].replace(",", ""))


def submit_password(run, label, password):
    """Type the invented password, submit, and read the field in the same step: it must be empty at once."""
    check(label + ": the page says the password is not stored",
          run.c.value("document.getElementById('password-box').innerText.includes('It is not stored')") is True)
    after = run.c.value("(() => { const i = document.getElementById('backup-password'); i.value = %s; document.getElementById('unlock').click(); return i.value; })()" % json.dumps(password))
    check(label + ": the password field is empty right after submit", after == "")


def flow_folder(run, label, inn, out, exp_tree, password=None, expect_saved=None, expect_skipped=0):
    pick_plain_folder(run, inn, out)
    if password is not None:
        check(label + ": the password box appears", run.until("__t.visible('#password-box')", 20))
        check(label + ": the password field is type=password, autocomplete=off",
              run.c.value("(() => { const i = document.getElementById('backup-password'); return i.type === 'password' && i.autocomplete === 'off'; })()") is True)
        submit_password(run, label, password)
    ok = reach_progress(run)
    check(label + ": the list screen is reached", ok, run.hash())
    if not ok:
        return None
    tick_all(run)
    total_files = len(exp_tree)
    summary = run.text(".summary")
    check(label + ": summary counts every file", summary and summary.startswith("%d files will be saved" % total_files), summary)
    check(label + ": the run finishes", save_and_wait(run), run.hash())
    saved, skipped, failed = num(stat(run, "n-saved")), num(stat(run, "n-skipped")), num(stat(run, "n-failed"))
    check(label + ": saved/skipped/failed = %s/%s/0" % (expect_saved if expect_saved is not None else total_files, expect_skipped),
          (saved, skipped, failed) == (expect_saved if expect_saved is not None else total_files, expect_skipped, 0), (saved, skipped, failed))
    got = run.tree(out)
    check(label + ": the names marker (scheme 1) is in the folder, and its hash is of that one line",
          run.markers.get(out) == hashlib.sha256(b"zimsaved names scheme=1\n").hexdigest() + ":24", run.markers.get(out))
    check(label + ": the saved tree has exactly the expected names and SHA-256", got == exp_tree,
          "extra %s missing %s differ %s" % (len(set(got) - set(exp_tree)), len(set(exp_tree) - set(got)),
                                              len([k for k in got if k in exp_tree and got[k] != exp_tree[k]])))
    rep = json.loads(run.c.value("__t.report(%s).then(JSON.stringify)" % json.dumps(out), wait=True))
    check(label + ": the verified-copy report holds every file with its size and SHA-256 (reference computed from the originals)",
          rep == report_for(exp_tree), (rep or "none")[:200])
    note = run.text("#copy-check") or ""
    check(label + ": the done screen says every copy was read again and matches the backup",
          "Every one matches" in note and ("Every one of the %d files" % total_files) in note, note[:200])
    return got


def pressed_states(run, tag):
    """ZS-UX2: a button looks different when pressed (forced :active through DevTools) and shows a focus ring."""
    c = run.c
    c.call("DOM.enable")
    c.call("CSS.enable")
    root = c.call("DOM.getDocument", depth=1)["root"]["nodeId"]
    probe = "(el) => { const s = getComputedStyle(el); return [s.transform, s.filter, s.backgroundColor, s.borderTopColor].join('|'); }"
    for sel in ("a.btn:not(.secondary)", "a.btn.secondary"):
        node = c.call("DOM.querySelector", nodeId=root, selector=sel).get("nodeId")
        if not node:
            check("%s: a button matching %s is on the page" % (tag, sel), False)
            continue
        obj = c.call("DOM.resolveNode", nodeId=node)["object"]["objectId"]
        def style():
            return c.call("Runtime.callFunctionOn", objectId=obj, functionDeclaration="function() { return (%s)(this); }" % probe, returnByValue=True)["result"]["value"]
        rest = style()
        c.call("CSS.forcePseudoState", nodeId=node, forcedPseudoClasses=["active"])
        pressed = style()
        c.call("CSS.forcePseudoState", nodeId=node, forcedPseudoClasses=["hover"])
        hover = style()
        c.call("CSS.forcePseudoState", nodeId=node, forcedPseudoClasses=[])
        check("%s: %s looks different when pressed (%s)" % (tag, sel, pressed), pressed != rest and pressed != hover, (rest, pressed))


def next_month_utc(today):
    import calendar
    y, m = (today.year + 1, 1) if today.month == 12 else (today.year, today.month + 1)
    return today.replace(year=y, month=m, day=min(today.day, calendar.monthrange(y, m)[1]))


FILLED = "[...document.querySelectorAll('main .btn:not(.secondary)')].filter((b) => b.getBoundingClientRect().height > 0).map((b) => b.id || b.getAttribute('href')).join('|')"


def ux2_done(run, label, proven):
    """ZS-UX2 and ZS-DONE1: one result with one filled button (the reminder), "Check your copy" told once; the reminder file is made in the page."""
    import datetime
    r = run
    heads = r.c.value("[...document.querySelectorAll('main h1, main h2, main h3')].map(h => h.textContent).join('|')")
    check(label + ": 'Check your copy' is told once (%s)" % heads, heads.count("Check your copy") == 1 and "free up the phone" in (r.text("#step-free") or "").lower(), heads)
    check(label + ": the one filled button is the reminder", r.c.value(FILLED) == "remind", r.c.value(FILLED))
    check(label + ": the result card is marked proven only after a proven check", r.c.value("document.querySelector('#result').classList.contains('proven')") is proven)
    has_link = r.c.value("!!document.querySelector('#step-free a[href=\"#/free-up\"]')")
    check(label + ": 'free up the phone' link " + ("is offered after a proven check" if proven else "is NOT offered when the copies are not proven"), has_link is proven, has_link)
    for f in r.downloads.glob("*.ics"):
        f.unlink()
    check(label + ": the reminder button exists and is named", r.c.value("(() => { const b = document.getElementById('remind'); return !!b && b.tagName === 'BUTTON' && b.textContent.includes('reminder'); })()") is True)
    r.click("#remind")
    got = r.wait_downloads(1, 15, "*.ics")
    check(label + ": the reminder was downloaded as zimsaved-reminder.ics", [g.name for g in got] == ["zimsaved-reminder.ics"], [g.name for g in got])
    if not got:
        return
    raw = got[0].read_bytes()
    txt = raw.decode("utf-8")
    today = datetime.datetime.now(datetime.timezone.utc).date()
    want = next_month_utc(today).strftime("%Y%m%d")
    check(label + ": the .ics is a calendar with CRLF line ends and an all-day date one month ahead (%s)" % want,
          txt.startswith("BEGIN:VCALENDAR\r\n") and txt.endswith("END:VCALENDAR\r\n") and "\n" not in txt.replace("\r\n", "") and ("DTSTART;VALUE=DATE:" + want) in txt, txt[:300])
    check(label + ": the .ics holds no address, no folder name and no backup data", "http" not in txt.lower() and "in-plain" not in txt and "out-a" not in txt, txt[:300])
    check(label + ": a message says the reminder was handed to the browser", "handed to your browser" in (r.text("#result .msg") or ""))


def ux2_guide(run, tag):
    """ZS-UX2: every numbered step of the guide has a picture; the pictures are decorative."""
    run.go("#/guide")
    run.until("document.querySelectorAll('ol.steps li').length > 0", 10)
    n = run.c.value("document.querySelectorAll('ol.steps > li').length")
    pics = run.c.value("document.querySelectorAll('ol.steps > li .step-pic svg.ic-big[aria-hidden=true]').length")
    check(tag + ": the guide has 12 numbered steps and a picture for each (%s steps, %s pictures)" % (n, pics), n == 12 and pics == n, (n, pics))
    plain = run.c.value("document.querySelectorAll('ol:not(.steps) > li').length")
    check(tag + ": no numbered step on the guide is left without a picture", plain == 0, plain)
    outside = run.c.value("[...document.querySelectorAll('svg')].filter(s => s.getAttribute('aria-hidden') !== 'true').length")
    check(tag + ": every drawing is hidden from screen readers (the words say the same)", outside == 0, outside)


def main():
    SHOTS.mkdir(parents=True, exist_ok=True)
    for f in ("fixture-out/expected.json", "fixture-out-enc/expected.json"):
        if not (ROOT / f).exists():
            print("missing " + f + ": build both fixtures first")
            return 2
    exp, tree_plain = expected_tree("fixture-out")
    exp_enc, tree_enc = expected_tree("fixture-out-enc")
    check("plain and encrypted fixtures list the same media", tree_plain == tree_enc)
    kinds = {}
    for it in exp["items"]:
        kinds[it["kind"]] = kinds.get(it["kind"], 0) + 1

    port = cdp.free_port()
    server = subprocess.Popen([sys.executable, "-m", "http.server", str(port), "--bind", "127.0.0.1"], cwd=str(ROOT),
                              stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
    awake = subprocess.Popen(["caffeinate", "-d"]) if shutil.which("caffeinate") else None  # macOS only
    run = Run(port)
    try:
        cdp.wait_http(run.base + "site/index.html")
        run.start()
        run.inject()
        run.load()
        seed(run)
        check("the page is visible (document.hidden is false)", run.c.value("document.hidden") is False)
        if "--cancel-only" in sys.argv:
            # I25: repeat only the cancel check (section 5) N times, each in a fresh folder; prints pass and fail counts.
            n = int(sys.argv[sys.argv.index("--repeat") + 1]) if "--repeat" in sys.argv else 10
            for i in range(n):
                out = "out-cancel-%d" % i
                pick_plain_folder(run, "in-plain", out, delay=40)
                reach_progress(run)
                tick_all(run)
                run.click("#save")
                run.until("document.querySelector('#cancel') && document.querySelector('progress') && document.querySelector('progress').value >= 3", 30)
                run.click("#cancel")
                stopped = run.until("location.hash === '#/done' && document.querySelector('h1').textContent === 'Stopped'", 30)
                saved1, left = num(stat(run, "n-saved")), num(stat(run, "n-left"))
                part = run.tree(out)
                ok = bool(stopped) and 0 < saved1 < len(tree_plain) and left > 0 and saved1 + left == len(tree_plain) \
                    and len(part) == saved1 and all(tree_plain.get(k) == v for k, v in part.items())
                check("cancel run %d of %d (saved %s, left %s)" % (i + 1, n, saved1, left), ok, (stopped, saved1, left, len(part)))
                run.go("#/")
            print("%d of %d cancel runs passed" % (total - failures, total))
            return 0 if failures == 0 else 1
        check("home has the start button", run.c.value("!!document.querySelector('a.btn[href=\"#/guide\"]')") is True)
        run.go("#/guide")
        check("guide: numbered steps and the Library note",
              run.until("document.querySelectorAll('ol li').length >= 8 && document.body.innerText.includes('Library')", 10))

        # 1 plain, folder writer
        pick_plain_folder(run, "in-plain", "out-a")
        reach_progress(run)
        rows = run.c.value("JSON.stringify([...document.querySelectorAll('.kinds label')].map(l => [l.querySelector('input').dataset.kind, l.querySelector('input').checked, l.querySelector('.kind-count').textContent]))")
        rows = {k: (c, t) for k, c, t in json.loads(rows)}
        check("list: counts per kind match the fixture", all(rows[k][1].startswith("%d file" % n) for k, n in kinds.items()), rows)
        check("list: photos, videos, voice notes, documents ticked; other files not", [rows[k][0] for k in ("photo", "video", "audio", "document", "other")] == [True, True, True, True, False], rows)
        check("list: the picker was asked for read, then readwrite later", run.c.value("JSON.stringify(__t.picks)") == '["read"]')
        ux2_guide(run, "guide")
        run.go("#/")
        run.until("document.querySelector(\"a.btn[href='#/guide']\")", 10)
        pressed_states(run, "home")
        run.go("#/free-up")
        check("free-up guide: has one h1 and gives no delete steps", run.until("document.querySelectorAll('h1').length === 1", 10) and "Free up space" in run.text("h1") and not run.c.value("/\\b(tap|press|choose|select) (delete|remove)/i.test(document.body.innerText)"))
        got = flow_folder(run, "plain run", "in-plain", "out-a", tree_plain)
        ux2_done(run, "plain run", True)
        check("plain run: the writer picker was asked for readwrite", run.c.value("JSON.stringify(__t.picks.slice(-1))") == '["readwrite"]')

        # 2 second run over the same folder
        flow_folder(run, "second run", "in-plain", "out-a", tree_plain, expect_saved=0, expect_skipped=len(tree_plain))

        # 2b a file that already exists with other content is never overwritten
        some = sorted(tree_plain)[5]
        run.c.value("__t.writeFile('out-c', %s, 'mine')" % json.dumps(some), wait=True)
        pick_plain_folder(run, "in-plain", "out-c")
        reach_progress(run)
        tick_all(run)
        save_and_wait(run)
        t = run.tree("out-c")
        other = some[:some.rindex(".")] + " (2)" + some[some.rindex("."):]
        check("existing different file is kept as it was", t.get(some, "").endswith(":4"), t.get(some))
        check("the new copy gets ' (2)' with the right bytes", t.get(other) == tree_plain[some], t.get(other))

        # 2c a same-size file with other content is skipped by the writer; the check must catch it
        some_size = int(tree_plain[some].split(":")[1])
        run.c.value("__t.writeFill('out-d', %s, %d, 65)" % (json.dumps(some), some_size), wait=True)
        pick_plain_folder(run, "in-plain", "out-d")
        reach_progress(run)
        tick_all(run)
        save_and_wait(run)
        td = run.tree("out-d")
        bad_hash = hashlib.sha256(bytes([65]) * some_size).hexdigest() + ":" + str(some_size)
        check("same-size different file: kept as it was (never overwritten)", td.get(some) == bad_hash, td.get(some))
        note = run.text("#copy-check") or ""
        check("same-size different file: the done screen says one file does not match and the copies are not proven",
              "1 file does not match the backup (1 different, 0 that could not be read)" in note and "not proven" in note and "Every one matches" not in note, note[:300])
        ux2_done(run, "unproven copy", False)
        rep = json.loads(run.c.value("__t.report('out-d').then(JSON.stringify)", wait=True))
        rest = {k: v for k, v in tree_plain.items() if k != some}
        check("same-size different file: the report lists every other file and leaves this one out", rep == report_for(rest), (rep or "none")[:200])

        # 2d a run with a kind left unticked says what the check does not cover
        pick_plain_folder(run, "in-plain", "out-f")
        reach_progress(run)
        some_kind = run.c.value("(() => { const b = document.querySelector('.kinds input[data-kind=audio]'); b.checked = false; b.dispatchEvent(new Event('change')); return true; })()")
        save_and_wait(run)
        note = run.text("#copy-check") or ""
        check("a kind left unticked: the done screen says those files are not covered by the check",
              "not ticked, so" in note and "not saved or checked" in note, note[:300])

        # 3 encrypted: wrong password then right password
        pick_plain_folder(run, "in-enc", "out-b")
        run.until("__t.visible('#password-box')", 20)
        run.c.value("(() => { document.getElementById('backup-password').value = %s; document.getElementById('unlock').click(); })()" % json.dumps(WRONG))
        check("wrong password: the clear message shows", run.until("document.querySelector('[role=alert]') && document.querySelector('[role=alert]').textContent.includes('Type it again')", 60))
        check("wrong password: the field is empty and ready for a new try",
              run.c.value("(() => { const i = document.getElementById('backup-password'); return i.value === '' && !i.disabled; })()") is True)
        check("wrong password: still on the pick screen", run.hash() == "#/pick")
        submit_password(run, "encrypted", PASSWORD)
        ok = reach_progress(run)
        check("encrypted: right password reaches the list", ok, run.hash())
        tick_all(run)
        check("encrypted: the run finishes", save_and_wait(run))
        got = run.tree("out-b")
        check("encrypted: saved tree equals the originals (names and SHA-256)", got == tree_enc,
              "extra %s missing %s" % (len(set(got) - set(tree_enc)), len(set(tree_enc) - set(got))))
        check("encrypted: counts are 228 saved, 0 failed", (num(stat(run, "n-saved")), num(stat(run, "n-failed"))) == (len(tree_enc), 0))
        leak = run.c.value("""(() => {
          const pw = %s; const hay = [location.href, document.body.innerText, JSON.stringify(Object.entries(localStorage)), JSON.stringify(Object.entries(sessionStorage)), document.documentElement.outerHTML];
          return hay.some(h => h.includes(pw)); })()""" % json.dumps(PASSWORD))
        check("the password is not in the URL, the page, local or session storage", leak is False)

        # 4 not a backup
        for label, folder in (("a folder of other files", "in-notbackup"), ("an empty folder", "in-empty"), ("a broken Manifest.plist", "in-badplist")):
            pick_plain_folder(run, folder, "out-x")
            okm = run.until("document.querySelector('[role=alert]') && !document.querySelector('[role=alert]').hidden && document.querySelector('[role=alert]').textContent.includes('not an iPhone backup')", 20)
            check("not a backup (%s): plain message" % label, okm, run.text("[role=alert]"))
            check("not a backup (%s): stays on the pick screen" % label, run.hash() == "#/pick")
        # a folder that holds one backup folder
        pick_plain_folder(run, "in-parent", "out-p")
        check("a parent folder holding one backup: the backup inside is used", reach_progress(run), run.hash())

        # 5 cancel, then resume
        pick_plain_folder(run, "in-plain", "out-e", delay=40)
        reach_progress(run)
        tick_all(run)
        run.click("#save")
        run.until("document.querySelector('#cancel') && document.querySelector('progress') && document.querySelector('progress').value >= 3", 30)
        run.click("#cancel")
        check("cancel: the done screen says Stopped", run.until("location.hash === '#/done' && document.querySelector('h1').textContent === 'Stopped'", 30))
        saved1 = num(stat(run, "n-saved"))
        left = num(stat(run, "n-left"))
        check("cancel: some files saved, some left (%d saved, %d left)" % (saved1, left), 0 < saved1 < len(tree_plain) and left > 0 and saved1 + left == len(tree_plain), (saved1, left))
        part = run.tree("out-e")
        check("cancel: every saved file is whole and correct (no half files)", len(part) == saved1 and all(tree_plain.get(k) == v for k, v in part.items()), (len(part), saved1, [k for k, v in part.items() if tree_plain.get(k) != v][:3]))
        check("cancel: the backup is closed", closed(run))
        pick_plain_folder(run, "in-plain", "out-e")
        reach_progress(run)
        tick_all(run)
        save_and_wait(run)
        s2, k2 = num(stat(run, "n-saved")), num(stat(run, "n-skipped"))
        check("resume: skipped %d (done before), saved %d (the rest)" % (k2, s2), k2 == saved1 and s2 == len(tree_plain) - saved1, (s2, k2))
        check("resume: the final tree is complete and correct", run.tree("out-e") == tree_plain)

        # 6 ZIP fallback (no showDirectoryPicker): plain and encrypted
        run.inject(no_picker=True)
        run.load()
        zips_before = 0
        for label, folder, password, tree in (("zip plain", "in-plain", None, tree_plain), ("zip encrypted", "in-enc", PASSWORD, tree_enc)):
            run.go("#/pick")
            run.until("document.getElementById('folder-input')")
            check(label + ": no folder picker, only the file input", run.c.value("typeof window.showDirectoryPicker !== 'function' && !document.getElementById('pick-folder')") is True)
            run.c.value("__t.useInput(%s)" % json.dumps(folder), wait=True)
            if password:
                run.until("__t.visible('#password-box')", 20)
                run.c.value("(() => { document.getElementById('backup-password').value = %s; document.getElementById('unlock').click(); })()" % json.dumps(password))
            check(label + ": the list screen is reached", reach_progress(run), run.hash())
            check(label + ": the screen explains the ZIP download", "ZIP" in (run.c.value("document.body.innerText") or ""))
            tick_all(run)
            check(label + ": the run finishes", save_and_wait(run))
            check(label + ": Done has one filled button, the reminder", run.c.value(FILLED) == "remind", run.c.value(FILLED))
            zs = run.wait_downloads(zips_before + 1)
            check(label + ": one ZIP part was downloaded", len(zs) == zips_before + 1, [z.name for z in zs])
            if len(zs) > zips_before:
                z = zipfile.ZipFile(zs[-1])
                names = z.namelist()
                got = {n: hashlib.sha256(z.read(n)).hexdigest() + ":" + str(len(z.read(n))) for n in names}
                check(label + ": zipfile.testzip() finds no bad CRC", z.testzip() is None)
                check(label + ": the ZIP holds the expected names and bytes", got == tree, "names %d vs %d" % (len(got), len(tree)))
            zips_before = len(zs)
            shutil.rmtree(run.downloads)
            run.downloads.mkdir()
            zips_before = 0

        # 6b a ZIP run that is stopped before its first part is ready: nothing was saved, and the page says so
        run.go("#/pick")
        run.until("document.getElementById('folder-input')")
        run.c.value("__t.useInput('in-plain')", wait=True)
        reach_progress(run)
        tick_all(run)
        run.c.value("(() => { const b = Blob.prototype.arrayBuffer; window.__ab = b; Blob.prototype.arrayBuffer = async function () { await new Promise((r) => setTimeout(r, 60)); return b.call(this); }; })()")
        run.click("#save")
        run.until("document.querySelector('#cancel') && document.querySelector('progress') && document.querySelector('progress').value >= 3", 30)
        run.click("#cancel")
        check("zip stopped: the done screen says Stopped", run.until("location.hash === '#/done' && document.querySelector('h1').textContent === 'Stopped'", 30))
        run.c.value("Blob.prototype.arrayBuffer = window.__ab")
        words = run.c.value("document.querySelector('main').innerText") or ""
        n, left = num(stat(run, "n-saved")), num(stat(run, "n-left"))
        check("zip stopped: it counts no file as saved and says why (%d saved, %d left)" % (n, left), n == 0 and left == len(tree_plain) and "so nothing was saved" in words and "stays saved" not in words, words[:300])
        check("zip stopped: no ZIP file was downloaded", not list(run.downloads.glob("*.zip")))
        check("zip stopped: one filled button, Choose the backup again", run.c.value(FILLED) == "#/pick", run.c.value(FILLED))
        check("zip stopped: the backup is closed", closed(run))

        # 7 writer module: multi-part ZIP and a large encrypted file
        run.inject()
        run.load()
        r = run.c.value("""(async () => {
          const save = await import('/site/js/lib/save.js');
          const pick = await import('/site/js/screens/pick.js');
          const dec = await import('/site/js/backup/decrypt.js');
          const wa = await import('/site/js/backup/chat-media.js');
          const root = await navigator.storage.getDirectory();
          const plain = pick.handleSource(await root.getDirectoryHandle('in-plain'));
          const list = await wa.listChatMedia(plain);
          const names = wa.proposeOutputNames(list.items, { timeZone: 'utc' });
          const w = save.createZipWriter({ partBytes: 20000, settleMs: 400 });
          for (let i = 0; i < list.items.length; i++) await w.add(names[i], await plain(list.items[i].backupPath));
          const enc = await dec.openBackup(pick.handleSource(await root.getDirectoryHandle('in-enc')), %s);
          const big = await enc.getSource('06/06fe5459d018f465546160a191e9e719e103a43c');
          await w.add('Large/large.bin', big);
          const fin = await w.finish();
          // folder writer, same large file
          const out = await root.getDirectoryHandle('out-large', { create: true });
          const fw = save.createFolderWriter(out);
          const r1 = await fw.add('Large/large.bin', big);
          const r2 = await fw.add('Large/large.bin', big);
          return JSON.stringify({ parts: fin.parts, bigSize: big.size, first: r1.status, second: r2.status });
        })()""" % json.dumps(PASSWORD), wait=True)
        print("info - module run:", r)
        run.c.sleep(500)
        zs = run.wait_downloads(2, 90)
        check("multi-part ZIP: several parts were downloaded", len(zs) >= 3, [z.name for z in zs])
        union = {}
        bound_ok = True
        sizes = []
        big_alone = False
        for zp in zs:
            z = zipfile.ZipFile(zp)
            check("part %s: testzip finds no bad CRC" % zp.name, z.testzip() is None)
            infos = z.infolist()
            data = sum(i.file_size for i in infos)
            sizes.append((len(infos), zp.stat().st_size))
            if len(infos) > 1 and zp.stat().st_size > 20000:
                bound_ok = False
            if len(infos) == 1 and infos[0].filename == "Large/large.bin":
                big_alone = True
            for i in infos:
                b = z.read(i.filename)
                union[i.filename] = hashlib.sha256(b).hexdigest() + ":" + str(len(b))
        want = dict(tree_plain)
        want["Large/large.bin"] = sha(ROOT / "fixture-out-enc" / "large-plain.bin") + ":2100011"
        print("info - parts (files, bytes):", sizes)
        check("multi-part ZIP: parts of more than one file stay within 20,000 bytes", bound_ok, sizes)
        check("multi-part ZIP: the 2.1 MB file (over the bound) is alone in its own part", big_alone)
        check("multi-part ZIP: the union of the parts equals the expected tree", union == want, "%d vs %d" % (len(union), len(want)))
        lt = run.tree("out-large")
        check("folder writer: the 2.1 MB encrypted file is saved with the right SHA-256", lt.get("Large/large.bin") == want["Large/large.bin"], lt)

        # 8 screens: screenshots, overflow, hidden, network
        shots(run)
        run.drain()
    finally:
        run.drain()
        origins = {}
        for u in run.net:
            o = u.split("://")[0] + "://" + u.split("://")[1].split("/")[0] if "://" in u else u.split(":")[0]
            if u.startswith("blob:"):
                o = "blob:" + o[len("blob:"):]
            origins[o] = origins.get(o, 0) + 1
        print("info - network origins:", origins)
        check("network log: only same-origin requests (127.0.0.1:%d) plus blob and data URLs" % port,
              all(u.startswith(run.base) or u.startswith("blob:" + run.base) or u.startswith("data:") for u in run.net) and len(run.net) > 0,
              [u for u in run.net if not u.startswith(run.base)][:5])
        bad = [c for c in run.cons if PASSWORD in c or WRONG in c]
        check("console: the password never appears in a log", not bad)
        errs = [c for c in run.cons if c.startswith("exception")]
        check("console: no uncaught exception", not errs, errs[:3])
        run.stop()
        if awake:
            awake.terminate()
        server.terminate()
    print("%d of %d checks passed" % (total - failures, total))
    return 0 if failures == 0 else 3


def shots(run):
    variants = [(375, "light"), (375, "dark"), (1280, "light"), (1440, "light"), (1440, "dark")]
    rows = []
    for width, scheme in variants:
        run.c.call("Emulation.setDeviceMetricsOverride", width=width, height=900, deviceScaleFactor=1, mobile=False)
        run.c.call("Emulation.setEmulatedMedia", media="", features=[{"name": "prefers-color-scheme", "value": scheme}])
        tag = "%d-%s" % (width, scheme)
        run.inject()
        run.load()
        def snap(name):
            run.c.sleep(150)
            h = run.c.value("document.documentElement.scrollHeight")
            run.c.sleep(50)
            clip = {"x": 0, "y": 0, "width": width, "height": min(int(h), 4000), "scale": 1}
            import base64
            data = run.c.call("Page.captureScreenshot", format="png", clip=clip, captureBeyondViewport=True)["data"]
            (SHOTS / ("%s-%s.png" % (name, tag))).write_bytes(base64.b64decode(data))
            hidden = run.c.value("document.hidden")
            ov = run.c.value("__t.overflow()")
            rows.append((name, tag, hidden, ov))
        snap("1-home")
        pressed_states(run, "home " + tag)
        run.go("#/guide"); run.until("document.querySelector('h1')"); snap("2-guide")
        run.go("#/pick"); run.until("document.querySelector('#pick-folder')"); snap("3-pick")
        run.set_up("in-notbackup", "out-s")
        run.click("#pick-folder"); run.until("document.querySelector('[role=alert]') && !document.querySelector('[role=alert]').hidden", 15); snap("4-not-a-backup")
        run.set_up("in-enc", "out-s")
        run.click("#pick-folder"); run.until("__t.visible('#password-box')", 15); snap("5-password")
        run.c.value("(() => { document.getElementById('backup-password').value = 'wrong'; document.getElementById('unlock').click(); })()")
        run.until("document.querySelector('[role=alert]') && document.querySelector('[role=alert]').textContent.includes('Type it again')", 60); snap("6-wrong-password")
        submit_password(run, "width " + tag, PASSWORD)
        reach_progress(run); snap("7-choose")
        run.set_up("in-enc", "out-s-" + tag, 60)
        run.click("#save")
        run.until("document.querySelector('#cancel') && document.querySelector('progress') && document.querySelector('progress').value >= 5", 30)
        snap("8-saving")
        run.click("#cancel")
        run.until("location.hash === '#/done'", 30); snap("9-stopped")
        pick_plain_folder(run, "in-enc", "out-s-" + tag)
        run.until("__t.visible('#password-box')", 15); submit_password(run, "width " + tag + " again", PASSWORD)
        reach_progress(run); save_and_wait(run); snap("10-done")
    bad = [r for r in rows if r[2] is not False or r[3] != 0]
    check("screens: %d screenshots (10 screens x 5 variants) in %s" % (len(rows), SHOTS), len(rows) == 50, len(rows))
    check("screens: document.hidden is false and no box leaves the window sideways in any of them", not bad, bad[:6])


if __name__ == "__main__":
    sys.exit(main())
