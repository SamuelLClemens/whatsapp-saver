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

# ZS-FIX1: the note guard and the secret scan fail on a planted case and pass on a clean tree.
with tempfile.TemporaryDirectory() as td:
    root = Path(td)
    (root / "helper").mkdir(); (root / "site/js/lib").mkdir(parents=True)
    (root / "helper/save-media.sh").write_text('TMP=$(mktemp -d "${TMPDIR:-/tmp}/zimsaved-work.XXXXXXXX")\n')
    note = root / "site/js/lib/dom.js"
    note.write_text("export const LOCAL_NOTE = 'starts with \"zimsaved-work\" in Terminal';\n")
    expect("note naming the helper prefix passes", run(check.check_note, root) == [])
    note.write_text("export const LOCAL_NOTE = 'starts with \"wa-saver\" in Terminal';\n")
    expect("note naming another prefix fails", len(run(check.check_note, root)) == 1)
    clean = root / "site/js/x.js"; clean.write_text("var a = 1;\n")
    expect("clean tree passes the secret scan", run(check.check_secrets, root) == [])
    planted = {"AWS key": "AKIA" + "IOSFODNN7EXAMPLE", "private key": "-----BEGIN " + "PRIVATE KEY-----",
               "GitHub token": "ghp_" + "a" * 36, "Slack token": "xoxb-" + "1234567890-abcdef"}
    for label, value in planted.items():
        clean.write_text("var s = '" + value + "';\n")
        errs = run(check.check_secrets, root)
        expect(f"planted {label} fails the secret scan", len(errs) == 1 and "x.js" in errs[0])
        expect(f"planted {label} is not printed", value not in " ".join(errs))
sys.exit(1 if failures else 0)
