// Home screen: says in plain words what the tool will do and that nothing leaves the device.
import { el, list as listOf, linkButton } from "../lib/dom.js";

const list = (items) => listOf("ul", items);

export function render(root) {
  root.append(
    el("h1", "Save your WhatsApp photos, videos and files to your computer"),
    el("p", "This tool will copy the media that WhatsApp has already saved on your iPhone onto your own computer, sorted by chat and date. It reads a backup of your iPhone that you make yourself with Finder."),
  );
  const privacy = el("section", null, "card");
  privacy.append(
    el("h2", "Nothing leaves your device"),
    el("p", "There is no server behind this page. Your backup is read on your own computer and is never uploaded, shared or counted. The tool only reads the backup. It never changes it and never touches your phone."),
  );
  const limits = el("section", null, "card");
  limits.append(
    el("h2", "What it cannot do"),
    list([
      "Media that was deleted from the phone, or never downloaded to it, is not in a backup.",
      "View-once photos and videos are not saved.",
      "It cannot promise that everything is recovered.",
    ]),
  );
  root.append(privacy, limits, el("p", "This is an early test version. Do not rely on it yet."));
  const actions = el("div", null, "actions");
  actions.append(linkButton("Start: make a backup", "#/guide"), linkButton("I already have a backup folder", "#/pick", "secondary"), linkButton("Use the Mac helper instead", "#/helper", "secondary"));
  root.append(actions);
}
