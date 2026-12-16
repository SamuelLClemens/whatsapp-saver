#!/usr/bin/env python3
"""The backup password is gone from the page right after use (slice ZS-PWD, docs/password.md). Local only.

Types the INVENTED test password of the encrypted fixture into the real pick screen (as key presses sent by
DevTools, so the password is never part of a script the page evaluates), presses the button, waits for the
list screen, forces garbage collection and takes a V8 heap snapshot. The snapshot must not hold the password
as a string. The same is checked after a wrong password and for the page text, the address, the console,
local and session storage and the cache storage. A positive control puts the password in a string on purpose
and requires the snapshot to find it, so a silent search would fail the run.

Limit, stated in docs/password.md: this proves the JavaScript heap only. The text field and the browser keep
their own copies in memory that no page can reach or wipe.

Needs `python3 scripts/make_fixture.py --encrypted` first (and the plain one for the page's own checks) and the
tool sandbox off (--no-sandbox). Nothing is written to the repo. Exit code 0 only when every check passes.
"""
import importlib.util
import json
import subprocess
import sys
from pathlib import Path

HERE = Path(__file__).resolve().parent
spec = importlib.util.spec_from_file_location("flow", str(HERE / "run-chrome.py"))
flow = importlib.util.module_from_spec(spec)
spec.loader.exec_module(flow)
cdp, check, ROOT = flow.cdp, flow.check, flow.ROOT


def heap_bytes(run):
    """A full V8 heap snapshot as bytes, after two forced garbage collections."""
    run.c.call("HeapProfiler.enable")
    run.c.call("HeapProfiler.collectGarbage")
    run.c.call("HeapProfiler.collectGarbage")
    run.c.events.clear()
    run.c.call("HeapProfiler.takeHeapSnapshot", reportProgress=False)
    chunks = [e["params"]["chunk"] for e in run.c.events if e.get("method") == "HeapProfiler.addHeapSnapshotChunk"]
    run.c.events.clear()
    return "".join(chunks).encode("utf-8")


def type_password(run, password):
    """Focus the field, send the text as typing, press the button. The page evaluates no script holding it."""
    run.c.value("document.getElementById('backup-password').focus()")
    run.c.call("Input.insertText", text=password)
    return run.c.value("(() => { const i = document.getElementById('backup-password'); document.getElementById('unlock').click(); return i.value; })()")


def where_it_hides(run, password):
    """The places a page can show or keep a string besides the heap: page text, address, storage, caches."""
    return run.c.value("""(async () => {
      const pw = %s;
      const hay = [document.documentElement.outerHTML, location.href, JSON.stringify(Object.entries(localStorage)),
                   JSON.stringify(Object.entries(sessionStorage)), document.cookie];
      for (const k of await caches.keys()) hay.push(k);
      return hay.some((h) => String(h).includes(pw));
    })()""" % json.dumps(password), wait=True)


def main():
    exp_file = ROOT / "fixture-out-enc" / "expected.json"
    if not exp_file.exists():
        print("build the encrypted fixture first: python3 scripts/make_fixture.py --encrypted")
        return 2
    exp = json.loads(exp_file.read_text())
    password = exp["encryption"]["testPassword"]  # invented test value
    wrong = "not-the-password-either-" + password[::-1]  # invented
    port = cdp.free_port()
    server = subprocess.Popen([sys.executable, "-m", "http.server", str(port), "--bind", "127.0.0.1"], cwd=str(ROOT),
                              stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
    run = flow.Run(port)
    try:
        cdp.wait_http(run.base + "site/index.html")
        run.start()
        run.inject()
        run.load()
        run.c.value("__t.seed('in-enc', '/fixture-out-enc/backup/', %s)" % json.dumps(exp["backupFiles"]), wait=True)
        run.set_up("in-enc", "out-unused")
        run.go("#/pick")
        run.until("document.querySelector('#pick-folder')")
        run.click("#pick-folder")
        check("the password box appears", run.until("__t.visible('#password-box')", 20))

        # 1. a wrong password first: the error path must leave nothing behind either
        after = type_password(run, wrong)
        check("wrong password: the field is empty right after the button", after == "")
        check("wrong password: the clear message shows", run.until(
            "document.querySelector('[role=alert]') && document.querySelector('[role=alert]').textContent.includes('Type it again')", 90))
        snap = heap_bytes(run)
        check("wrong password: the heap snapshot (%d MB) does not hold it as a string" % (len(snap) // 1000000), wrong.encode() not in snap)

        # 2. the right password: opened, on the list screen
        after = type_password(run, password)
        check("right password: the field is empty right after the button", after == "")
        check("right password: the list screen is reached", flow.reach_progress(run, 120), run.hash())
        run.c.sleep(500)
        snap = heap_bytes(run)
        check("right password: the heap snapshot (%d MB) does not hold it as a string" % (len(snap) // 1000000), password.encode() not in snap)
        check("right password: not in the page text, address, storage or cache names", where_it_hides(run, password) is False)
        # the session object that outlives the screen holds the opened backup, never the password
        held = run.c.value("""(async () => {
          const s = (await import('/site/js/lib/session.js')).session;
          return JSON.stringify(Object.keys(s)) + String(Object.keys(s.backup || {}));
        })()""", wait=True)
        check("the session object has no password member", "pass" not in str(held).lower() and "pw" not in str(held).lower(), held)
        run.drain()
        check("console: the password never appears in a log", not [c for c in run.cons if password in c or wrong in c])
        check("network: every request went to the same origin",
              not [u for u in run.net if not u.startswith(run.base) and not u.startswith("data:") and not u.startswith("blob:")])

        # 3. positive control: a string kept on purpose must be found, or the search above proves nothing
        run.c.value("window.__control = %s + ''" % json.dumps(password))
        control = heap_bytes(run)
        check("control: a string kept on purpose IS found by the same search", password.encode() in control)
        run.c.value("delete window.__control")
    finally:
        run.stop()
        server.terminate()
    print("%d of %d checks passed" % (flow.total - flow.failures, flow.total))
    return 0 if flow.failures == 0 else 3


if __name__ == "__main__":
    sys.exit(main())
