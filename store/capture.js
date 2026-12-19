// Captures for the store and README: the built extension in Chrome, fed demo-chat.md,
// a real chat exported from Perplexity in Comet on 18 December 2026. Nothing here
// touches perplexity.ai. The two pictures of the live site are in store/real.
import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright-core';

const root = fileURLToPath(new URL('..', import.meta.url));
const out = `${root}store/raw`;
mkdirSync(out, { recursive: true });
const dir = mkdtempSync(join(tmpdir(), 'carryout-'));
const demo = readFileSync(`${root}store/demo-chat.md`, 'utf8');
const ctx = await chromium.launchPersistentContext(dir, { channel: 'chrome', viewport: { width: 1280, height: 800 }, deviceScaleFactor: 2, acceptDownloads: true, ignoreDefaultArgs: ['--disable-extensions'], args: ['--enable-unsafe-extension-debugging'] });
const still = (p) => p.evaluate(async () => { await document.fonts.ready; await Promise.all(document.getAnimations().map((a) => a.finished)); });
try {
  const { id } = await (await ctx.browser().newBrowserCDPSession()).send('Extensions.loadUnpacked', { path: `${root}dist` });
  await ctx.addInitScript(() => { if (location.protocol === 'chrome-extension:') window.print = () => { window.printAsked = true; }; });
  const feed = async (text) => {
    const p = await ctx.newPage();
    await p.goto(`chrome-extension://${id}/convert.html`);
    if (text) { await p.locator('#file').setInputFiles({ name: 'chat.md', mimeType: 'text/markdown', buffer: Buffer.from(text) }); await p.getByText('questions found').waitFor(); }
    await still(p);
    return p;
  };
  await (await feed('')).screenshot({ path: `${out}/empty.png` });
  const page = await feed(demo);
  await page.screenshot({ path: `${out}/fed.png` });
  await page.locator('#side').screenshot({ path: `${out}/side-good.png` });
  for (const [kind, ext] of [['Markdown', 'md'], ['HTML', 'html'], ['Text', 'txt'], ['CSV', 'csv'], ['JSON', 'json']]) {
    const [d] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: kind, exact: true }).click()]);
    await d.saveAs(`${out}/chat.${ext}`);
  }
  const image = new Promise((done) => { ctx.once('page', (tab) => tab.once('download', done)); });
  await page.getByRole('button', { name: 'Image', exact: true }).click();
  await (await image).saveAs(`${out}/chat.png`);
  const [print] = await Promise.all([ctx.waitForEvent('page'), page.getByRole('button', { name: 'PDF', exact: true }).click()]);
  await print.waitForFunction(() => window.printAsked);
  await print.pdf({ path: `${out}/chat.pdf`, preferCSSPageSize: true });
  const missing = await feed(demo.replace(/(# It came out flat[^\n]*\n)[\s\S]*$/, '$1'));
  await missing.locator('#side').screenshot({ path: `${out}/side-bad.png` });
} finally { await ctx.close(); rmSync(dir, { recursive: true, force: true }); }
execFileSync('pdftoppm', ['-r', '130', '-png', `${out}/chat.pdf`, `${out}/pdf`]);
