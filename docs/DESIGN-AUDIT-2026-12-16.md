# Zimsaved design and UX audit, 2026-12-16 (slice ZS-AUDIT-1)

Read-only. No app code changed. Method: five dimensions scored 0 to 4, findings tagged P0 to P3 with a measured value, same shape as the other repos' audits of this date.
Release measured: manifest version `7d9eb63593` (main at `6abab3f`, ZS-SKIPS). Local static server (repo root, so `site/index.html`, no Cloudflare `_headers`) and headless Chrome over CDP, reusing the repo's own harness `tools/lib/cdp.py` and `tools/flow-test` (OPFS stand-in for the folder picker, test browser only). Invented fixture backups only (`scripts/make_fixture.py`, plain and encrypted, invented test password). No real backup, no live URL opened. The driver is a scratch script outside the repo.
Screens driven by real mouse clicks (`Input.dispatchMouseEvent`): home, guide, pick, pick with password box, wrong password, not-a-backup error, progress (choose what to save), done, Mac helper, free-up, not found, update bar. Widths 375 and 1440, light and dark, plus 375 with iPhone insets (top 47, bottom 34). 5 combinations x 12 screens.

## Settled findings not repeated
`docs/AUDIT-2026-12-09.md`, `SCORE-2026-12-14.md`, `MEASURE-2026-12-14.md` and the a11y browser test already cover names, labels, landmarks, focus ring and reflow. This run re-measured them and they hold (below). Not re-argued: Lighthouse, VoiceOver and the phone proof (UNKNOWN, no host exists: `docs/HANDOFF.md`), English only (ZS-I18N held).

## Scores (0 to 4)
| Dimension | Score | One-line reason |
|---|---|---|
| Accessibility | 3 | 0 contrast fails in 60 screen states (min ratio 5.23 light, 7.73 dark), 0 tap targets under 44 px, 0 unnamed controls, one h1 per screen, 3 px focus ring (5.82 light, 8.73 dark). Held back: no screen reader run (UNKNOWN) and a page title that never changes per screen (P3). |
| Performance | 3 | 12 requests, 27.7 KB transferred, 6 module scripts on home; DOMContentLoaded 56 to 191 ms locally. Held back: footer layout shift on screen changes, 0.197 at 375 px (P1). Real network and Lighthouse UNKNOWN. |
| Theming and tokens | 4 | 0 hard-coded colours in `app.css` or the screens; all in `tokens.css` with a real dark set. No emoji icons: drawn SVG icons. 4 text sizes on home (15, 18, 24, 32 px). |
| Responsive | 3 | 0 sideways overflow at 375, 1440, 320, and at 200% text size on four screens; insets honoured (body padding 47 and 34 px). Held back by very long pages at 375 (helper 6,810 px) and a 640 px column that leaves 58% of 1440 empty (P2). |
| Integrity and UX clarity | 3 | One calm, consistent voice and a clear first action. Held back by dense copy (a 82-word Terminal paragraph inside the home privacy card), a flat finish screen and a pushy-free but cold look (P2). |
| **Total** | **16 of 20** | "Good". Strong on trust and accessibility; weakest on warmth and length. |

## Measured table (same fixture, 375 px light unless stated)
| Screen | Contrast fails (checked) | Taps under 44 px | Sideways overflow (375, 1440) | Page height 375 / 1440 | Words: first screen / total | Layout shift on arrival (375 / 1440) |
|---|---|---|---|---|---|---|
| Home | 0 (23) | 0 of 5 | 0, 0 | 2,193 / 1,510 | 124 / 325 | 0 / 0 |
| Guide | 0 (27) | 0 of 3 | 0, 0 | 2,727 / 1,933 | 135 / 379 | 0 / 0 |
| Pick | 0 (14) | 0 of 5 | 0, 0 | 959 / 900 | 78 / 99 | 0 / 0 |
| Pick, password box | 0 (19) | 0 of 7 | 0, 0 | 1,558 / 1,320 | 93 / 158 | 0 / 0.155 (cumulative with earlier steps) |
| Progress (choose what to save) | 0 (27) | 0 of 8 | 0, 0 | 1,699 / 1,317 | 70 / 195 | 0.197 / 0.020 |
| Done | 0 (38) | 0 of 5 | 0, 0 | 3,334 / 2,423 | 85 / 435 | 0.204 / 0.068 |
| Mac helper | 0 (71) | 0 of 14 | 0, 0 | 6,810 / 4,850 | 133 / 1,002 | not isolated |
| Free up | 0 (13) | 0 of 2 | 0, 0 | 1,080 / 900 | 100 / 150 | not isolated |
| Not found | 0 (9) | 0 of 2 | 0, 0 | 812 / 900 | 57 / 61 | not isolated |

