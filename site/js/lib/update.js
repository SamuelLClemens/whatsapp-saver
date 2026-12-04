// Update delivery: check when the page becomes visible again. Never reloads by itself:
// when a newer copy is ready it calls onReady(reload) and the person chooses.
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

export function initUpdates({ onReady }) {
  if (!("serviceWorker" in navigator)) return;
  const sw = navigator.serviceWorker;
  let reloading = false;
  const hadController = Boolean(sw.controller);

  function offer(worker) {
    onReady(() => worker.postMessage("skip-waiting"));
  }

  async function check() {
    try {
      const version = await manifestVersion();
      const reg = await sw.register("sw.js?v=" + version);
      if (reg.waiting && sw.controller) offer(reg.waiting);
      reg.addEventListener("updatefound", () => {
        const w = reg.installing;
        if (!w) return;
        w.addEventListener("statechange", () => {
          if (w.state === "installed" && sw.controller) offer(w);
        });
      });
    } catch (err) {
      // Offline or manifest unreachable: keep running the cached copy.
    }
  }

  sw.addEventListener("controllerchange", () => {
    if (!hadController || reloading) return;
    reloading = true;
    location.reload(); // only reached after the person chose "Reload now"
  });

  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "visible") check();
  });
  check();
}
