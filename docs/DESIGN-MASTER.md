# Zimsaved design master

Merged 2026-12-18 from the design audits, plan, handoff and shared design references listed in section 9. Newest source wins; conflicts are in section 1. Every fact carries a source path. A fact with fewer than three sources, or none, is marked ESTIMATED. Nothing here was measured again in this merge: all figures are quoted from their source.

## 1. Purpose and status

Zimsaved (folder `Whatsapp-saver`) is a free browser tool, with an optional Mac helper script, that copies the media (photos, videos, voice notes, documents) out of a local iPhone Finder backup. No server, nothing uploaded, no account (`docs/PLAN.md` D3, D9). It is a ZimPost tool, shown to invited people (D9, D15), and is not yet online.

Status on 2026-12-18 (`docs/HANDOFF.md`, `docs/AUDIT-2026-12-17.md`):
- Not deployed. Never run on a real backup. All proof is on invented fixtures.
- Last full score: overall 5.9 of 10; Design 6.0, UX 4.8, Code 7.0 (`docs/AUDIT-2026-12-17.md`). Not scored again after ZS-FLOW1 and ZS-SAFE1 (`docs/HANDOFF.md`).
- Shipped since that audit: ZS-FLOW1 (PR 50), ZS-SAFE1 (merged 2026-12-18, PR number in the merge commit).
- Next planned design slice: ZS-DONE1, not started (`docs/PLAN.md`, `docs/HANDOFF.md`).
- No project `DESIGN.md` exists yet. This file is the design brief until one is split out (rule: `memory/design-brief-and-choiceful-libraries.md`).
- The shared plan `reports/design-upgrade-plan-2026-12-18.md` has no Zimsaved section: Zimsaved is not among its seven sites (section 4 of that report), so the design loop of section 3 below has not yet been run on it. UNKNOWN whether the owner wants it added (section 8).

### Conflicts (newest wins)
| Topic | Older | Newer | Used here |
|---|---|---|---|
| Design score | 2026-12-16 audit: 16 of 20 "good"; `docs/SCORE-2026-12-14.md` (via PLAN): C12 visual design 9 | 2026-12-17 audit: C12 visual design 6, "the last score was too generous" | Newer. C12 is 6 until measured again |
| Look signed | PLAN D17 (2026-12-05): "The look is signed as built"; PLAN "Look and tokens": plain, calm, friendly default | 2026-12-17: "could be any product", main AI-slop tell | Both kept. Owner decision 8.5 |
| Footer and page jumps | 2026-12-16 F1: layout shift 0.197 and 0.204 | ZS-FLOW1: worst shift 0.021 in 5 runs | F1 and the 2026-12-17 jump findings are closed in section 5 |
| Test banner | 2026-12-16 F7: shrink to one line, drop the duplicate on Home | PLAN D16, D21: banner stays until the owner approves notice texts | Banner stays; only the shrink is open |
| Audit count | `docs/AUDIT-2026-12-09.md` 20 categories, average 5.70 | 2026-12-17: 16 criteria, 5.9 | Newer scale. Old one is history only |
| Guards count | `docs/audit-2026-12-05.md`: 9 or 10 guards | `docs/HANDOFF.md`: 16 guards | 16 |
| Number of screens | 2026-12-16: 12 screens driven | 2026-12-17: 33 screen states | Different counts of the same app, not a contradiction |

## 2. Brand and visual language

What is decided (all from `docs/PLAN.md` unless stated):
- Name "Zimsaved" on every screen (D11). The word "WhatsApp" leaves the tool's own names (D19); one plain line says what it reads. Every screen and the helper page show "Not affiliated with or endorsed by WhatsApp or Meta" (D12).
- Voice: calm, plain, honest. "What it cannot do" is on the first page (`docs/DESIGN-AUDIT-2026-12-16.md`, "What works well"). Worth keeping per `docs/AUDIT-2026-12-17.md`: calm wording, clear errors, dark theme, honest limits.
- Promise: nothing leaves the computer; CSP `connect-src 'self'`; 0 outside requests in the measured runs (`docs/DESIGN-AUDIT-2026-12-16.md`, `docs/AUDIT-2026-12-17.md`).
- No pressure patterns: 0 countdowns, streaks, counters, upsell, account, cookie banner or analytics (`docs/DESIGN-AUDIT-2026-12-16.md`). Streaks and scores would clash with the promise.
- Maker line: recommended "A ZimPost tool" (`docs/HANDOFF.md`, open decision 4).

