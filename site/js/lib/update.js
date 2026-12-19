// Update delivery: check when the page becomes visible again. Never reloads by itself:
// when a newer copy is ready it calls onReady(apply) and the person chooses. While isBusy() is true
// (typed text, a backup open, a copy running) nothing is applied or reloaded: onBusy() is called instead.
// When a new copy could not finish installing (a file failed to download), onFailed() is called; the running copy stays.
const MANIFEST_URL = "asset-manifest.json";

async function manifestVersion() {
  const res = await fetch(MANIFEST_URL, { cache: "no-store" });
  if (!res.ok) throw new Error("manifest HTTP " + res.status);
  return (await res.json()).version;
}

// The running version: named in the URL of the service worker that controls this page
// (works offline); on a first visit, read from the manifest.
export async function currentVersion() {
  try {
    const sw = navigator.serviceWorker;
    if (sw && sw.controller) {
      const v = new URL(sw.controller.scriptURL).searchParams.get("v");
      if (v) return v;
    }
    return await manifestVersion();
  } catch (err) {
    return null;
  }
}

export function initUpdates({ onReady, isBusy = () => false, onBusy = () => {}, onFailed = () => {} }) {
  if (!("serviceWorker" in navigator)) return;
  const sw = navigator.serviceWorker;
  let reloading = false;
  const hadController = Boolean(sw.controller);

  function guarded(action) {
    return () => { if (isBusy()) onBusy(); else action(); };
  }

  function offer(worker) {
    onReady(guarded(() => worker.postMessage("skip-waiting")));
  }

  function reloadNow() {
    reloading = true;
    location.reload();
  }

  async function check() {
    try {
      const version = await manifestVersion();
      const reg = await sw.register("sw.js?v=" + version);
      if (reg.waiting && sw.controller) offer(reg.waiting);
      reg.addEventListener("updatefound", () => {
        const w = reg.installing;
        if (!w) return;
        let installed = false;
        w.addEventListener("statechange", () => {
          if (w.state === "installed") { installed = true; if (sw.controller) offer(w); }
          // Redundant before it was ever installed: the install failed. The running copy carries on.
          else if (w.state === "redundant" && !installed && sw.controller) onFailed();
        });
      });
    } catch (err) {
      // Offline or manifest unreachable: keep running the cached copy.
    }
  }

  sw.addEventListener("controllerchange", () => {
    if (!hadController || reloading) return;
    // Reached after the person chose "Reload now" here or in another open tab. A page that holds
    // typed text or an open backup is never reloaded: it offers the reload for when the work is done.
    if (isBusy()) { onReady(guarded(reloadNow)); onBusy(); return; }
    reloadNow();
  });

  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "visible") check();
  });
  check();
}
