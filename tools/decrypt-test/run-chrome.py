#!/usr/bin/env python3
"""Run scripts/test_decrypt.js in headless Chrome and print its check list (local only).

Serves the repo root on 127.0.0.1 (crypto.subtle needs a secure page), opens
tools/decrypt-test/index.html and waits for the result. Needs both fixtures built first:
  python3 scripts/make_fixture.py && python3 scripts/make_fixture.py --encrypted
Needs the stdlib CDP driver kept outside the repo at ~/Library/Caches/nomadic-audit/cdp.py, and
headless Chrome started with --no-sandbox (so the shell tool's sandbox must be off). Exit code 0
only when every check passed.
"""
import json
import subprocess
import sys
import time
from pathlib import Path

sys.path.insert(0, str(Path.home() / "Library" / "Caches" / "nomadic-audit"))
import cdp  # noqa: E402

ROOT = Path(__file__).resolve().parent.parent.parent


def main():
    port = cdp.free_port()
    server = subprocess.Popen([sys.executable, "-m", "http.server", str(port), "--bind", "127.0.0.1"], cwd=str(ROOT),
                              stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
    chrome = profile = own = client = None
    try:
        cdp.wait_http("http://127.0.0.1:%d/tools/decrypt-test/index.html" % port)
        chrome, profile, own, client = cdp.start_chrome()
        client.call("Page.enable")
        client.call("Page.navigate", url="http://127.0.0.1:%d/tools/decrypt-test/index.html" % port)
        deadline = time.time() + 300
        result = None
        while time.time() < deadline:
            client.sleep(500)
            result = client.value("globalThis.__testResult ? JSON.stringify(globalThis.__testResult) : null")
            if result:
                break
        if not result:
            print("no result within 300 s")
            return 2
        data = json.loads(result)
        print("\n".join(data["lines"]))
        return 0 if data["failures"] == 0 and data["total"] > 0 else 3
    finally:
        if chrome:
            cdp.stop_chrome(chrome, profile, own)
        server.terminate()


if __name__ == "__main__":
    sys.exit(main())