Tokens (`site/css/tokens.css`, all values live there; app CSS has no raw colour):
| Token group | Value read |
|---|---|
| Light | bg `#fafaf7`, surface `#ffffff`, text `#1c1f1e`, muted `#55605d`, accent teal `#0f766e`, focus `#0b5bd3` |
| Dark | bg `#121615`, surface `#1b2120`, text `#eef2f0`, accent `#4fd1c5` with dark text `#06201d` (a real dark set, not an inversion) |
| Type | system font stack; sizes 0.9375, 1.125, 1.5, 2 rem; line height 1.55 |
| Space and shape | 0.25 to 2.5 rem scale, radius 0.75 rem, tap size 3 rem (48 px), measure 40 rem |
| Icons | one drawn line set in `icons.js`; no emoji as icons |

Measured quality of the look (`docs/DESIGN-AUDIT-2026-12-16.md`): 0 contrast fails in 60 states (min 5.23 light, 7.73 dark), focus ring 3 px (5.82 light, 8.73 dark), 0 taps under 44 px, one h1 per screen, safe-area padding 47 and 34 px honoured.

Weakness (`docs/AUDIT-2026-12-17.md`, AI-slop list): teal, system type and bordered boxes; "remove the name and nothing is left to recognise". Interchangeable boxes on Done, Helper and Home. Same 80-word Terminal paragraph repeated. Everything the same weight on Done. Not found: gradient hero, emoji as design, mixed shadows, invented numbers.

Hard limits on any redesign: no outside hosts, fonts or scripts (`CLAUDE.md` line 19, CSP); self-host anything needed; no dependency without a maintenance, licence and weight check (`reports/ui-libraries-lessons-2026-12-17.md`); keep the "Test version" banner until D21; no legal wording invented (Omer Hanegbi or Omri Siri).

## 3. Method

Standing method for every site slice (`reports/design-upgrade-plan-2026-12-18.md` section 3; `memory/design-loop-fresh-critic.md`). The owner approved "plan plus first brief" on 2026-12-18, not each rule; marked as such in that memory note.

1. Read this file, `docs/DESIGN-CHECKLIST.md` (see note below), `reports/design-leaders-2026-12-10.md`.
2. Evidence audit on the real screen at 1440 and 375 px; mark each problem CONFIRMED, SUSPECTED or UNTESTED. Zimsaved already has one (sections 5 and 9), so do not audit again.
3. Leaders as the model (owner rule 2026-12-10, `memory/design-model-best-designed-sites.md`): name the leaders, at least 3 independent sources each, say what was taken and what was not copied.
4. Three truly different directions from three isolated subagents (Sonnet, medium), each a rendered screenshot of the same real page, each naming its leader. Pick by fit to the main task, put the three pictures on the owner desk with a recommended one, keep building the recommended one unless the owner picks another.
5. Build the main journey first, with every state: loading, empty, error, success.
6. A fresh-context critic that did not build it scores screenshots at 1440 and 375 against the scorecard below and answers: "What makes this look machine-made first?" and "Which one change helps the user most?" At most 3 rounds. "All tests passed" is not proof.
7. Pass is 85 of 100 or more and no serious fault in the main journey. Under 85 after the rounds: stop and report (Zimpost precedent: owner allowed shipping at 74.5 after two small fixes, with the card-grid rework as its own later slice; `reports/design-upgrade-plan-2026-12-18.md` section 6).
8. Record the lesson in this file, section 6.

Scorecard (0 to 5 each, weight): finish the main task 20; easy to understand 15; looks like itself 15; organised around the user 10; controls, feedback, motion 10; phone at 375 px 10; accessibility 5; speed 5; trust 5; reliability 5. An unchecked line scores 0. A working tool, not proof that users like it.

