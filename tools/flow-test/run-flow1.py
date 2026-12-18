#!/usr/bin/env python3
"""Screen test of the main path (slice ZS-FLOW1) in headless Chrome, at 375 and 1440 px. Local only.

Checks, with real mouse clicks and the browser's own Back:
  - every screen opens at the top, with its heading in view;
  - the layout shift of every screen stays at or under LIMIT, with and without the half second after a click
    that the browser's own measure leaves out;
  - leaving during a save asks first: the save goes on, "Keep saving" keeps it, "Stop saving" ends on the
    Stopped screen with its counts, and a save that finishes while the question is open ends on Finished;
  - a planted read error shows its own heading and text, never the technical message;
  - every screen has a title of its own.
Reuses the driver class of run-chrome.py. Needs both fixtures (scripts/make_fixture.py, and --encrypted) and the
tool sandbox off (--no-sandbox). Options: --repeat N (layout shift in N runs), --root DIR (another checkout to
test, for example an older version), --shots (screenshots in ~/Library/Caches/nomadic-audit/shots-flow1, outside
the repo). Exit code 0 only when every check passes.
"""
import base64
import hashlib
import importlib.util
import json
import sqlite3
import subprocess
import sys
import tempfile
from pathlib import Path

HERE = Path(__file__).resolve().parent
spec = importlib.util.spec_from_file_location("flow", str(HERE / "run-chrome.py"))
flow = importlib.util.module_from_spec(spec)
spec.loader.exec_module(flow)
cdp, check = flow.cdp, flow.check
SHOTS = Path.home() / "Library" / "Caches" / "nomadic-audit" / "shots-flow1"
WA = "AppDomainGroup-group.net.whatsapp.WhatsApp.shared"
LIMIT = 0.1
SIZES = ((375, 812), (1440, 900))

# Records every layout shift with the screen it happened on, and every title the page had.
WATCH = """
window.__shift = []; window.__titles = [];
new PerformanceObserver((l) => {
  const h = document.querySelector('main h1');
  for (const e of l.getEntries()) window.__shift.push({ at: location.hash + ' ' + (h ? h.textContent : ''), v: e.value, recent: e.hadRecentInput,
    who: e.sources.map((s) => s.node && (s.node.id || s.node.className || s.node.nodeName)).join(',') });
}).observe({ type: 'layout-shift', buffered: true });
document.addEventListener('DOMContentLoaded', () => new MutationObserver(() => {
  if (!window.__titles.includes(document.title)) window.__titles.push(document.title);
}).observe(document.head, { childList: true, subtree: true, characterData: true }));
"""


def file_path(name):
    file_id = hashlib.sha1((WA + "-" + name).encode("utf-8")).hexdigest()
    return file_id[:2] + "/" + file_id, file_id


def click(run, sel):
    """A real mouse click in the middle of the element, after scrolling it into view."""
    box = run.c.value("""(() => { const e = document.querySelector(%s); if (!e) return null; e.scrollIntoView({ block: 'center' });
      const r = e.getBoundingClientRect(); return [r.x + r.width / 2, r.y + r.height / 2]; })()""" % json.dumps(sel))
    if not box:
        return False
    for kind in ("mousePressed", "mouseReleased"):
        run.c.call("Input.dispatchMouseEvent", type=kind, x=box[0], y=box[1], button="left", clickCount=1)
    return True


def back(run):
    """The browser's own Back."""
    h = run.c.call("Page.getNavigationHistory")
    run.c.call("Page.navigateToHistoryEntry", entryId=h["entries"][h["currentIndex"] - 1]["id"])


def h1(run):
    return run.c.value("(document.querySelector('main h1') || {}).textContent")


def arrived(run, label, hash_, cond="true"):
    """The screen is open, at the very top, with its heading in the window."""
    ok = run.until("location.hash === %s && document.querySelector('main h1') && document.activeElement === document.querySelector('main h1') && (%s)" % (json.dumps(hash_), cond), 60)
    run.c.sleep(250)
    s = json.loads(run.c.value("JSON.stringify({ y: Math.round(scrollY), top: Math.round(document.querySelector('main h1').getBoundingClientRect().top), h: innerHeight })"))
    check("%s: opens at the top (scroll %s, heading at %s px)" % (label, s["y"], s["top"]), ok and s["y"] == 0 and 0 <= s["top"] < s["h"], (run.hash(), s))


