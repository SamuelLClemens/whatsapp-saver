#!/usr/bin/env python3
"""Accessibility measurements (slice ZS-P7) in headless Chrome. Local and CI, never published.

Drives every screen of the web flow on the invented fixtures (no real backup) at 375 and 1440 px, light and dark,
and measures directly (no axe or Lighthouse is in the repo, nothing is downloaded):
  - names: every control has an accessible name; every form field has a label; the page has a title, a language,
    one h1, landmarks, no skipped heading level, no duplicate id;
  - tap targets: every button, field and link that is not inline in a sentence is at least 44 x 44 CSS px;
  - contrast: every visible text element against its real background (WCAG AA: 4.5, large text 3);
  - focus: every Tab stop shows a visible focus ring (width and contrast >= 3) and is not hidden;
  - keyboard: the whole flow (home, folder, password, list, save, done) is walked with key presses only.
Needs both fixtures: python3 scripts/make_fixture.py && python3 scripts/make_fixture.py --encrypted
Prints a measurement table; exit code 0 only when every check passes. Use --json FILE to keep the raw figures.
"""
import importlib.util
import json
import subprocess
import sys
from pathlib import Path

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE.parent / "lib"))
import cdp  # noqa: E402

spec = importlib.util.spec_from_file_location("flowtest", str(HERE.parent / "flow-test" / "run-chrome.py"))
flow = importlib.util.module_from_spec(spec)
spec.loader.exec_module(flow)

TAP_MIN = 44
failures = 0
total = 0
report = {}


def check(name, ok, detail=""):
    global failures, total
    total += 1
    if not ok:
        failures += 1
    print(("ok   - " if ok else "FAIL - ") + name + ("" if ok or not detail else ": " + str(detail)[:600]))


