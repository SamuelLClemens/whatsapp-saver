// Not-found screen: says what happened and offers one way on (ZS-DONE1).
import { el, linkButton } from '../lib/dom.js';
import { T } from '../strings.js';

export function render(root) {
  const actions = el('div', null, 'actions');
  actions.append(linkButton(T.notfound_go_to_the_home, '#/'));
  root.append(el('h1', T.notfound_this_page_does_not), el('p', T.notfound_the_address_may_be), actions);
}