Notes before quoting any number:
- Contrast is my own script: text colour against the first opaque ancestor background, 4.5:1 (3:1 for large text). It cannot see gradients or images; the site has none. Dark minimum 7.73.
- Tap targets count a checkbox by its whole label (the label is the target, 48 px high), so the 24 px box itself does not fail. Visually hidden file input excluded.
- The script flags 5 "unnamed" inputs on Progress. They are the five kind checkboxes, wrapped in a `label` (name read from it); a false positive of my check, not a finding.
- CLS: PerformanceObserver `layout-shift`, real clicks, single run per combination. Good is under 0.1, poor over 0.25. Home and Guide read 0. The 1440 dark reading of 0.0287 on first load is run noise (the light run read 0); not a finding. Shift sources are listed in F1.
- Focus walk (Tab key, 375 light) on Home and Pick: 7 and 4 stops, every one with a 3 px solid outline; order follows the page.
- 200% text (`html` font-size 200%): 0 overflowing boxes on Home, Guide, Pick, Helper; Home grows to 9,544 px. 320 px width: scrollWidth 320 on the same four.
- Load, local: DOMContentLoaded 62 ms (375 light), 191 ms (1440 light, first run of the session); LCP 164 to 648 ms. A local machine with no network cost, so these say nothing about a phone on a slow link: UNKNOWN. No outside host was requested in any run (network log: 0 non-local requests); console: 0 errors or warnings.
- Mid-save screen (progress bar running) not captured: the 228-file fixture finishes in a moment. UNKNOWN how the bar and wording look during a long real copy.

## Findings
| Id | Tag | Where | Measured | Fix direction |
|---|---|---|---|---|
| F1 | P1 | Footer, on screen changes (Progress, Done, 1440 Free up and Helper) | Footer jumps from y 652 to 0 on a screen swap: layout-shift 0.197 on arrival at Progress and again when Done appears (0.204 in that step) at 375 px; 0.020 and 0.068 at 1440. Home and Guide: 0. Cause not proven; the screen swap empties `main` (`app.js` `replaceChildren`) before the next screen's async work finishes, so the footer rides up. | Keep a `min-height` on `main` or build the next screen off-DOM and swap once; re-measure 4 runs at both widths. |
| F2 | P2 | Home, privacy card | The card is 4 paragraphs; the last (`LOCAL_NOTE`, `dom.js:7`) is 82 words of Terminal instructions (`open "$TMPDIR"`) about a crash of the Mac helper, shown to people who may only use the web page. It is about 40% of the card height (read from `home-375l.jpg`). | Move helper-crash cleanup to the Helper screen (it already has the same fact) and keep one line on Home. Wording is the owner's; legal text, if any, goes to the named contacts. |
| F3 | P2 | Mac helper screen | 6,810 px at 375, 1,002 words, 11 headings, 14 controls. Two routes (A, B), a test run, a full run, a checklist and fingerprints on one page. | Step-per-screen or collapsible "Route B" and "Check before you run"; first screen keeps route A only. |
| F4 | P2 | Done screen | 3,334 px at 375 and 435 words. The result ("Saved 228, failed 0") is in the first card, but then 3 next-step cards and a 4-bullet list follow. "Finished / Your chat media is saved." has no visual sign of success beyond a small tick; the verified-copy fact (byte for byte) is the strongest trust moment and sits in the second card. | Lead with a single success card (count, verified, Open folder button); fold the rest. See the emotional read. |
| F5 | P2 | 1440 layout | Column 608 px of 1440 (42%): 832 px empty. Three buttons wrap to two rows at 1440 (`home-1440l.jpg`); they are content-width, so widths differ (ragged edge, read from the screenshot). | Equal-width stacked buttons in a card, or a two-column hero on wide screens (text left, "what happens" picture right). |
| F6 | P2 | Look and feel | Text-only home. No brand mark beyond the word "Zimsaved", one 24 px icon per card, step pictures only on the guide. Reads as a clean specification page, not as a product people trust with their photos (judgement, not measured). | One hero picture (phone to computer, drawn, same line style as `icons.js`); keep the privacy shield near the first button. |
| F7 | P3 | "Test version" banner | 70.5 px high at 375 (8.7% of 812) on every screen, plus a second "early test version" line at the end of Home. Dark banner is brown (contrast 9.51, fine). Required by CLAUDE.md until the gates are signed. | Keep; shrink to one line (about 36 px) at 375 and drop the duplicate sentence on Home. |
| F8 | P3 | Page title | `document.title` is "Zimsaved (test version)" on every screen (no `document.title` in `site/js`). Screen readers and the history list cannot tell the screens apart. | Set the title from each screen's h1. |
| F9 | P3 | Done buttons at 375 | "Read the guide: free up the phone" and "Download the reminder (.ics)" wrap to two lines inside full-width outline buttons. | Shorter labels ("Free-up guide", "Reminder file"). |
| F10 | P3 | Secondary buttons | Two of three Home buttons share one outline style; hierarchy is primary / secondary, fine, but the helper route (a different method) is styled like "I already have a folder" (the same method). | Make the helper a text link under the buttons: it is the less common path. |

