#!/usr/bin/env python3
"""Update-delivery test (slice ZS-UPD1) in headless Chrome. Local server only, invented data only, never published.

Proves that an installed older copy finds the current release when the person returns to the page, that nothing
the person typed or opened is reloaded away, that nothing is lost from any browser storage, and that no user data
sits in a release-scoped cache. Older releases are taken from git history (git archive), not copied by hand.

Scenarios (one fresh Chrome profile each):
  old-<sha>     an older release (first ever, last before the rename) is installed, then the current one is served.
  next-release  the current release is installed, then a changed release is served (the normal case from now on).
  busy          a page with typed text or an open backup is never reloaded, also not by another tab's update.
  failed-install  a release that cannot finish installing is reported to the person; the running copy carries on.
  bare-registration  a worker registered without ?v= refuses to install (no made-up cache).
  offline-uncached   offline, an uncached file ends as a network error.
Static checks: every past start_url, scope, service worker path and cache name from git history; no storage API
is used by the app (so a new one forces this test to be extended).
Needs full git history (CI: fetch-depth 0). Exit 0 only when every check passes.
"""
import json, os, re, time, shutil, subprocess, sys, tempfile, threading, urllib.request
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent / "lib"))
import cdp  # noqa: E402

ROOT = Path(__file__).resolve().parent.parent.parent
SITE = ROOT / "site"
OLD_RELEASES = {  # first release ever, and the last one before the cache prefix changed
    "first": "b17f3bb8af796fc04a58811584e45f545752d74b",
    "pre-rename": "ee3f58ddf139737f5df7bab0d498dc13a7e04d96",
}
failures = total = 0


def check(name, ok, detail=""):
    global failures, total
    total += 1
    failures += (not ok)
    print(("ok   - " if ok else "FAIL - ") + name + ("" if ok or not detail else ": " + str(detail)[:400]), flush=True)


def git(*args):
    return subprocess.run(["git", "-C", str(ROOT), *args], capture_output=True, text=True, check=True).stdout


def extract(sha, dest):
    """The site/ folder of one commit, as it was shipped."""
    dest.mkdir(parents=True)
    arc = subprocess.run(["git", "-C", str(ROOT), "archive", sha, "site"], capture_output=True, check=True).stdout
    subprocess.run(["tar", "-x", "-C", str(dest)], input=arc, check=True)
    return dest / "site"


def headers_of_site():
    """The '/*' block of site/_headers: the host sends it on every page (CSP included)."""
    out, on = {}, False
    for line in (SITE / "_headers").read_text().splitlines():
        if line.startswith("/"):
            on = line.strip() == "/*"
        elif on and ":" in line:
            k, v = line.strip().split(":", 1)
            out[k] = v.strip()
    return out


class Handler(SimpleHTTPRequestHandler):
    """Serves server.root (switchable, so one origin can be an old and then a new release), with the host's headers."""
    def translate_path(self, path):
        return str(self.server.root / urllib.request.url2pathname(path.split("?", 1)[0].split("#", 1)[0]).lstrip("/\\"))
    def end_headers(self):
        for k, v in self.server.extra.items():
            self.send_header(k, v)
        if self.path.split("?")[0].endswith(("/sw.js", "/asset-manifest.json")):
            self.send_header("Cache-Control", "no-cache")
        super().end_headers()
    def do_GET(self):
        if getattr(self.server, "drop", False):          # simulated outage: close the connection without an answer
            self.close_connection = True
            self.connection.close()
            return
        super().do_GET()
    def log_message(self, *a):
        pass


def start_server():
    srv = ThreadingHTTPServer(("127.0.0.1", cdp.free_port()), Handler)
    srv.root = SITE
    srv.extra = headers_of_site()
    threading.Thread(target=srv.serve_forever, daemon=True).start()
    return srv


