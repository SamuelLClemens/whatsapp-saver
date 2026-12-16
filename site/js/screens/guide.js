// Guide screen: how to make a Finder backup and find its folder, with the honest note about ~/Library.
import { el, linkButton } from '../lib/dom.js';
import { pictureSteps, headingWithIcon } from '../lib/icons.js';
import { T } from '../strings.js';

export function render(root) {
  root.append(
    el('h1', T.guide_make_a_backup_of),
    el('p', T.guide_you_only_need_to),
  );

  root.append(el('h2', T.guide_1_make_the_backup));
  root.append(pictureSteps([
    [T.guide_connect_the_iphone_to, 'cable'],
    [T.guide_open_finder_in_the, 'finder'],
    [T.guide_on_the_general_tab, 'option'],
    [T.guide_look_at_the_box, 'lock'],
    [T.guide_click_back_up_now, 'backup'],
  ]));

  root.append(el('h2', T.guide_2_find_the_backup));
  root.append(pictureSteps([
    [T.guide_in_finder_click_your, 'manage'],
    [T.guide_hold_the_control_key, 'menu'],
    [T.guide_finder_opens_and_shows, 'folder'],
  ]));

  const warn = el('section', null, 'card');
  warn.append(
    headingWithIcon('h2', T.guide_your_browser_may_refuse, 'info'),
    el('p', T.guide_the_backup_lives_inside),
    pictureSteps([
      [T.guide_in_finder_hold_the, 'drag'],
      [T.guide_wait_until_the_copy, 'wait'],
      [T.guide_on_the_next_page, 'pick'],
      [T.guide_when_you_are_done, 'copy'],
    ]),
  );
  root.append(warn);

  const actions = el('div', null, 'actions');
  actions.append(linkButton(T.guide_i_have_the_folder, '#/pick'), linkButton(T.guide_back, '#/', 'secondary'));
  root.append(actions);
}