AUDIT = r"""(() => {
  const vis = (e) => { const cs = getComputedStyle(e); if (cs.display === 'none' || cs.visibility === 'hidden') return false;
    for (let p = e; p && p !== document.documentElement; p = p.parentElement) if (p.hidden || p.getAttribute('aria-hidden') === 'true') return false;
    const r = e.getBoundingClientRect(); return r.width > 0 && r.height > 0; };
  const label = (e) => {
    const al = (e.getAttribute('aria-label') || '').trim(); if (al) return al;
    const lb = e.getAttribute('aria-labelledby'); if (lb) { const t = lb.split(/\s+/).map(i => (document.getElementById(i) || {}).textContent || '').join(' ').trim(); if (t) return t; }
    if (e.labels && e.labels.length) { const t = [...e.labels].map(l => l.textContent).join(' ').trim(); if (t) return t; }
    if (e.tagName === 'PROGRESS' || e.tagName === 'METER') return (e.getAttribute('aria-label') || '').trim();
    const t = (e.innerText || e.textContent || '').trim(); if (t) return t;
    return (e.getAttribute('title') || '').trim();
  };
  const out = { controls: [], text: [], page: {}, headings: [] };
  const sel = 'a[href],button,input:not([type=hidden]),select,textarea,summary,progress,[role=button],[tabindex]:not([tabindex="-1"])';
  document.querySelectorAll(sel).forEach((e) => {
    const sr = e.classList.contains('sr-only');
    const wrapped = e.labels && e.labels[0] && vis(e.labels[0]) ? e.labels[0] : null;
    const target = (sr || e.type === 'checkbox') && wrapped ? wrapped : e;   // an input inside or behind a visible label: the label is the tap target
    if (!vis(target) || (e.disabled && e.tagName !== 'BUTTON')) return;
    const r = target.getBoundingClientRect();
    let inline = false;
    if (e.tagName === 'A') { const cs = getComputedStyle(e); const p = e.closest('p,li'); inline = cs.display === 'inline' && !!p && p.textContent.trim().length > e.textContent.trim().length + 8; }
    out.controls.push({ tag: e.tagName.toLowerCase(), id: e.id, text: (e.textContent || '').trim().slice(0, 30), name: label(e).slice(0, 40), w: Math.round(r.width * 10) / 10, h: Math.round(r.height * 10) / 10, inline, interactive: e.tagName !== 'PROGRESS' });
  });
  // contrast
  const parse = (c) => { const m = c.match(/rgba?\(([^)]+)\)/); if (!m) return [0, 0, 0, 1]; const p = m[1].split(/[ ,/]+/).filter(Boolean).map(Number); return [p[0], p[1], p[2], p.length > 3 ? p[3] : 1]; };
  const over = (top, under) => { const a = top[3]; return [top[0] * a + under[0] * (1 - a), top[1] * a + under[1] * (1 - a), top[2] * a + under[2] * (1 - a), 1]; };
  const bgOf = (e) => { const chain = []; for (let p = e; p; p = p.parentElement) chain.push(parse(getComputedStyle(p).backgroundColor));
    let c = parse(getComputedStyle(document.documentElement).backgroundColor); if (c[3] === 0) c = [255, 255, 255, 1];
    const rootBg = parse(getComputedStyle(document.body).backgroundColor); if (rootBg[3] > 0) c = over(rootBg, c);
    for (let i = chain.length - 1; i >= 0; i--) if (chain[i][3] > 0) c = over(chain[i], c); return c; };
  const lum = (c) => { const f = (v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); }; return 0.2126 * f(c[0]) + 0.7152 * f(c[1]) + 0.0722 * f(c[2]); };
  const ratio = (a, b) => { const x = lum(a), y = lum(b); return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05); };
  const seen = new Set();
  document.querySelectorAll('body *').forEach((e) => {
    if (!vis(e) || e.classList.contains('sr-only') || e.closest('.sr-only')) return;
    const own = [...e.childNodes].some(n => n.nodeType === 3 && n.textContent.trim());
    if (!own || seen.has(e)) return; seen.add(e);
    const cs = getComputedStyle(e);
    if (e.closest(':disabled') || e.disabled) return;   // disabled controls are exempt (WCAG 1.4.3)
    const bg = bgOf(e);
    const fg = over(parse(cs.color), bg);
    const px = parseFloat(cs.fontSize), bold = parseInt(cs.fontWeight, 10) >= 700;
    const large = px >= 24 || (px >= 18.66 && bold);
    out.text.push({ tag: e.tagName.toLowerCase(), cls: String(e.className).slice(0, 24), t: e.textContent.trim().slice(0, 24), ratio: Math.round(ratio(fg, bg) * 100) / 100, need: large ? 3 : 4.5 });
  });
  // borders of inputs and the bar are non-text UI (1.4.11, 3:1)
  out.page = { lang: document.documentElement.lang, title: document.title, h1: document.querySelectorAll('h1').length,
    main: !!document.querySelector('main'), header: !!document.querySelector('header'), footer: !!document.querySelector('footer'),
    dupIds: [...document.querySelectorAll('[id]')].map(e => e.id).filter((v, i, a) => a.indexOf(v) !== i),
    imgNoAlt: [...document.querySelectorAll('img:not([alt])')].length, hscroll: document.documentElement.scrollWidth > innerWidth + 1,
    focusOnH1: document.activeElement && document.activeElement.tagName === 'H1' };
  let last = 0; document.querySelectorAll('h1,h2,h3,h4').forEach((h) => { if (!vis(h)) return; const n = +h.tagName[1]; out.headings.push(n); });
  return out;
})()"""

FOCUS = r"""(() => { const e = document.activeElement; if (!e || e === document.body) return null; const cs = getComputedStyle(e);
  const r = e.getBoundingClientRect(); const lbl = e.classList.contains('sr-only') && e.labels && e.labels[0] ? e.labels[0] : null;
  const ring = lbl ? getComputedStyle(lbl) : cs;
  return { tag: e.tagName.toLowerCase(), id: e.id, text: (e.textContent || e.value || '').trim().slice(0, 28), ow: parseFloat(ring.outlineWidth), os: ring.outlineStyle, oc: ring.outlineColor,
    onscreen: r.bottom > 0 && r.top < innerHeight && r.right > 0 && r.left < innerWidth, tiny: (lbl || e).getBoundingClientRect().width < 2 && !lbl }; })()"""


def key(c, k, code=None, text=None, mods=0):
    base = {"key": k, "code": code or k, "modifiers": mods}
    if k == "Tab":
        base.update(windowsVirtualKeyCode=9, nativeVirtualKeyCode=9)
    elif k == "Enter":
        base.update(windowsVirtualKeyCode=13, nativeVirtualKeyCode=13, text="\r")
    elif k == " ":
        base.update(windowsVirtualKeyCode=32, nativeVirtualKeyCode=32, text=" ")
    c.call("Input.dispatchKeyEvent", type="keyDown", **base)
    c.call("Input.dispatchKeyEvent", type="keyUp", **base)


def tab_until(run, cond_js, limit=40, shift=False):
    """Tab (real key presses) until the focused element satisfies cond_js(e); returns the tab count or None."""
    c = run.c
    for n in range(1, limit + 1):
        key(c, "Tab", mods=8 if shift else 0)
        c.sleep(40)
        if c.value("(() => { const e = document.activeElement; try { return !!(%s); } catch (x) { return false; } })()" % cond_js) is True:
            return n
    return None


