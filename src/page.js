// The extension's own tab: prints a chat to PDF, or draws it into PNG images.
import { save } from './save.js';
import { zip } from './zip.js';

const WIDTH = 800;
const SCALE = 2;
const MAX_HEIGHT = 8000; // Canvas sides stay under Chrome's safe 16384 pixels.
const SLACK = 200;
const END = [47, 43, 255];

function show(text) {
  const p = document.createElement('p');
  p.setAttribute('role', 'status');
  p.textContent = text;
  document.body.replaceChildren(p);
}

function printPage(doc) {
  document.head.append(document.importNode(doc.querySelector('style'), true));
  document.body.replaceChildren(...[...doc.body.childNodes].map((n) => document.importNode(n, true)));
  const again = Object.assign(document.createElement('button'), { textContent: 'Save as PDF', onclick: () => print() });
  document.querySelector('nav').before(again);
  requestAnimationFrame(() => setTimeout(() => print(), 0));
}

// Cut between blocks where possible. Slices always touch, so nothing falls in a gap.
export function cuts(bottoms, total, max) {
  const out = [0];
  while (total - out.at(-1) > max) {
    const from = out.at(-1);
    const best = bottoms.filter((b) => b > from + max / 2 && b <= from + max).at(-1);
    out.push(Math.floor(best ?? from + max));
  }
  return [...out, total];
}

async function drawImages(doc, name) {
  const style = document.importNode(doc.querySelector('style'), true);
  document.head.append(style);
  // Always the light theme, with wrapped code so wide lines are not cut off.
  const css = [...style.sheet.cssRules].filter((r) => !(r instanceof CSSMediaRule))
    .map((r) => (r.selectorText === 'body' ? r.cssText.replace(/^body/, '.page') : r.cssText)).join('\n')
    + `\n:root{color-scheme:light}.page{width:${WIDTH}px;max-width:none;margin:0;padding:32px 32px 0}pre{white-space:pre-wrap;overflow:visible}.scroll{overflow:visible}.end{height:12px;margin:32px -32px 0;background:rgb(${END})}`;
  style.textContent = css;
  const page = document.createElement('div');
  page.className = 'page';
  page.append(...[...doc.body.childNodes].map((n) => document.importNode(n, true)));
  page.querySelector('nav').remove();
  page.append(Object.assign(document.createElement('div'), { className: 'end' }));
  document.body.style.margin = 0;
  document.body.replaceChildren(page);
  const top = page.getBoundingClientRect().top;
  const bottoms = [...page.querySelectorAll('section > *, tr, li, pre')].map((n) => n.getBoundingClientRect().bottom - top).sort((a, b) => a - b);
  const total = Math.ceil(page.getBoundingClientRect().height) + SLACK;
  const edges = cuts(bottoms, total, MAX_HEIGHT);
  const xml = new XMLSerializer().serializeToString(page);
  const count = edges.length - 1;
  const images = [];
  for (let i = 0; i < count; i++) {
    show(`Drawing image ${i + 1} of ${count}…`);
    const height = edges[i + 1] - edges[i];
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${WIDTH * SCALE}" height="${height * SCALE}" viewBox="0 ${edges[i]} ${WIDTH} ${height}"><style><![CDATA[${css}]]></style><foreignObject width="${WIDTH}" height="${total}">${xml}</foreignObject></svg>`;
    const img = new Image();
    img.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
    await img.decode();
    let canvas = new OffscreenCanvas(WIDTH * SCALE, height * SCALE);
    let ctx = canvas.getContext('2d');
    ctx.fillStyle = '#fff';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(img, 0, 0);
    if (i === count - 1) {
      // The coloured bar is the last thing on the page. No bar means the end was lost.
      const column = ctx.getImageData(WIDTH, 0, 1, canvas.height).data;
      let y = canvas.height - 1;
      while (y >= 0 && !END.every((c, k) => Math.abs(column[y * 4 + k] - c) < 12)) y--;
      if (y < 0) throw new Error('The picture did not reach the end of the chat.');
      const whole = canvas;
      canvas = new OffscreenCanvas(whole.width, y + 1);
      ctx = canvas.getContext('2d');
      ctx.drawImage(whole, 0, 0);
    }
    images.push(new Uint8Array(await (await canvas.convertToBlob({ type: 'image/png' })).arrayBuffer()));
  }
  if (count === 1) save(new Blob(images, { type: 'image/png' }), `${name}.png`);
  else save(zip(images.map((data, i) => ({ name: `${name}-${String(i + 1).padStart(2, '0')}.png`, data }))), `${name}-images.zip`);
  show(count === 1 ? 'Saved 1 image to your Downloads folder. You can close this tab.' : `Saved ${count} images in a ZIP in your Downloads folder, in reading order. You can close this tab.`);
}

async function run() {
  const key = location.hash.slice(1);
  const { [key]: job } = await chrome.storage.session.get(key);
  if (!job) return show('This export has expired. Go back to the chat and export it again.');
  await chrome.storage.session.remove(key);
  document.title = job.name;
  const doc = new DOMParser().parseFromString(job.html, 'text/html');
  doc.querySelector('button').remove();
  return job.kind === 'image' ? drawImages(doc, job.name) : printPage(doc);
}

if (globalThis.chrome?.storage) run().catch((err) => show(`Nothing was saved. ${err.message}`));