## What works well
- 0 contrast failures, 0 small taps, 0 unnamed controls, one h1 per screen, across 60 states. Focus ring 3 px, 5.82:1 light and 8.73:1 dark.
- Real dark theme (teal accent lightened to `#4fd1c5`, dark text on it: 9.14:1), not an inversion.
- Tokens: spacing, type, radius and the 48 px tap size in one file; app CSS is 105 lines with no raw colour.
- Safe areas: body padding 47 and 34 px measured with the iPhone override; nothing hidden.
- First action on the first screen at 375: the primary button sits at about y 500 to 548 of 812 (read from `home-375l.jpg`).
- Privacy: 0 outside requests in all runs; the CSP is `connect-src 'self'`.
- Honest copy: "What it cannot do" is on the first page, not in small print.
- Update bar never reloads over typed input (note text present; behaviour proved in `UPDATE-PROOF-2026-12-16.md`).

## Leaders compared
Opened 2026-12-16 with a web fetch (text of the page only, no screenshot; quotes under 10 words).
| Leader | Page read | What it does | Zimsaved now | Take |
|---|---|---|---|---|
| iPhone Backup Extractor (Reincubate), opened | Product page | Headline "recover iOS data from iTunes backups and iCloud"; one call to action "Try it free" (download); free edition limited to four files at a time, paid for the rest; 30-day money-back; no step count; calm, assertive tone, no countdowns; does not say where the data is processed | No download, no limit, no price; but also no "try it" feel: three equal-weight starts | Keep the single clear primary button. Do NOT copy a free-tier limit. |
| CopyTrans Photo, opened | Product page | "Transfer photos from iPhone to computer and back"; call to action "Try for free" (9 MB installer); "one click" and "drag and drop" claims; a loaded headline ("Apple holding your photos hostage?"), a "trusted by 250,000+ users" claim, a banner for a second product | Calm, one purpose, no social proof, no cross-sell | Promise and proof in one line near the button is worth taking ("verified byte for byte" is the real equivalent). Not the hostage framing (pressure). |
| iMazing (WhatsApp page) | NOT OPENED: the page returned 404 today | ESTIMATED from general knowledge, one source: a guided desktop app that lists chats and exports with a visible progress, paid beyond a trial | Web or script, no install | ESTIMATED only; no design is taken from it. |
All three differ from Zimsaved in kind: they are installed paid apps that read a backup from the vendor's side; Zimsaved's difference is no install, no account, no price and no upload. That is the design's main selling point and the home page states it in the second card, below the buttons.

