// "Free up the phone" guide. Text only. It holds no delete steps: the wording about removing anything from the phone
// is pending counsel review (owner desk, 2026-12-08), so until it is signed this page says what it will be and nothing more.
import { el, linkButton } from '../lib/dom.js';
import { headingWithIcon } from '../lib/icons.js';

export function render(root) {
  root.append(
    el('h1', 'Free up space on your iPhone'),
    el('p', 'This tool only reads your backup. It never changes, moves or deletes anything, on the Mac or on the phone.'),
  );
  const card = el('section', null, 'card');
  card.append(
    headingWithIcon('h2', 'Before you do anything on the phone', 'info'),
    el('p', 'Only think about freeing up space once the check on the last screen said that every copy matches the backup. Media that was never saved to the Mac cannot be brought back.'),
    el('p', 'The steps for freeing up space on the phone are still being prepared and have not been published. Until they are, nothing on this page asks you to delete anything.'),
  );
  root.append(card);
  const actions = el('div', null, 'actions');
  actions.append(linkButton('Back to the start', '#/', 'secondary'));
  root.append(actions);
}
