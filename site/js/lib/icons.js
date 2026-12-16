// Inline SVG icons and step pictures (ZS-UX2). Drawn here, built with createElementNS: no files, no outside host,
// no style attributes (the CSP has no 'unsafe-inline'). Colour comes from the page: strokes use currentColor and the
// accent parts use the class "ic-accent" in app.css, so light and dark mode need no new colours.
// Generic shapes only: no logos, no screenshots, nothing drawn from a real backup or chat.
const NS = 'http://www.w3.org/2000/svg';

// Each shape: [tag, attributes, accent?]. All on a 48 by 48 grid.
const SHAPES = {
  phone: [['rect', { x: 14, y: 5, width: 20, height: 38, rx: 4 }], ['path', { d: 'M21 38h6' }, 1]],
  cable: [['rect', { x: 14, y: 5, width: 20, height: 28, rx: 4 }], ['path', { d: 'M24 33v6a5 5 0 0 0 5 5h8' }, 1], ['path', { d: 'M37 40v8' }, 1]],
  finder: [['rect', { x: 5, y: 8, width: 38, height: 32, rx: 4 }], ['path', { d: 'M17 8v32' }], ['path', { d: 'M9 17h4M9 23h4' }], ['path', { d: 'M23 20h14M23 27h10' }, 1]],
  option: [['rect', { x: 5, y: 12, width: 38, height: 24, rx: 4 }], ['circle', { cx: 15, cy: 24, r: 4 }, 1], ['path', { d: 'M24 21h13M24 27h9' }]],
  lock: [['rect', { x: 10, y: 21, width: 28, height: 21, rx: 4 }], ['path', { d: 'M16 21v-6a8 8 0 0 1 16 0v6' }], ['path', { d: 'M24 29v6' }, 1]],
  backup: [['rect', { x: 6, y: 14, width: 36, height: 20, rx: 10 }], ['path', { d: 'M18 24h12M25 19l5 5-5 5' }, 1]],
  manage: [['rect', { x: 8, y: 6, width: 32, height: 36, rx: 4 }], ['path', { d: 'M15 16h18M15 24h18M15 32h10' }, 1]],
  menu: [['rect', { x: 8, y: 6, width: 24, height: 28, rx: 4 }], ['path', { d: 'M14 14h12M14 20h12M14 26h8' }], ['path', { d: 'M30 28l4 14 3-6 6-3z' }, 1]],
  folder: [['path', { d: 'M5 14a3 3 0 0 1 3-3h10l4 5h18a3 3 0 0 1 3 3v17a3 3 0 0 1-3 3H8a3 3 0 0 1-3-3z' }], ['path', { d: 'M5 22h38' }, 1]],
  copy: [['rect', { x: 15, y: 15, width: 26, height: 26, rx: 4 }], ['path', { d: 'M33 9H11a2 2 0 0 0-2 2v22' }, 1]],
  drag: [['rect', { x: 24, y: 24, width: 20, height: 16, rx: 3 }], ['path', { d: 'M5 9l16 16M5 9v10M5 9h10' }, 1]],
  wait: [['circle', { cx: 24, cy: 24, r: 17 }], ['path', { d: 'M24 14v10l7 4' }, 1]],
  pick: [['path', { d: 'M5 14a3 3 0 0 1 3-3h10l4 5h18a3 3 0 0 1 3 3v17a3 3 0 0 1-3 3H8a3 3 0 0 1-3-3z' }], ['path', { d: 'M24 38V24M18 29l6-6 6 6' }, 1]],
  shield: [['path', { d: 'M24 5l15 6v11c0 10-6 17-15 21C15 39 9 32 9 22V11z' }], ['path', { d: 'M17 24l5 5 9-10' }, 1]],
  info: [['circle', { cx: 24, cy: 24, r: 18 }], ['path', { d: 'M24 21v13' }, 1], ['path', { d: 'M24 14v1' }, 1]],
  check: [['circle', { cx: 24, cy: 24, r: 18 }], ['path', { d: 'M15 25l7 7 12-14' }, 1]],
  verify: [['rect', { x: 8, y: 5, width: 32, height: 38, rx: 4 }], ['path', { d: 'M15 17h18M15 25h10' }], ['path', { d: 'M24 34l4 4 8-9' }, 1]],
  space: [['rect', { x: 14, y: 5, width: 20, height: 38, rx: 4 }], ['path', { d: 'M19 14h10M19 20h10M19 26h5' }, 1]],
  calendar: [['rect', { x: 6, y: 10, width: 36, height: 32, rx: 4 }], ['path', { d: 'M6 20h36M16 5v9M32 5v9' }], ['path', { d: 'M15 29h4M23 29h4M31 29h4M15 35h4M23 35h4' }, 1]],
};

/** A decorative icon. `big` makes a step picture; the page text always says the same thing, so it is hidden from readers. */
export function icon(name, big) {
  const svg = document.createElementNS(NS, 'svg');
  svg.setAttribute('viewBox', '0 0 48 48');
  svg.setAttribute('aria-hidden', 'true');
  svg.setAttribute('focusable', 'false');
  svg.setAttribute('class', big ? 'ic ic-big' : 'ic');
  for (const [tag, attrs, accent] of SHAPES[name] || []) {
    const s = document.createElementNS(NS, tag);
    for (const k of Object.keys(attrs)) s.setAttribute(k, String(attrs[k]));
    if (accent) s.setAttribute('class', 'ic-accent');
    svg.append(s);
  }
  return svg;
}

/** A heading with an icon in front of it. */
export function headingWithIcon(tag, text, name) {
  const h = document.createElement(tag);
  h.className = 'with-icon';
  h.append(icon(name), document.createTextNode(text));
  return h;
}

/** A numbered list in which each step has a picture. `steps` is [text, iconName] pairs. */
export function pictureSteps(steps) {
  const ol = document.createElement('ol');
  ol.className = 'steps';
  for (const [text, name] of steps) {
    const li = document.createElement('li');
    const pic = document.createElement('span');
    pic.className = 'step-pic';
    pic.append(icon(name, true));
    const t = document.createElement('span');
    t.className = 'step-text';
    t.textContent = text;
    li.append(pic, t);
    ol.append(li);
  }
  return ol;
}
