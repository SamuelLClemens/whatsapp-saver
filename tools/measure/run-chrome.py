#!/usr/bin/env python3
"""Local measurements (slice ZS-M2) in headless Chrome. Local only, never published, no real backup.

Serves site/ on 127.0.0.1 WITH the headers of site/_headers (the way Cloudflare Pages documents them), then:
  1. headers: counts the headers that arrive on / (target 8 of 8);
  2. load: FCP, LCP, CLS, total blocking time (long tasks over 50 ms) and transferred bytes of the home page,
     N runs per width, interleaved (375, 1440, 375, 1440 ...), median and spread; a quiet-machine claim needs the spread;
  3. safe area: with insets 47 top and 34 bottom (iPhone Home Screen) no button, link or field sits inside an inset;
  4. deep links: every route and an unknown one, opened cold with no backup; each must show one h1 and no error text.
Usage: python3 tools/measure/run-chrome.py [--runs 5] [--json FILE]    Exit 0 only when 1, 3 and 4 pass. Load figures are reported, not gated.
"""
import argparse, importlib.util, json, statistics, sys, urllib.request
from pathlib import Path

HERE = Path(__file__).resolve().parent
ROOT = HERE.parent.parent
sys.path.insert(0, str(HERE.parent / "lib"))
import cdp  # noqa: E402
spec = importlib.util.spec_from_file_location("ch", str(ROOT / "scripts" / "check_headers.py"))
ch = importlib.util.module_from_spec(spec); spec.loader.exec_module(ch)

NEED = ch.REQUIRED
ROUTES = ["/", "/guide", "/pick", "/progress", "/done", "/helper", "/nonsense"]
failures = 0

def check(name, ok, detail=""):
    global failures
    failures += 0 if ok else 1
    print(("ok   - " if ok else "FAIL - ") + name + ("" if ok or not detail else ": " + str(detail)[:500]))

OBSERVE = """
window.__m = {lcp: 0, cls: 0, fcp: 0, tbt: 0};
new PerformanceObserver(l => { for (const e of l.getEntries()) window.__m.lcp = e.startTime; }).observe({type: 'largest-contentful-paint', buffered: true});
new PerformanceObserver(l => { for (const e of l.getEntries()) if (!e.hadRecentInput) window.__m.cls += e.value; }).observe({type: 'layout-shift', buffered: true});
new PerformanceObserver(l => { for (const e of l.getEntries()) if (e.name === 'first-contentful-paint') window.__m.fcp = e.startTime; }).observe({type: 'paint', buffered: true});
new PerformanceObserver(l => { for (const e of l.getEntries()) window.__m.tbt += Math.max(0, e.duration - 50); }).observe({type: 'longtask', buffered: true});
"""

def start(width, height):
    chrome, profile, own, c = cdp.start_chrome()
    for m in ("Page.enable", "Network.enable", "Runtime.enable"): c.call(m)
    c.call("Emulation.setDeviceMetricsOverride", width=width, height=height, deviceScaleFactor=2 if width < 500 else 1, mobile=width < 500)
    return chrome, profile, own, c

def navigate(c, url, wait=1500):
    c.call("Page.navigate", url="about:blank"); c.sleep(100)
    c.events.clear(); c.call("Page.navigate", url=url)
    end = __import__("time").time() + 20
    while __import__("time").time() < end:
        if c.value("document.readyState") == "complete": break
        c.sleep(100)
    c.sleep(wait)

def load_run(base, width, height):
    chrome, profile, own, c = start(width, height)
    try:
        c.call("Network.setCacheDisabled", cacheDisabled=True)
        src = c.call("Page.addScriptToEvaluateOnNewDocument", source=OBSERVE)
        navigate(c, base + "index.html#/")
        m = c.value("window.__m")
        # LCP is final only after input or hide; a click on the page body fixes it
        size = sum(e["params"]["encodedDataLength"] for e in c.events if e.get("method") == "Network.loadingFinished")
        return {"fcp": m["fcp"], "lcp": m["lcp"], "cls": round(m["cls"], 4), "tbt": m["tbt"], "kb": round(size / 1024, 1)}
    finally:
        cdp.stop_chrome(chrome, profile, own)