def bottom(run):
    run.c.value("window.scrollTo(0, document.documentElement.scrollHeight)")
    run.c.sleep(100)


def snap(run, name):
    if "--shots" not in sys.argv:
        return
    SHOTS.mkdir(parents=True, exist_ok=True)
    (SHOTS / (name + ".png")).write_bytes(base64.b64decode(run.c.call("Page.captureScreenshot", format="png", captureBeyondViewport=False)["data"]))


def plant(run):
    """Backups that open but cannot be listed. All from the invented fixture."""
    files = json.loads((flow.ROOT / "fixture-out" / "expected.json").read_text())["backupFiles"]
    db = file_path("ChatStorage.sqlite")[0]
    for dest in ("in-nochat", "in-nofile", "in-baddb"):
        run.c.value("__t.seed(%s, '/fixture-out/backup/', %s)" % (json.dumps(dest), json.dumps([f for f in files if f != db])), wait=True)
    with tempfile.TemporaryDirectory() as d:
        copy = Path(d) / "Manifest.db"
        copy.write_bytes((flow.ROOT / "fixture-out" / "backup" / "Manifest.db").read_bytes())
        con = sqlite3.connect(str(copy))
        con.execute("DELETE FROM Files WHERE relativePath LIKE 'ChatStorage.sqlite%'")
        con.commit()
        con.close()
        data = base64.b64encode(copy.read_bytes()).decode()
    run.c.value("""(async () => {
      await __t.writeFile('in-nochat', 'Manifest.db', Uint8Array.from(atob('%s'), (c) => c.charCodeAt(0)));
      const b = new Uint8Array(await (await fetch('/fixture-out/backup/%s')).arrayBuffer());
      b.fill(0x20, 0, 100);
      await __t.writeFile('in-baddb', '%s', b);
      return true;
    })()""" % (data, db, db), wait=True)


def pick(run, inn, out, delay=0):
    run.set_up(inn, out, delay)
    run.go("#/pick")
    run.until("document.querySelector('#pick-folder')")
    click(run, "#pick-folder")


MAC_SAMPLE_PX = 708  # the sample line on Done, measured on the Mac at 375 px (ZS-DONE1, 2026-12-18)
FILLED = "[...document.querySelectorAll('main .btn:not(.secondary)')].filter((b) => b.getBoundingClientRect().height > 0).length"


def done1(run, t, w):
    """ZS-DONE1: one filled button, no frame on the heading, and at 375 px a Done screen under 2,000 px tall."""
    n = run.c.value(FILLED)
    check(t + ": one filled button (%s)" % n, n == 1, n)
    frame = run.c.value("(() => { const h = document.querySelector('main h1'); return document.activeElement === h ? getComputedStyle(h).outlineStyle : 'not focused'; })()")
    check(t + ": the heading has the focus and no frame (%s)" % frame, frame == "none", frame)
    if w >= 1000:
        lines = run.c.value("""(() => { const b = document.querySelector('#remind'); if (!b) return -1;
          const cs = getComputedStyle(b); const text = b.getBoundingClientRect().height - parseFloat(cs.paddingTop) - parseFloat(cs.paddingBottom);
          return Math.max(1, Math.round(text / parseFloat(cs.lineHeight) - 0.4)); })()""")
        why = run.c.value("""(() => { const b = document.querySelector('#remind'); if (!b) return 'none'; const cs = getComputedStyle(b);
          return [Math.round(b.getBoundingClientRect().width), Math.round(b.parentElement.getBoundingClientRect().width), cs.flex, cs.maxWidth, cs.lineHeight, Math.round(b.getBoundingClientRect().height)].join(' '); })()""")
        check(t + ": the main button holds its words on one line (%s)" % lines, lines == 1, why)
        hs = run.c.value("[...document.querySelectorAll('.done-grid > .card')].map((e) => Math.round(e.getBoundingClientRect().height))")
        check(t + ": the two cards side by side are the same height (%s)" % hs, len(hs) == 2 and hs[0] == hs[1], hs)
    if w < 600:
        tall = run.c.value("document.documentElement.scrollHeight")
        parts = run.c.value("""[...document.querySelectorAll('body > *, main > *, main > * > *, .done-grid > * > *')].map((e) => (e.id || e.className || e.tagName) + ' ' + Math.round(e.getBoundingClientRect().height)).join(', ')""")
        em = run.c.value("""(() => { const s = document.createElement('span'); s.textContent = 'The saved copies have no password, even if your backup has one.';
          s.style.whiteSpace = 'nowrap'; document.querySelector('main p').append(s); const w = s.getBoundingClientRect().width; s.remove(); return Math.round(w); })()""")
        # The limit is for the Mac system font, where the audit measured 3,334 px. A wider system font (Linux in CI)
        # wraps more lines from the same words, so the limit grows by the measured width ratio, at most 12 percent.
        limit = round(2000 * min(max(em / MAC_SAMPLE_PX, 1.0), 1.12))
        check(t + ": under %s px tall (%s px; sample line %s px wide, %s on the Mac)" % (limit, tall, em, MAC_SAMPLE_PX), tall < limit, parts)


