// Home screen: says in plain words what the tool will do and that nothing leaves the device.
import { el, list as listOf, linkButton, OTHERS_NOTE, LOCAL_NOTE } from "../lib/dom.js";
import { icon, headingWithIcon } from "../lib/icons.js";

const list = (items) => listOf("ul", items);

export function render(root) {
  root.append(
    el("h1", "Save the photos, videos and files from your chat app to your computer"),
    el("p", "This tool will copy the media that your chat app has already saved on your iPhone onto your own computer, sorted by chat and date. It reads a backup of your iPhone that you make yourself with Finder."),
  );
  // ZS-UX1: the three ways to start come right after the intro, so the first action is on the first screen of a phone.
  const actions = el("div", null, "actions");
  const start = linkButton("Start: make a backup", "#/guide");
  const have = linkButton("I already have a backup folder", "#/pick", "secondary");
  const helper = linkButton("Use the Mac helper instead", "#/helper", "secondary");
  start.prepend(icon("phone"));
  have.prepend(icon("folder"));
  helper.prepend(icon("backup"));
  actions.append(start, have, helper);
  root.append(actions);
  const privacy = el("section", null, "card");
  privacy.append(
    headingWithIcon("h2", "Nothing leaves your device", "shield"),
    el("p", "There is no server behind this page. Your backup is read on your own computer and is never uploaded, shared or counted. The tool only reads the backup. It never changes it and never touches your phone."),
    el("p", OTHERS_NOTE),
    el("p", LOCAL_NOTE),
  );
  const limits = el("section", null, "card");
  limits.append(
    headingWithIcon("h2", "What it cannot do", "info"),
    list([
      "Media that was deleted from the phone, or never downloaded to it, is not in a backup.",
      "View-once photos and videos are not saved.",
      "It cannot promise that everything is recovered.",
    ]),
  );
  root.append(privacy, limits, el("p", "This is an early test version. Do not rely on it yet."));
  // Credit (owner decision D14): the backup format was learned from this open-source project.
  const credit = el("p", "How a backup is laid out was learned from the open-source project ", "hint");
  credit.id = "credit";
  const link = el("a", "WhatsApp-Chat-Exporter");
  link.href = "https://github.com/KnugiHK/WhatsApp-Chat-Exporter";
  link.rel = "noopener noreferrer";
  link.target = "_blank";
  credit.append(link, " (MIT licence). None of its code is used here.");
  root.append(credit);
}
