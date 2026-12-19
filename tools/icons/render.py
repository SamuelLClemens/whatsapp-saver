#!/usr/bin/env python3
"""Render the app icons (ZS-D3) from the hand-drawn SVG sources in this folder with one headless Chrome.

  python3 tools/icons/render.py

Writes site/icons/icon-192.png and icon-512.png (from mark.svg, transparent corners) and
site/icons/icon-maskable-512.png and apple-touch-icon.png (180 px, from mark-full-bleed.svg, opaque).
The browser-tab icon is site/icons/icon.svg itself (drawn on a 16 pixel grid), so it needs no render.
Re-run after changing a source, then python3 scripts/build-manifest.py.
"""
import base64
import sys
import tempfile
from pathlib import Path

HERE = Path(__file__).resolve().parent
ROOT = HERE.parent.parent
sys.path.insert(0, str(HERE.parent / "lib"))
import cdp as C  # noqa: E402

OUT = ROOT / "site" / "icons"
JOBS = [("mark.svg", "icon-192.png", 192), ("mark.svg", "icon-512.png", 512),
        ("mark-full-bleed.svg", "icon-maskable-512.png", 512), ("mark-full-bleed.svg", "apple-touch-icon.png", 180)]


def main():
    chrome, prof, own, c = C.start_chrome()
    try:
        c.call("Page.enable")
        c.call("Emulation.setDefaultBackgroundColorOverride", color={"r": 0, "g": 0, "b": 0, "a": 0})
        with tempfile.TemporaryDirectory(dir=str(C.CACHE_DIR)) as tmp:
            for src, name, size in JOBS:
                c.call("Emulation.setDeviceMetricsOverride", width=size, height=size, deviceScaleFactor=1, mobile=False)
                page = Path(tmp) / "icon.html"
                page.write_text("<!DOCTYPE html><html><body style='margin:0;background:transparent'>"
                                f"<img src='{(HERE / src).as_uri()}' width='{size}' height='{size}' style='display:block'></body></html>")
                c.call("Page.navigate", url=page.as_uri())
                c.sleep(500)
                ok = c.value("document.images[0] && document.images[0].complete && document.images[0].naturalWidth > 0")
                if not ok:
                    raise SystemExit(f"{src}: the picture did not load")
                clip = {"x": 0, "y": 0, "width": size, "height": size, "scale": 1}
                data = c.call("Page.captureScreenshot", format="png", clip=clip)["data"]
                (OUT / name).write_bytes(base64.b64decode(data))
                print(f"wrote site/icons/{name} ({size} px)")
    finally:
        C.stop_chrome(chrome, prof, own)


if __name__ == "__main__":
    main()
