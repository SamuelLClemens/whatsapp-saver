// Router and boot. One module per screen lives in js/screens/. Keep this file under 300 lines.
import { initUpdates, currentVersion } from "./lib/update.js";
import { session } from "./lib/session.js";
import { el, arrive } from "./lib/dom.js";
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
const SITE_NAME = document.title;

// Each screen has its own title: the heading, then the name of the tool. The heading can change while a
// screen is open (looking, choosing, saving, checking), so the title follows the heading.
function setTitle() {
  const h1 = view.querySelector("h1");
  if (!h1) return;
  const title = h1.textContent + T.app_title_dash + SITE_NAME;
  if (document.title !== title) document.title = title;
}
new MutationObserver(setTitle).observe(view, { childList: true, subtree: true });

// A new screen opens at the top. Without this the browser puts back the old scroll position.
history.scrollRestoration = "manual";

async function show() {
  if (session.askLeave) {
    // A save is running. A change of address cannot be refused, so put the address back and ask.
    if (location.hash !== "#/progress") {
      history.pushState(null, "", "#/progress");
      session.askLeave();
    }
    return;
  }
  const path = location.hash.replace(/^#/, "") || "/";
  const load = ROUTES[path] || NOT_FOUND;
  try {
    const screen = await load();
    view.replaceChildren();
    screen.render(view);
  } catch (err) {
    view.replaceChildren(el("h1", T.app_this_screen_could_not), el("p", T.app_reload_the_page_to));
  }
  arrive(view);
}

function setVersion(v) {
  document.getElementById("version").textContent = v || "unknown";
}

window.addEventListener("hashchange", show);
// The skip link moves the focus only. Its address (#view) is not a screen.
document.querySelector(".skip").addEventListener("click", (ev) => { ev.preventDefault(); view.focus(); });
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
    return [...document.querySelectorAll("input,textarea")].some((e) => e.type !== "file" && e.type !== "checkbox" && e.type !== "radio" && e.value !== "");
  },
  onBusy() {
    document.getElementById("update-note").hidden = false;
  },
  onFailed() {
    const note = document.getElementById("update-failed");
    note.textContent = T.update_could_not_finish;
    note.hidden = false;
    document.getElementById("update-ready").hidden = true;
    document.getElementById("update-go").hidden = true;
    document.getElementById("update").hidden = false;
  },
});