class Tab:
    def __init__(self, c):
        self.c = c
        c.call("Page.enable"); c.call("Runtime.enable")
    def ev(self, expr):
        try:
            return self.c.value("(async () => { " + expr + " })()", wait=True)
        except RuntimeError:   # the page navigated away under us: a reload the test did not expect
            return None
    def until(self, cond, timeout=25):
        end = time.time() + timeout
        while time.time() < end:
            try:
                if self.c.value("(() => { try { return !!(" + cond + "); } catch (e) { return false; } })()") is True:
                    return True
            except RuntimeError:
                pass
            time.sleep(150 / 1000)
        return False
    def load(self, url):
        self.c.call("Page.navigate", url="about:blank"); time.sleep(100 / 1000)
        self.c.call("Page.navigate", url=url)
        self.until("document.readyState === 'complete' && document.querySelector('h1')")


class Browser:
    def __init__(self):
        self.chrome, self.profile, self.own, c = cdp.start_chrome()
        self.port = [a for a in self.chrome.args if a.startswith("--remote-debugging-port=")][0].split("=")[1]
        self.tab = Tab(c)
    def new_tab(self, url):
        n0 = set(t["id"] for t in json.load(urllib.request.urlopen(f"http://127.0.0.1:{self.port}/json")))
        req = urllib.request.Request(f"http://127.0.0.1:{self.port}/json/new?{url}", method="PUT")
        t = json.load(urllib.request.urlopen(req, timeout=10))
        return Tab(cdp.CDP(t["webSocketDebuggerUrl"]))
    def stop(self):
        cdp.stop_chrome(self.chrome, self.profile, self.own)


PLANT = """
  localStorage.setItem('canary-ls', 'ls-value'); sessionStorage.setItem('canary-ss', 'ss-value');
  await new Promise((ok, no) => { const r = indexedDB.open('canary-db', 1);
    r.onupgradeneeded = () => r.result.createObjectStore('s'); r.onerror = () => no(r.error);
    r.onsuccess = () => { const t = r.result.transaction('s', 'readwrite'); t.objectStore('s').put('idb-value', 'k');
      t.oncomplete = () => { r.result.close(); ok(); }; }; });
  const root = await navigator.storage.getDirectory();
  const fh = await root.getFileHandle('canary.txt', { create: true });
  const w = await fh.createWritable(); await w.write('opfs-value'); await w.close();
  const uc = await caches.open('user-canary'); await uc.put('/canary-entry', new Response('cache-value'));
  return true;
"""
READ = """
  const out = {};
  out.ls = localStorage.getItem('canary-ls'); out.ss = sessionStorage.getItem('canary-ss');
  out.idb = await new Promise((ok, no) => { const r = indexedDB.open('canary-db', 1);
    r.onerror = () => no(r.error);
    r.onsuccess = () => { const q = r.result.transaction('s').objectStore('s').get('k');
      q.onsuccess = () => { r.result.close(); ok(q.result); }; }; });
  const root = await navigator.storage.getDirectory();
  const f = await (await root.getFileHandle('canary.txt')).getFile(); out.opfs = await f.text();
  const uc = await caches.open('user-canary'); const hit = await uc.match('/canary-entry'); out.cache = hit ? await hit.text() : null;
  return out;
"""
CACHE_STATE = """
  const names = await caches.keys(); const o = { names };
  o.entries = {};
  for (const n of names) { if (n.startsWith('zimsaved-') || n.startsWith('whatsapp-saver-')) {
    o.entries[n] = (await (await caches.open(n)).keys()).map((r) => new URL(r.url).pathname); } }
  o.ctl = navigator.serviceWorker.controller ? new URL(navigator.serviceWorker.controller.scriptURL).searchParams.get('v') : null;
  o.version = document.getElementById('version').textContent;
  return o;
"""
EXPECT = {"ls": "ls-value", "ss": "ss-value", "idb": "idb-value", "opfs": "opfs-value", "cache": "cache-value"}


def manifest_of(tree):
    return json.loads((tree / "asset-manifest.json").read_text())


def install_old(srv, base, old_tree):
    """Install a release for real: service worker controls the page, caches filled, canaries planted."""
    srv.root = old_tree
    br = Browser()
    t = br.tab
    t.load(base)
    t.until("navigator.serviceWorker.controller")
    t.load(base)   # second load: now served by the worker, like a returning person
    return br, t


