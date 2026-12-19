// Draws every icon size from the same bag the pages use.
import { build } from 'esbuild';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright-core';

const root = fileURLToPath(new URL('..', import.meta.url));
const { outputFiles } = await build({ entryPoints: [`${root}src/bag.js`], bundle: true, format: 'iife', globalName: 'bag', write: false });
const browser = await chromium.launch({ channel: 'chrome' });
const page = await browser.newPage();
await page.setContent('<style>:root{--bag:#2f2bff;--bag-face:#ffd21f;--bag-tongue:#ff6a4d}body{margin:0}#t{display:grid;place-items:center;background:#ffd21f}svg{display:block}</style><div id="t"></div>');
await page.addScriptTag({ content: outputFiles[0].text });
// Small sizes fill the tile. The store asks for 96px of artwork inside 128.
for (const [size, art, mark] of [[16, 16, 15], [32, 32, 26], [48, 44, 34], [128, 96, 76]]) {
  await page.setViewportSize({ width: size, height: size });
  await page.evaluate(([s, a, m]) => {
    const t = document.querySelector('#t');
    t.style.cssText = `width:${a}px;height:${a}px;margin:${(s - a) / 2}px;border-radius:${a * 0.24}px`;
    const svg = globalThis.bag.drawBag(s === 16 ? 'tiny' : 'smile');
    svg.style.height = `${m}px`;
    t.replaceChildren(svg);
  }, [size, art, mark]);
  await page.screenshot({ path: `${root}static/icons/${size}.png`, omitBackground: true });
}
await browser.close();
