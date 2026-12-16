#!/usr/bin/env python3
"""Lint and dead-code count, standard library only (slice ZS-LINT, docs/IDEAS.md I6).

Rules (each finding is one line; the count is the number of findings not listed in ACCEPTED):
  unused-export     a name exported from site/js that no other file in site/, scripts/ or tools/ mentions
  unused-function   a top-level function in site/js (not exported) whose name appears only once in its file
  unreferenced-file a file under site/ whose name no other served text file mentions
  unused-css-var    a CSS custom property that no var() reads
  duplicate-id      the same static id="..." twice in one file (HTML or a JS template string)
  whitespace        trailing whitespace, or a tab (shell and .command files may hold tabs: AppleScript blocks need them)

This is a text scan, not a parser: it can miss a name built by string concatenation and it can
miss a use inside a comment. That is why a finding is listed with a reason instead of being hidden.
Run: python3 scripts/lint.py        prints the findings and the count, exits 1 if the count is above 0.
"""
import re, subprocess, sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
SITE = ROOT / "site"

# Findings accepted on purpose: "rule path name" -> reason. Every entry is explained in docs/MEASURE-2026-12-14.md.
ACCEPTED = {}

CODE_SUFFIX = {".js", ".mjs", ".css", ".html", ".py", ".sh", ".command", ".yml", ".yaml", ".webmanifest", ".svg"}
TAB_OK = {".sh", ".command"}
EXPORT_RE = re.compile(r"^export\s+(?:async\s+)?(?:function\*?|const|let|var|class)\s+([A-Za-z_$][\w$]*)", re.M)
EXPORT_LIST_RE = re.compile(r"^export\s*\{([^}]*)\}", re.M)
FUNC_RE = re.compile(r"^(?:async\s+)?function\*?\s+([A-Za-z_$][\w$]*)", re.M)
ARROW_RE = re.compile(r"^const\s+([A-Za-z_$][\w$]*)\s*=\s*(?:async\s*)?(?:\([^)]*\)|[A-Za-z_$][\w$]*)\s*=>", re.M)
CSS_DEF_RE = re.compile(r"(--[A-Za-z0-9_-]+)\s*:")
CSS_USE_RE = re.compile(r"var\(\s*(--[A-Za-z0-9_-]+)")
ID_RE = re.compile(r"""\bid=\\?["']([^"'\\$<>{}]+)\\?["']""")

def tracked():
    """Tracked and not-ignored files, so a stray local file never counts."""
    r = subprocess.run(["git", "-C", str(ROOT), "ls-files", "-co", "--exclude-standard", "-z"],
                       capture_output=True, text=True)
    if r.returncode == 0:
        return [ROOT / p for p in r.stdout.split("\0") if p and (ROOT / p).is_file()]
    return [f for f in ROOT.rglob("*") if f.is_file() and ".git" not in f.relative_to(ROOT).parts]

def rel(p): return str(p.relative_to(ROOT))
def text(p): return p.read_text(encoding="utf-8", errors="replace")
def word(name, s): return re.search(r"(?<![\w$])" + re.escape(name) + r"(?![\w$])", s)

def mine(files):
    """Hand-written files only: vendored third-party code is out of scope."""
    return [f for f in files if "js/vendor/" not in rel(f)]

def lint(files=None):
    files = mine(files if files is not None else tracked())
    site_js = [f for f in files if f.suffix == ".js" and rel(f).startswith("site/js/")]
    texts = {f: text(f) for f in files if f.suffix in CODE_SUFFIX | {".json", ".md"} or f.name == "_headers"}
    out = []

    # unused exports and unused top-level functions
    users = [f for f in files if f.suffix in {".js", ".mjs", ".html", ".py"} and rel(f).startswith(("site/", "scripts/", "tools/"))]
    for f in site_js:
        s = texts[f]
        names = set(EXPORT_RE.findall(s))
        for group in EXPORT_LIST_RE.findall(s):
            names |= {n.split(" as ")[-1].strip() for n in group.split(",") if n.strip()}
        for n in sorted(names):
            if not any(g != f and word(n, texts.get(g) or text(g)) for g in users):
                out.append(("unused-export", rel(f), n, f"exported but no other file mentions {n}"))
        exported = set(EXPORT_RE.findall(s))
        for n in sorted(set(FUNC_RE.findall(s)) | set(ARROW_RE.findall(s))):
            if n not in exported and len(re.findall(r"(?<![\w$])" + re.escape(n) + r"(?![\w$])", s)) < 2:
                out.append(("unused-function", rel(f), n, f"top-level function {n} is never called in its file"))

    # files under site/ that nothing mentions
    served = [f for f in files if rel(f).startswith("site/")]
    skip = {"asset-manifest.json", "index.html", "_headers", "sw.js", "app.js", "manifest.webmanifest"}
    blob = {f: texts[f] for f in served if f in texts and f.name != "asset-manifest.json"}
    for f in served:
        if f.name in skip or f.name == "SHA256SUMS":
            continue
        if not any(g != f and f.name in t for g, t in blob.items()):
            # a binary served file (the zip) may be named in script or docs only; look in scripts/ and helper pages too
            if not any(f.name in t for g, t in texts.items() if rel(g).startswith(("site/js/", "scripts/")) ):
                out.append(("unreferenced-file", rel(f), f.name, "no served file or build script names it"))

    # css custom properties
    css = [f for f in files if f.suffix == ".css"]
    used = set()
    for f, t in texts.items():
        if f.suffix in {".css", ".js", ".html"} and rel(f).startswith("site/"):
            used |= set(CSS_USE_RE.findall(t))
    for f in css:
        for n in sorted(set(CSS_DEF_RE.findall(texts[f]))):
            if n not in used:
                out.append(("unused-css-var", rel(f), n, f"{n} is defined and never read by var()"))

    # duplicate ids in html and in html strings of js
    for f in files:
        if f.suffix in {".html", ".js"} and rel(f).startswith("site/") and "js/vendor/" not in rel(f):
            seen = {}
            for m in ID_RE.finditer(texts[f]):
                seen[m.group(1)] = seen.get(m.group(1), 0) + 1
            for n, c in sorted(seen.items()):
                if c > 1:
                    out.append(("duplicate-id", rel(f), n, f'id "{n}" appears {c} times'))

    # whitespace
    for f in files:
        if f.suffix not in CODE_SUFFIX or f not in texts:
            continue
        for i, line in enumerate(texts[f].split("\n"), 1):
            if line != line.rstrip(" \t\r"):
                out.append(("whitespace", f"{rel(f)}:{i}", "trailing", "trailing whitespace"))
            if "\t" in line and f.suffix not in TAB_OK:
                out.append(("whitespace", f"{rel(f)}:{i}", "tab", "tab character"))
    return out

def split(findings):
    bad, ok = [], []
    for rule, where, name, why in findings:
        (ok if f"{rule} {where.split(':')[0]} {name}" in ACCEPTED else bad).append((rule, where, name, why))
    return bad, ok

def main():
    found = lint()
    bad, ok = split(found)
    for rule, where, name, why in bad:
        print(f"{rule}: {where}: {why}")
    print(f"lint: {len(bad)} findings, {len(ok)} accepted (listed in ACCEPTED with a reason)")
    sys.exit(1 if bad else 0)

if __name__ == "__main__":
    main()