def scenario_update(srv, base, label, old_tree, new_tree, old_prefix):
    print(f"-- {label}", flush=True)
    old_v, new_v = manifest_of(old_tree)["version"], manifest_of(new_tree)["version"]
    check(f"{label}: the two releases differ", old_v != new_v, (old_v, new_v))
    br, t = install_old(srv, base, old_tree)
    try:
        st = t.ev(CACHE_STATE)
        check(f"{label}: old release installed (cache {old_prefix}{old_v}, controller v={old_v}, version line)",
              st["ctl"] == old_v and (old_prefix + old_v) in st["names"] and st["version"] == old_v, st)
        check(f"{label}: old release page holds nothing but its own files in its cache",
              all(p in ("/", *["/" + f for f in manifest_of(old_tree)["files"] if f != "sw.js"]) for p in st["entries"][old_prefix + old_v]))
        t.ev(PLANT)
        t.ev("window.__marker = 'same-page';")
        srv.root = new_tree                                       # the new release goes live
        t.ev("document.dispatchEvent(new Event('visibilitychange'));")   # the person returns to the app
        found = t.until("!document.getElementById('update').hidden", 25)
        check(f"{label}: the update is found on return to the app (bar shown)", found)
        time.sleep(2000 / 1000)
        check(f"{label}: nothing reloaded by itself while the bar is shown",
              t.ev("return window.__marker;") == "same-page" and t.ev("return document.getElementById('version').textContent;") == old_v)
        t.ev("document.getElementById('update-go').click();")
        done = t.until("window.__marker === undefined && document.getElementById('version').textContent === %s" % json.dumps(new_v), 30)
        check(f"{label}: after the person chooses Reload, the page runs the new release (version line {new_v})", done)
        t.until("navigator.serviceWorker.controller && new URL(navigator.serviceWorker.controller.scriptURL).searchParams.get('v') === %s" % json.dumps(new_v))
        st = t.ev(CACHE_STATE)
        check(f"{label}: only the new release cache is left (zimsaved-{new_v}); old caches of this program removed",
              [n for n in st["names"] if n.startswith(("zimsaved-", "whatsapp-saver-"))] == ["zimsaved-" + new_v], st["names"])
        want = {"/"} | {"/" + f for f in manifest_of(new_tree)["files"] if f != "sw.js"}
        got = set(st["entries"].get("zimsaved-" + new_v, []))
        check(f"{label}: the release cache holds only shipped files and is complete (offline copy)", got == want, (sorted(want - got), sorted(got - want)))
        check(f"{label}: no user data in a release-scoped cache (canary key absent)", "/canary-entry" not in got)
        check(f"{label}: controller is the new worker (sw.js?v={new_v})", st["ctl"] == new_v, st["ctl"])
        after = t.ev(READ)
        for k, v in EXPECT.items():
            check(f"{label}: {k} survived the update", after.get(k) == v, after)
        check(f"{label}: the unrelated cache user-canary survived", "user-canary" in st["names"], st["names"])
    finally:
        br.stop()