def counters(run, t):
    """ZS-DONE1: Saving shows one counter, not two that disagree."""
    n = run.c.value("""[...document.querySelectorAll('main *')].filter((e) => { const r = e.getBoundingClientRect();
      return r.width > 1 && r.height > 1 && [...e.childNodes].some((c) => c.nodeType === 3 && /\\d+ of \\d+/.test(c.textContent)); }).length""")
    check(t + ": one counter on the screen (%s)" % n, n == 1, n)


def guide_gap(run, t):
    """ZS-DONE1: each guide number sits clear of the heading or step above it (8 px or more)."""
    gap = run.c.value("""(() => { let min = 1e9; for (const ol of document.querySelectorAll('main ol.steps')) { let prev = ol.previousElementSibling;
      for (const li of ol.children) { const top = li.getBoundingClientRect().top + parseFloat(getComputedStyle(li, '::before').top);
        if (prev) min = Math.min(min, top - prev.getBoundingClientRect().bottom); prev = li; } } return Math.round(min); })()""")
    check(t + ": the guide numbers are clear of the text above (%s px)" % gap, gap >= 8, gap)


def walk(run, w):
    """Every screen by real clicks, each left from its bottom, then the browser's Back."""
    t = "%d px" % w
    arrived(run, t + " Home", run.hash() or "")
    for name, h in (("Guide", "#/guide"), ("Helper", "#/helper"), ("Pick", "#/pick")):
        bottom(run)
        click(run, "main a[href='%s']" % h)
        arrived(run, "%s Home to %s" % (t, name), h)
        if name == "Guide":
            guide_gap(run, t + " Guide")
        bottom(run)
        back(run)
        arrived(run, "%s Back from %s to Home" % (t, name), "#/")
    run.go("#/nope")
    arrived(run, t + " Not found", "#/nope")
    click(run, "main a[href='#/']")
    arrived(run, t + " Not found to Home", "#/")


def main_path(run, w, out, full):
    """The encrypted fixture from the folder to the Done screen, then the guide to free up space and Back."""
    t = "%d px" % w
    pick(run, "in-enc", out, 2)
    check(t + " Pick: the password box opens", run.until("__t.visible('#password-box')", 30))
    run.c.sleep(700)  # the page settles; a shift after this is not hidden by the click
    if full:
        snap(run, "%d-1-password" % w)
        run.c.call("Input.insertText", text=flow.WRONG)
        click(run, "#unlock")
        check(t + " Pick: a wrong password says so, inside the window", run.until("""(() => { const a = document.querySelector('main [role=alert]'); const r = a.getBoundingClientRect();
          return !a.hidden && a.textContent.includes('Type it again') && r.top >= 0 && r.bottom <= innerHeight; })()""", 60))
        run.c.sleep(300)
        snap(run, "%d-2-wrong-password" % w)
    run.c.call("Input.insertText", text=flow.PASSWORD)
    click(run, "#unlock")
    arrived(run, t + " Choose", "#/progress", "document.querySelector('#save')")
    run.c.sleep(500)
    bottom(run)
    click(run, "#save")
    arrived(run, t + " Saving", "#/progress", "document.querySelector('#cancel')")
    if run.until("location.hash === '#/progress' && / of /.test((document.getElementById('count') || {}).textContent || '')", 10):
        counters(run, t + " Saving")
    else:
        check(t + " Saving: the counter was seen", False)
    if full:
        snap(run, "%d-3-saving" % w)
    arrived(run, t + " Done", "#/done")
    run.c.sleep(700)
    done1(run, t + " Done", w)
    if full:
        snap(run, "%d-4-done" % w)
    bottom(run)
    click(run, "main a[href='#/free-up']")
    arrived(run, t + " Done to Free up", "#/free-up")
    bottom(run)
    back(run)
    arrived(run, t + " Back from Free up to Done", "#/done")


