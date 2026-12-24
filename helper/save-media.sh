#!/bin/zsh
# Save Media (working name). Copies the photos, videos, voice notes and documents that the chat app
# saved on an iPhone out of a local Finder backup, into folders named by chat and month.
#
# Rules this script keeps:
#  - It only reads the backup. Manifest.db is opened read-only and immutable, so SQLite creates no
#    -wal or -shm file next to it. Nothing in the backup folder is written, moved or deleted.
#  - It makes no network call of any kind and uses only tools that ship with macOS.
#  - DISCLOSURE: the chat database (ChatStorage.sqlite and its -wal file, which hold the text of your
#    chats) is copied into a temporary folder on this Mac so it can be read. The folder sits inside a
#    private parent (mode 700) in the system temporary folder, is made with mktemp (mode 700, a new name
#    each run), and is removed on success, on failure, on Ctrl-C (INT), on TERM and on HUP (traps on
#    EXIT, INT, TERM and HUP). The copy never leaves the Mac. A folder left behind by a run that was
#    killed outright (SIGKILL) or by a power loss is swept at the next start (only the user's own,
#    only when over an hour old).
#  - Everything it writes is owner-only: folders 700, files 600 (umask 077 and an explicit chmod).
#  - Data from the backup is never run as code and never pasted into SQL. Names are cleaned in SQL.
#  - Nothing is read from standard input (this script may itself arrive on standard input).
#  - The whole body is inside main, called on the last line, so a cut-off download runs nothing.