Leaders in use (sources in `reports/design-leaders-2026-12-10.md`, opened there with 3 or more sources):
- General: GOV.UK (one main action, plain words, 17 to 19 px body, 5 px spacing base, 44 px targets). Duolingo and Headspace for brief first run and skippable onboarding. NN/g: progressive disclosure at most 2 levels, empty states that teach.
- The product's own field, read 2026-12-16 and 2026-12-17: iMazing (named company, support link, real step pictures, update date; its WhatsApp page returned 404 on 2026-12-16 so only its export guide and security page were read on 2026-12-17), iPhone Backup Extractor (single clear primary button), CopyTrans Photo (promise and proof in one line near the button; its pressure framing is not taken). These are in `docs/DESIGN-AUDIT-2026-12-16.md` and `docs/AUDIT-2026-12-17.md`; the field leaders have fewer than 3 independent design sources, so they are ESTIMATED as design models.
- Taken from them: one primary button; promise and proof near it ("verified byte for byte"); named maker and contact; real pictures. Not taken: free-tier limits, hostage framing, "trusted by" claims, upsells, color of down in red.

Checklist note: `/Users/zim/Claude Code/docs/DESIGN-CHECKLIST.md` is the Nomadic Almanac checklist (its brand is the dark retro cartographic look and its section 5 is Almanac specific). Zimsaved uses sections 1 to 4 and 6 only: states, contrast, spacing, type, motion, copy, five technical dimensions scored 0 to 4, finding tags P0 to P3, habits to avoid. Items about `NA_LS`, CSP line in `index.html` and `bump_version.py` do not apply here.

Proof rules (global `CLAUDE.md`): real rendered screen, 375 px included, headless Chrome over CDP; parse-check JS; layout-shift limit 0.1 is already in `tools/flow-test/run-flow1.py`.

## 4. Per-screen and per-feature decisions

Screens live in `site/js/screens/` (`home`, `guide`, `pick`, `progress`, `done`, `free`, `helper`, `notfound`) with all text in `site/js/strings.js` (guard `strings`).

| Screen | Decision or state | Source |
|---|---|---|
| Whole app | Router opens every screen at the top, sets the title from the heading, asks before leaving a running save (`session.askLeave`, native `<dialog>`). Shipped ZS-FLOW1 | `docs/PLAN.md` ZS-FLOW1 as built; `site/js/app.js` |
| Home | First action within the first screen (under 800 px target set in ZS-UX1). Open: privacy card holds an 82-word Terminal paragraph (F2); duplicate "test version" line (F7); no picture of what you get, no maker. Primary button at y about 500 to 548 of 812 at 375 px | `docs/DESIGN-AUDIT-2026-12-16.md` F2, F6, F7; `docs/AUDIT-2026-12-17.md` |
| Home, buttons | Keep one clear primary. Make the helper route a text link under the buttons (less common path) | `docs/DESIGN-AUDIT-2026-12-16.md` F10 |
| Home on a phone | Say a Mac is needed on Home, not inside the guide. Shipped ZS-FLOW1 | `docs/AUDIT-2026-12-17.md` heuristic 5; `docs/PLAN.md` |
| Guide | 10 steps; numbers restart three times; numbers touch headings; generic drawings, not the real Finder window; no update date. Direction: one run of numbers, real Finder pictures | `docs/AUDIT-2026-12-17.md`; `docs/PLAN.md` "Later" list |
| Pick | Clear errors for wrong folder, empty folder, broken backup, wrong password. Missing: "show password" control. Space is kept for the password box (ZS-FLOW1) | `docs/AUDIT-2026-12-17.md`; `docs/PLAN.md` |
| Choose (progress screen) | Five kinds only: no chat, no date, no preview. Direction: choose by chat and by date with small previews. Says saved copies have no password (ZS-SAFE1). Read errors have their own messages (ZS-FLOW1) | `docs/AUDIT-2026-12-17.md`; `docs/PLAN.md` |
| Saving | Two counters can differ ("Handled 27 of 228" vs "35 of 228"); no time left. One counter planned in ZS-DONE1. Back or leaving during a save now asks first | `docs/AUDIT-2026-12-17.md`; `docs/HANDOFF.md` |
| Done | 3,334 px tall at 375, 435 words, eight equal boxes, no single main thing, heading in a thick blue field-like frame, "Check your copy" told twice, Terminal paragraph again. Strongest trust fact (byte for byte) sits in the second card. Direction: one success card (count, verified, Open folder button), fold the rest | `docs/DESIGN-AUDIT-2026-12-16.md` F4, F9; `docs/AUDIT-2026-12-17.md` |
| Done, buttons | Shorten two wrapping labels: "Free-up guide", "Reminder file" | `docs/DESIGN-AUDIT-2026-12-16.md` F9 |
| Free up the phone | Page says its steps "have not been published"; wording is with counsel. Opens at the top (ZS-FLOW1). Shown only after the copy check passes (ZS-DEL2) | `docs/AUDIT-2026-12-17.md` C7; `docs/PLAN.md` ZS-DEL2 |
| Mac helper | 6,810 px, 951 to 1,002 words, 11 headings, 14 controls at 375; a command breaks mid-word; the not-recommended route had the only filled button. Done in ZS-SAFE1: sends people with a password to the browser tool first; card "put the settings back". Open: cut to one route and half the words; collapsible Route B; fingerprints and `$TMPDIR` language | `docs/DESIGN-AUDIT-2026-12-16.md` F3; `docs/AUDIT-2026-12-17.md`; `docs/HANDOFF.md` |
| Not found | Good wording, only a plain link. Half-met "empty states" point | `docs/AUDIT-2026-12-17.md` C12 points |
| Update bar | Never reloads over typed input; proved 95 of 95 locally. Not proven on a phone | `docs/UPDATE-PROOF-2026-12-16.md` (cited in PLAN), `docs/AUDIT-2026-12-17.md` C5 |
| Test banner | 70.5 px at 375 on every screen (8.7% of 812). Required until D21. Sits outside a landmark (axe) | `docs/DESIGN-AUDIT-2026-12-16.md` F7; `docs/AUDIT-2026-12-17.md` C2 |
| Wide screens | Column 608 px of 1440 leaves 832 px empty; buttons in ragged rows of two and one. Direction: equal-width stacked buttons, or two columns with a "what happens" picture | `docs/DESIGN-AUDIT-2026-12-16.md` F5; `docs/AUDIT-2026-12-17.md` |
| Languages | English only; 215 strings in one file, about 38 sentence pieces joined in code; no right-to-left. Owner chose 7 languages on 2026-12-17 | `docs/PLAN.md` ZS-I18N-A; `docs/AUDIT-2026-12-17.md` C8 |
| Dark theme and 200% text | Real dark set; 0 overflow at 320 px and at 200% text on Home, Guide, Pick, Helper | `docs/DESIGN-AUDIT-2026-12-16.md` |
| Engagement | Done offers three next steps and a calendar reminder file. No streaks, no reward gimmicks. A quiet "saved and checked" moment is allowed, a pressure loop is not | `docs/DESIGN-AUDIT-2026-12-16.md` emotional read |