def shown(run, *keys):
    """Each sentence of strings.js is on the screen, inside the window from side to side. Returns the missing ones."""
    return json.loads(run.ev("""const { T } = await import('./js/strings.js');
      const all = [...document.querySelectorAll('main p, main li')];
      return JSON.stringify(%s.filter((k) => !all.some((e) => {
        const r = e.getBoundingClientRect();
        return T[k] && e.textContent.includes(T[k].trim()) && r.height > 0 && r.left >= 0 && r.right <= innerWidth;
      })));""" % json.dumps(keys)))


def safety(run, w):
    """ZS-SAFE1: the honest safety words, and an unlocked backup that does not stay open after a stop."""
    t = "%d px safety" % w
    run.go("#/helper")
    arrived(run, t + " Helper", "#/helper")
    miss = shown(run, "helper_a_backup_that_has", "helper_use_the_helper_if", "helper_to_make_one_without", "helper_terminal_needs_permission_to",
                 "helper_encrypt_again", "helper_terminal_off_again", "helper_this_puts_the_photos", "helper_both_ask_you_to", "helper_storage_the_items_are")
    check(t + ": the helper page shows its advice, both 'put it back' sentences and the hedges", not miss, miss)
    text = run.text("main") or ""
    order = [text.find(x) for x in ("If your backup has a password, use the browser tool", "Open the browser tool", "Use the helper only if", "untick \"Encrypt local backup\"", "put the settings back", "tick the box again")]
    check(t + ": the browser tool comes first, the way back comes after", -1 not in order and order == sorted(order), order)
    gap = run.c.value("(() => { const b = document.querySelector(\"main .card a.btn[href='#/pick']\"); const p = [...document.querySelectorAll('main .card p')].find((x) => x.getBoundingClientRect().top >= b.getBoundingClientRect().bottom); return Math.round(p.getBoundingClientRect().top - b.getBoundingClientRect().bottom); })()")
    check(t + ": the button does not touch the text below it (%s px)" % gap, gap >= 12, gap)
    snap(run, "%d-7-helper" % w)
    run.c.value("document.getElementById('put-back').scrollIntoView()")
    snap(run, "%d-8-put-back" % w)

    def open_locked(delay):
        run.set_up("in-enc", "out-safe-%d" % w, delay)
        click(run, "#pick-folder")
        run.until("__t.visible('#password-box')", 30)
        run.c.sleep(500)
        run.c.call("Input.insertText", text=flow.PASSWORD)
        click(run, "#unlock")
        flow.reach_progress(run)
        run.c.sleep(300)

    run.go("#/pick")
    run.until("document.querySelector('#pick-folder')")
    open_locked(60)
    check(t + ": Choose says the copies have no password", not shown(run, "dom_copies_no_password"))
    check(t + ": the backup is open before the save (the check below can fail)", flow.closed(run) is False)
    run.c.value("[...document.querySelectorAll('main p, main li')].find((p) => p.textContent.startsWith('The saved copies')).scrollIntoView({ block: 'center' })")
    snap(run, "%d-9-choose" % w)
    click(run, "#save")
    run.until("document.getElementById('cancel') && document.querySelector('main progress').value >= 3", 60)
    click(run, "#cancel")
    arrived(run, t + " Stopped", "#/done", "document.querySelector('main h1').textContent === 'Stopped'")
    check(t + ": a stopped save closes the unlocked backup", flow.closed(run))
    miss = shown(run, "done_the_run_was_stopped", "done_save_rest_folder", "done_backup_closed_password", "dom_copies_no_password")
    check(t + ": Stopped says how to save the rest and that the backup is closed", not miss, miss)
    n = run.c.value(FILLED)
    check(t + ": Stopped has one filled button, Choose the backup again (%s)" % n, n == 1 and run.c.value("document.querySelector('main a.btn:not(.secondary)').getAttribute('href')") == "#/pick", n)
    snap(run, "%d-10-stopped" % w)
    saved = flow.num(flow.stat(run, "n-saved"))
    bottom(run)
    click(run, "main a.btn[href='#/pick']")
    arrived(run, t + " Stopped to Pick", "#/pick")
    open_locked(0)
    click(run, "#save")
    arrived(run, t + " Finished", "#/done", "document.querySelector('main h1').textContent === 'Finished'")
    skipped = flow.num(flow.stat(run, "n-skipped"))
    check(t + ": the same backup and folder again skip what was there (%d of %d)" % (skipped, saved), saved > 0 and skipped == saved)
    check(t + ": Done says the copies have no password", not shown(run, "dom_copies_no_password"))
    run.c.value("[...document.querySelectorAll('main p, main li')].find((p) => p.textContent.startsWith('The saved copies')).scrollIntoView({ block: 'center' })")
    snap(run, "%d-11-done" % w)


