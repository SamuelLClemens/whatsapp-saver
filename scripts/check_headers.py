#!/usr/bin/env python3
"""Check the security headers that site/_headers declares (slice ZS-DEPLOY-DOC).

Run:  python3 -I scripts/check_headers.py                 local check on the site/ folder
      python3 -I scripts/check_headers.py --url https://HOST   read-only check of a live address
      python3 -I scripts/check_headers.py --site DIR       check another folder (used by the test)

Local mode does three things, standard library only, no network beyond 127.0.0.1:
 1. Parses _headers (Cloudflare Pages format: a path line, then indented "Name: value" lines).
 2. Weakening rules for the headers the file declares: the file must declare a Content-Security-Policy
    with the privacy-promise directives and no unsafe-inline, unsafe-eval or wildcard source;
    nosniff, no-referrer and a Permissions-Policy that keeps camera, microphone and geolocation off.
    Every path rule must point at a file that exists in the folder; Cloudflare limits are respected.
 3. Serves the folder on 127.0.0.1 with the rules applied the way Cloudflare documents them (rules in
    file order, equal names joined with a comma) and fetches each declared path to confirm every
    declared header arrives with its exact value. This proves the FILE, not Cloudflare itself; the
    live check (--url) is what proves the host. Never run --url against production without the owner.
Exit 0 when everything passes, 1 on any missing or weakened header, 2 on a usage error."""
import argparse, http.server, re, sys, threading, urllib.error, urllib.request
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
MAX_RULES, MAX_LINE = 100, 2000  # Cloudflare Pages limits, see docs/ops.md for the sources

def parse(text):
    """-> list of (path, [(name, value)]) in file order."""
    rules, cur = [], None
    for raw in text.splitlines():
        if not raw.strip() or raw.lstrip().startswith("#"):
            continue
        if raw[0] not in " \t":
            cur = (raw.strip(), []); rules.append(cur)
        elif cur is not None and ":" in raw:
            n, v = raw.strip().split(":", 1)
            cur[1].append((n.strip(), v.strip()))
    return rules

def csp_problems(v):
    out, d = [], {}
    for part in v.split(";"):
        bits = part.split()
        if bits: d[bits[0].lower()] = bits[1:]
    for name, want in [("default-src", ["'self'"]), ("connect-src", ["'self'"]), ("script-src", ["'self'"]),
                       ("object-src", ["'none'"]), ("base-uri", ["'none'"]), ("form-action", ["'none'"]),
                       ("frame-ancestors", ["'none'"])]:
        if d.get(name) != want:
            out.append(f"CSP {name} must be exactly {' '.join(want)} (found {' '.join(d[name]) if name in d else 'missing'})")
    for name, srcs in d.items():
        for s in srcs:
            if s in ("'unsafe-inline'", "'unsafe-eval'", "*", "http:", "https:") or re.match(r"https?://", s):
                out.append(f"CSP {name} allows {s}")
    return out

def weak(name, value):
    n, v = name.lower(), value.lower()
    if n == "content-security-policy": return csp_problems(value)
    if n == "x-content-type-options" and v != "nosniff": return ["X-Content-Type-Options must be nosniff"]
    if n == "referrer-policy" and v not in ("no-referrer", "same-origin"): return ["Referrer-Policy must be no-referrer or same-origin"]
    if n == "permissions-policy":
        compact = v.replace(" ", "")
        return [f"Permissions-Policy must keep {f}=() off" for f in ("camera", "microphone", "geolocation") if f + "=()" not in compact]
    if n == "x-frame-options" and v not in ("deny", "sameorigin"): return ["X-Frame-Options must be DENY or SAMEORIGIN"]
    if n == "cross-origin-opener-policy" and v not in ("same-origin", "same-origin-allow-popups"): return ["Cross-Origin-Opener-Policy must be same-origin"]
    if n == "cross-origin-resource-policy" and v not in ("same-origin", "same-site"): return ["Cross-Origin-Resource-Policy must be same-origin or same-site"]
    if n == "strict-transport-security":
        m = re.search(r"max-age=(\d+)", v)
        return [] if m and int(m.group(1)) >= 15552000 else ["Strict-Transport-Security max-age must be at least 15552000"]
    return []
REQUIRED = ["content-security-policy", "x-content-type-options", "referrer-policy", "permissions-policy",
            "strict-transport-security", "x-frame-options", "cross-origin-opener-policy", "cross-origin-resource-policy"]