def scenario_busy(srv, base, cur_tree, next_tree):
    print("-- busy", flush=True)
    srv.root = cur_tree
    br, t = install_old(srv, base, cur_tree)
    t2 = None
    try:
        new_v = manifest_of(next_tree)["version"]
        t.ev(PLANT)
        t2 = br.new_tab(base)
        t2.until("document.readyState === 'complete' && document.querySelector('h1') && navigator.serviceWorker.controller")
        srv.root = next_tree
        for tab in (t, t2):
            tab.ev("window.__marker = 'same-page'; document.dispatchEvent(new Event('visibilitychange'));")
        check("busy: the update is found in both open tabs", t.until("!document.getElementById('update').hidden", 25) and t2.until("!document.getElementById('update').hidden", 25))
        def still(tab, text=None):
            ok = tab.ev("return window.__marker;") == "same-page"
            return ok and (text is None or tab.ev("return document.getElementById('typed').value;") == text)
        # a) typed text
        t.ev("const i = document.createElement('input'); i.id = 'typed'; i.type = 'text'; i.value = 'typed-text-canary'; document.body.append(i);")
        t.ev("document.getElementById('update-go').click();")
        time.sleep(2500 / 1000)
        check("busy: typed text, Reload pressed: page not reloaded, text intact, reason shown",
              still(t, "typed-text-canary") and t.ev("return !document.getElementById('update-note').hidden;"))
        # b) a backup open in memory (an import or copy in progress)
        t.ev("document.getElementById('typed').value = '';")
        t.ev("(await import('./js/lib/session.js')).session.backup = { invented: true };")
        t.ev("document.getElementById('update-go').click();")
        time.sleep(2500 / 1000)
        check("busy: a backup held in memory, Reload pressed: page not reloaded", still(t))
        # c) another tab chooses the update: this busy tab must not follow by itself
        t2.ev("document.getElementById('update-go').click();")
        t2.until("window.__marker === undefined && document.getElementById('version').textContent === %s" % json.dumps(new_v), 30)
        time.sleep(3000 / 1000)
        check("busy: another tab applied the update: the busy tab was not reloaded", still(t) and t.ev("return navigator.serviceWorker.controller.scriptURL.includes('v=' + %s);" % json.dumps(new_v)))
        check("busy: the idle tab did reload into the new release", t2.ev("return document.getElementById('version').textContent;") == new_v)
        # d) done: work finished, the person presses the button, the page moves on
        t.ev("(await import('./js/lib/session.js')).session.backup = null;")
        t.ev("document.getElementById('update-go').click();")
        check("busy: when the work is finished, Reload works and shows the new version line",
              t.until("window.__marker === undefined && document.getElementById('version').textContent === %s" % json.dumps(new_v), 30))
        after = t.ev(READ)
        for k, v in EXPECT.items():
            check(f"busy: {k} survived", after.get(k) == v, after)
    finally:
        if t2:
            t2.c.sock.close()
        br.stop()


def scenario_failed_install(srv, base, cur_tree, work):
    """A next release whose manifest names a file that cannot be downloaded: the install cannot finish.
    The running copy must carry on, offer no reload, and tell the person in plain words (ZS-D1)."""
    print("-- failed-install", flush=True)
    bad = work / "failed"
    shutil.copytree(cur_tree, bad)
    m = manifest_of(bad)
    m["version"] = "failedinstall"
    m["files"]["js/not-shipped.js"] = "000000000000"      # listed, but absent on the server: addAll rejects
    (bad / "asset-manifest.json").write_text(json.dumps(m))
    br, t = install_old(srv, base, cur_tree)
    try:
        cur_v = manifest_of(cur_tree)["version"]
        t.ev("window.__marker = 'same-page';")
        srv.root = bad
        t.ev("document.dispatchEvent(new Event('visibilitychange'));")
        shown = t.until("document.getElementById('update-failed').hidden === false", 25)
        check("failed-install: the person is told the update could not finish", shown)
        txt = t.ev("return document.getElementById('update-failed').textContent;") or ""
        check("failed-install: the text is the one in strings.js", "could not finish" in txt, txt)
        check("failed-install: no reload is offered (button and 'newer version' line hidden)",
              t.ev("return document.getElementById('update-go').hidden && document.getElementById('update-ready').hidden;") is True)
        st = t.ev(CACHE_STATE)
        check("failed-install: the running copy is untouched (same page, same version, same controller)",
              t.ev("return window.__marker;") == "same-page" and st["ctl"] == cur_v and st["version"] == cur_v, st)
        check("failed-install: no half-filled cache is activated for the failed release (controller stays on the running copy)",
              st["ctl"] == cur_v, st)
    finally:
        br.stop()


