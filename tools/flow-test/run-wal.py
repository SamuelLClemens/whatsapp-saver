#!/usr/bin/env python3
"""Screen test of the write-ahead log handling (slice ZS-P1, docs/wal.md) in headless Chrome. Local only.

Seeds copies of the invented plain fixture into the origin private file system (OPFS):
  in-wal      the whole fixture: the -wal is replayed, the chat that exists only in it is listed, no warning
  in-nowal    the -wal is listed in Manifest.db but its file is missing: a warning on the list screen
  in-badwal   the -wal is damaged (first byte changed): the same warning
  in-cutwal   the -wal is there but its last frame stops part way (100 bytes cut off): the same warning
  in-nowalrow Manifest.db lists no -wal at all (fixture-out/manifest-without-wal.db): a warning of its own
and drives the real pick and list screens at 375 and 1280 px, light and dark, with screenshots. Also checks
that every request of the run went to the same origin. Reuses the driver class of run-chrome.py.
Needs `python3 scripts/make_fixture.py` first, the stdlib CDP driver at ~/Library/Caches/nomadic-audit/cdp.py
and the tool sandbox off (--no-sandbox). Screenshots go to ~/Library/Caches/nomadic-audit/shots-wal (outside
the repo). Exit code 0 only when every check passes.
"""
import base64
import hashlib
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
SHOTS = Path.home() / "Library" / "Caches" / "nomadic-audit" / "shots-wal"
WA = "AppDomainGroup-group.net.whatsapp.WhatsApp.shared"
WARNING = "could not be read"
ABSENT = "does not include"


def wal_path():
    file_id = hashlib.sha1((WA + "-ChatStorage.sqlite-wal").encode("utf-8")).hexdigest()
    return file_id[:2] + "/" + file_id


def seed(run, files, wal):
    rest = [f for f in files if f != wal]
    for dest, fl in (("in-wal", files), ("in-nowal", rest), ("in-badwal", rest), ("in-cutwal", rest), ("in-nowalrow", rest)):
        run.c.value("__t.seed(%s, '/fixture-out/backup/', %s)" % (json.dumps(dest), json.dumps(fl)), wait=True)
    run.c.value("""(async () => {
      const b = new Uint8Array(await (await fetch('/fixture-out/manifest-without-wal.db')).arrayBuffer());
      await __t.writeFile('in-nowalrow', 'Manifest.db', b);
      return true;
    })()""", wait=True)
    run.c.value("""(async () => {
      const b = new Uint8Array(await (await fetch('/fixture-out/backup/' + %s)).arrayBuffer());
      await __t.writeFile('in-cutwal', %s, b.slice(0, b.length - 100));
      b[0] ^= 0xff;
      await __t.writeFile('in-badwal', %s, b);
      return true;
    })()""" % (json.dumps(wal), json.dumps(wal), json.dumps(wal)), wait=True)


def listing(run, folder, tag, name):
    run.set_up(folder, "out-unused")
    run.go("#/pick")
    run.until("document.querySelector('#pick-folder')")
    run.click("#pick-folder")
    reached = flow.reach_progress(run)
    run.c.sleep(200)
    info = json.loads(run.c.value("""JSON.stringify((() => {
      const w = document.getElementById('wal-warning');
      return { warning: w && !w.hidden ? w.textContent : null, role: w ? w.getAttribute('role') : null,
               main: (document.querySelector('main') || document.body).textContent };
    })())"""))
    h = run.c.value("document.documentElement.scrollHeight")
    width = run.c.value("document.documentElement.clientWidth")
    clip = {"x": 0, "y": 0, "width": width, "height": min(int(h), 4000), "scale": 1}
    data = run.c.call("Page.captureScreenshot", format="png", clip=clip, captureBeyondViewport=True)["data"]
    (SHOTS / ("%s-%s.png" % (name, tag))).write_bytes(base64.b64decode(data))
    info.update(reached=reached, hidden=run.c.value("document.hidden"), overflow=run.c.value("__t.overflow()"))
    return info


def main():
    exp_file = ROOT / "fixture-out" / "expected.json"
    if not exp_file.exists():
        print("build the fixture first: python3 scripts/make_fixture.py")
        return 2
    exp = json.loads(exp_file.read_text())
    wal = wal_path()
    if wal not in exp["backupFiles"]:
        print("the fixture has no ChatStorage.sqlite-wal: rebuild it")
        return 2
    SHOTS.mkdir(parents=True, exist_ok=True)
    port = cdp.free_port()
    server = subprocess.Popen([sys.executable, "-m", "http.server", str(port), "--bind", "127.0.0.1"], cwd=str(ROOT),
                              stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
    run = flow.Run(port)
    try:
        cdp.wait_http(run.base + "site/index.html")
        run.start()
        run.inject()
        run.load()
        seed(run, exp["backupFiles"], wal)
        for width in (375, 1280):
            for scheme in ("light", "dark"):
                run.c.call("Emulation.setDeviceMetricsOverride", width=width, height=900, deviceScaleFactor=1, mobile=False)
                run.c.call("Emulation.setEmulatedMedia", media="", features=[{"name": "prefers-color-scheme", "value": scheme}])
                tag = "%d-%s" % (width, scheme)
                run.inject()
                run.load()
                ok = listing(run, "in-wal", tag, "1-wal-replayed")
                check("%s: the whole fixture reaches the list with no warning" % tag, ok["reached"] and ok["warning"] is None, ok)
                seen = [ok]
                for folder, name, words in (("in-nowal", "2-wal-missing", WARNING), ("in-badwal", "3-wal-damaged", WARNING), ("in-cutwal", "3b-wal-cut-short", WARNING),
                                            ("in-nowalrow", "4-wal-not-in-backup", ABSENT)):
                    r = listing(run, folder, tag, name)
                    seen.append(r)
                    check("%s: %s shows the warning as an alert" % (tag, folder),
                          r["reached"] and r["warning"] is not None and words in r["warning"] and r["role"] == "alert", r)
                check("%s: page visible and nothing leaves the window sideways on the 4 screens" % tag,
                      all(r["hidden"] is False and r["overflow"] == 0 for r in seen), [(r["hidden"], r["overflow"]) for r in seen])
        run.drain()
        outside = [u for u in run.net if not u.startswith(run.base) and not u.startswith("data:") and not u.startswith("blob:")]
        check("network: %d requests, all to the same origin" % len(run.net), not outside and len(run.net) > 0, outside[:5])
        errs = [c for c in run.cons if c.startswith("exception")]
        check("console: no uncaught exception", not errs, errs[:3])
    finally:
        run.stop()
        server.terminate()
    print("screenshots in %s" % SHOTS)
    print("%d of %d checks passed" % (flow.total - flow.failures, flow.total))
    return 0 if flow.failures == 0 else 3


if __name__ == "__main__":
    sys.exit(main())
