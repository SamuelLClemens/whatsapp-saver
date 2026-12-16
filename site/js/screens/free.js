// "Free up the phone" guide. Text only. It holds no delete steps: the wording about removing anything from the phone
// is pending counsel review (owner desk, 2026-12-08), so until it is signed this page says what it will be and nothing more.
import { el, linkButton } from '../lib/dom.js';
import { headingWithIcon } from '../lib/icons.js';
import { T } from '../strings.js';

export function render(root) {
  root.append(
    el('h1', T.free_free_up_space_on),
    el('p', T.free_this_tool_only_reads),
  );
  const card = el('section', null, 'card');
  card.append(
    headingWithIcon('h2', T.free_before_you_do_anything, 'info'),
    el('p', T.free_only_think_about_freeing),
    el('p', T.free_the_steps_for_freeing),
  );
  root.append(card);
  const actions = el('div', null, 'actions');
  actions.append(linkButton(T.done_back_to_the_start, '#/', 'secondary'));
  root.append(actions);
}
