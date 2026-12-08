#!/usr/bin/env python3
"""Measure peak memory of the writers on a large synthetic file (slice ZS-P4).

For each scenario it starts a fresh headless Chrome, loads tools/memory-test/index.html, and samples the
resident memory (RSS) of the whole Chrome process tree every 100 ms until the page reports a result.
Prints one JSON line per scenario: peak and baseline RSS, the page's JS heap peak, time.
Usage: run-chrome.py [--mib N] [--limit-mib M] [scenario ...]
  default MiB 1024; scenarios folder zip decrypt-folder decrypt-zip.
  --limit-mib M: exit 3 when the peak growth over the baseline of any scenario passes M (default: none).
Method: growth = peak RSS during the run minus RSS just before the run starts (the page loaded, idle).
Needs headless Chrome with --no-sandbox (tools/lib/cdp.py). All bytes are invented, nothing is read from disk.
"""
import json
import subprocess
import sys
import time
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent / "lib"))
import cdp  # noqa: E402

ROOT = Path(__file__).resolve().parent.parent.parent
ALL = ["folder", "zip", "decrypt-folder", "decrypt-zip"]


def tree_rss_mib(root_pid):
    out = subprocess.run(["ps", "-axo", "pid=,ppid=,rss="], capture_output=True, text=True).stdout
    rows = {}
    for line in out.splitlines():
        parts = line.split()
        if len(parts) == 3:
            rows[int(parts[0])] = (int(parts[1]), int(parts[2]))
    keep = {root_pid}
    grew = True
    while grew:
        grew = False
        for pid, (ppid, _) in rows.items():
            if pid not in keep and ppid in keep:
                keep.add(pid)
                grew = True
    return sum(rows[p][1] for p in keep if p in rows) / 1024.0


def measure(port, scenario, mib):
    url = "http://127.0.0.1:%d/tools/memory-test/index.html?scenario=%s&mib=%d" % (port, scenario, mib)
    chrome, profile, own, client = cdp.start_chrome(extra=["--enable-precise-memory-info"])
    try:
        client.call("Page.enable")
        client.call("Page.navigate", url=url)
        deadline = time.time() + 600
        base = peak = None
        while client.value("globalThis.__phase") != "ready" and time.time() < deadline:
            time.sleep(0.1)
        time.sleep(1.0)
        base = tree_rss_mib(chrome.pid)  # the page is loaded and the file has not started
        client.value("globalThis.__go = true")
        while time.time() < deadline:
            rss = tree_rss_mib(chrome.pid)
            phase = client.value("globalThis.__phase")
            if base is not None:
                peak = rss if peak is None else max(peak, rss)
            if phase == "done":
                break
            time.sleep(0.1)
        result = client.value("JSON.stringify(globalThis.__result || null)")
        data = json.loads(result) if result else {"ok": False, "error": "no result"}
        data["baselineRssMiB"] = round(base or 0)
        data["peakRssMiB"] = round(peak or 0)
        data["growthMiB"] = round((peak or 0) - (base or 0))
        return data
    finally:
        cdp.stop_chrome(chrome, profile, own)


def main(argv):
    mib, limit, names = 1024, None, []
    it = iter(argv)
    for a in it:
        if a == "--mib":
            mib = int(next(it))
        elif a == "--limit-mib":
            limit = int(next(it))
        else:
            names.append(a)
    names = names or ALL
    port = cdp.free_port()
    server = subprocess.Popen([sys.executable, "-m", "http.server", str(port), "--bind", "127.0.0.1"], cwd=str(ROOT),
                              stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
    code = 0
    try:
        cdp.wait_http("http://127.0.0.1:%d/tools/memory-test/index.html" % port)
        for name in names:
            d = measure(port, name, mib)
            print(json.dumps(d))
            if not d.get("ok"):
                code = 3
            elif limit is not None and d["growthMiB"] > limit:
                print("FAIL: %s grew %d MiB, limit %d" % (name, d["growthMiB"], limit))
                code = 3
    finally:
        server.terminate()
    return code


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
