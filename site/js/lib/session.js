// What the screens hand to each other, held in memory only. Never written to storage, the URL or a log.
// A reload of the page clears all of it on purpose: the backup has to be chosen again.
export const session = {
  backup: null,      // { encrypted, getSource, stats } from openBackup
  folderName: '',    // name of the folder the person chose
  listing: null,     // result of listWhatsAppMedia
  result: null,      // numbers from the last save run
};

export function clearBackup() {
  session.backup = null;
  session.listing = null;
}
