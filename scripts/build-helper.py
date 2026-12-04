#!/usr/bin/env python3
"""Build the files the helper page serves, from the sources in helper/.

Writes four files into site/helper/:
  save-whatsapp-media.sh, add-to-photos.sh   byte-identical copies of the sources in helper/
  whatsapp-saver-helper.zip                  one folder "WhatsApp Saver Helper/" with both scripts and both
                                             .command wrappers, every entry mode 0755
  checksums.json                             SHA-256 and size of the two scripts and the zip

The zip is deterministic: stored (no compression, so no zlib difference between machines), fixed date,
sorted names, Unix attributes set by hand (never read from disk), no directory entries.
Without --write the script changes nothing and exits 1 when any served file is stale or missing.
"""
import hashlib, io, json, sys, zipfile
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
SRC = ROOT / "helper"
OUT = ROOT / "site" / "helper"
SCRIPTS = ["save-whatsapp-media.sh", "add-to-photos.sh"]
WRAPPERS = ["Add To Photos.command", "Save WhatsApp Media.command"]
ZIP_NAME = "whatsapp-saver-helper.zip"
FOLDER = "WhatsApp Saver Helper"
DATE = (2026, 1, 1, 0, 0, 0)          # fixed: a rebuild gives identical bytes
MODE = 0o100755 << 16                  # regular file, rwxr-xr-x (the executable bit survives unpacking)

def sha(data): return hashlib.sha256(data).hexdigest()

def build_zip(src=SRC):
    buf = io.BytesIO()
    with zipfile.ZipFile(buf, "w", zipfile.ZIP_STORED) as z:
        for name in sorted(SCRIPTS + WRAPPERS):
            info = zipfile.ZipInfo(f"{FOLDER}/{name}", DATE)
            info.compress_type = zipfile.ZIP_STORED
            info.create_system = 3
            info.external_attr = MODE
            z.writestr(info, (Path(src) / name).read_bytes())
    return buf.getvalue()

def expected(src=SRC):
    """{file name in site/helper: bytes} for all four served files."""
    files = {n: (Path(src) / n).read_bytes() for n in SCRIPTS}
    files[ZIP_NAME] = build_zip(src)
    sums = {n: {"sha256": sha(d), "bytes": len(d)} for n, d in files.items()}
    files["checksums.json"] = (json.dumps(sums, indent=1, sort_keys=True) + "\n").encode()
    return files

def stale(src=SRC, out=OUT):
    want, bad = expected(src), []
    for name, data in sorted(want.items()):
        p = Path(out) / name
        if not p.is_file():
            bad.append(f"site/helper/{name}: missing")
        elif p.read_bytes() != data:
            bad.append(f"site/helper/{name}: stale")
    return bad

def main():
    if "--write" in sys.argv[1:]:
        OUT.mkdir(parents=True, exist_ok=True)
        for name, data in expected().items():
            (OUT / name).write_bytes(data)
        print(f"site/helper: wrote {len(expected())} files")
        return 0
    bad = stale()
    for b in bad:
        print(b)
    if bad:
        print("fix: python3 scripts/build-helper.py --write")
        return 1
    print("site/helper: up to date")
    return 0

if __name__ == "__main__":
    sys.exit(main())