Emotional read (observation only, never tested on people; `docs/DESIGN-AUDIT-2026-12-16.md`): the person wants memories safe and room on the phone. Friction in order: Finder backup (hours), possible copy to Desktop, a backup password they may not remember, choose kinds, empty output folder, wait. Anxiety points: test banner, a password with no recovery, a full copy of the phone left on the Desktop, Terminal. Strongest trust asset: "Nothing leaves your device" and the byte-for-byte check. Weakest: the plain look and the banner.

## 5. Open audit findings, ranked

Ranked by user impact then effort, newest evidence first. Status as of `docs/HANDOFF.md` 2026-12-18.

| Rank | Finding | Status | Source |
|---|---|---|---|
| 1 | Never run on a real iPhone backup; every proof is invented files | Open, owner (ZS-REAL) | `docs/AUDIT-2026-12-17.md` worst five |
| 2 | Not online; speed, headers, updates proven only locally | Open, owner (ZS-DEPLOY) | same |
| 3 | No maker, no contact, look could be any product, six claims stated as fact | Claims hedged in ZS-SAFE1 (0 `gap` rows); maker and look open | `docs/AUDIT-2026-12-17.md`; `docs/CLAIMS.md` via PLAN |
| 4 | Done screen: 3,334 px, eight equal boxes, no success moment, repeated text | Open, ZS-DONE1 next | `docs/AUDIT-2026-12-17.md`; F4 |
| 5 | Saving: two counters disagree, no time left | Open, ZS-DONE1 | `docs/HANDOFF.md` |
| 6 | Helper page very long, two routes, Terminal wording | Partly done in ZS-SAFE1; cut to one route open | F3; `docs/HANDOFF.md` |
| 7 | Wide layout: 608 px column, ragged buttons, no hero picture | Open | F5, F6 |
| 8 | Home privacy card 82-word Terminal paragraph; "test version" said twice; banner 70.5 px | Open (banner stays by D21) | F2, F7 |
| 9 | Guide: restart numbers, numbers touch headings, no real Finder pictures | Open | `docs/AUDIT-2026-12-17.md` |
| 10 | Footer starts below the first window; folder screen has about one empty window above it | Open, small | `docs/HANDOFF.md` |
| 11 | Choose lacks chat, date, preview; no "show password" | Open, large | `docs/AUDIT-2026-12-17.md` |
| 12 | Translations: about 38 sentence pieces, no right-to-left layout | Open, ZS-I18N-B | `docs/AUDIT-2026-12-17.md` C8 |
| 13 | No page description for search; low | Open | `docs/AUDIT-2026-12-17.md` |
| 14 | `helper/save-media.sh` does not match the new safety words (I30) | Fixed 2026-12-24 | `docs/HANDOFF.md` |
| 15 | Watch: layout shift 0.267 on Choose at 375 in 1 of 7 loaded runs, 0 in rerun (I31) | Watch only | `docs/HANDOFF.md` |