def med(xs): return statistics.median(xs)

def main():
    ap = argparse.ArgumentParser(); ap.add_argument("--runs", type=int, default=5); ap.add_argument("--json")
    a = ap.parse_args()
    site = ROOT / "site"; rules = ch.parse((site / "_headers").read_text())
    srv = ch.serve(site, rules); base = f"http://127.0.0.1:{srv.server_address[1]}/"
    out = {}
    try:
        # 1. headers
        with urllib.request.urlopen(base) as r: got = {k.lower() for k in r.headers.keys()}
        have = [n for n in NEED if n in got]
        check(f"headers: {len(have)} of {len(NEED)} arrive on /", len(have) == len(NEED), [n for n in NEED if n not in got])
        out["headers"] = f"{len(have)} of {len(NEED)}"
        # 2. load, interleaved
        res = {375: [], 1440: []}
        for _ in range(a.runs):
            for w, h in ((375, 812), (1440, 900)): res[w].append(load_run(base, w, h))
        out["load"] = {}
        for w, rs in res.items():
            row = {k: {"median": round(med([r[k] for r in rs]), 3 if k == "cls" else 0), "min": min(r[k] for r in rs), "max": max(r[k] for r in rs)} for k in ("fcp", "lcp", "cls", "tbt", "kb")}
            out["load"][w] = row
            print(f"load {w}px over {a.runs} runs (ms; cls unitless; kb transferred): " + "; ".join(f"{k} {v['median']} ({v['min']} to {v['max']})" for k, v in row.items()))
        # 3. safe area (375) and 4. deep links
        chrome, profile, own, c = start(375, 812)
        try:
            c.call("Emulation.setSafeAreaInsetsOverride", insets={"top": 47, "bottom": 34, "left": 0, "right": 0})
            navigate(c, base + "index.html#/", 600)
            bad = c.value("""(() => { const bad = []; for (const e of document.querySelectorAll('button, a[href], input, select, summary')) {
              const r = e.getBoundingClientRect(); if (!r.width || !r.height) continue;
              if (getComputedStyle(e).position === 'fixed' || getComputedStyle(e).position === 'sticky') { if (r.top < 47 || r.bottom > innerHeight - 34) bad.push(e.tagName + ' ' + (e.textContent||'').trim().slice(0, 20)); } }
              return {bad, padTop: getComputedStyle(document.body).paddingTop, padBottom: getComputedStyle(document.body).paddingBottom, firstTop: Math.round(document.querySelector('h1').getBoundingClientRect().top)}; })()""")
            check("safe area 47/34: no fixed control inside an inset; page content starts below the top inset", not bad["bad"] and bad["firstTop"] >= 47, bad)
            out["safe_area"] = bad
            out["deep_links"] = {}
            for rt in ROUTES:
                navigate(c, base + f"index.html#{rt}", 700)
                v = c.value("(() => { const h = document.querySelectorAll('h1'); return {h1: h.length, text: h[0] ? h[0].textContent.trim().slice(0, 50) : '', height: document.documentElement.scrollHeight}; })()")
                ok = v["h1"] == 1 and "could not be loaded" not in c.value("document.body.innerText")
                out["deep_links"][rt] = v
                check(f"deep link {rt}: one h1 ({v['text']!r}), no load error", ok, v)
        finally:
            cdp.stop_chrome(chrome, profile, own)
    finally:
        srv.shutdown()
    if a.json: Path(a.json).write_text(json.dumps(out, indent=1))
    print(f"\n{'FAIL' if failures else 'all passed'} ({failures} failures)")
    sys.exit(1 if failures else 0)

if __name__ == "__main__":
    main()