def scenario_bare_registration(srv, base, cur_tree):
    """A registration without ?v= is refused: no zimsaved-dev cache appears (ZS-D1)."""
    print("-- bare-registration", flush=True)
    srv.root = cur_tree
    br = Browser()
    t = br.tab
    try:
        t.load(base)
        t.until("navigator.serviceWorker.controller")
        t.ev("for (const r of await navigator.serviceWorker.getRegistrations()) await r.unregister();"
             " for (const n of await caches.keys()) await caches.delete(n); return true;")
        state = t.ev("""
          let state = 'none';
          try {
            const reg = await navigator.serviceWorker.register('sw.js');
            const w = reg.installing || reg.waiting || reg.active;
            await new Promise((ok) => { if (!w || w.state === 'redundant') return ok(); w.addEventListener('statechange', () => { if (w.state === 'redundant' || w.state === 'activated') ok(); }); setTimeout(ok, 8000); });
            state = w ? w.state : 'none';
          } catch (e) { state = 'rejected'; }
          return { state, names: await caches.keys() };""")
        check("bare-registration: the worker without ?v= does not install (redundant or rejected)",
              state and state["state"] in ("redundant", "rejected"), state)
        check("bare-registration: no zimsaved-dev or other cache is created", state and state["names"] == [], state)
    finally:
        br.stop()


def scenario_offline_uncached(srv, base, cur_tree):
    """Offline, an uncached non-navigation request ends as a plain network error (a rejected fetch), and a
    cached file still answers (ZS-D1)."""
    print("-- offline-uncached", flush=True)
    srv.root = cur_tree
    br, t = install_old(srv, base, cur_tree)
    try:
        srv.drop = True
        r = t.ev("""
          let uncached = 'answered';
          try { await fetch('js/never-cached-' + Date.now() + '.js'); } catch (e) { uncached = 'network-error'; }
          let cached = 'failed';
          try { cached = (await fetch('js/app.js')).ok ? 'ok' : 'not-ok'; } catch (e) { cached = 'failed'; }
          return { uncached, cached };""")
        check("offline-uncached: an uncached file ends as a network error, not a thrown exception in the worker", r and r["uncached"] == "network-error", r)
        check("offline-uncached: a cached file still answers offline", r and r["cached"] == "ok", r)
    finally:
        srv.drop = False
        br.stop()


def build_release_two(cur, dest):
    """Release 2 for the proof: a temp copy of the current site with one shipped file changed and the manifest rebuilt by the
    project's own builder (scripts/build-manifest.py, pointed at the copy). The real site/ is never touched."""
    import importlib.util
    shutil.copytree(cur, dest)
    with open(dest / "css" / "app.css", "a") as f:
        f.write("\n/* release 2 (test copy) */\n")
    spec = importlib.util.spec_from_file_location("bm", ROOT / "scripts" / "build-manifest.py")
    bm = importlib.util.module_from_spec(spec); spec.loader.exec_module(bm)
    bm.SITE = dest
    m = bm.compute()
    (dest / "asset-manifest.json").write_text(json.dumps(m, indent=1) + "\n")
    return dest


