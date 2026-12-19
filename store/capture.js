// Real captures for the store and README: the built extension in Chrome, fed the
// made-up chat in demo-chat.md. Nothing here touches perplexity.ai.
import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright-core';
import { parseExport } from '../src/parse.js';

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
  await print.pdf({ path: `${out}/chat.pdf`, format: 'A4', margin: { top: '14mm', bottom: '14mm', left: '15mm', right: '15mm' }, printBackground: false });
  const missing = await feed(demo.replace(/Change `loaves`[\s\S]*?```\n\n---/, '\n\n---'));
  await missing.locator('#side').screenshot({ path: `${out}/side-bad.png` });

  // The panel, on a blank page that answers with the demo chat.
  const { entries } = parseExport(demo);
  await ctx.route('https://www.perplexity.ai/**', (route) => {
    const path = new URL(route.request().url()).pathname;
    if (path.endsWith('/list_ask_threads')) return route.fulfill({ json: route.request().postDataJSON().offset ? [] : [{ uuid: 'demo', slug: 'demo', title: entries[0].question, query_count: entries.length }] });
    if (path.startsWith('/rest/thread/')) return route.fulfill({ json: { entries: entries.map((e, i) => ({ uuid: `d${i}`, query_str: e.question, blocks: [{ intended_usage: 'ask_text_0_markdown', markdown_block: { answer: e.answer } }] })), has_next_page: false, next_cursor: null, thread_metadata: { title: entries[0].question } } });
    return route.fulfill({ contentType: 'text/html', body: '<title>demo</title>' });
  });
  const chat = await ctx.newPage();
  await chat.goto('https://www.perplexity.ai/search/demo');
  await chat.getByRole('button', { name: 'Export', exact: true }).click();
  await Promise.all([chat.waitForEvent('download'), chat.getByRole('button', { name: 'Markdown', exact: true }).click()]);
  await chat.getByText('Complete: all').waitFor();
  await chat.mouse.move(5, 5);
  await chat.evaluate(() => { document.documentElement.style.background = 'transparent'; });
  await chat.locator('#carryout-for-perplexity .box').screenshot({ path: `${out}/panel.png`, omitBackground: true, style: '.box{box-shadow:none!important}' });
} finally { await ctx.close(); rmSync(dir, { recursive: true, force: true }); }
execFileSync('pdftoppm', ['-r', '130', '-png', `${out}/chat.pdf`, `${out}/pdf`]);
