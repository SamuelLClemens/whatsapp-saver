// Guide screen: how to make a Finder backup and find its folder, with the honest note about ~/Library.
import { el, linkButton } from '../lib/dom.js';
import { pictureSteps, headingWithIcon } from '../lib/icons.js';

export function render(root) {
  root.append(
    el('h1', 'Make a backup of your iPhone'),
    el('p', 'You only need to do this once. These steps are for a Mac. The tool only reads the backup. It never changes it and never touches your phone.'),
  );

  root.append(el('h2', '1. Make the backup'));
  root.append(pictureSteps([
    ['Connect the iPhone to the Mac with its cable. Unlock the phone. If it asks "Trust this computer?", tap Trust.', 'cable'],
    ['Open Finder. In the left sidebar, under Locations, click your iPhone.', 'finder'],
    ['On the General tab, under Backups, choose "Back up all of the data on your iPhone to this Mac".', 'option'],
    ['Look at the box "Encrypt local backup". If it is ticked, the backup has a password and this tool will ask for it. If you do not remember that password, nobody can open the backup, and neither can this tool. Leaving the box empty is fine.', 'lock'],
    ['Click "Back Up Now" and wait until it has finished. A phone with many photos can take a long time.', 'backup'],
  ]));

  root.append(el('h2', '2. Find the backup folder'));
  root.append(pictureSteps([
    ['In Finder, click your iPhone, then on the General tab click "Manage Backups".', 'manage'],
    ['Hold the Control key and click the newest backup in the list. Choose "Show in Finder". The menu words can differ a little between macOS versions.', 'menu'],
    ['Finder opens and shows a folder with a long name of letters and digits. That is your backup folder.', 'folder'],
  ]));

  const warn = el('section', null, 'card');
  warn.append(
    headingWithIcon('h2', 'Your browser may refuse that folder', 'info'),
    el('p', 'The backup lives inside your Library folder, which macOS protects. Your browser may say it cannot open the folder, or it may show no files in it. If that happens, make a copy first:'),
    pictureSteps([
      ['In Finder, hold the Option key and drag the backup folder onto the Desktop. This makes a copy.', 'drag'],
      ['Wait until the copy has finished. It can be as large as the data on your phone.', 'wait'],
      ['On the next page, choose the copy on the Desktop.', 'pick'],
      ['When you are done, move the copy to the Bin. It holds a copy of everything on your phone.', 'copy'],
    ]),
  );
  root.append(warn);

  const actions = el('div', null, 'actions');
  actions.append(linkButton('I have the folder: choose it', '#/pick'), linkButton('Back', '#/', 'secondary'));
  root.append(actions);
}