def scenario_proof(srv, base, rel1, rel2, width):
    """Release 1 to release 2 at one window width, with observations printed as 'obs' lines for docs/UPDATE-PROOF-*.md."""
    label = f"proof-{width}"
    print(f"-- {label}", flush=True)
    v1, v2 = manifest_of(rel1)["version"], manifest_of(rel2)["version"]
    check(f"{label}: release 1 and release 2 differ and release 2 was built by build-manifest.py", v1 != v2, (v1, v2))
    srv.root = rel1
    br, t = install_old(srv, base, rel1)
    try:
        t.c.call("Emulation.setDeviceMetricsOverride", width=width, height=812, deviceScaleFactor=1, mobile=width < 500)
        time.sleep(300 / 1000)
        ver = t.ev("const e = document.getElementById('version'); const r = e.getBoundingClientRect(); "
                   "return { text: e.textContent, shown: r.width > 0 && r.height > 0, parent: e.parentElement.textContent };")
        check(f"{label}: release 1 runs and the visible version line reads {v1}", ver["text"] == v1 and ver["shown"], ver)
        print(f"obs - {label}: version line text {ver['parent']!r}, visible {ver['shown']}", flush=True)
        check(f"{label}: no update bar before release 2 exists", t.ev("return document.getElementById('update').hidden;") is True)
        t.ev(PLANT)
        t.ev("window.__marker = 'same-page'; const i = document.createElement('input'); i.id = 'typed'; i.type = 'text'; "
             "i.value = 'typed-text-canary'; document.body.append(i);")
        srv.root = rel2
        t.ev("document.dispatchEvent(new Event('visibilitychange'));")
        check(f"{label}: the old open copy finds release 2 on return to the page (update bar shown)", t.until("!document.getElementById('update').hidden", 25))
        bar = t.ev("const b = document.getElementById('update'); const r = b.getBoundingClientRect(); const g = document.getElementById('update-go').getBoundingClientRect(); "
                   "return { text: b.innerText, left: r.left, right: r.right, vw: innerWidth, goInside: g.left >= 0 && g.right <= innerWidth && g.width > 0 };")
        check(f"{label}: the update notice is inside the window and its button is reachable", bar["left"] >= 0 and bar["right"] <= bar["vw"] + 0.5 and bar["goInside"], bar)
        print(f"obs - {label}: update notice text {bar['text'].splitlines()[0]!r}, window {bar['vw']} px, notice {round(bar['left'])} to {round(bar['right'])} px", flush=True)
        time.sleep(2000 / 1000)
        check(f"{label}: no automatic reload (same page object, version line still {v1})",
              t.ev("return window.__marker;") == "same-page" and t.ev("return document.getElementById('version').textContent;") == v1)
        t.ev("document.getElementById('update-go').click();")
        time.sleep(2500 / 1000)
        note = t.ev("const n = document.getElementById('update-note'); return { shown: !n.hidden, text: n.textContent, marker: window.__marker, "
                    "typed: document.getElementById('typed').value };")
        check(f"{label}: unsaved typed text: Reload pressed, no reload, text kept, reason shown",
              note and note["shown"] and note["marker"] == "same-page" and note["typed"] == "typed-text-canary", note)
        print(f"obs - {label}: busy reason shown: {note['text'][:60]!r}", flush=True)
        t.ev("document.getElementById('typed').value = '';")
        t.ev("(await import('./js/lib/session.js')).session.listing = { invented: true };")
        t.ev("document.getElementById('update-go').click();")
        time.sleep(2500 / 1000)
        check(f"{label}: a backup listing held for a copy (session.listing), Reload pressed: no reload", t.ev("return window.__marker;") == "same-page")
        t.ev("(await import('./js/lib/session.js')).session.listing = null;")
        t.ev("document.getElementById('update-go').click();")
        check(f"{label}: after the work is finished and the person accepts, the page runs release 2 (version line {v2})",
              t.until("window.__marker === undefined && document.getElementById('version').textContent === %s" % json.dumps(v2), 30))
        t.until("navigator.serviceWorker.controller && new URL(navigator.serviceWorker.controller.scriptURL).searchParams.get('v') === %s" % json.dumps(v2))
        after = t.ev(READ)
        for k, v in EXPECT.items():
            check(f"{label}: {k} survived the update", after.get(k) == v, after)
        st = t.ev(CACHE_STATE)
        check(f"{label}: controller and cache are release 2 (zimsaved-{v2})", st["ctl"] == v2 and "zimsaved-" + v2 in st["names"], st)
        print(f"obs - {label}: release {v1} to {v2}, caches after: {[n for n in st['names'] if n.startswith('zimsaved-')]}", flush=True)
    finally:
        br.stop()


