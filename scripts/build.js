import { build } from 'esbuild';
import { cp, rm } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('..', import.meta.url));
await rm(`${root}dist`, { recursive: true, force: true });
// Named one by one, so a stray file in static can never ship.
const SHIP = ['manifest.json', 'background.js', 'convert.html', 'convert.css', 'page.html', 'fonts/bagel-fat-one-400-latin.woff2', 'fonts/OFL.txt', ...[16, 32, 48, 128].map((n) => `icons/${n}.png`)];
await Promise.all(SHIP.map((name) => cp(`${root}static/${name}`, `${root}dist/${name}`)));
await build({ entryPoints: { content: `${root}src/main.js`, page: `${root}src/page.js`, convert: `${root}src/convert.js` }, outdir: `${root}dist`, bundle: true, format: 'iife', target: 'chrome120', charset: 'utf8' });
console.log('extension built in dist/');