Closed (do not repeat): footer and page jumps 0.197, 0.204, 0.301 (ZS-FLOW1, worst 0.021); scroll kept on Back; titles identical on every screen (15 titles now); Back during a save stopped it silently; "No chat media found" for any read error; selector `app_input_textarea` in `strings.js`; no word that saved copies have no password; helper never said to turn settings back (ZS-SAFE1); older: contrast, names and labels, taps under 44 px, focus ring, reflow (`docs/AUDIT-2026-12-09.md`, `docs/DESIGN-AUDIT-2026-12-16.md`; held in re-measurement).

Not measured, so UNKNOWN: Lighthouse on a live host, VoiceOver, real iPhone, real network, Safari, Firefox, Windows, a long real copy, mid-save screen during a long run (`docs/DESIGN-AUDIT-2026-12-16.md`, `docs/AUDIT-2026-12-17.md`). Lighthouse 100 on 10 of 10 local runs and axe 0 A or AA errors on 33 states are local only (`docs/AUDIT-2026-12-17.md`), held at 7 by its own rule.

Score reference (2026-12-17, `docs/AUDIT-2026-12-17.md`): C6 layout 5, C11 UX task flow 5, C12 visual design 6, C15 engagement 6, C16 trust 6, C2 accessibility 7 (local), C8 translations 2, C7 content live 3. C12 ten points: met type scale, contrast, icon style, touch feedback; half met empty states, loading states, same look everywhere (three card styles plus the password box), spacing rhythm; not met colour hierarchy on the helper page (since changed by ZS-SAFE1, not rechecked), alignment at 1440.

## 6. Skills and knowledge learned

Method lessons (from `reports/design-upgrade-plan-2026-12-18.md` section 1, taken from one video, so ESTIMATED under the 3-source rule):
- A builder is poor at checking its own work. A fresh-context critic on real screenshots finds more.
- Three isolated directions avoid one template. Cap builder and critic rounds at 3.
- The video's quoted error-detection numbers (42% alone, 56% with a second model; 173 of 342, 194 with a second reviewer) rest on one source each.
- The outside "Council" skill is not installed (owner, 2026-12-18); use the in-house "council this" rule and the critic loop.
- A pasted outside audit can be wrong about which site it saw (it confused zimpost.com with a Zimbabwe postal service). Audit the rendered page, not page text.

Library lessons (`reports/ui-libraries-lessons-2026-12-17.md`, one video, ESTIMATED):
- A short written design system an agent reads first beats ad hoc prompting.
- Name the exact native part: `<dialog>`, `popover`, `<details>`. ZS-FLOW1 already used a native `<dialog>` for the leave warning.
- Before any dependency: last release, licence, weight, native alternative first. Zimsaved has 0 dependencies and 4,220 lines, largest file 477 (`docs/AUDIT-2026-12-17.md`); keep it so.
- No MCP connector or outside component gallery without the owner's decision. At most one quiet motion touch per page.