def shifts(run, w, n):
    per = {}
    for s in json.loads(run.c.value("JSON.stringify(window.__shift)")):
        k = per.setdefault(s["at"], [0, 0, set()])
        k[0] += 0 if s["recent"] else s["v"]
        k[1] += s["v"]
        k[2].add(s["who"])
    worst = max([v[1] for v in per.values()] or [0])
    print("       run %d, %d px, layout shift (standard, all): %s" % (n, w, {k: [round(v[0], 3), round(v[1], 3), sorted(v[2])] for k, v in per.items()} or "none"))
    check("%d px run %d: layout shift at most %.1f on every screen (worst %.3f)" % (w, n, LIMIT, worst), worst <= LIMIT)


def leaving(run, w):
    t = "%d px leaving" % w
    asks = "(document.getElementById('leave') || {}).open === true"
    value = "document.querySelector('main progress').value"

    def start(out, delay):
        pick(run, "in-plain", out, delay)
        flow.reach_progress(run)
        flow.tick_all(run)
        click(run, "#save")
        run.until("document.getElementById('cancel') && %s >= 3" % value, 60)

    start("out-leave-%d" % w, 60)
    run.c.sleep(600)
    back(run)
    check(t + ": Back during a save asks first", run.until(asks, 5), run.hash())
    check(t + ": the address is still the saving screen", run.hash() == "#/progress" and run.text("#leave h2") == "Stop saving?", run.hash())
    check(t + ": the focus is on Keep saving", run.c.value("document.activeElement.id") == "leave-keep")
    snap(run, "%d-5-leave" % w)
    a = run.c.value(value)
    run.c.sleep(1200)
    b = run.c.value(value)
    check(t + ": the save goes on while the question is open (%s to %s)" % (a, b), b > a)
    back(run)
    run.c.sleep(300)
    check(t + ": Back again keeps the same question", run.c.value(asks) is True and run.hash() == "#/progress", run.hash())
    click(run, "#leave-keep")
    c = run.c.value(value)
    run.c.sleep(1000)
    check(t + ": Keep saving closes the question and the save goes on", run.c.value(asks) is False and run.c.value(value) > c and h1(run) == "Saving your files", h1(run))
    click(run, ".brand")
    check(t + ": a link to another screen asks too", run.until(asks, 5) and run.hash() == "#/progress", run.hash())
    click(run, "#leave-stop")
    check(t + ": Stop saving ends on the Stopped screen", run.until("location.hash === '#/done' && document.querySelector('main h1').textContent === 'Stopped'", 30), (run.hash(), h1(run)))
    saved, left = flow.num(flow.stat(run, "n-saved")), flow.num(flow.stat(run, "n-left"))
    tree = run.tree("out-leave-%d" % w)
    check(t + ": it says how many were saved (%d) and left (%d), and the folder agrees" % (saved, left), saved > 0 and left > 0 and len(tree) == saved, len(tree))
    click(run, ".brand")
    arrived(run, t + ", then Home", "#/")
    check(t + ": the question does not come back after the save has ended", run.c.value("document.getElementById('leave')") is None)

    start("out-finish-%d" % w, 12)
    back(run)
    asked = run.until(asks, 5)
    check(t + ": a save that ends while the question is open shows Finished", asked and run.until("location.hash === '#/done' && document.querySelector('main h1').textContent === 'Finished'", 120), (asked, run.hash(), h1(run)))


