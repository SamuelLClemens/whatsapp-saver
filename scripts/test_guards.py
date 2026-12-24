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

# I30: a helper-only change is a new release, and the helper files stay out of the precache list.
with tempfile.TemporaryDirectory() as td:
    spec = importlib.util.spec_from_file_location("bm", Path(__file__).resolve().parent / "build-manifest.py")
    bm = importlib.util.module_from_spec(spec); spec.loader.exec_module(bm)
    bm.SITE = Path(td)
    (bm.SITE / "helper").mkdir(); (bm.SITE / "index.html").write_text("a")
    (bm.SITE / "helper/x.sh").write_text("one"); before = bm.compute()
    (bm.SITE / "helper/x.sh").write_text("two"); after = bm.compute()
    expect("manifest: a changed helper file changes the release", before["version"] != after["version"])
    expect("manifest: helper files are not precached", list(after["files"]) == ["index.html"])

# I29: a broken ES module (export plus a name declared twice) fails both parse guards, with node or jsc.
with tempfile.TemporaryDirectory() as td:
    root = Path(td)
    bad = "export const a = 1;\nlet x;\nlet x;\n"
    for rp, guard in [("site/js/bad.js", check.check_parse), ("scripts/bad.js", check.check_parse_extra),
                      ("site/sw.js", check.check_parse)]:
        p = root / rp; p.parent.mkdir(parents=True, exist_ok=True)
        p.write_text("let x;\nlet x;\n" if rp == "site/sw.js" else bad)
        errs = run(guard, root)
        expect(f"planted syntax error in {rp} fails the parse guard",
               len(errs) == 1 and rp in errs[0] and "SyntaxError" in errs[0])
        p.unlink()

# ZS-GUARDS: the parse-extra guard reads scripts/, tools/, Python, CSS and JSON, not only site/js.
with tempfile.TemporaryDirectory() as td:
    root = Path(td)
    expect("clean tree passes parse-extra", run(check.check_parse_extra, root) == [])
    broken = {"scripts/b.js": "function (", "tools/a/b.js": "let = ;", "scripts/b.py": "def f(:\n",
              "tools/a/b.py": "x = (\n", "site/css/b.css": "a { color: red;", "site/css/c.css": "a { } }",
              "site/data.json": "{\"a\": }"}
    for rp, bad in broken.items():
        p = root / rp; p.parent.mkdir(parents=True, exist_ok=True); p.write_text(bad)
        expect(f"broken {rp} fails parse-extra", any(rp in e for e in run(check.check_parse_extra, root)))
        p.unlink()
    good = {"scripts/g.js": "const a = 1;\n", "scripts/g.py": "x = 1\n", "site/css/g.css": "/* } */ a { content: \"}\"; }\n",
            "site/g.json": "{}"}
    for rp, ok in good.items():
        p = root / rp; p.parent.mkdir(parents=True, exist_ok=True); p.write_text(ok)
    expect("valid files in every area pass parse-extra", run(check.check_parse_extra, root) == [])

# ZS-LINT: each lint rule fails on a planted case and a clean tree passes.
lint_spec = importlib.util.spec_from_file_location("lint", Path(__file__).resolve().parent / "lint.py")
lint = importlib.util.module_from_spec(lint_spec); lint_spec.loader.exec_module(lint)

def lint_rules(root):
    lint.ROOT = root; lint.SITE = root / "site"
    return {f[0] for f in lint.lint()}

def put(root, rp, body):
    p = root / rp; p.parent.mkdir(parents=True, exist_ok=True); p.write_text(body)