def static_checks():
    print("-- storage use and history", flush=True)
    used = {}
    pat = re.compile(r"localStorage|sessionStorage|indexedDB|navigator\.storage|\bcaches\.|document\.cookie|StorageManager")
    for f in sorted((SITE / "js").rglob("*.js")):
        if "vendor" in f.parts:
            continue
        for m in pat.findall(f.read_text()):
            used.setdefault(str(f.relative_to(SITE)), set()).add(m)
    check("the app code uses no browser storage (no localStorage, sessionStorage, IndexedDB, OPFS, cookies, Cache API); "
          "the service worker's release cache is the only store. If this fails, extend this test and docs/update-delivery.md", used == {}, used)
    # Past addresses, from the commits that touched the files.
    commits = git("log", "--format=%h", "--", "site/manifest.webmanifest").split()
    bad = []
    for c in commits:
        m = json.loads(git("show", f"{c}:site/manifest.webmanifest"))
        if m.get("start_url") != "./" or m.get("scope") != "./":
            bad.append((c, m.get("start_url"), m.get("scope")))
    check(f"every manifest ever shipped ({len(commits)} commits) has start_url ./ and scope ./", bool(commits) and not bad, bad)
    regs, prefixes = set(), set()
    for c in git("log", "--format=%h", "--", "site/js/lib/update.js", "site/js/app.js").split():
        for p in ("site/js/lib/update.js", "site/js/app.js"):
            r = subprocess.run(["git", "-C", str(ROOT), "show", f"{c}:{p}"], capture_output=True, text=True)
            if r.returncode == 0:
                regs.update(re.findall(r'register\(\s*"([^"?]+)', r.stdout))
    for c in git("log", "--format=%h", "--", "site/sw.js").split():
        prefixes.update(re.findall(r'PREFIX = "([^"]+)"', git("show", f"{c}:site/sw.js")))
    check("every release registered the worker at sw.js", regs == {"sw.js"}, regs)
    check("cache prefixes ever shipped are exactly whatsapp-saver- and zimsaved-, and the current worker removes both",
          prefixes == {"whatsapp-saver-", "zimsaved-"} and "OLD_PREFIX = \"whatsapp-saver-\"" in (SITE / "sw.js").read_text(), prefixes)
    redirects = git("log", "--all", "--format=%h", "--", "site/_redirects", "_redirects", "**/_redirects").split()
    check("no redirect file ever shipped, and no start address ever moved (all releases use ./)", redirects == [], redirects)
    check("old addresses still answer from the current tree: index.html, manifest.webmanifest, asset-manifest.json, sw.js",
          all((SITE / p).is_file() for p in ("index.html", "manifest.webmanifest", "asset-manifest.json", "sw.js")))


def main():
    for sha in OLD_RELEASES.values():
        try:
            git("cat-file", "-e", sha + "^{commit}")
        except subprocess.CalledProcessError:
            print(f"FAIL - commit {sha} is not in this clone: fetch the full history (git fetch --unshallow)")
            return 1
    work = Path(tempfile.mkdtemp(prefix="upd-", dir=str(cdp.CACHE_DIR if cdp.CACHE_DIR.exists() else tempfile.gettempdir())))
    srv = start_server()
    base = f"http://127.0.0.1:{srv.server_address[1]}/"
    try:
        static_checks()
        cur = work / "current"
        shutil.copytree(SITE, cur)
        nxt = work / "next"
        shutil.copytree(SITE, nxt)
        with open(nxt / "js" / "app.js", "a") as f:
            f.write("\n// next release (test copy)\n")
        m = manifest_of(nxt)
        m["version"] = "nextrelease"
        m["files"]["js/app.js"] = "ffffffffffff"
        (nxt / "asset-manifest.json").write_text(json.dumps(m))
        for label, sha in OLD_RELEASES.items():
            old = extract(sha, work / ("old-" + label))
            scenario_update(srv, base, "old-" + label, old, cur, "whatsapp-saver-")
        scenario_update(srv, base, "next-release", cur, nxt, "zimsaved-")
        scenario_busy(srv, base, cur, nxt)
        scenario_failed_install(srv, base, cur, work)
        scenario_bare_registration(srv, base, cur)
        scenario_offline_uncached(srv, base, cur)
        rel2 = build_release_two(cur, work / "release2")
        for width in (375, 1440):
            scenario_proof(srv, base, cur, rel2, width)
    finally:
        srv.shutdown()
        shutil.rmtree(work, ignore_errors=True)
    print(f"{total - failures} of {total} checks passed")
    return 1 if failures else 0


if __name__ == "__main__":
    sys.exit(main())
