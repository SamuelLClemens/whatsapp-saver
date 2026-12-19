// ZS-D3: the Home picture, "your folder, sorted". One folder, a folder per chat, the media grouped by date inside.
// Drawn here with createElementNS (no file, no style attribute; the CSP has no 'unsafe-inline'). Colours come from
// classes in app.css that read the tokens, so light and dark mode need nothing here. Generic shapes only: the grey
// bars stand for names and dates, so the picture holds no chat name, no file name and nothing from a real backup.
const NS = 'http://www.w3.org/2000/svg';
const FOLDER = 'M5 0H18L23 5H43A5 5 0 0 1 48 10V27A5 5 0 0 1 43 32H5A5 5 0 0 1 0 27V5A5 5 0 0 1 5 0Z';

// Small glyphs on a 38 by 30 tile: p photo, v video, a voice note, d document.
const GLYPH = {
  p: [['circle', { cx: 12, cy: 10, r: 3.2 }], ['path', { d: 'M6 24L15 14L21 20L25 16L32 24Z' }]],
  v: [['path', { d: 'M15 8.5L27 15L15 21.5Z' }]],
  a: [['rect', { x: 8, y: 12, width: 3, height: 6, rx: 1.5 }], ['rect', { x: 13, y: 8, width: 3, height: 14, rx: 1.5 }],
    ['rect', { x: 18, y: 11, width: 3, height: 8, rx: 1.5 }], ['rect', { x: 23, y: 6, width: 3, height: 18, rx: 1.5 }],
    ['rect', { x: 28, y: 12, width: 3, height: 6, rx: 1.5 }]],
  d: [['rect', { x: 11, y: 7, width: 16, height: 3, rx: 1.5 }], ['rect', { x: 11, y: 13, width: 16, height: 3, rx: 1.5 }],
    ['rect', { x: 11, y: 19, width: 10, height: 3, rx: 1.5 }]],
};
const TONE = { p: 'warm', v: 'teal', a: 'teal', d: 'plain' };

// One row per chat folder: top edge, width of its name bar, then date groups as [x, kinds].
const CHATS = [
  [84, 110, [[130, 'ppv'], [280, 'pd'], [384, 'ap']]],
  [188, 86, [[130, 'pv'], [234, 'ppa'], [384, 'dp']]],
  [292, 134, [[130, 'pppv'], [326, 'd'], [384, 'pa']]],
];

function node(parent, tag, attrs, cls) {
  const n = document.createElementNS(NS, tag);
  for (const k of Object.keys(attrs)) n.setAttribute(k, String(attrs[k]));
  if (cls) n.setAttribute('class', cls);
  parent.append(n);
  return n;
}

function tile(parent, x, y, kind) {
  const g = node(parent, 'g', { transform: `translate(${x} ${y})` });
  node(g, 'rect', { x: 0.75, y: 0.75, width: 36.5, height: 28.5, rx: 5 }, 't-' + TONE[kind]);
  const marks = node(g, 'g', {}, 'g-' + TONE[kind]);
  for (const [tag, attrs] of GLYPH[kind]) node(marks, tag, attrs);
}

/** The picture as an inline SVG with a spoken label; its height is reserved by the viewBox, so nothing moves. */
export function folderPicture(label) {
  const svg = document.createElementNS(NS, 'svg');
  svg.setAttribute('viewBox', '0 0 484 394');
  svg.setAttribute('role', 'img');
  svg.setAttribute('aria-label', label);
  svg.setAttribute('focusable', 'false');
  svg.setAttribute('class', 'pic');
  node(svg, 'path', { d: FOLDER, transform: 'translate(14 12)' }, 'f-root');
  node(svg, 'rect', { x: 74, y: 22, width: 150, height: 12, rx: 6 }, 'bar');
  node(svg, 'path', { d: 'M38 52V308' }, 'conn');
  // One photo lifted out, tilted like the photo in the mark, so the picture and the icon tell the same story.
  tile(node(svg, 'g', { transform: 'translate(396 12) rotate(-8 28 22) scale(1.5)' }), 0, 0, 'p');
  for (const [y, w, groups] of CHATS) {
    node(svg, 'path', { d: `M38 ${y + 16}H70` }, 'conn');
    node(svg, 'path', { d: FOLDER, transform: `translate(70 ${y})` }, 'f-chat');
    node(svg, 'rect', { x: 130, y: y + 10, width: w, height: 12, rx: 6 }, 'bar');
    for (const [x, kinds] of groups) {
      node(svg, 'rect', { x, y: y + 40, width: 32, height: 5, rx: 2.5 }, 'bar-s');
      [...kinds].forEach((k, i) => tile(svg, x + 46 * i, y + 52, k));
    }
  }
  return svg;
}
