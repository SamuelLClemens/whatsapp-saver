// Router and boot. One module per screen lives in js/screens/. Keep this file under 300 lines.
import { initUpdates, currentVersion } from "./lib/update.js";
import { session } from "./lib/session.js";
import { T } from './strings.js';

const ROUTES = {
  "/": () => import("./screens/home.js"),
  "/guide": () => import("./screens/guide.js"),
  "/pick": () => import("./screens/pick.js"),
  "/progress": () => import("./screens/progress.js"),
  "/done": () => import("./screens/done.js"),
  "/helper": () => import("./screens/helper.js"),
  "/free-up": () => import("./screens/free.js"),
};
const NOT_FOUND = () => import("./screens/notfound.js");

const view = document.getElementById("view");

async function show() {
  const path = location.hash.replace(/^#/, "") || "/";
  const load = ROUTES[path] || NOT_FOUND;
  try {
    const screen = await load();
    view.replaceChildren();
    screen.render(view);
  } catch (err) {
    view.replaceChildren();
    const p = document.createElement("p");
    p.textContent = T.app_this_screen_could_not;
    view.append(p);
  }
  const h1 = view.querySelector("h1");
  if (h1) { h1.tabIndex = -1; h1.focus({ preventScroll: true }); }
}

function setVersion(v) {
  document.getElementById("version").textContent = v || "unknown";
}

window.addEventListener("hashchange", show);
show();

currentVersion().then(setVersion);
initUpdates({
  onReady(reload) {
    const bar = document.getElementById("update");
    bar.hidden = false;
    document.getElementById("update-go").onclick = reload;
  },
  // Work in progress: a backup held in memory, or any typed text on the page. A reload would lose it.
  isBusy() {
    if (session.backup || session.listing) return true;
    return [...document.querySelectorAll(T.app_input_textarea)].some((e) => e.type !== "file" && e.type !== "checkbox" && e.type !== "radio" && e.value !== "");
  },
  onBusy() {
    document.getElementById("update-note").hidden = false;
  },
});
