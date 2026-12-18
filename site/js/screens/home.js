// Home screen: says in plain words what the tool will do and that nothing leaves the device.
import { el, list as listOf, linkButton, OTHERS_NOTE, OTHER_ACCOUNTS_NOTE } from "../lib/dom.js";
import { icon, headingWithIcon } from "../lib/icons.js";
import { T } from '../strings.js';

const list = (items) => listOf("ul", items);

export function render(root) {
  root.append(
    el("h1", T.home_save_the_photos_videos),
    el("p", T.home_this_tool_will_copy),
    el("p", T.home_you_need_a_mac, "summary"),
  );
  // ZS-UX1: the three ways to start come right after the intro, so the first action is on the first screen of a phone.
  const actions = el("div", null, "actions");
  const start = linkButton(T.home_start_make_a_backup, "#/guide");
  const have = linkButton(T.home_i_already_have_a, "#/pick", "secondary");
  const helper = linkButton(T.helper_use_the_mac_helper, "#/helper", "secondary");
  start.prepend(icon("phone"));
  have.prepend(icon("folder"));
  helper.prepend(icon("backup"));
  actions.append(start, have, helper);
  root.append(actions);
  const privacy = el("section", null, "card");
  privacy.append(
    headingWithIcon("h2", T.home_nothing_leaves_your_device, "shield"),
    el("p", T.home_there_is_no_server),
    el("p", OTHERS_NOTE),
    el("p", OTHER_ACCOUNTS_NOTE),
  );
  const limits = el("section", null, "card");
  limits.append(
    headingWithIcon("h2", T.home_what_it_cannot_do, "info"),
    list([
      T.home_media_that_was_deleted,
      T.home_view_once_photos_and,
      T.home_it_cannot_promise_that,
    ]),
  );
  root.append(privacy, limits, el("p", T.home_this_is_an_early));
  // Credit (owner decision D14): the backup format was learned from this open-source project.
  const credit = el("p", T.home_how_a_backup_is, "hint");
  credit.id = "credit";
  const link = el("a", T.home_whatsapp_chat_exporter);
  link.href = "https://github.com/KnugiHK/WhatsApp-Chat-Exporter";
  link.rel = "noopener noreferrer";
  link.target = "_blank";
  credit.append(link, T.home_mit_licence_none_of);
  root.append(credit);
}
