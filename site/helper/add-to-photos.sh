#!/bin/zsh
# Add To Photos (working name). Imports the photos and videos that save-media.sh wrote into
# the Photos app on this Mac, so that iCloud Photos (if the person has it on) carries them to the iPhone.
#
# Saved folder layout (written by the first helper): <saved folder>/<chat>/<YYYY-MM>/<YYYY-MM-DD HH.MM.SS>.<ext>
#
# Rules this script keeps:
#  - It makes no network call of any kind and uses only tools that ship with macOS (zsh, osascript).
#  - Chat names and file paths are DATA. They never enter the AppleScript source. The source is one fixed
#    constant below; values reach it only as arguments of "on run argv".
#  - The saved folder is only read, except for one ledger file whose name starts with .wa-saver-
#    (rewritten through a temporary file and one rename, so it never holds half a line).
#  - Symbolic links are skipped. A path that resolves outside the saved folder is refused.
#  - Only jpg, jpeg, png, heic, gif, mp4 and mov are imported. Everything else stays where it is.
#  - Nothing is read from standard input. The summary shows counts only, never a chat or file name.
#  - The whole body is inside main, called on the last line, so a cut-off download runs nothing.
#
# Exit codes: 0 done, or nothing imported because the answer was not yes, or nothing new to import;
#   1 saved folder missing or not usable; 2 usage; 3 Photos refused (Automation permission);
#   4 no photo or video in the saved folder; 5 osascript missing; 6 a batch failed (run again to continue);
#   130 Ctrl-C.
#
# Test hooks: WA_SAVER_OSASCRIPT (program to call instead of /usr/bin/osascript) and
#   WA_SAVER_TEST_ANSWER (stands in for the typed answer when no terminal exists).

