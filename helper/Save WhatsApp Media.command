#!/bin/zsh
# Double-click wrapper: runs save-whatsapp-media.sh from this same folder, then waits for Return
# so the Terminal window stays open long enough to read the result.
HERE=${0:A:h}
if [[ -f $HERE/save-whatsapp-media.sh ]]; then
  /bin/zsh "$HERE/save-whatsapp-media.sh" "$@"
  rc=$?
else
  print -r -- 'The file save-whatsapp-media.sh must sit in the same folder as this file.'
  rc=1
fi
print -r -- ''
read -r '?Press Return to close this window. ' </dev/tty 2>/dev/null
exit $rc