with tempfile.TemporaryDirectory() as td:
    root = Path(td)
    put(root, "site/index.html", '<link rel="stylesheet" href="css/a.css"><script type="module" src="js/app.js"></script>')
    put(root, "site/js/app.js", "import { used } from './lib/m.js';\nused();\n")
    put(root, "site/js/lib/m.js", "export function used() { return 1; }\n")
    put(root, "site/css/a.css", ":root { --c: red; }\na { color: var(--c); }\n")
    expect("clean lint tree has no findings", lint_rules(root) == set())
    put(root, "site/js/lib/m.js", "export function used() { return 1; }\nexport function orphan() { return 2; }\n")
    expect("unused export is found", "unused-export" in lint_rules(root))
    put(root, "site/js/lib/m.js", "export function used() { return 1; }\nfunction lonely() { return 2; }\n")
    expect("unused top-level function is found", "unused-function" in lint_rules(root))
    put(root, "site/js/lib/m.js", "export function used() { return 1; }\n")
    put(root, "site/js/lib/stray.js", "const a = 1;\n")
    expect("unreferenced file is found", "unreferenced-file" in lint_rules(root))
    (root / "site/js/lib/stray.js").unlink()
    put(root, "site/css/a.css", ":root { --c: red; --dead: blue; }\na { color: var(--c); }\n")
    expect("unused css variable is found", "unused-css-var" in lint_rules(root))
    put(root, "site/css/a.css", ":root { --c: red; }\na { color: var(--c); }\n")
    put(root, "site/index.html", '<div id="x"></div><div id="x"></div><script type="module" src="js/app.js"></script><link href="css/a.css">')
    expect("duplicate id is found", "duplicate-id" in lint_rules(root))
    put(root, "site/index.html", '<link href="css/a.css"><script type="module" src="js/app.js"></script>')
    for label, body in [("trailing space", "const a = 1; \n"), ("tab", "const a = 1;\n\tconst b = 2;\n")]:
        put(root, "scripts/w.js", body)
        expect(f"{label} in scripts/ is found", "whitespace" in lint_rules(root))
    put(root, "helper/w.sh", "if true; then\n\techo a\nfi\n")
    (root / "scripts/w.js").unlink()
    expect("a tab in a helper shell file is allowed", "whitespace" not in lint_rules(root))
    put(root, "helper/w.sh", "echo a \n")
    expect("trailing space in a helper shell file is found", "whitespace" in lint_rules(root))

# --- strings guard (ZS-I18N-A): a literal sentence in a screen fails; selectors, classes and strings.js references pass ---
def strings_errs(root):
    check.ROOT = root; check.SITE = root / "site"
    return check.check_strings()

with tempfile.TemporaryDirectory() as td:
    root = Path(td)
    put(root, "site/js/screens/s.js", "import { T } from '../strings.js';\nconst a = el('p', T.s_hello, 'card');\nconst b = document.querySelector('#pick-folder');\n")
    expect("strings: references and selectors pass", strings_errs(root) == [])
    put(root, "site/js/screens/s.js", "const a = el('p', 'Save your files now');\n")
    expect("strings: a planted sentence fails", len(strings_errs(root)) == 1)
    put(root, "site/js/screens/s.js", "const a = el('h1', 'Cancel');\n")
    expect("strings: a planted single capitalised word fails", len(strings_errs(root)) == 1)
    put(root, "site/js/screens/s.js", "const a = plural(n, 'file', 'files');\n")
    expect("strings: plural() with literal words fails", any("plural" in e for e in strings_errs(root)))
    put(root, "site/js/screens/s.js", "// A comment in plain English is fine\n")
    expect("strings: a comment passes", strings_errs(root) == [])

# --- claims guard (ZS-T16): planted values are built by concatenation so this file never holds a trigger term ---
def claims_errs(root):
    check.ROOT = root; check.SITE = root / "site"
    return check.check_claims()

PLAN = ("- F1 CONFIRMED. A fact.\n  https://a.example/1 , https://b.example/2 , https://c.example/3\n"
        "- F2 ESTIMATED. Another fact.\n- F3 UNVERIFIED. A third fact.\n")
HEAD = "| id | file | fragment | fact | status | shown as |\n|---|---|---|---|---|---|\n"
TRIG = "Open " + "Anyway"
def claims_tree(root, copy, rows, plan=PLAN):
    put(root, "docs/PLAN.md", plan)
    put(root, "docs/CLAIMS.md", HEAD + rows)
    put(root, "site/js/screens/s.js", copy)

