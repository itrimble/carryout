// The Carryout bag: a takeaway bag that is also a speech bubble. One drawing is
// used for the icon, the page and the panel, so they cannot drift apart.
const NS = 'http://www.w3.org/2000/svg';
const line = { fill: 'none', 'stroke-linecap': 'round', 'stroke-linejoin': 'round' };
const eye = (cx, cy = 132) => ['ellipse', { cx, cy, rx: 10, ry: 14, fill: 'var(--bag-face)' }];
const FACES = {
  smile: [eye(90), eye(150), ['path', { d: 'M86 166q34 34 68 0', ...line, stroke: 'var(--bag-face)', 'stroke-width': 12 }]],
  open: [eye(90, 118), eye(150, 118), ['path', { d: 'M76 144h88c6 0 9 4 8 10-5 30-25 48-52 48s-47-18-52-48c-1-6 2-10 8-10z', fill: 'var(--bag-face)' }], ['path', { d: 'M90 188c6-12 17-18 30-18s24 6 30 18c-8 9-18 14-30 14s-22-5-30-14z', fill: 'var(--bag-tongue)' }]],
  full: [['path', { d: 'M78 134q12-16 24 0M138 134q12-16 24 0', ...line, stroke: 'var(--bag-face)', 'stroke-width': 11 }], ['path', { d: 'M80 158h80c5 0 8 4 7 9-5 22-24 35-47 35s-42-13-47-35c-1-5 2-9 7-9z', fill: 'var(--bag-face)' }]],
  worried: [eye(90), eye(150), ['path', { d: 'M88 184q10-14 21 0t21 0 22 0', ...line, stroke: 'var(--bag-face)', 'stroke-width': 11 }]],
};
// At 16 pixels only the eyes survive.
FACES.tiny = [['path', { d: 'M84 112v44M156 112v44', ...line, stroke: 'var(--bag-face)', 'stroke-width': 34 }]];
const BODY = [
  ['path', { d: 'M80 78V58a40 40 0 0 1 80 0v20', ...line, stroke: 'var(--bag)', 'stroke-width': 18 }],
  ['path', { d: 'M46 72h148c9 0 16 6 17 15l9 121c1 11-7 20-18 20H96l-38 27c-6 4-13 0-13-7v-20h-7c-11 0-19-9-18-20l9-121c1-9 8-15 17-15z', fill: 'var(--bag)' }],
];

const draw = ([tag, attrs]) => {
  const node = document.createElementNS(NS, tag);
  for (const [k, v] of Object.entries(attrs)) node.setAttribute(k, v);
  return node;
};

export function drawBag(face = 'smile') {
  const svg = draw(['svg', { viewBox: '8 4 224 260', 'aria-hidden': 'true', focusable: 'false' }]);
  const look = draw(['g', {}]);
  svg.append(...BODY.map(draw), look);
  svg.wear = (name) => look.replaceChildren(...FACES[name].map(draw));
  svg.wear(face);
  return svg;
}

// A tick and a warning sign differ in outline as well as colour.
const MARKS = {
  good: [['circle', { cx: 12, cy: 12, r: 11, fill: 'currentColor' }], ['path', { d: 'm7 12.5 3.5 3.5L17 9', ...line, stroke: 'var(--mark-cut)', 'stroke-width': 2.6 }]],
  bad: [['path', { d: 'M12 2.5 22.5 21h-21z', fill: 'currentColor', stroke: 'currentColor', 'stroke-width': 2, 'stroke-linejoin': 'round' }], ['path', { d: 'M12 9v5.5M12 18v.1', ...line, stroke: 'var(--mark-cut)', 'stroke-width': 2.4 }]],
};
export function drawMark(kind) {
  const svg = draw(['svg', { viewBox: '0 0 24 24', 'aria-hidden': 'true', focusable: 'false' }]);
  svg.append(...MARKS[kind].map(draw));
  return svg;
}