def read_errors(run, w):
    t = "%d px read error" % w
    seen = {}
    lost = "(() => { const g = FileSystemFileHandle.prototype.getFile; window.__getFile = g; FileSystemFileHandle.prototype.getFile = function () { return this.name === '%s' ? Promise.reject(new DOMException('planted', 'NotReadableError')) : g.call(this); }; })()" % file_path("ChatStorage.sqlite")[1]
    for folder, title, words in (("in-nochat", "No chat media found", "holds no data from the chat app"), ("in-nofile", "This backup is not complete", "missing from the folder"),
                                 ("in-baddb", "This backup could not be read", "damaged or unfinished"), ("in-plain", "This backup could not be read", "could no longer read the folder")):
        if folder == "in-plain":
            run.c.value(lost)
        pick(run, folder, "out-unused")
        run.until("location.hash === '#/progress' && document.querySelector('main [role=alert]')", 30)
        text = run.text("main [role=alert]") or ""
        seen[folder] = text
        check("%s: %s says what went wrong" % (t, folder), h1(run) == title and words in text and "sqlite" not in text.lower() and "planted" not in text, (h1(run), text))
        snap(run, "%d-6-%s" % (w, folder))
    run.c.value("FileSystemFileHandle.prototype.getFile = window.__getFile")
    check(t + ": the four messages differ", len(set(seen.values())) == 4)


def titles(run, w):
    got = [t for t in json.loads(run.c.value("JSON.stringify(window.__titles)"))]
    want = ["Save the photos", "backup", "Choose your backup folder", "Looking for your media", "Choose what to save", "Saving your files", "Checking your copies", "Finished", "Stopped",
            "This page does not exist", "No chat media found"]
    missing = [x for x in want if not any(x in t for t in got)]
    check("%d px: %d different titles, each with the name of the tool" % (w, len(got)), len(got) >= 11 and not missing and all(t.endswith(" - Zimsaved (test version)") for t in got), (missing, got))
    if w == SIZES[0][0]:
        print("       titles: " + "; ".join(got))


def main():
    if "--root" in sys.argv:
        flow.ROOT = Path(sys.argv[sys.argv.index("--root") + 1]).resolve()
    repeat = int(sys.argv[sys.argv.index("--repeat") + 1]) if "--repeat" in sys.argv else 1
    for f in ("fixture-out/expected.json", "fixture-out-enc/expected.json"):
        if not (flow.ROOT / f).exists():
            print("missing " + f + ": build both fixtures first")
            return 2
    port = cdp.free_port()
    server = subprocess.Popen([sys.executable, "-m", "http.server", str(port), "--bind", "127.0.0.1"], cwd=str(flow.ROOT),
                              stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
    run = flow.Run(port)
    try:
        cdp.wait_http(run.base + "site/index.html")
        run.start()
        run.inject()
        run.c.call("Page.addScriptToEvaluateOnNewDocument", source=WATCH)
        run.load()
        flow.seed(run)
        plant(run)
        for w, h in SIZES:
            run.c.call("Emulation.setDeviceMetricsOverride", width=w, height=h, deviceScaleFactor=1, mobile=w < 600)
            for n in range(1, repeat + 1):
                run.load()
                if n == 1:
                    snap(run, "%d-0-home" % w)
                walk(run, w)
                main_path(run, w, "out-path-%d-%d" % (w, n), n == 1)
                if n == 1:
                    leaving(run, w)
                    safety(run, w)
                    read_errors(run, w)
                    titles(run, w)
                shifts(run, w, n)
            click(run, ".brand")
            run.until("location.hash === '#/' && document.title.startsWith('Save the photos') && document.activeElement === document.querySelector('main h1')")
            # the skip link moves the focus and stays on the screen
            run.c.value("document.querySelector('.skip').click()")
            run.c.sleep(200)
            check("%d px: the skip link moves the focus and stays on the screen" % w, run.hash() == "#/" and run.c.value("document.activeElement.id") == "view", run.hash())
        run.drain()
        outside = [u for u in run.net if not u.startswith((run.base, "data:", "blob:"))]
        check("network: %d requests, all to the same origin" % len(run.net), run.net and not outside, outside[:5])
        errs = [c for c in run.cons if c.startswith("exception")]
        check("console: no uncaught exception", not errs, errs[:3])
    finally:
        run.stop()
        server.terminate()
    print("%d of %d checks passed" % (flow.total - flow.failures, flow.total))
    return 0 if flow.failures == 0 else 3


if __name__ == "__main__":
    sys.exit(main())
