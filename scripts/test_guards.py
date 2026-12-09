#!/usr/bin/env python3
"""Proof that the size, byte, network and dash guards read scripts/, tools/, helper/, site/helper/,
shell files and CSS. Plants an oversize file in each folder inside a temporary tree and expects
the guard to fail; a clean tree must pass. Audit 2026-12-09, finding F11 (slice ZS-GUARDS)."""
import importlib.util, sys, tempfile
from pathlib import Path

spec = importlib.util.spec_from_file_location("check", Path(__file__).resolve().parent / "check.py")
check = importlib.util.module_from_spec(spec); spec.loader.exec_module(check)

failures = []
def expect(label, ok):
    print(("ok    " if ok else "FAIL  ") + label)
    if not ok: failures.append(label)

def run(fn, root):
    check.ROOT = root; check.SITE = root / "site"
    return fn()

with tempfile.TemporaryDirectory() as td:
    root = Path(td)
    expect("clean tree passes size", run(check.check_size, root) == [])
    cases = [("scripts/big.py", "x = 1\n"), ("scripts/big.js", "var a;\n"), ("tools/a/big.js", "var a;\n"),
             ("tools/a/big.py", "x = 1\n"), ("helper/big.sh", "true\n"), ("helper/Big.command", "true\n"),
             ("site/helper/big.sh", "true\n"), ("site/css/big.css", "a{}\n"), ("site/js/big.js", "var a;\n")]
    for rp, line in cases:
        p = root / rp; p.parent.mkdir(parents=True, exist_ok=True)
        p.write_text(line * 1600)
        expect(f"1,600 lines in {rp} fails size", any(rp in e for e in run(check.check_size, root)))
        p.write_text("x" * 100_001)
        expect(f"100,001 bytes in {rp} fails bytes", any(rp in e for e in run(check.check_bytes, root)))
        p.unlink()
    nm = root / "tools/node_modules/x.js"; nm.parent.mkdir(parents=True); nm.write_text("var a;\n" * 1600)
    expect("node_modules is skipped", run(check.check_size, root) == [])
    for rp, text in [("site/css/n.css", "@import url(https://x.example/a.css);"),
                     ("scripts/n.js", "fetch('https://x.example/')"), ("tools/n.js", "new WebSocket(u)")]:
        p = root / rp; p.parent.mkdir(parents=True, exist_ok=True); p.write_text(text)
        expect(f"outside call in {rp} fails network", any(rp in e for e in run(check.check_network, root)))
        p.unlink()
    dash = chr(0x2014)
    for rp in ["scripts/d.py", "tools/d.js", "helper/d.sh", "helper/D.command", "site/css/d.css"]:
        p = root / rp; p.parent.mkdir(parents=True, exist_ok=True); p.write_text(f"a {dash} b\n")
        expect(f"dash in {rp} fails dashes", any(rp in e for e in run(check.check_dashes, root)))
        p.unlink()
sys.exit(1 if failures else 0)
