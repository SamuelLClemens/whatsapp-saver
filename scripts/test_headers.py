#!/usr/bin/env python3
"""Proof for scripts/check_headers.py: the real site/ passes; a good fixture passes; each bad fixture
fails; a live-style check fails against a server that sends no headers. Invented files only."""
import http.server, importlib.util, shutil, tempfile, threading
from pathlib import Path

spec = importlib.util.spec_from_file_location("ch", Path(__file__).resolve().parent / "check_headers.py")
ch = importlib.util.module_from_spec(spec); spec.loader.exec_module(ch)

failures = []
def expect(label, ok):
    print(("ok    " if ok else "FAIL  ") + label)
    if not ok: failures.append(label)

GOOD = """/*
  Content-Security-Policy: default-src 'self'; script-src 'self'; connect-src 'self'; object-src 'none'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'
  X-Content-Type-Options: nosniff
  Referrer-Policy: no-referrer
  Permissions-Policy: camera=(), microphone=(), geolocation=()
  Strict-Transport-Security: max-age=31536000
  X-Frame-Options: DENY
  Cross-Origin-Opener-Policy: same-origin
  Cross-Origin-Resource-Policy: same-origin

/sw.js
  Cache-Control: no-cache
"""
def make(td, text):
    root = Path(td); (root / "index.html").write_text("<p>x</p>"); (root / "sw.js").write_text("//x")
    (root / "_headers").write_text(text); return root

expect("the real site/ folder passes", ch.run(ch.ROOT / "site") == [])
with tempfile.TemporaryDirectory() as td:
    expect("good fixture passes", ch.run(make(td, GOOD)) == [])
bad = {
    "CSP missing": GOOD.replace("  Content-Security-Policy", "  X-Other"),
    "CSP allows unsafe-inline": GOOD.replace("script-src 'self'", "script-src 'self' 'unsafe-inline'"),
    "CSP allows an outside host": GOOD.replace("connect-src 'self'", "connect-src 'self' https://example.com"),
    "CSP frame-ancestors dropped": GOOD.replace("; frame-ancestors 'none'", ""),
    "nosniff weakened": GOOD.replace("nosniff", "off"),
    "referrer weakened": GOOD.replace("no-referrer", "unsafe-url"),
    "permissions camera allowed": GOOD.replace("camera=()", "camera=*"),
    "HSTS dropped": GOOD.replace("  Strict-Transport-Security: max-age=31536000\n", ""),
    "HSTS too short": GOOD.replace("max-age=31536000", "max-age=60"),
    "frame options dropped": GOOD.replace("  X-Frame-Options: DENY\n", ""),
    "opener policy weakened": GOOD.replace("Opener-Policy: same-origin", "Opener-Policy: unsafe-none"),
    "resource policy weakened": GOOD.replace("Resource-Policy: same-origin", "Resource-Policy: cross-origin"),
    "rule points at a missing file": GOOD + "\n/gone.json\n  Cache-Control: no-cache\n",
    "empty file": "",
}
for label, text in bad.items():
    with tempfile.TemporaryDirectory() as td:
        expect(f"bad fixture fails: {label}", ch.run(make(td, text)) != [])

with tempfile.TemporaryDirectory() as td:
    root = make(td, GOOD)
    class Plain(http.server.SimpleHTTPRequestHandler):  # serves the folder and sends no security headers
        def __init__(self, *a, **k): super().__init__(*a, directory=str(root), **k)
        def log_message(self, *a): pass
    srv = http.server.ThreadingHTTPServer(("127.0.0.1", 0), Plain)
    threading.Thread(target=srv.serve_forever, daemon=True).start()
    errs = ch.run(root, f"http://127.0.0.1:{srv.server_address[1]}")
    srv.shutdown()
    expect("live-style check fails when the server sends no headers", any("is missing" in e for e in errs))

print(f"\n{len(failures)} failed" if failures else "\nall passed")
raise SystemExit(1 if failures else 0)
