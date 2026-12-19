// Home screen: says in plain words what the tool will do and that nothing leaves the device.
// ZS-D3: one split hero (the promise beside a picture of the sorted folder), then plain rows instead of boxes.
import { el, list as listOf, linkButton, OTHERS_NOTE, OTHER_ACCOUNTS_NOTE } from "../lib/dom.js";
import { icon } from "../lib/icons.js";
import { folderPicture } from "../lib/folder-picture.js";
import { T } from '../strings.js';

function row(title, ...body) {
  const section = el("section", null, "home-row");
  const text = el("div", null, "home-row-text");
  text.append(...body);
  section.append(el("h2", title), text);
  return section;
}

export function render(root) {
  const hero = el("div", null, "home-hero");
  const intro = el("div", null, "home-intro");
  intro.append(
    el("h1", T.home_save_the_photos_videos),
    el("p", T.home_this_tool_will_copy),
    el("p", T.home_you_need_a_mac, "summary"),
  );
  // ZS-UX1: the ways to start come right after the intro, so the first action is on the first screen of a phone.
  const actions = el("div", null, "actions");
  const start = linkButton(T.home_start_make_a_backup, "#/guide");
  const have = linkButton(T.home_i_already_have_a, "#/pick", "secondary");
  start.prepend(icon("phone"));
  have.prepend(icon("folder"));
  actions.append(start, have);
  // ZS-D3: the Mac helper is the other route, offered as a plain link under the two buttons.
  const alt = el("p", null, "alt-route");
  const helper = el("a", T.helper_use_the_mac_helper);
  helper.href = "#/helper";
  alt.append(helper);
  intro.append(actions, alt);
  const picture = el("div", null, "pic-card");
  picture.append(folderPicture(T.home_picture_label));
  hero.append(intro, picture);
  root.append(hero);

  const limits = listOf("ul", [T.home_media_that_was_deleted, T.home_view_once_photos_and, T.home_it_cannot_promise_that]);
  limits.className = "limits";
  // Credit (owner decision D14): the backup format was learned from this open-source project.
  const credit = el("p", T.home_how_a_backup_is, "hint");
  credit.id = "credit";
  const link = el("a", T.home_whatsapp_chat_exporter);
  link.href = "https://github.com/KnugiHK/WhatsApp-Chat-Exporter";
  link.rel = "noopener noreferrer";
  link.target = "_blank";
  credit.append(link, T.home_mit_licence_none_of);
  root.append(
    row(T.home_nothing_leaves_your_device, el("p", T.home_there_is_no_server), el("p", OTHERS_NOTE), el("p", OTHER_ACCOUNTS_NOTE)),
    row(T.home_what_it_cannot_do, limits, el("p", T.home_this_is_an_early), credit),
  );
}
