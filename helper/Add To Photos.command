#!/bin/zsh
# Double-click wrapper: runs add-to-photos.sh from this same folder, then waits for Return
# so the Terminal window stays open long enough to read the result.
HERE=${0:A:h}
if [[ -f $HERE/add-to-photos.sh ]]; then
  /bin/zsh "$HERE/add-to-photos.sh" "$@"
  rc=$?
else
  print -r -- 'The file add-to-photos.sh must sit in the same folder as this file.'
  rc=1
fi
print -r -- ''
read -r '?Press Return to close this window. ' </dev/tty 2>/dev/null
exit $rc