main() {
  emulate -L zsh
  setopt local_options local_traps extended_glob typeset_silent

  local OUT='' TEST=0 DUP=0 BATCH=100
  local FOLDER_NAME='Zimsaved' TEST_ALBUM='Zimsaved (test)'
  local LEDGER_NAME='.wa-saver-ledger.txt'
  umask 077                                     # anything written (the ledger) is owner-only
  typeset -g TMP='' LEDTMP=''                  # global: the exit trap runs after local variables are gone

  # The fixed AppleScript. Arguments: album name, folder name ("" = no folder), skip-duplicate-check
  # ("true" or "false"), then one POSIX path per file. It prints how many media items Photos returned.
  local APPLESCRIPT
  read -r -d '' APPLESCRIPT <<'ASEOF'
on run argv
	if (count of argv) < 4 then error "wrong arguments"
	set albumName to item 1 of argv
	set folderName to item 2 of argv
	set skipDup to ((item 3 of argv) is "true")
	set pathList to items 4 thru -1 of argv
	set fileList to {}
	repeat with onePath in pathList
		set end of fileList to (POSIX file (contents of onePath))
	end repeat
	set newItems to {}
	with timeout of 3600 seconds
		tell application "Photos"
			set theAlbum to missing value
			if folderName is "" then
				if (count of (albums whose name is albumName)) > 0 then
					set theAlbum to first album whose name is albumName
				else
					set theAlbum to make new album named albumName
				end if
			else
				if (count of (folders whose name is folderName)) > 0 then
					set theFolder to first folder whose name is folderName
				else
					set theFolder to make new folder named folderName
				end if
				if (count of (albums of theFolder whose name is albumName)) > 0 then
					set theAlbum to first album of theFolder whose name is albumName
				else
					set theAlbum to make new album named albumName at theFolder
				end if
			end if
			set newItems to import fileList into theAlbum skip check duplicates skipDup
		end tell
	end timeout
	set madeCount to 0
	try
		set madeCount to count of newItems
	end try
	repeat with k from 1 to madeCount
		try
			with timeout of 600 seconds
				tell application "Photos"
					set theItem to item k of newItems
					set theFile to filename of theItem
				end tell
				set theDate to my dateFromName(theFile as text)
				if theDate is not missing value then
					tell application "Photos" to set date of theItem to theDate
				end if
			end timeout
		end try
	end repeat
	return madeCount as text
end run

on allDigits(t)
	if (count of t) is 0 then return false
	repeat with c in (characters of t)
		if "0123456789" does not contain (contents of c) then return false
	end repeat
	return true
end allDigits

on dateFromName(nm)
	if (count of nm) < 19 then return missing value
	if (character 5 of nm) is not "-" or (character 8 of nm) is not "-" or (character 11 of nm) is not " " then return missing value
	if (character 14 of nm) is not "." or (character 17 of nm) is not "." then return missing value
	set parts to {text 1 thru 4 of nm, text 6 thru 7 of nm, text 9 thru 10 of nm, text 12 thru 13 of nm, text 15 thru 16 of nm, text 18 thru 19 of nm}
	repeat with p in parts
		if not my allDigits(contents of p) then return missing value
	end repeat
	set yy to (item 1 of parts) as integer
	set mo to (item 2 of parts) as integer
	set dd to (item 3 of parts) as integer
	set hh to (item 4 of parts) as integer
	set mi to (item 5 of parts) as integer
	set ss to (item 6 of parts) as integer
	if mo < 1 or mo > 12 or dd < 1 or dd > 31 or hh > 23 or mi > 59 or ss > 59 then return missing value
	set d to current date
	set day of d to 1
	set year of d to yy
	set month of d to mo
	set day of d to dd
	set time of d to (hh * 3600 + mi * 60 + ss)
	if (day of d) is not dd then return missing value
	return d
end dateFromName
ASEOF

  # ---- small helpers ------------------------------------------------------------------------
  say()  { print -r -- "$*"; }
  fail() { print -r -u2 -- "$2"; exit $1; }
  usage() {
    say 'Add To Photos: imports the photos and videos saved by Save Media into the Photos app.'
    say ''
    say 'Usage: add-to-photos.sh [options]'
    say '  --folder DIR        the saved folder (default: ~/Pictures/Zimsaved)'
    say '  --test              import at most 5 items into one album named "Zimsaved (test)"'
    say '  --allow-duplicates  do not let Photos check for duplicates (default: Photos checks)'
    say '  --batch-size N      files per call to Photos, 1 to 500 (default 100)'
    say '  --help              show this text'
    say ''
    say 'Without a typed "yes" nothing is imported. Nothing is sent anywhere.'
  }
  cleanup() {
    [[ -n $LEDTMP ]] && rm -f -- "$LEDTMP" 2>/dev/null
    LEDTMP=''
    if [[ -n $TMP && $TMP == */wa-photos.* && -d $TMP ]]; then rm -rf -- "$TMP" 2>/dev/null; fi
    TMP=''
  }
  trap cleanup EXIT
  trap 'exit 130' INT
  trap 'exit 143' TERM
  trap 'exit 129' HUP

  human() {                                    # bytes -> text
    local -F 1 v
    if   (( $1 >= 1073741824 )); then v=$(( $1 / 1073741824.0 )); REPLY="$v GB"
    elif (( $1 >= 1048576 ));    then v=$(( $1 / 1048576.0 ));    REPLY="$v MB"
    elif (( $1 >= 1024 ));       then v=$(( $1 / 1024.0 ));       REPLY="$v KB"
    else REPLY="$1 bytes"; fi
  }
  if zmodload -F zsh/stat b:zstat 2>/dev/null; then
    fsize() { local -a z; if zstat -A z +size -- "$1" 2>/dev/null; then SZ=$z[1]; else SZ=-1; fi }
  else
    fsize() { SZ=$(wc -c <"$1" 2>/dev/null </dev/null) || SZ=-1; SZ=${SZ//[[:space:]]/}; }
  fi

  # ---- options ------------------------------------------------------------------------------
  while (( $# )); do
    case $1 in
      --help|-h) usage; return 0 ;;
      --test) TEST=1; shift ;;
      --allow-duplicates) DUP=1; shift ;;
      --folder)   (( $# >= 2 )) || fail 2 'The option --folder needs a folder.'; OUT=$2; shift 2 ;;
      --folder=*) OUT=${1#--folder=}; shift ;;
      --batch-size)   (( $# >= 2 )) || fail 2 'The option --batch-size needs a number.'; BATCH=$2; shift 2 ;;
      --batch-size=*) BATCH=${1#--batch-size=}; shift ;;
      *) print -r -u2 -- "Unknown option. Try --help."; return 2 ;;
    esac
  done
  [[ $BATCH == <-> ]] && (( BATCH >= 1 && BATCH <= 500 )) || fail 2 'The batch size must be a number from 1 to 500.'
  [[ $OUT == '~/'* ]] && OUT=$HOME/${OUT#\~/}
  # Default folder, same rule as save-media.sh: an existing ~/Pictures/WhatsApp Saved from earlier runs is kept in use
  # when ~/Pictures/Zimsaved does not exist. Its Photos folder keeps the old name too, so earlier albums stay together.
  if [[ -z $OUT ]]; then
    OUT=$HOME/Pictures/Zimsaved
    if [[ -d $HOME/Pictures/WhatsApp\ Saved && ! -L $HOME/Pictures/WhatsApp\ Saved && ! -e $OUT && ! -L $OUT ]]; then
      OUT=$HOME/Pictures/WhatsApp\ Saved
    fi
  fi
  OUT=${OUT:A}
  [[ ${OUT:t} == 'WhatsApp Saved' ]] && FOLDER_NAME='WhatsApp Saved'     # a folder from an earlier version: its Photos folder keeps that name

  # ---- checks before any work ---------------------------------------------------------------
  [[ -d $OUT ]] || fail 1 'The saved folder was not found. Run Save Media first, or choose the folder with --folder.'
  ls -- "$OUT" >/dev/null 2>&1 </dev/null || fail 1 'The saved folder cannot be read.'
  local OSA=${WA_SAVER_OSASCRIPT:-/usr/bin/osascript}
  [[ -x $OSA ]] || fail 5 'This Mac has no osascript, which this script needs to talk to Photos.'
  local LEDGER=$OUT/$LEDGER_NAME
  [[ -L $LEDGER ]] && fail 1 'The ledger file is a link, so this script will not use it.'
  [[ -e $LEDGER && ! -f $LEDGER ]] && fail 1 'The ledger path exists and is not a file.'

  # ---- read the ledger ----------------------------------------------------------------------
  local -A LED
  local line
  if [[ -f $LEDGER ]]; then
    for line in "${(@f)$(<$LEDGER)}"; do
      [[ $line == *$'\t'<-> ]] || continue
      LED[${line%$'\t'*}]=${line##*$'\t'}
    done
  fi

  # ---- list what is in the saved folder -----------------------------------------------------
  local -a I_GRP I_REL I_SZ
  local -i other=0 links=0 oddname=0 already=0 found=0 total=0 SZ
  local cd f rel ext chat real
  local -a entries files lk
  entries=( $OUT/*(N) )
  for cd in $entries; do
    if [[ -L $cd ]]; then (( ++links )); continue; fi
    if [[ ! -d $cd ]]; then (( ++other )); continue; fi
    real=${cd:A}
    [[ $real == "$OUT"/* ]] || { (( ++links )); continue; }        # a path that leaves the saved folder is refused
    chat=${cd:t}
    lk=( $cd/**/*(N@) )
    (( links += $#lk ))
    files=( $cd/**/*(N.) )
    for f in $files; do
      rel=${f#"$OUT"/}
      if [[ $rel == *[[:cntrl:]]* ]]; then (( ++oddname )); continue; fi
      ext=${(L)f:e}
      case $ext in
        jpg|jpeg|png|heic|gif|mp4|mov) ;;
        *) (( ++other )); continue ;;
      esac
      (( ++found ))
      fsize "$f"
      (( SZ >= 0 )) || { (( ++oddname )); continue; }
      if [[ -n ${LED[$rel]:-} && ${LED[$rel]} == $SZ ]]; then (( ++already )); continue; fi
      I_GRP+=("$chat"); I_REL+=("$rel"); I_SZ+=("$SZ")
      (( total += SZ ))
    done
  done
  local N=$#I_REL

  if (( found == 0 )); then
    say 'No photos or videos were found in the saved folder.'
    say "Not a photo or video (left alone): $other"
    return 4
  fi
  if (( N == 0 )); then
    say 'Nothing new to import: every photo and video was imported already.'
    say "Already imported earlier: $already"
    return 0
  fi

  local TESTCAP=5 i
  if (( TEST && N > TESTCAP )); then
    I_GRP=("${(@)I_GRP[1,TESTCAP]}"); I_REL=("${(@)I_REL[1,TESTCAP]}"); I_SZ=("${(@)I_SZ[1,TESTCAP]}")
    N=$TESTCAP
  fi
  local -i sendbytes=0
  for (( i=1; i<=N; i++ )); do (( sendbytes += I_SZ[i] )); done
  local -A chats
  for (( i=1; i<=N; i++ )); do chats[$I_GRP[i]]=1; done
  local albums=$#chats
  (( TEST )) && albums=1

  # ---- what would happen, then the question --------------------------------------------------
  human $sendbytes
  say "Photos and videos to import: $N ($REPLY)"
  if (( TEST )); then
    say 'Test run: at most 5 items go into one album named "Zimsaved (test)".'
  else
    say "Albums: $albums, inside one Photos folder named \"$FOLDER_NAME\"."
  fi
  say "Already imported earlier (skipped): $already"
  say "Not a photo or video (left alone): $other"
  (( links + oddname )) && say "Links and unusable names (skipped): $(( links + oddname ))"
  say ''
  say 'Storage: the items are copied into the Photos library. With iCloud Photos on, they should count against'
  say 'your iCloud storage (5 GB on the free tier, according to Apple), and syncing may stop when it is full.'
  say 'We have not tried this with a real library yet, so look at how much room you have first.'
  say 'Duplicates: the chat app often saved the same pictures to the camera roll already. Photos may ask'
  say 'what to do with each duplicate. Tick "Apply to all" in that window.'
  say ''
  local ans='' gotans=0
  if (( ${+WA_SAVER_TEST_ANSWER} )); then
    ans=$WA_SAVER_TEST_ANSWER; gotans=1
  else
    printf 'Type yes to import, anything else to stop: '
    if { IFS= read -r ans </dev/tty; } 2>/dev/null; then gotans=1; fi
    printf '\n'
  fi
  ans=${${(L)ans}//[[:space:]]/}
  if (( ! gotans )) || [[ $ans != yes ]]; then
    say 'Nothing was imported.'
    return 0
  fi

  local stale                                   # sweep this user's own folders left by a killed run (over an hour old)
  for stale in "${TMPDIR:-/tmp}"/wa-photos.*(N/Umm+60); do rm -rf -- "$stale" 2>/dev/null; done
  TMP=$(mktemp -d "${TMPDIR:-/tmp}/wa-photos.XXXXXXXX" 2>/dev/null) || fail 1 'Could not make a temporary folder.'
  chmod 700 "$TMP" || fail 1 'Could not make a private temporary folder.'

  # ---- import in batches --------------------------------------------------------------------
  local -i s=1 e k done_n=0 batches=0 reported=0 rc
  local album fname skipflag=false out err code
  (( DUP )) && skipflag=true
  local -a args
  local -i tty=0
  [[ -t 1 ]] && tty=1
  while (( s <= N )); do
    if (( TEST )); then album=$TEST_ALBUM; fname=''; else album=$I_GRP[s]; fname=$FOLDER_NAME; fi
    e=s
    while (( e < N && e - s + 1 < BATCH )) && { (( TEST )) || [[ $I_GRP[e+1] == $album ]]; }; do (( ++e )); done
    args=()
    for (( k=s; k<=e; k++ )); do args+=("$OUT/$I_REL[k]"); done
    rm -f -- "$TMP/out" "$TMP/err"
    "$OSA" - "$album" "$fname" "$skipflag" "${args[@]}" <<<"$APPLESCRIPT" >"$TMP/out" 2>"$TMP/err"
    rc=$?
    if (( rc != 0 )); then
      err=$(<"$TMP/err")
      if [[ $err == *'(-1743)'* || $err == *'Not authorized'* ]]; then
        say "Imported so far: $done_n of $N."
        fail 3 'Photos did not allow this. Open System Settings, Privacy and Security, Automation, find Terminal, and turn on Photos. Then run this again. We have not seen this setting on a real Mac yet, so its place may differ.'
      fi
      code=''
      [[ $err =~ '\((-[0-9]+)\)' ]] && code=" (Photos error $match[1])"
      say "A batch failed$code. Imported so far: $done_n of $N."
      say 'Running this again continues with the files that are not done.'
      return 6
    fi
    out=$(<"$TMP/out")
    out=${out//[[:space:]]/}
    [[ $out == <-> ]] && (( reported += out ))
    # The batch succeeded: record it. Temporary file plus one rename, so a stop never leaves half a line.
    if (( ! TEST )); then
      LEDTMP=$OUT/.wa-saver-ledger.$$.part
      if [[ -f $LEDGER ]]; then cp -- "$LEDGER" "$LEDTMP" </dev/null || fail 1 'Could not update the ledger.'; else : >"$LEDTMP" || fail 1 'Could not update the ledger.'; fi
      for (( k=s; k<=e; k++ )); do print -r -- "$I_REL[k]"$'\t'"$I_SZ[k]" >>"$LEDTMP"; done
      mv -f -- "$LEDTMP" "$LEDGER" </dev/null || fail 1 'Could not update the ledger.'
      LEDTMP=''
    fi
    (( done_n += e - s + 1 )); (( ++batches ))
    (( tty )) && printf '\rImported %d of %d' $done_n $N
    s=e+1
  done
  (( tty )) && printf '\n'

  # ---- summary: counts only -----------------------------------------------------------------
  say ''
  say 'Done.'
  say "Sent to Photos: $done_n in $batches batches"
  say "Photos returned: $reported items (the rest were duplicates it left out)"
  (( TEST )) && say 'Check that the album "Zimsaved (test)" arrives on the iPhone before a full import.'
  return 0
}

main "$@"
