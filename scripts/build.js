import { build } from 'esbuild';
import { cp, rm } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('..', import.meta.url));
await rm(`${root}dist`, { recursive: true, force: true });
await cp(`${root}static`, `${root}dist`, { recursive: true });
await build({ entryPoints: { content: `${root}src/main.js`, page: `${root}src/page.js`, convert: `${root}src/convert.js` }, outdir: `${root}dist`, bundle: true, format: 'iife', target: 'chrome120', charset: 'utf8' });
console.log('extension built in dist/');