main() {
  emulate -L zsh
  setopt local_options local_traps extended_glob typeset_silent

  # The backup domain of the chat app. It must match the backup exactly, so it keeps the app's real name.
  local WA_DOMAIN='AppDomainGroup-group.net.whatsapp.WhatsApp.shared'
  local BACKUP='' OUT='' DRY=0 OPEN=1 VERIFY=0
  local REPORT_NAME='Zimsaved copy report.csv'
  umask 077                                     # new folders 700, new files 600
  typeset -g TMP='' CURPART=''                 # global: the exit trap runs after local variables are gone
  local RS=$'\x1e' US=$'\x1f'

  # ---- small helpers ------------------------------------------------------------------------
  say()  { print -r -- "$*"; }
  fail() { print -r -u2 -- "$2"; exit $1; }
  usage() {
    say 'Save Media: copies the media your chat app saved on an iPhone out of a Finder backup.'
    say ''
    say 'Usage: save-media.sh [options]'
    say '  --backup DIR   the backup folder to read (default: the newest one Finder made)'
    say '  --out DIR      where to put the copies (default: ~/Pictures/Zimsaved)'
    say '  --dry-run      count what would be copied, write nothing'
    say '  --verify       copy nothing: read the copies in --out again and compare each with the backup'
    say '  --no-open      do not open the output folder when finished'
    say '  --help         show this text'
    say ''
    say 'After every copy run each saved file is read again and compared with the backup (SHA-256).'
    say 'The result is written to "Zimsaved copy report.csv" in the output folder.'
    say 'The backup is only read. Nothing is sent anywhere. The backup must not be encrypted.'
  }
  cleanup() {
    [[ -n $CURPART ]] && rm -f -- "$CURPART" 2>/dev/null
    CURPART=''
    if [[ -n $TMP && ( $TMP == */zimsaved-work.* || $TMP == */wa-saver.* ) && -d $TMP ]]; then rm -rf -- "$TMP" 2>/dev/null; fi
    TMP=''
  }
  trap cleanup EXIT
  trap 'exit 130' INT
  trap 'exit 143' TERM
  trap 'exit 129' HUP

  no_access() {
    fail 3 'Terminal cannot read the iPhone backup folder, so open System Settings, Privacy and Security, Full Disk Access, turn on Terminal, quit Terminal, and run this again. Turn Terminal off there again when you have finished.'
  }
  # The same sentences as the web page (site/js/strings.js); scripts/test_helper.py compares them.
  local TERM_OFF='If you turned on Terminal under Full Disk Access: open System Settings, Privacy and Security, Full Disk Access, and turn Terminal off again. While it is on, commands that you run in Terminal can read files that macOS otherwise protects.'
  put_back() {
    say 'When you have finished: put the settings back'
    say 'Do this only for the settings that you changed for the helper.'
    say 'If you unticked "Encrypt local backup": connect the iPhone, open Finder, select the iPhone, tick the box again and choose a password that you will remember. Then choose Back Up Now. Nobody can open the new backup without that password.'
    say "$TERM_OFF"
  }
  sq() { sqlite3 -batch "$@" </dev/null; }     # never lets SQLite read standard input
  human() {                                    # bytes -> text
    local -F 1 v
    if   (( $1 >= 1073741824 )); then v=$(( $1 / 1073741824.0 )); REPLY="$v GB"
    elif (( $1 >= 1048576 ));    then v=$(( $1 / 1048576.0 ));    REPLY="$v MB"
    elif (( $1 >= 1024 ));       then v=$(( $1 / 1024.0 ));       REPLY="$v KB"
    else REPLY="$1 bytes"; fi
  }
  kind_of() {                                  # extension -> kind, in REPLY
    case $1 in
      jpg|jpeg|png|heic|heif|gif|webp|tif|tiff|bmp) REPLY=photo ;;
      mp4|mov|m4v|3gp|avi|mkv|webm) REPLY=video ;;
      opus|m4a|mp3|aac|amr|caf|ogg|wav|aif|aiff) REPLY=audio ;;
      pdf|doc|docx|xls|xlsx|ppt|pptx|txt|csv|rtf|zip|pages|numbers|key|odt|ods|epub|vcf) REPLY=document ;;
      *) REPLY=other ;;
    esac
  }
  # SQL text: no leading dot, at most 60 characters (a folder name stays under 255 bytes), trimmed.
  fin_sql() {
    REPLY="trim(substr(CASE WHEN substr($1,1,1)='.' THEN '_'||substr($1,2) ELSE $1 END,1,60))"
  }

  # ---- options ------------------------------------------------------------------------------
  while (( $# )); do
    case $1 in
      --help|-h) usage; return 0 ;;
      --dry-run) DRY=1; shift ;;
      --verify)  VERIFY=1; shift ;;
      --no-open) OPEN=0; shift ;;
      --backup)  (( $# >= 2 )) || fail 2 'The option --backup needs a folder.'; BACKUP=$2; shift 2 ;;
      --backup=*) BACKUP=${1#--backup=}; shift ;;
      --out)     (( $# >= 2 )) || fail 2 'The option --out needs a folder.'; OUT=$2; shift 2 ;;
      --out=*)   OUT=${1#--out=}; shift ;;
      *) print -r -u2 -- "Unknown option. Try --help."; return 2 ;;
    esac
  done
  [[ $BACKUP == '~/'* ]] && BACKUP=$HOME/${BACKUP#\~/}
  [[ $OUT == '~/'* ]] && OUT=$HOME/${OUT#\~/}
  # Default folder. Earlier versions used ~/Pictures/WhatsApp Saved: when that folder exists and the new one
  # does not, it is kept in use (nothing is moved or renamed), so earlier copies are found and skipped.
  local OLDNOTE=''
  if [[ -z $OUT ]]; then
    OUT=$HOME/Pictures/Zimsaved
    local OLDDIR=$HOME/Pictures/WhatsApp\ Saved
    if [[ -d $OLDDIR && ! -L $OLDDIR ]]; then
      if [[ ! -e $OUT && ! -L $OUT ]]; then
        OUT=$OLDDIR
        OLDNOTE='Using the folder you already have from an earlier run. It keeps its old name; nothing was moved or renamed.'
      else
        OLDNOTE='A folder named "WhatsApp Saved" from an earlier run is also in Pictures. It was left as it is.'
      fi
    fi
  fi
  OUT=${OUT:A}

  # ---- find and check the backup ------------------------------------------------------------
  if [[ -z $BACKUP ]]; then
    local ROOT=$HOME/Library/Application\ Support/MobileSync/Backup
    ls -- "$ROOT" >/dev/null 2>&1 || no_access
    local -a newest
    newest=( "$ROOT"/*(N/om[1]) )
    (( $#newest )) || fail 1 'No iPhone backup was found. Make one in Finder first: select the iPhone, then choose Back Up Now.'
    BACKUP=$newest[1]
  fi
  BACKUP=${BACKUP:A}
  if ! ls -- "$BACKUP" >/dev/null 2>&1; then
    if [[ -e $BACKUP && ! -d $BACKUP ]] || { [[ ! -e $BACKUP ]] && [[ $BACKUP != */Library/* ]]; }; then
      fail 1 'The backup folder was not found.'
    fi
    no_access
  fi
  [[ -e $BACKUP/Manifest.db ]] || fail 1 'This folder is not an iPhone backup (it has no Manifest.db).'
  head -c 16 "$BACKUP/Manifest.db" >/dev/null 2>&1 </dev/null || no_access
  if [[ $OUT == $BACKUP || $OUT == $BACKUP/* ]]; then
    fail 1 'The output folder must not be inside the backup folder.'
  fi
  if [[ -e $OUT && ! -d $OUT ]]; then fail 1 'The output path exists and is not a folder.'; fi
  (( VERIFY && DRY )) && fail 2 'Use either --verify or --dry-run, not both.'
  (( VERIFY )) && [[ ! -d $OUT ]] && fail 1 'There is no output folder to check. Give the folder with --out.'

  local plist=''
  if [[ -f $BACKUP/Manifest.plist ]]; then
    if (( $+commands[plutil] )); then
      plist=$(plutil -convert xml1 -o - -- "$BACKUP/Manifest.plist" 2>/dev/null </dev/null)
    else
      plist=$(<"$BACKUP/Manifest.plist")
    fi
  fi
  if [[ ${plist//[[:space:]]/} == *'<key>IsEncrypted</key><true/>'* ]]; then
    fail 4 'This version cannot open an encrypted backup. The browser tool on the Zimsaved page can open one with its password, so you can use that and leave the box ticked. To make an unencrypted backup for this helper instead: connect the iPhone, open Finder, select the iPhone, untick "Encrypt local backup" (Finder asks for the password), then choose Back Up Now and run this again. Turn the box on again afterwards. When you have finished: put the settings back. '"$TERM_OFF"
  fi

  # ---- stage the chat database in a private folder ------------------------------------------
  # The copy lives in a private parent folder (mode 700, owned by this user, never a link) inside the
  # system temporary folder, in a folder named zimsaved-work.*. Traps on EXIT, INT, TERM and HUP remove it.
  # Only SIGKILL or a power loss can leave it: the next start sweeps this user's own folders older than an hour.
  local PRIV="${TMPDIR:-/tmp}/zimsaved-private-$(id -u)" stale
  if [[ ! -e $PRIV && ! -L $PRIV ]]; then mkdir -m 700 -- "$PRIV" 2>/dev/null; fi
  if [[ -L $PRIV || ! -d $PRIV || ! -O $PRIV ]]; then fail 1 'Could not make a private temporary folder.'; fi
  chmod 700 "$PRIV" || fail 1 'Could not make a private temporary folder.'
  for stale in "$PRIV"/zimsaved-work.*(N/Umm+60) "${TMPDIR:-/tmp}"/zimsaved-work.*(N/Umm+60) "${TMPDIR:-/tmp}"/wa-saver.*(N/Umm+60); do rm -rf -- "$stale" 2>/dev/null; done
  TMP=$(mktemp -d "$PRIV/zimsaved-work.XXXXXXXX" 2>/dev/null) || fail 1 'Could not make a temporary folder.'
  chmod 700 "$TMP" || fail 1 'Could not make a private temporary folder.'

  local enc=${BACKUP//\%/%25}
  enc=${enc//\?/%3f}
  enc=${enc//\#/%23}
  local MURI="file:$enc/Manifest.db?mode=ro&immutable=1"

  local rows rec
  local -A dbid
  local -a F
  rows=$(sq -readonly -separator $US -newline $RS "$MURI" \
    "SELECT fileID, relativePath FROM Files WHERE domain='$WA_DOMAIN' AND flags=1 AND relativePath IN ('ChatStorage.sqlite','ChatStorage.sqlite-wal','ChatStorage.sqlite-shm');" 2>/dev/null) \
    || fail 1 'The backup index could not be read. If the backup is encrypted, use the browser tool on the Zimsaved page with its password, or make an unencrypted one in Finder (untick "Encrypt local backup", then Back Up Now) and turn the box on again afterwards.'
  for rec in "${(@ps:\x1e:)rows}"; do
    [[ -n $rec ]] || continue
    F=("${(@ps:\x1f:)rec}")
    [[ $F[1] == [0-9a-f](#c40) ]] && dbid[$F[2]]=$F[1]
  done
  [[ -n ${dbid[ChatStorage.sqlite]:-} ]] || fail 1 'This backup holds no chat-app data. The chat app must have been installed on the iPhone when the backup was made.'

  local SRCP=''
  find_src() {                                 # fileID -> SRCP; the backup keeps files in a folder named by the first two characters
    SRCP=$BACKUP/${1[1,2]}/$1
    [[ -f $SRCP ]] || SRCP=$BACKUP/$1
  }
  local rp dest
  for rp in ChatStorage.sqlite ChatStorage.sqlite-wal ChatStorage.sqlite-shm; do
    [[ -n ${dbid[$rp]:-} ]] || continue
    find_src ${dbid[$rp]}
    if ! cp -- "$SRCP" "$TMP/$rp" 2>/dev/null </dev/null; then
      [[ $rp == ChatStorage.sqlite ]] && fail 1 'The chat database could not be copied out of the backup.'
    fi
  done
  # ---- the newest messages live in the -wal file; say so when it is missing or damaged ----------
  # Same two texts as the web page (site/js/screens/progress.js); a test compares them.
  local walmode='' walbad=0 walmagic=''
  walmode=$(od -An -tu1 -j18 -N2 "$TMP/ChatStorage.sqlite" 2>/dev/null </dev/null)
  if [[ ${walmode//[[:space:]]/} == 22 ]]; then
    if [[ -z ${dbid[ChatStorage.sqlite-wal]:-} ]]; then
      say 'This backup does not include the file where the chat app keeps its newest messages, so media from recent days may be missing from this list. Making a new backup with Finder and choosing the new folder may help. You can still save what is listed here.'
    else
      if [[ ! -f $TMP/ChatStorage.sqlite-wal ]]; then
        walbad=1
      else
        local walsz
        walsz=$(wc -c <"$TMP/ChatStorage.sqlite-wal" 2>/dev/null </dev/null); walsz=${walsz//[[:space:]]/}
        [[ $walsz == <-> ]] || walsz=1
        if (( walsz > 0 )); then
          walmagic=$(od -An -tx1 -N4 "$TMP/ChatStorage.sqlite-wal" 2>/dev/null </dev/null)
          walmagic=${walmagic//[[:space:]]/}
          (( walsz >= 32 )) && [[ $walmagic == 377f0682 || $walmagic == 377f0683 ]] || walbad=1
          if (( ! walbad )); then
            # A WAL is a 32-byte header plus whole frames of (24 + page size) bytes; a part frame at the end
            # means the copy was cut short. The page size is the big-endian number at bytes 8 to 11.
            local -a pb
            pb=(${=$(od -An -tu1 -j8 -N4 "$TMP/ChatStorage.sqlite-wal" 2>/dev/null </dev/null)})
            if [[ ${#pb} == 4 && ${pb[1]} == <-> && ${pb[2]} == <-> && ${pb[3]} == <-> && ${pb[4]} == <-> ]]; then
              local walpage=$(( (pb[1] << 24) | (pb[2] << 16) | (pb[3] << 8) | pb[4] ))
              (( walpage >= 512 && walpage <= 65536 )) && (( (walsz - 32) % (walpage + 24) != 0 )) && walbad=1
            fi
          fi
        fi
      fi
      (( walbad )) && say 'Some of the newest messages in this backup could not be read, so media from recent days may be missing from this list. To get them, make a new backup with Finder and choose the new folder. You can still save what is listed here.'
    fi
  fi
  [[ -n ${WA_SAVER_TEST_SLEEP:-} ]] && sleep $WA_SAVER_TEST_SLEEP   # test hook: lets a test interrupt here

  # ---- plan every file in SQL ---------------------------------------------------------------
  # Names are cleaned in stages of eight replacements, because SQLite's parser allows only a
  # limited nesting depth. Only constant text is built here, never data.
  local -a bad
  bad=("'/'" "':'")
  local i
  for i in {1..31} 127 133 8232 8233; do bad+=("char($i)"); done
  local stages='' prev=n0 j n=0 expr
  while (( $#bad )); do
    (( ++n ))
    expr='s'
    for j in {1..8}; do
      (( $#bad )) || break
      expr="replace($expr,$bad[1],'_')"
      shift bad 2>/dev/null || bad=("${(@)bad[2,-1]}")
    done
    stages+="CREATE TABLE n$n AS SELECT k, id, $expr AS s FROM $prev;"$'\n'
    prev=n$n
  done
  stages+="CREATE TABLE nf AS SELECT k, id, trim(s) AS s FROM $prev;"$'\n'
  stages+="CREATE INDEX nf_i ON nf(k, id);"$'\n'
  local fa fb fu
  fin_sql 'na.s';   fa=$REPLY
  fin_sql 'nb.s';   fb=$REPLY
  fin_sql 'u.s';    fu=$REPLY
  local tmpq=${TMP//\'/\'\'}
  local muriq=${MURI//\'/\'\'}
  local LOC="m.ZMESSAGEDATE+978307200,'unixepoch','localtime'"
  local MATCH="CASE WHEN substr(zi.ZMEDIALOCALPATH,1,8)='Message/' THEN zi.ZMEDIALOCALPATH ELSE 'Message/'||zi.ZMEDIALOCALPATH END"
  local PLAN="
ATTACH '$tmpq/ChatStorage.sqlite' AS chat;
ATTACH '$muriq' AS man;
CREATE TABLE mf AS SELECT fileID AS fid, relativePath AS rp FROM man.Files
  WHERE domain='$WA_DOMAIN' AND flags=1 AND substr(relativePath,1,14)='Message/Media/'
    AND length(fileID)=40 AND fileID NOT GLOB '*[^0-9a-f]*';
CREATE TABLE mx0 AS SELECT fid, rp,
  CASE WHEN instr(rp,'/')>0 THEN substr(rp, length(rtrim(rp, replace(rp,'/','')))+1) ELSE rp END AS bn FROM mf;
CREATE TABLE mx1 AS SELECT fid, rp, bn,
  CASE WHEN instr(bn,'.')>0 THEN lower(substr(bn, length(rtrim(bn, replace(bn,'.','')))+1)) ELSE '' END AS e FROM mx0;
CREATE TABLE mx AS SELECT fid, rp, bn,
  CASE WHEN length(e) BETWEEN 1 AND 10 AND e NOT GLOB '*[^a-z0-9]*' THEN e ELSE '' END AS ext FROM mx1;
CREATE INDEX mx_rp ON mx(rp);
CREATE TABLE pick AS SELECT mx.fid AS fid, mx.ext AS ext, MIN(zi.Z_PK) AS k
  FROM chat.ZWAMEDIAITEM zi JOIN mx ON mx.rp = $MATCH
  WHERE zi.ZMEDIALOCALPATH IS NOT NULL GROUP BY mx.fid;
CREATE INDEX pick_fid ON pick(fid);
CREATE TABLE n0 AS
  SELECT 'a' AS k, CAST(Z_PK AS TEXT) AS id, ZPARTNERNAME AS s FROM chat.ZWACHATSESSION
  UNION ALL SELECT 'b', CAST(Z_PK AS TEXT), ZCONTACTJID FROM chat.ZWACHATSESSION
  UNION ALL SELECT 'u', fid, CASE WHEN ext<>'' THEN substr(bn,1,length(bn)-length(ext)-1) ELSE bn END
    FROM mx WHERE fid NOT IN (SELECT fid FROM pick);
$stages
CREATE TABLE ch1 AS SELECT cs.Z_PK AS pk, $fa AS a, $fb AS b FROM chat.ZWACHATSESSION cs
  LEFT JOIN nf na ON na.k='a' AND na.id=CAST(cs.Z_PK AS TEXT)
  LEFT JOIN nf nb ON nb.k='b' AND nb.id=CAST(cs.Z_PK AS TEXT);
CREATE TABLE chd AS SELECT pk, CASE WHEN lower(d)='unsorted' THEN 'Unsorted (chat)' ELSE d END AS dir
  FROM (SELECT pk, COALESCE(NULLIF(a,''),NULLIF(b,''),'Chat '||pk) AS d FROM ch1);
CREATE INDEX chd_pk ON chd(pk);
CREATE TABLE cand AS
  SELECT p.fid AS fid, p.k AS ord, p.ext AS ext,
    CASE WHEN chd.dir IS NULL THEN 'Unsorted'
         ELSE chd.dir||'/'||COALESCE(strftime('%Y-%m',$LOC),'No date') END AS grp,
    COALESCE(strftime('%Y-%m-%d %H.%M.%S',$LOC),'Undated '||p.k) AS base,
    COALESCE(strftime('%Y%m%d%H%M.%S',$LOC),'') AS tch
  FROM pick p JOIN chat.ZWAMEDIAITEM zi ON zi.Z_PK=p.k
  LEFT JOIN chat.ZWAMESSAGE m ON m.Z_PK=zi.ZMESSAGE
  LEFT JOIN chd ON chd.pk=m.ZCHATSESSION;
INSERT INTO cand SELECT u.id, 1000000000000, mx.ext, 'Unsorted', COALESCE(NULLIF($fu,''),'file'), ''
  FROM nf u JOIN mx ON mx.fid=u.id WHERE u.k='u';
CREATE TABLE cand2 AS SELECT *, lower(grp||'/'||base||'.'||ext) AS gk FROM cand;
CREATE INDEX c2 ON cand2(gk, ord, fid);
CREATE TABLE fin AS SELECT fid, ord, ext, tch,
  grp||'/'||base||CASE WHEN n=0 THEN '' ELSE ' ('||(n+1)||')' END||CASE WHEN ext='' THEN '' ELSE '.'||ext END AS rel
  FROM (SELECT c.*, (SELECT count(*) FROM cand2 d WHERE d.gk=c.gk AND (d.ord<c.ord OR (d.ord=c.ord AND d.fid<c.fid))) AS n FROM cand2 c);
CREATE TABLE meta AS SELECT
  (SELECT count(DISTINCT lower(substr(grp,1,instr(grp,'/')-1))) FROM cand WHERE instr(grp,'/')>0) AS chats,
  (SELECT count(*) FROM chat.ZWAMEDIAITEM zi WHERE zi.ZMEDIALOCALPATH IS NOT NULL AND zi.ZMEDIALOCALPATH<>''
     AND NOT EXISTS (SELECT 1 FROM mx WHERE mx.rp = $MATCH)) AS unmatched;
"
  # The manifest path inside the SQL above is the only value placed in it; its quotes are doubled.
  ( cd "$TMP" && sq work.db "$PLAN" ) >"$TMP/plan.log" 2>&1 \
    || fail 1 'The chat database in this backup is not in the layout this version expects, so nothing was copied.'
  sq -separator $US -newline $RS "$TMP/work.db" "SELECT fid, rel, ext, tch, '~' FROM fin ORDER BY ord, fid;" >"$TMP/plan.txt" 2>/dev/null \
    || fail 1 'The copy plan could not be read.'
  local chats unmatched
  chats=$(sq "$TMP/work.db" "SELECT chats FROM meta;" 2>/dev/null)
  unmatched=$(sq "$TMP/work.db" "SELECT unmatched FROM meta;" 2>/dev/null)
  [[ $chats == <-> ]] || chats=0
  [[ $unmatched == <-> ]] || unmatched=0

  # ---- measure sizes and check free space ---------------------------------------------------
  local SZ
  if zmodload -F zsh/stat b:zstat 2>/dev/null; then
    fsize() { local -a z; if zstat -A z +size -- "$1" 2>/dev/null; then SZ=$z[1]; else SZ=-1; fi }
  else
    fsize() { SZ=$(wc -c <"$1" 2>/dev/null </dev/null) || SZ=-1; SZ=${SZ//[[:space:]]/}; }
  fi
  local -a A_SRC A_REL A_EXT A_TCH A_SZ A_DEST
  local fid rel ext tch total=0 N=0 missing=0
  while IFS= read -r -d $RS rec; do
    F=("${(@ps:\x1f:)rec}")
    fid=$F[1]; rel=$F[2]; ext=$F[3]; tch=$F[4]
    [[ $fid == [0-9a-f](#c40) ]] || continue
    # Defence in depth: the name was cleaned in SQL, but a path that could leave OUT is refused.
    [[ -n $rel && $rel != /* && $rel != ../* && $rel != */../* && $rel != */.. && $rel != .. ]] || continue
    [[ -z $ext || $ext == [a-z0-9]## ]] || ext=''
    [[ -z $tch || $tch == [0-9](#c12).[0-9](#c2) ]] || tch=''
    find_src $fid
    if [[ -f $SRCP ]]; then fsize "$SRCP"; else SZ=-1; fi
    (( SZ >= 0 )) && (( total += SZ ))
    A_SRC+=("$SRCP"); A_REL+=("$rel"); A_EXT+=("$ext"); A_TCH+=("$tch"); A_SZ+=("$SZ"); A_DEST+=('')
    (( ++N ))
  done <"$TMP/plan.txt"

  if (( N == 0 )); then
    say 'No media files were found in this backup.'
    (( DRY )) || put_back
    return 0
  fi

  local anc=$OUT
  while [[ ! -d $anc && $anc != / ]]; do anc=${anc:h}; done
  local freekb=''
  if [[ -n ${WA_SAVER_TEST_FREE_KB:-} ]]; then
    freekb=$WA_SAVER_TEST_FREE_KB                # test hook
  else
    local dfline; local -a dfw
    dfline=${${(f)"$(df -Pk -- "$anc" 2>/dev/null </dev/null)"}[2]}
    dfw=(${=dfline})
    freekb=$dfw[4]
  fi
  if (( ! VERIFY )) && [[ $freekb == <-> ]]; then
    if (( freekb < total / 1024 + 51200 )); then
      human $total
      fail 5 "There is not enough free space on the disk to save the media (about $REPLY needed, plus a small margin). Free some space or choose another folder with --out, then run this again."
    fi
  fi

  # ---- copy ---------------------------------------------------------------------------------
  local -A kc ks made
  # zsh's own mkdir, mv, chmod and rm save a process per call; the system ones are the fallback.
  zmodload -F zsh/files b:mkdir b:mv b:chmod b:rm 2>/dev/null
  local d
  local copied=0 skipped=0 failed=0 bytes=0 i sz src stem cand k act kind notfound=0
  local tty=0
  [[ -t 1 ]] && tty=1
  (( DRY || VERIFY )) || mkdir -p -- "$OUT" || fail 1 'Could not make the output folder.'
  # ---- names marker (slice ZS-NAMES-D, docs/names.md) --------------------------------------
  # One small file, .zimsaved-names, says which naming scheme the folder was made with. No marker means
  # scheme 1 (every folder made so far). A scheme this version does not know is refused, so names of two
  # schemes are never mixed. Nothing is renamed. A dry run and a check only read it.
  local NAMES_FILE=$OUT/.zimsaved-names NAMES_SCHEME=1 NAMES_LINE
  if [[ -L $NAMES_FILE ]]; then fail 1 'The names marker in the output folder is a link, so this script will not use it.'; fi
  if [[ -e $NAMES_FILE && ! -f $NAMES_FILE ]]; then fail 1 'The names marker in the output folder is not a file.'; fi
  if [[ -f $NAMES_FILE ]]; then
    NAMES_LINE=''
    if (( $(wc -c <"$NAMES_FILE" </dev/null) <= 200 )); then NAMES_LINE=$(<"$NAMES_FILE")
    fi
    if [[ $NAMES_LINE != 'zimsaved names scheme='[0-9](#c1,6) ]]; then
      fail 1 'The names marker in the output folder cannot be read, so nothing was copied. Choose a new, empty folder with --out.'
    fi
    if [[ ${NAMES_LINE#zimsaved names scheme=} != $NAMES_SCHEME ]]; then
      fail 1 'This folder was made by a different version of Zimsaved, so nothing was copied, to keep its names in order. Choose a new, empty folder with --out, or update this script.'
    fi
  elif (( ! DRY && ! VERIFY )); then
    if print -r -- "zimsaved names scheme=$NAMES_SCHEME" >"$NAMES_FILE.$$.part" 2>/dev/null && chmod 600 "$NAMES_FILE.$$.part" 2>/dev/null \
       && mv -- "$NAMES_FILE.$$.part" "$NAMES_FILE" 2>/dev/null; then :
    else
      rm -f -- "$NAMES_FILE.$$.part" 2>/dev/null
      fail 1 'Could not write the names marker in the output folder.'
    fi
  fi
  for (( i=1; i<=N; i++ )); do
    sz=$A_SZ[i]
    if (( sz < 0 )); then
      (( ++missing ))
    else
      rel=$A_REL[i]; ext=$A_EXT[i]; src=$A_SRC[i]
      dest=$OUT/$rel
      if [[ -n $ext ]]; then stem=${dest%.$ext}; else stem=$dest; fi
      cand=$dest; k=1; act=copy
      while [[ -e $cand || -L $cand ]]; do
        fsize "$cand"
        if (( SZ == sz )); then act=skip; break; fi
        (( ++k ))
        if [[ -n $ext ]]; then cand="$stem ($k).$ext"; else cand="$stem ($k)"; fi
      done
      if [[ $act == skip ]]; then
        (( ++skipped ))
        A_DEST[i]=$cand
      elif (( VERIFY )); then
        (( ++notfound ))                         # no copy of this file in the folder
      elif (( DRY )); then
        (( ++copied )); (( bytes += sz ))
        kind_of $ext; (( kc[$REPLY]++ )); (( ks[$REPLY] += sz ))
      else
        d=${cand:h}
        if [[ -n ${made["$d"]:-} ]] || mkdir -p -- "$d" 2>/dev/null; then
          made["$d"]=1
          CURPART=$d/.wa-saver.$$.part
          if cp -- "$src" "$CURPART" 2>/dev/null </dev/null; then
            chmod 600 "$CURPART" 2>/dev/null
            [[ -n $A_TCH[i] ]] && touch -t "$A_TCH[i]" "$CURPART" 2>/dev/null
            if [[ ! -e $cand && ! -L $cand ]] && mv -- "$CURPART" "$cand" 2>/dev/null && [[ ! -e $CURPART ]]; then
              (( ++copied )); (( bytes += sz ))
              kind_of $ext; (( kc[$REPLY]++ )); (( ks[$REPLY] += sz ))
              A_DEST[i]=$cand
            else
              (( ++failed ))
            fi
          else
            (( ++failed ))
          fi
          rm -f -- "$CURPART" 2>/dev/null; CURPART=''
        else
          (( ++failed ))
        fi
      fi
    fi
    if (( tty )); then
      printf '\rCopied %d of %d' $(( copied + skipped )) $N
    elif (( i % 500 == 0 )); then
      say "Copied $(( copied + skipped )) of $N"
    fi
  done
  (( tty )) && printf '\n'

  # ---- verify: read every copy again and compare it with the backup (slice ZS-DEL1) ----------
  # Both sides are hashed here, from the files as they are now; nothing from the copy step is trusted.
  # A file counts only when its size and SHA-256 agree. Nothing in the backup or on the phone is touched.
  local vok=0 vbad=0 vunread=0 vchecked=0 reportnote=''
  if (( ! DRY )); then
    local -a HB HS VROWS bsrc bdst bsz
    hash_batch() {                             # paths in "$@" -> HB, same order; an empty entry = unreadable
      HB=()
      local line p
      if (( $+commands[shasum] )); then
        while IFS= read -r line; do
          [[ $line == \\* ]] && line=${line[2,-1]}
          HB+=("${line[1,64]}")
        done < <(shasum -a 256 -- "$@" 2>/dev/null </dev/null)
      elif (( $+commands[sha256sum] )); then
        while IFS= read -r line; do
          [[ $line == \\* ]] && line=${line[2,-1]}
          HB+=("${line[1,64]}")
        done < <(sha256sum -- "$@" 2>/dev/null </dev/null)
      fi
      if (( $#HB != $# )); then                # a file could not be read: hash one by one
        HB=()
        for p in "$@"; do
          if (( $+commands[shasum] )); then line=$(shasum -a 256 -- "$p" 2>/dev/null </dev/null)
          else line=$(sha256sum -- "$p" 2>/dev/null </dev/null); fi
          [[ $line == \\* ]] && line=${line[2,-1]}
          HB+=("${line[1,64]}")
        done
      fi
    }
    flush_batch() {                            # compare the files collected in bsrc and bdst
      (( $#bsrc )) || return 0
      local m
      hash_batch "${bsrc[@]}"; HS=("${HB[@]}")
      hash_batch "${bdst[@]}"
      for (( m=1; m<=$#bsrc; m++ )); do
        (( ++vchecked ))
        fsize "$bdst[m]"
        if [[ $HS[m] != [0-9a-f](#c64) || $HB[m] != [0-9a-f](#c64) ]]; then
          (( ++vunread ))
        elif [[ $HS[m] == $HB[m] ]] && (( SZ == bsz[m] )); then
          (( ++vok ))
          VROWS+=("${bdst[m]#$OUT/}$US$SZ$US$HB[m]")
        else
          (( ++vbad ))
        fi
      done
      bsrc=(); bdst=(); bsz=()
    }
    for (( i=1; i<=N; i++ )); do
      [[ -n $A_DEST[i] ]] || continue
      bsrc+=("$A_SRC[i]"); bdst+=("$A_DEST[i]"); bsz+=("$A_SZ[i]")
      (( $#bsrc >= 100 )) && flush_batch
    done
    flush_batch
    # The report: path,bytes,sha256 of the verified files, sorted by the bytes of the path, "\n" line ends.
    # The web page writes the same format (site/js/lib/report.js).
    CURPART=$OUT/.wa-saver.$$.report
    {
      print -r -- 'path,bytes,sha256'
      local row rp2
      if (( $#VROWS )); then
        print -r -l -- "${VROWS[@]}" | LC_ALL=C sort | while IFS= read -r row; do
          F=("${(@ps:\x1f:)row}")
          rp2=$F[1]
          if [[ $rp2 == *[,\"]* || $rp2 == *$'\r'* ]]; then rp2='"'${rp2//\"/\"\"}'"'; fi
          print -r -- "$rp2,$F[2],$F[3]"
        done
      fi
    } >"$CURPART" 2>/dev/null
    chmod 600 "$CURPART" 2>/dev/null
    if mv -f -- "$CURPART" "$OUT/$REPORT_NAME" 2>/dev/null && [[ ! -e $CURPART ]]; then
      reportnote="Report: $REPORT_NAME (in the output folder)"
    else
      reportnote='The report file could not be written.'
    fi
    rm -f -- "$CURPART" 2>/dev/null; CURPART=''
  fi

  # ---- summary: counts only, no chat names, numbers or file names ---------------------------
  local part='' kd
  for kd in photo video audio document other; do
    (( ${kc[$kd]:-0} > 0 )) || continue
    human ${ks[$kd]}
    part+="${part:+, }$kd ${kc[$kd]} ($REPLY)"
  done
  human $bytes
  (( missing += unmatched ))
  say ''
  if (( DRY )); then say 'Dry run: nothing was written.'
  elif (( VERIFY )); then say 'Check only: nothing was copied.'
  else say 'Done.'; fi
  say "Chats with media: $chats"
  say "Files in the backup: $N"
  if (( VERIFY )); then :
  elif (( DRY )); then say "Would copy: $copied ($REPLY)"
  else say "Copied: $copied ($REPLY)"; fi
  [[ -n $part && $VERIFY == 0 ]] && say "By kind: $part"
  if (( VERIFY )); then say "No copy found in the folder: $notfound"; else say "Skipped (already saved): $skipped"; fi
  say "Missing from the backup: $missing"
  (( failed )) && say "Could not copy: $failed"
  if (( ! DRY )); then
    say "Checked against the backup (SHA-256): $vchecked"
    say "Verified, identical to the backup: $vok"
    (( vbad )) && say "Different from the backup: $vbad"
    (( vunread )) && say "Could not be read: $vunread"
    if (( vok == vchecked && vchecked > 0 && vbad == 0 && vunread == 0 && failed == 0 && notfound == 0 )); then
      say 'Every copy was read again and matches the backup.'
    else
      say 'NOT every copy is proven to match the backup. Do not delete anything from the phone on the strength of this run. Run it again with --out set to a new, empty folder.'
    fi
    say "$reportnote"
    [[ -n $OLDNOTE ]] && say "$OLDNOTE"
    say "Saved in: $OUT"
    say ''
    (( copied + skipped + vchecked )) && say 'The saved copies have no password, even if your backup has one. Anyone who can open the place where you keep them can look at them.'
    put_back
    (( OPEN && ! VERIFY )) && open -- "$OUT" 2>/dev/null </dev/null
  fi
  (( failed || vbad || vunread || notfound )) && return 1
  return 0
}

main "$@"