## Emotional and engagement read (for the gamer and psychology council)
Observations from the screens, not tested on people. Everything here is UNKNOWN as to real users.
- Motivation: the person wants their memories safe and the phone to have room. The tool names the first need ("save the photos"), and the second only on Done ("Free up the phone"). The reward is the finished folder on the computer; the tool shows it as numbers and a CSV, not as a picture of what was saved (no thumbnail, no "your 115 photos").
- Friction, in order of effort: make a Finder backup (waiting time, 5 steps on the guide, then 3 more to find the folder), possibly copy the folder to the Desktop (macOS protects Library; the guide warns), a possible backup password the person may not remember, choose kinds, choose an empty output folder, wait. The copy at the top of the Home page does not say how long it takes (UNKNOWN: no real-phone run yet); a person who sees a 6,800 px helper page may quit before starting.
- Anxiety points: "Do not rely on it yet" banner, a password with no recovery ("nobody can open the backup"), a copy of everything on the phone left on the Desktop, instructions to use Terminal. All are honest; together they read as caution, not confidence. Reassurance exists ("only reads, never changes your phone") but sits below the buttons.
- Calm versus pressure: 0 countdowns, 0 streaks, 0 counters, 0 upsell, 0 account, no cookie banner, no analytics. No dark pattern found. The one nudge is Done step 3, "Save again next month" (download a calendar file): optional, explained, holds no data.
- Gamer lens: the flow has one real "level" structure (backup, choose, copy, verify) but no feedback between levels. The progress bar and counters are the only feel of progress; the finish has no moment of delight. A council may weigh a quiet reward (a "saved and checked" card, a before/after count) against the privacy-first, no-pressure brand. Pressure-based loops (streaks, scores) would clash with the promise and are not suggested here.
- Trust: the strongest asset is the "Nothing leaves your device" card and the byte-for-byte check. The weakest is the plain look (F6) and the test banner on every screen (F7), which is required today.

## Screenshot paths (`docs/audit-shots/`, JPEG quality 50, about 3.6 MB)
Naming: `<screen>-<375|1440><l|d>.jpg` (l light, d dark); `<screen>-375safe.jpg` has the iPhone insets (47 top, 34 bottom, light). 375 files are full page (capped at 2,400 px, so Helper and Done are cut); 1440 files are the first screen only. The sticky/fixed elements: none, so no artifact.
- Screens: `home`, `guide`, `pick`, `pick-password`, `pick-wrong-password`, `pick-error`, `progress`, `done`, `helper`, `free`, `notfound`, each in `375l`, `375d`, `1440l`, `1440d`, `375safe`.
- Extras: `home-update-bar-375l.jpg`, `home-update-bar-1440l.jpg` (update bar shown), `home-375l-text200.jpg` (200% text).

## Limits and what is UNKNOWN
- Not measured: Lighthouse, VoiceOver, real iPhone, real network, a long real copy, Safari and Firefox (Chrome only), the Mac helper's own terminal output.
- No real backup: counts come from the invented fixture (228 files, about 41 KB), so progress timing and the file-size wording are not representative.
- CLS is one run per combination; footer shifts at 1440 vary run to run (0.020 to 0.068 on the same step).
- Local server, repo root path (`site/index.html`), no production headers; the service worker was not exercised.
- Leader pages read as text only; iMazing could not be opened (404).
- The tool's backup-password step was driven only with an invented test password and one invented wrong value; nothing real typed.

## Suggested next slices (owner decides)
1. ZS-CLS1: F1 (footer shift on screen change), then 4 interleaved runs at both widths.
2. ZS-UX3: F2, F7, F8, F9, F10 (copy and small layout; owner approves wording).
3. ZS-UX4: F3 and F4 (helper and Done screens shorter), with the owner choosing from mock-ups; F5 and F6 (wide layout and one hero picture) in the same mock-up round.

## Repo change besides the report
`scripts/check.py` (data guard) now skips `.jpg` files under `docs/audit-shots/`: the guard blocks all images, and these are screenshots of the app on the invented fixture, never a backup. `check.py` runs 15 of 15 ok with it.