with tempfile.TemporaryDirectory() as td:
    root = Path(td)
    good = f"| K1 | site/js/screens/s.js | press {TRIG} | F1 | CONFIRMED | - |\n"
    claims_tree(root, f"el('p', 'press {TRIG} now');\n", good)
    expect("claims: clean tree passes", claims_errs(root) == [])
    claims_tree(root, f"el('p', 'press {TRIG} now');\nel('p', 'in mac' + 'OS 15 it moved');\n".replace("'mac' + 'OS", "macOS").replace("' + '", ""), good)
    expect("claims: a trigger term with no ledger row is an unmarked claim", any("unmarked claim" in e for e in claims_errs(root)))
    claims_tree(root, f"el('p', 'tap {TRIG} later');\n", good)
    expect("claims: a reworded fragment is found missing", any("fragment not found" in e for e in claims_errs(root)))
    claims_tree(root, f"el('p', 'press {TRIG} now');\n", good.replace("CONFIRMED | -", "SURE | -"))
    expect("claims: an invalid status fails", any("is not CONFIRMED" in e for e in claims_errs(root)))
    claims_tree(root, f"el('p', 'press {TRIG} now');\n", good.replace("| F1 |", "| F9 |"))
    expect("claims: an unknown fact id fails", any("not in the facts table" in e for e in claims_errs(root)))
    claims_tree(root, f"el('p', 'press {TRIG} now');\n", good.replace("| F1 |", "| F2 |"))
    expect("claims: CONFIRMED on an ESTIMATED fact fails", any("CONFIRMED needs" in e for e in claims_errs(root)))
    claims_tree(root, f"el('p', 'press {TRIG} now');\n", good, PLAN.replace("https://c.example/3", ""))
    expect("claims: CONFIRMED with only 2 sources fails", any("CONFIRMED needs" in e for e in claims_errs(root)))
    claims_tree(root, f"el('p', 'press {TRIG} now');\n", good, PLAN.replace("F1 CONFIRMED", "F1 MEASURED").replace("https://c.example/3", "").replace("2 ,", "2"))
    expect("claims: a fact with no status word fails", any("no status word" in e for e in claims_errs(root)))
    est = f"| K1 | site/js/screens/s.js | press {TRIG} | F2 | ESTIMATED | gap |\n"
    claims_tree(root, f"el('p', 'press {TRIG} now');\n", est)
    expect("claims: ESTIMATED shown as gap passes", claims_errs(root) == [])
    claims_tree(root, f"el('p', 'press {TRIG} now');\n", est.replace("| gap |", "| hedge: not checked |"))
    expect("claims: a hedge that is not in the file fails", any("needs a hedge" in e for e in claims_errs(root)))
    claims_tree(root, f"el('p', 'press {TRIG} now. not checked');\n", est.replace("| gap |", "| hedge: not checked |"))
    expect("claims: a hedge found in the file passes", claims_errs(root) == [])
    claims_tree(root, f"el('p', 'press {TRIG} now');\n", est.replace("F2 | ESTIMATED", "F3 | ESTIMATED"))
    expect("claims: ESTIMATED on an UNVERIFIED fact fails", any("does not say ESTIMATED" in e for e in claims_errs(root)))
    claims_tree(root, f"el('p', 'press {TRIG} now');\n", "")
    expect("claims: an empty ledger fails", any("no claim rows" in e for e in claims_errs(root)))

# Contrast guard and release guard (slice ZS-D2)
GOOD_TOKENS = """:root { --bg: #fafaf7; --surface: #ffffff; --text: #1c1f1e; --muted: #55605d; --accent: #0f766e; --accent-text: #ffffff;
  --banner-bg: #fff3c4; --banner-text: #4a3b00; --focus: #0b5bd3; --error: #9b1c1c; --error-bg: #fdecec; --ok: #166534; --ok-bg: #e8f5ec; --border: #858c89; }
@media (prefers-color-scheme: dark) { :root { --bg: #121615; --surface: #1b2120; --text: #eef2f0; --muted: #a9b5b1; --accent: #4fd1c5;
  --accent-text: #06201d; --banner-bg: #4a3b00; --banner-text: #ffefb0; --focus: #8ab4ff; --error: #ffb4ab; --error-bg: #3b1614; --ok: #86efac; --ok-bg: #13301d; --border: #6b7774; } }
"""
with tempfile.TemporaryDirectory() as td:
    root = Path(td); (root / "site" / "css").mkdir(parents=True)
    tf = root / "site" / "css" / "tokens.css"
    tf.write_text(GOOD_TOKENS)
    expect("contrast: good tokens pass", run(check.check_contrast, root) == [])
    tf.write_text(GOOD_TOKENS.replace("--border: #858c89", "--border: #d9ddd9"))
    expect("contrast: a pale light border fails", any("light" in e and "--border" in e for e in run(check.check_contrast, root)))
    tf.write_text(GOOD_TOKENS.replace("--border: #6b7774", "--border: #333d3b"))
    expect("contrast: a dark border at 1.4:1 fails", any("dark" in e and "--border" in e for e in run(check.check_contrast, root)))
    tf.write_text(GOOD_TOKENS.replace("--muted: #a9b5b1", "--muted: #444444"))
    expect("contrast: low dark muted text fails", any("dark" in e and "--muted" in e for e in run(check.check_contrast, root)))
expect("release: a shipped change with the same version fails", len(check.release_errors(["site/css/app.css"], "a", "a")) == 1)
expect("release: a shipped change with a new version passes", check.release_errors(["site/css/app.css"], "a", "b") == [])
expect("release: a doc-only change passes", check.release_errors(["docs/PLAN.md"], "a", "a") == [])
expect("release: only the manifest changing passes", check.release_errors(["site/asset-manifest.json"], "a", "a") == [])

sys.exit(1 if failures else 0)