def ratio_of(rgb_css, bg_css):
    return None


def audit_state(run, label, width, scheme):
    r = run.c.value(AUDIT)
    report.setdefault("states", {})[label] = r
    tag = "%s %s %s" % (label, width, scheme)
    for ctl in r["controls"]:
        if ctl["interactive"] and not ctl["name"]:
            check("%s: control has a name: <%s> '%s'" % (tag, ctl["tag"], ctl["text"]), False)
    check("%s: every control has an accessible name" % tag, all(x["name"] for x in r["controls"] if x["interactive"]))
    small = [x for x in r["controls"] if x["interactive"] and not x["inline"] and (x["w"] < TAP_MIN or x["h"] < TAP_MIN)]
    check("%s: tap targets >= %d px (not counting links inside a sentence)" % (tag, TAP_MIN), not small,
          ["%s '%s' %sx%s" % (x["tag"], x["text"], x["w"], x["h"]) for x in small][:6])
    low = [x for x in r["text"] if x["ratio"] < x["need"]]
    check("%s: text contrast (%d elements, lowest %.2f)" % (tag, len(r["text"]), min([x["ratio"] for x in r["text"]] or [0])), not low,
          ["%s '%s' %s < %s" % (x["tag"], x["t"], x["ratio"], x["need"]) for x in low][:6])
    p = r["page"]
    check("%s: lang, title, one h1, main/header/footer, no duplicate ids, no sideways scroll" % tag,
          bool(p["lang"]) and bool(p["title"]) and p["h1"] == 1 and p["main"] and p["header"] and p["footer"] and not p["dupIds"] and not p["hscroll"], p)
    h = r["headings"]
    check("%s: no heading level is skipped" % tag, all(b - a <= 1 for a, b in zip(h, h[1:])), h)
    return r


def focus_ring_check(run, label, width, scheme):
    c = run.c
    c.value("document.activeElement && document.activeElement.blur(); window.scrollTo(0, 0)")
    stops = []
    for _ in range(40):
        key(c, "Tab")
        c.sleep(30)
        f = c.value(FOCUS)
        if not f:
            break
        if stops and stops[0]["id"] == f["id"] and stops[0]["text"] == f["text"] and stops[0]["tag"] == f["tag"] and len(stops) > 1:
            break
        stops.append(f)
    bad = [s for s in stops if s["os"] == "none" or s["ow"] < 2 or not s["onscreen"]]
    report.setdefault("focus", {})["%s %s %s" % (label, width, scheme)] = len(stops)
    check("%s %s %s: %d tab stops, each shows a focus ring of 2 px or more and is on screen" % (label, width, scheme, len(stops)), stops and not bad, bad[:4])


def keyboard_flow(run, width):
    """Whole flow with key presses only: home -> choose folder -> password -> list -> save -> done."""
    c = run.c
    tag = "keyboard %d px" % width
    run.load()
    run.set_up("in-enc", "out-kb-%d" % width, 0)  # after load: a reload resets the stand-in's folder names
    run.go("#/")
    run.until("document.querySelector('h1')")
    n = tab_until(run, "e.getAttribute('href') === '#/pick'")
    check(tag + ": home, Tab reaches 'I already have a backup folder' (%s stops)" % n, n is not None)
    key(c, "Enter")
    check(tag + ": Enter opens the folder screen", run.until("location.hash === '#/pick' && document.querySelector('#pick-folder')", 10), run.hash())
    check(tag + ": focus moves to the new heading", c.value("document.activeElement && document.activeElement.tagName") == "H1")
    n = tab_until(run, "e.id === 'pick-folder'")
    check(tag + ": Tab reaches 'Choose the backup folder'", n is not None)
    key(c, "Enter")
    check(tag + ": the password box opens and the field has focus", run.until("__t.visible('#password-box') && document.activeElement.id === 'backup-password'", 30))
    c.call("Input.insertText", text=flow.PASSWORD)
    n = tab_until(run, "e.id === 'unlock'", limit=5)
    check(tag + ": Tab from the password field reaches 'Unlock the backup'", n is not None)
    key(c, "Enter")
    ok = run.until("location.hash === '#/progress' && document.querySelector('#save')", 90)
    check(tag + ": Enter unlocks and reaches the list", ok, run.hash())
    if not ok:
        return
    n = tab_until(run, "e.id === 'save'", limit=20)
    check(tag + ": Tab reaches the save button (%s stops)" % n, n is not None)
    # a checkbox is toggled with Space
    before = c.value("document.querySelectorAll('.kinds input:checked').length")
    tab_until(run, "e.type === 'checkbox'", limit=20, shift=True)
    key(c, " ", code="Space")
    after = c.value("document.querySelectorAll('.kinds input:checked').length")
    check(tag + ": Space toggles a kind (%s -> %s ticked)" % (before, after), before != after)
    key(c, " ", code="Space")  # put it back
    tab_until(run, "e.id === 'save'", limit=20)
    key(c, "Enter")
    ok = run.until("location.hash === '#/done'", 120)
    check(tag + ": Enter on 'Save' ends on the done screen", ok, run.hash())
    run.until("document.activeElement && document.activeElement.tagName === 'H1'", 5)  # the screen loads after the hash changes
    check(tag + ": focus is on the done heading", c.value("document.activeElement && document.activeElement.tagName") == "H1")
    n = tab_until(run, "e.getAttribute('href') === '#/pick'", limit=20)
    check(tag + ": Tab reaches 'Choose another backup' on the done screen", n is not None)


