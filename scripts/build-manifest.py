#!/usr/bin/env python3
"""Regenerate site/asset-manifest.json from the files the service worker precaches.

The service worker reads the manifest's `version` (a hash of all file hashes) as its cache
name, so any content change ships to returning users automatically. Never bump by hand.
scripts/check.py imports compute() from this file, so the guard and the builder cannot drift.
"""
import hashlib, json
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
SITE = ROOT / "site"              # Cloudflare Pages output directory: the only published folder
MANIFEST = SITE / "asset-manifest.json"
INCLUDE = ["index.html", "sw.js", "css", "js", "data", "manifest.webmanifest", "icons"]
EXCLUDE_SUFFIX = {".map"}
EXCLUDE_NAME = {".DS_Store"}
EXCLUDE_DIR = "js/vendor/"   # third-party code: lazy, cached on first use (sw.js), pinned by SHA256SUMS

def files():
    for item in INCLUDE:
        p = SITE / item
        if p.is_file():
            yield p
        elif p.is_dir():
            yield from (f for f in sorted(p.rglob("*"))
                        if f.is_file() and f.suffix not in EXCLUDE_SUFFIX and f.name not in EXCLUDE_NAME
                        and not str(f.relative_to(SITE)).startswith(EXCLUDE_DIR))

def helper_files():
    """The helper downloads. Not precached, but a change in them is still a new release."""
    p = SITE / "helper"
    return [f for f in sorted(p.rglob("*")) if f.is_file() and f.name not in EXCLUDE_NAME] if p.is_dir() else []

def compute():
    hashes = {str(f.relative_to(SITE)): hashlib.sha256(f.read_bytes()).hexdigest()[:12] for f in files()}
    released = dict(hashes)
    released.update({str(f.relative_to(SITE)): hashlib.sha256(f.read_bytes()).hexdigest()[:12] for f in helper_files()})
    version = hashlib.sha256("".join(f"{k}{v}" for k, v in sorted(released.items())).encode()).hexdigest()[:10]
    return {"version": version, "files": hashes}

def main():
    m = compute()
    MANIFEST.write_text(json.dumps(m, indent=1) + "\n")
    print(f"site/asset-manifest.json: {len(m['files'])} files, version {m['version']}")

if __name__ == "__main__":
    main()