Zimsaved-specific lessons:
- A past score was too generous because nobody checked where a page opens, scroll position, or ragged buttons. Test on real clicks, not on a loaded page (`docs/AUDIT-2026-12-17.md`).
- A layout-shift test must count the half second after a click that the browser's own measure leaves out (`docs/PLAN.md` ZS-FLOW1 measured).
- Contrast and tap checks: count a checkbox by its whole label; script false positives (five "unnamed" checkboxes) exist (`docs/DESIGN-AUDIT-2026-12-16.md`).
- Local results are held at 7 until a live address exists (`docs/AUDIT-2026-12-17.md`).
- A stand-in for a real Apple tool proves the code path, not the real format (`docs/PLAN.md` ZS-SYN).
- Honest copy beats reassurance. A hedge makes a claim honest, it does not prove it (`docs/HANDOFF.md`).
- Plain-words rule for the non-technical owner and user: one small step per message, an exact link, a what-goes-where table (global `CLAUDE.md` section 10).
- The `parse` guard once missed syntax errors in modules (I29, fixed 2026-12-24): `node --check FILE.js` returns 0 for a broken module.
- Product note: Zimsaved is a media saver, not a contact saver, and has no server, so "talks only to our own server" is not how it works; the promise is that nothing leaves the computer (`docs/AUDIT-2026-12-17.md`; related rule in `memory/device-talks-only-to-our-server.md`, index only).

## 7. Plan: ordered slices

One slice per session, branch and PR, local guards first, one push (global `CLAUDE.md` sections 5 and 5b). Done-criteria are quoted from `docs/PLAN.md` unless marked PROPOSED.

| Order | Id | Status | Goal | Done when |
|---|---|---|---|---|
| 1 | ZS-FLOW1 | Shipped 2026-12-17 (PR 50) | Main path holds together | 202 of 202 checks in 5 runs, worst shift 0.021, 15 titles, scroll 0 on arrival |
| 2 | ZS-SAFE1 | Shipped 2026-12-18 | Honest safety words, six claims hedged | `docs/CLAIMS.md` 0 `gap` rows; 164 of 164 in 3 runs; sentences on screen at 375 px |
| 3 | ZS-DONE1 | Next, not started | A real finish: one success moment with one main action; Terminal paragraph and "Check your copy" told once; one counter while saving; no field-like frame on headings; guide numbers clear of text; wider desktop layout | Done at 375 px under 2,000 px tall (3,334 now) with one filled button; one counter on Saving; C12 at 8 or more by the ten points. Out of scope: new languages, maker name, ZS-DEPLOY |
| 4 | ZS-UX3 (name from `docs/DESIGN-AUDIT-2026-12-16.md` "Suggested next slices"; not in `docs/PLAN.md`) | Partly overtaken | Copy and small layout: F2, F7, F8 (done), F9, F10; owner approves wording | Each finding measured again. F8 and part of F7 are done |
| 5 | ZS-DESIGN2 (PROPOSED id, not in PLAN) | Not started, needs owner yes (8.1) | Run the section 3 loop on Home or Done: three isolated directions, recommended one built, fresh critic | Critic scores 85 or more at 1440 and 375, three pictures on the owner desk, lesson added to section 6. Models: iMazing, GOV.UK |
| 6 | Helper cut to one route (PROPOSED id; in PLAN "Later") | Not started | Half the words, Route B collapsed, one filled button on the recommended route | Helper at 375 px under half of 6,810 px (ESTIMATED target); a11y 228 of 228 or more |
| 7 | Real Finder pictures and one run of numbers in the guide, "show password", page description | Not started | In PLAN "Later" | Guide numbers run once; pictures match Finder |
| 8 | Choose by chat and by date with previews | Not started, large | In PLAN "Later" | Needs its own design round (section 3) |
| 9 | ZS-I18N-B | Not started, large | Whole sentences, right-to-left, then 6 more languages | No sentence piece joined in code; native readers later |
| 10 | ZS-XBROWSER | Held | WebKit and Firefox, Lighthouse in CI | Needs owner yes on a CI-only tool (8.6) |
| Owner | ZS-REAL, ZS-DEPLOY, ZS-NOTICES, ZS-DEL2, ZS-O-WHO | Waiting | Real run, hosting, wording, maker | `docs/HANDOFF.md` open decisions |

Guards before any push: `python3 scripts/check.py` (18 guards), `tools/flow-test/run-flow1.py`, `tools/flow-test/run-chrome.py`, accessibility run (228). Local first; CI minutes cost money on a private repo.

Ceiling without the owner: about 7 on C4, C6, C7, C9, C14, C16; 9 on C13; a 9 everywhere is not reachable without ZS-REAL, ZS-DEPLOY and ZS-NOTICES (`docs/PLAN.md`, ESTIMATED).