REQUIRED = ["content-security-policy", "x-content-type-options", "referrer-policy", "permissions-policy",
            "strict-transport-security", "x-frame-options", "cross-origin-opener-policy", "cross-origin-resource-policy"]

def match(pattern, path):
    if pattern == "/*": return True
    if pattern.endswith("/*"): return path.startswith(pattern[:-1])
    return pattern == path

def expected(rules, path):
    """Headers Cloudflare documents for a path: rules in file order, equal names joined by a comma."""
    out = {}
    for pat, hs in rules:
        if match(pat, path):
            for n, v in hs:
                k = n.lower(); out[k] = (n, f"{out[k][1]}, {v}" if k in out else v)
    return out

def static_problems(site, rules, text):
    errs = []
    if not rules: return ["_headers declares no rules"]
    if len(rules) > MAX_RULES: errs.append(f"{len(rules)} rules; Cloudflare Pages allows {MAX_RULES}")
    errs += [f"line longer than {MAX_LINE} characters" for l in text.splitlines() if len(l) > MAX_LINE]
    have = expected(rules, "/")
    errs += [f"no {n} on /* (the guard keeps all {len(REQUIRED)} headers)" for n in REQUIRED if n not in have]
    for pat, hs in rules:
        if not hs: errs.append(f"rule {pat} has no headers")
        if not pat.startswith("/"): errs.append(f"rule {pat} must start with /")
        if "*" not in pat and ":" not in pat and not (site / pat.lstrip("/")).is_file(): errs.append(f"rule {pat} points at no file in the folder")
        for n, v in hs:
            if not v: errs.append(f"{pat}: {n} is empty")
            errs += [f"{pat}: {e}" for e in weak(n, v)]
    return errs

def probe_paths(site, rules):
    paths = ["/"] + [p for p, _ in rules if "*" not in p and ":" not in p]
    return list(dict.fromkeys(paths))

def fetch(base, path):
    req = urllib.request.Request(base.rstrip("/") + path, method="GET", headers={"User-Agent": "zimsaved-header-check"})
    try:
        with urllib.request.urlopen(req, timeout=15) as r: return r.status, r.headers
    except urllib.error.HTTPError as e: return e.code, e.headers

def live_problems(base, site, rules):
    errs = []
    for path in probe_paths(site, rules):
        status, hdrs = fetch(base, path)
        if status != 200: errs.append(f"{path}: HTTP {status}"); continue
        for k, (n, v) in expected(rules, path).items():
            got = hdrs.get(n)
            if got is None: errs.append(f"{path}: header {n} is missing")
            elif got.strip() != v: errs.append(f"{path}: header {n} differs from _headers (weakened or changed)")
    return errs

def serve(site, rules):
    class H(http.server.SimpleHTTPRequestHandler):
        def __init__(self, *a, **k): super().__init__(*a, directory=str(site), **k)
        def guess_type(self, path):  # a declared Content-Type replaces the one the server guesses
            ct = expected(rules, "/" + str(Path(path).relative_to(site)).replace("\\", "/")).get("content-type")
            return ct[1] if ct else super().guess_type(path)
        def end_headers(self):
            for k, (n, v) in expected(rules, self.path.split("?")[0]).items():
                if k != "content-type": self.send_header(n, v)
            super().end_headers()
        def log_message(self, *a): pass
    srv = http.server.ThreadingHTTPServer(("127.0.0.1", 0), H)
    threading.Thread(target=srv.serve_forever, daemon=True).start()
    return srv

def run(site, url=None):
    f = site / "_headers"
    if not f.is_file(): return ["site/_headers not found"]
    text = f.read_text(encoding="utf-8"); rules = parse(text)
    errs = static_problems(site, rules, text)
    if url:
        return errs + live_problems(url, site, rules)
    srv = serve(site, rules)
    try: return errs + live_problems(f"http://127.0.0.1:{srv.server_address[1]}", site, rules)
    finally: srv.shutdown()

def main():
    ap = argparse.ArgumentParser(description=__doc__.split("\n")[0])
    ap.add_argument("--site", default=str(ROOT / "site")); ap.add_argument("--url", help="read-only check of a live address")
    a = ap.parse_args()
    if a.url and not re.match(r"https?://[^/\s]+$", a.url): print("--url must look like https://HOST"); sys.exit(2)
    errs = run(Path(a.site), a.url)
    print(("FAIL" if errs else "ok  ") + "  headers" + (" (live)" if a.url else " (local)"))
    for e in errs: print("      " + e)
    sys.exit(1 if errs else 0)

if __name__ == "__main__":
    main()
