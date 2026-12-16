// A calendar reminder built in the browser (ZS-UX2). Pure: no DOM, no storage, no network, no backup data.
// All-day event so no time zone is involved. The text holds no folder name, no count and no address.

const pad = (n) => String(n).padStart(2, '0');
const ymd = (y, m, d) => '' + y + pad(m) + pad(d);

/** The same day next month; 31 January gives the last day of February, never 3 March. */
export function nextMonth(now) {
  let y = now.getFullYear();
  let m = now.getMonth() + 2; // 1-based month, plus one
  if (m > 12) { m = 1; y += 1; }
  const last = new Date(y, m, 0).getDate();
  return { y, m, d: Math.min(now.getDate(), last) };
}

/** The text of an .ics file (CRLF line ends, as RFC 5545 requires). `uid` and `now` are given for tests. */
export function makeIcs(now, uid) {
  const t = nextMonth(now);
  const end = new Date(t.y, t.m - 1, t.d + 1);
  const stamp = '' + now.getUTCFullYear() + pad(now.getUTCMonth() + 1) + pad(now.getUTCDate()) + 'T' + pad(now.getUTCHours()) + pad(now.getUTCMinutes()) + pad(now.getUTCSeconds()) + 'Z';
  return [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//Zimsaved//Reminder//EN',
    'CALSCALE:GREGORIAN',
    'BEGIN:VEVENT',
    'UID:' + uid + '@zimsaved.invalid',
    'DTSTAMP:' + stamp,
    'DTSTART;VALUE=DATE:' + ymd(t.y, t.m, t.d),
    'DTEND;VALUE=DATE:' + ymd(end.getFullYear(), end.getMonth() + 1, end.getDate()),
    'SUMMARY:Save new chat media from the iPhone',
    'DESCRIPTION:Make a new Finder backup of the iPhone and run Zimsaved again. Files that are already saved are skipped.',
    'TRANSP:TRANSPARENT',
    'END:VEVENT',
    'END:VCALENDAR',
    '',
  ].join('\r\n');
}

export const ICS_NAME = 'zimsaved-reminder.ics';