Standard brief tail for any Zimsaved design session (global `CLAUDE.md` section 2b): Sonnet medium, one slice, own worktree and branch, never main, stage named files, merge own PR on green, no outside sessions, owner questions to the OWNER DESK file, no secrets, no em dashes, verify at 375 px, handoff at 150k tokens.

## 8. Open owner decisions

| No | Decision | Recommended | Source |
|---|---|---|---|
| 8.1 | Add Zimsaved to the shared design plan and run the three-direction loop on it | Yes, after ZS-DONE1, on Home | This merge; `reports/design-upgrade-plan-2026-12-18.md` section 4 |
| 8.2 | First run on the owner's own backup (U1 to U6, U8) | First of all | `docs/HANDOFF.md` 1 |
| 8.3 | Cloudflare Pages and subdomain | `zimsaved.zimpost.com` | `docs/HANDOFF.md` 2; `docs/WALKTHROUGH-DEPLOY.md` |
| 8.4 | Notice texts and counsel wording (D21, ZT-1 to ZT-4, ZS-O-WORDS) | Questions only; legal items go to Omer Hanegbi or Omri Siri | `docs/HANDOFF.md` 3 |
| 8.5 | Maker name and contact on the site; a distinct look beyond teal and boxes (D17 signed the look as built, the 2026-12-17 audit says it is generic) | "A ZimPost tool"; a new look only through 8.1 | `docs/HANDOFF.md` 4; `docs/AUDIT-2026-12-17.md` |
| 8.6 | CI-only test tool (ZS-XBROWSER); deleting old worktrees and merged branches | Owner approves a list first | `docs/HANDOFF.md` 5 |
| 8.7 | Shorten the test banner to one line, since it must stay | Yes | F7 |
| 8.8 | Choose by chat and date, helper to one route: order against ZS-DONE1 | After ZS-DONE1 | `docs/AUDIT-2026-12-17.md` top ten |

## 9. Source index

Every path below was read in this merge (head or grep only where noted). None was deleted or changed.

Project, `/Users/zim/Claude Code/Whatsapp-saver/`:
- `docs/DESIGN-AUDIT-2026-12-16.md` (read in full): design and UX audit, 16 of 20, findings F1 to F10, leaders, emotional read, screenshots in `docs/audit-shots/`.
- `docs/AUDIT-2026-12-17.md` (read in full): 16-criterion score 5.9, design, use and code audits, worst five, top ten fixes.
- `docs/AUDIT-2026-12-09.md` (read in full): 20-category audit and plan, history only.
- `docs/audit-2026-12-05.md` (read in full): first light audit, history only.
- `docs/PLAN.md` (read: decisions, look and tokens, plan-to-reach-9 and 2026-12-17 slices; other parts by heading only).
- `docs/HANDOFF.md` (read in full, 2026-12-18).
- `site/css/tokens.css` (first 50 lines), `site/js/screens/` (file list), `CLAUDE.md` (grep for look and design only).
- Cited by these sources but not opened here: `docs/SCORE-2026-12-14.md`, `docs/MEASURE-2026-12-14.md`, `docs/CLAIMS.md`, `docs/UPDATE-PROOF-2026-12-16.md`, `docs/WALKTHROUGH-DEPLOY.md`, `docs/names.md`, `docs/IDEAS.md`. Figures from them are second-hand.
- No `DESIGN*.md` existed in the project at merge time (`ls` of `docs/` and the project root).

Shared, `/Users/zim/Claude Code/`:
- `reports/design-upgrade-plan-2026-12-18.md` (read sections 1 to 4 and 6; briefs 5 to 5f are other sites and were skipped; grep for Zimsaved found none).
- `reports/design-leaders-2026-12-10.md` (read in full).
- `reports/ui-libraries-lessons-2026-12-17.md` (read in full).
- `docs/DESIGN-CHECKLIST.md` (read in full; Almanac-specific, see section 3 note).

Memory, `/Users/zim/.claude/projects/-Users-zim-Claude-Code/memory/`:
- `design-brief-and-choiceful-libraries.md`, `design-loop-fresh-critic.md`, `design-model-best-designed-sites.md` (read in full).

Rules cited from `/Users/zim/.claude/CLAUDE.md` (sections 2b, 5, 5b, 10) and `docs/PLAN.md` D-numbers. No secrets or personal data are in this file; the repository path and the legal contacts named are from the sources.