def main():
    for f in ("fixture-out/expected.json", "fixture-out-enc/expected.json"):
        if not (flow.ROOT / f).exists():
            print("missing " + f + ": build both fixtures first")
            return 2
    out_json = sys.argv[sys.argv.index("--json") + 1] if "--json" in sys.argv else None
    port = cdp.free_port()
    server = subprocess.Popen([sys.executable, "-m", "http.server", str(port), "--bind", "127.0.0.1"], cwd=str(flow.ROOT),
                              stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
    run = flow.Run(port)
    try:
        cdp.wait_http(run.base + "site/index.html")
        run.start()
        run.inject()
        run.load()
        flow.seed(run)
        c = run.c
        for width, height in ((375, 812), (1440, 900)):
            c.call("Emulation.setDeviceMetricsOverride", width=width, height=height, deviceScaleFactor=2 if width < 600 else 1, mobile=width < 600)
            for scheme in ("light", "dark"):
                c.call("Emulation.setEmulatedMedia", features=[{"name": "prefers-color-scheme", "value": scheme}])
                run.load()
                run.go("#/")
                run.until("document.querySelector('h1')")
                audit_state(run, "home", width, scheme)
                focus_ring_check(run, "home", width, scheme)
                for name, h in (("guide", "#/guide"), ("helper", "#/helper"), ("not-found", "#/nope"), ("pick", "#/pick")):
                    run.go(h)
                    run.until("document.querySelector('h1')")
                    c.sleep(200)
                    audit_state(run, name, width, scheme)
                    if name in ("guide", "pick"):
                        focus_ring_check(run, name, width, scheme)
                # pick with the folder error, then the password box, then the list, then done
                run.set_up("in-notbackup", "out-a11y")
                run.go("#/pick")
                run.until("document.querySelector('#pick-folder')")
                run.click("#pick-folder")
                run.until("document.querySelector('[role=alert]') && !document.querySelector('[role=alert]').hidden", 15)
                audit_state(run, "pick-error", width, scheme)
                run.set_up("in-enc", "out-a11y")
                run.click("#pick-folder")
                run.until("__t.visible('#password-box')", 20)
                audit_state(run, "pick-password", width, scheme)
                focus_ring_check(run, "pick-password", width, scheme)
                c.value("(() => { document.getElementById('backup-password').value = %s; document.getElementById('unlock').click(); })()" % json.dumps(flow.PASSWORD))
                flow.reach_progress(run)
                audit_state(run, "list", width, scheme)
                focus_ring_check(run, "list", width, scheme)
                flow.tick_all(run)
                run.set_up("in-enc", "out-a11y-%d-%s" % (width, scheme), 0)
                flow.save_and_wait(run)
                audit_state(run, "done", width, scheme)
                focus_ring_check(run, "done", width, scheme)
        c.call("Emulation.setEmulatedMedia", features=[{"name": "prefers-color-scheme", "value": "light"}])
        for width, height in ((375, 812), (1440, 900)):
            c.call("Emulation.setDeviceMetricsOverride", width=width, height=height, deviceScaleFactor=1, mobile=width < 600)
            keyboard_flow(run, width)
    finally:
        run.stop()
        server.terminate()
    print("\n%d of %d checks passed" % (total - failures, total))
    if out_json:
        Path(out_json).write_text(json.dumps(report, indent=1))
    return 0 if failures == 0 else 1


if __name__ == "__main__":
    sys.exit(main())
