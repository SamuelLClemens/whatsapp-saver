# The backup password in memory (slice ZS-PWD, 2026-12-16, audit finding F7)

## What the code does now
Web route (`site/js/screens/pick.js`, `site/js/backup/decrypt.js`, `site/js/backup/keybag.js`):
1. The person types the password into one field (`type=password`, `autocomplete=off`).
2. The submit handler reads the field and encodes it to bytes in the same statement, then empties the field.
   The one string the browser hands over at that read is not kept in any variable.
3. The bytes go to `openBackup`, then `unlockKeybag`, then `stretchPassword`, which passes them to WebCrypto
   (`importKey`) and zeroes them in a `finally` at once, before the slow key work starts.
4. `openBackup` and `unlockKeybag` zero the bytes again on every way out: opened, wrong password, damaged key
   bag, damaged backup, page stopped early. The page zeroes once more in its own `finally`.
5. The opened backup (`session.backup`) holds only non-extractable `CryptoKey` objects, never the password.
6. It is never written to storage, the address, the page text, a log, an error text or a download.

Mac helper (`helper/save-media.sh`): it never asks for a password. It stops with a plain message when the
backup is encrypted (`IsEncrypted` true), before it reads anything else. There is nothing to wipe there. The
only way to use the helper on such a backup is to make an unencrypted one in Finder; the helper is not given
the password at any point.

## What this proves (and how)
- `scripts/test_decrypt.js`, section "password lifetime": the array handed in is all zeros after
  `unlockKeybag` and after `openBackup`, on success, on a wrong password and on a damaged backup; no error
  text carries the password.
- `tools/flow-test/run-password.py`: types the invented test password as key presses (the page runs no script
  that contains it), then takes a V8 heap snapshot after forced garbage collection, once after a wrong password
  and once after the right one, and requires that the password is not in it as a string. A positive control keeps
  the password in a string on purpose and requires the same search to find it. It also checks the page text,
  the address, local and session storage, cache names, the console and that the session object has no
  password member.
- `tools/flow-test/run-chrome.py`: the field is empty right after the button.

## What cannot be controlled (the limit)
- JavaScript strings cannot be zeroed. The string that the browser returns when the field is read exists
  until the garbage collector frees it; this work shortens that to one statement and keeps no second copy, but
  the collector decides when the memory is reused, and a collector does not overwrite it.
- The text field, the browser's undo history for it, the input method, the operating system's keyboard
  buffers, swap files and crash dumps hold their own copies. No page can reach or wipe them.
- A browser extension or a debugger attached to the page can read the field while it is typed.
- The heap snapshot proves the JavaScript heap only, in one browser (Chrome), on the invented fixture.
- So the page says "not stored", never "erased", and no document here may say the password is wiped from the
  computer.
