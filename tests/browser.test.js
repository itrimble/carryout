import assert from 'node:assert/strict';
import { after, before, beforeEach, test } from 'node:test';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { chromium } from 'playwright-core';
import { OFFICIAL, THREAD, detailPage, entries, entry } from './fixture.js';

const ORIGIN = 'https://www.perplexity.ai';
const SESSION = '00000000-aaaa-4bbb-8ccc-000000000000';
const dir = mkdtempSync(join(tmpdir(), 'pplx-ui-'));
let context;
let extension;
let site;
// Real Chrome with a throwaway profile and the built extension loaded.
before(async () => {
  context = await chromium.launchPersistentContext(join(dir, 'profile'), { channel: 'chrome', acceptDownloads: true, ignoreDefaultArgs: ['--disable-extensions'], args: ['--enable-unsafe-extension-debugging'] });
  const cdp = await context.browser().newBrowserCDPSession();
  extension = await cdp.send('Extensions.loadUnpacked', { path: fileURLToPath(new URL('../dist', import.meta.url)) });
  // Record the print request instead of opening the dialog, so the test can make the PDF itself.
  await context.addInitScript(() => { if (location.protocol === 'chrome-extension:') window.print = () => { window.printAsked = true; }; });
  // Stands in for perplexity.ai. Nothing reaches the real site.
  await context.route(/^https?:/, async (route) => {
    const req = route.request();
    const url = new URL(req.url());
    if (url.origin !== ORIGIN) { site.outside.push(req.url()); return route.abort(); }
    if (url.pathname.endsWith('/list_ask_threads')) {
      const { offset, limit } = req.postDataJSON();
      return route.fulfill({ json: site.threads.slice(offset, offset + limit).map((t) => ({ uuid: t.slug, slug: t.slug, title: t.slug, query_count: t.count ?? t.entries.length })) });
    }
    if (url.pathname.startsWith('/rest/thread/')) {
      const found = site.threads.find((t) => t.slug === decodeURIComponent(url.pathname.split('/').pop()) && !t.gone);
      return found ? route.fulfill({ json: detailPage(found.entries, url.searchParams.get('cursor')) }) : route.fulfill({ status: 404, body: '' });
    }
    return route.fulfill({ contentType: 'text/html', body: '<title>t</title><p>chat</p>', headers: { 'content-security-policy': "default-src 'self'; script-src 'self'; style-src 'self'; require-trusted-types-for 'script'" } });
  });
});
beforeEach(() => { site = { threads: [], outside: [] }; });
after(async () => { await context?.close(); rmSync(dir, { recursive: true, force: true }); });

async function open(path, threads) {
  site.threads = threads;
  const page = await context.newPage();
  await page.goto(ORIGIN + path);
  await page.getByRole('button', { name: 'Export', exact: true }).click();
  return page;
}
async function click(page, name) {
  const [download] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name, exact: true }).click()]);
  const file = join(dir, `${Math.random().toString(36).slice(2)}-${download.suggestedFilename()}`);
  await download.saveAs(file);
  return { file, name: download.suggestedFilename() };
}

test('saves a 130-question chat as Markdown, HTML and PDF', async () => {
  const page = await open(`/search/${THREAD}`, [{ slug: THREAD, entries: entries(130) }]);
  const md = await click(page, 'Markdown');
  const text = readFileSync(md.file, 'utf8');
  assert.equal(md.name, '2026-12-18-can-i-bake-sourdough-this-weekend.md');
  for (let n = 1; n <= 130; n++) assert.ok(text.includes(`> Question number ${n}\n`) && text.includes(`Answer ${n} with **bold**`), `question ${n}`);
  await page.getByText('Complete: all 130 questions').waitFor();
  if (process.env.SHOT_PANEL) await page.screenshot({ path: process.env.SHOT_PANEL });
  const html = await click(page, 'HTML');
  const saved = await context.newPage();
  await saved.goto(pathToFileURL(html.file).href);
  assert.equal(await saved.locator('section table').count(), 130);
  const [print] = await Promise.all([context.waitForEvent('page'), page.getByRole('button', { name: 'PDF', exact: true }).click()]);
  await print.locator('#q130').waitFor();
  assert.match(print.url(), /^chrome-extension:/);
  assert.equal(await print.title(), '2026-12-18-can-i-bake-sourdough-this-weekend');
  assert.equal(await print.locator('section table').count(), 130);
  await print.waitForFunction(() => window.printAsked);
  const pdf = join(dir, 'a.pdf');
  // Ask for landscape with no margins, as a browser can remember from an earlier print.
  await print.pdf({ path: pdf, landscape: true, preferCSSPageSize: true });
  const [, wide, tall] = /\/MediaBox\s*\[\s*0\s+0\s+([\d.]+)\s+([\d.]+)/.exec(readFileSync(pdf, 'latin1'));
  assert.ok(Number(tall) > Number(wide), `expected portrait, got ${wide} x ${tall}`);
  if (process.env.KEEP_PDF) execFileSync('/bin/cp', [pdf, process.env.KEEP_PDF]);
  assert.ok(readFileSync(pdf).length > 50000);
  assert.deepEqual(site.outside, []);
});

test('exports the chat on screen after Perplexity switches chats without a reload', async () => {
  const page = await open(`/search/${THREAD}`, [{ slug: THREAD, entries: entries(1) }, { slug: SESSION, entries: entries(3) }]);
  await page.evaluate((id) => history.pushState({}, '', `/session/${id}`), SESSION);
  const { file } = await click(page, 'Markdown');
  assert.match(readFileSync(file, 'utf8'), /> Question number 3\n/);
  await page.evaluate(() => history.pushState({}, '', '/library'));
  await page.getByRole('button', { name: 'Markdown' }).click();
  await page.getByText('Open a chat first').waitFor();
});

async function image(page, env) {
  const got = new Promise((done) => { context.once('page', (tab) => tab.once('download', done)); });
  await page.getByRole('button', { name: 'Image', exact: true }).click();
  const download = await got;
  const file = process.env[env] || join(dir, download.suggestedFilename());
  await download.saveAs(file);
  return { file, name: download.suggestedFilename() };
}
const pngSize = (bytes) => { assert.equal(bytes.toString('latin1', 1, 4), 'PNG'); return [bytes.readUInt32BE(16), bytes.readUInt32BE(20)]; };

test('saves text, CSV, JSON and one image of a short chat', async () => {
  const page = await open(`/session/${SESSION}`, [{ slug: SESSION, entries: entries(3) }]);
  assert.match(readFileSync((await click(page, 'Text')).file, 'utf8'), /Answer 3 with bold/);
  assert.match((await click(page, 'CSV')).name, /\.csv$/);
  assert.equal(JSON.parse(readFileSync((await click(page, 'JSON')).file, 'utf8')).messages.length, 3);
  const shot = await image(page, 'SHOT_IMAGE');
  assert.match(shot.name, /\.png$/);
  assert.equal(pngSize(readFileSync(shot.file))[0], 1600);
});

test('splits a long chat into several images without running past the limit', async () => {
  const page = await open(`/search/${THREAD}`, [{ slug: THREAD, entries: entries(130) }]);
  const { file, name } = await image(page, 'KEEP_IMAGES');
  assert.match(name, /-images\.zip$/);
  const names = execFileSync('/usr/bin/unzip', ['-Z1', file], { encoding: 'utf8' }).trim().split('\n');
  assert.ok(names.length > 2);
  for (const n of names) {
    const [w, h] = pngSize(execFileSync('/usr/bin/unzip', ['-p', file, n], { maxBuffer: 1e9 }));
    assert.ok(w === 1600 && h <= 16000, `${n} ${w}x${h}`);
  }
});

test('converts the file from Perplexity\'s own export into every format', async () => {
  const page = await context.newPage();
  await page.goto(`chrome-extension://${extension.id}/convert.html`);
  const choose = (text) => page.locator('#file').setInputFiles({ name: 'chat.md', mimeType: 'text/markdown', buffer: Buffer.from(text) });
  await choose('not an export');
  await page.getByText('not a Markdown file exported').waitFor();
  assert.equal(await page.locator('#formats').isVisible(), false);
  await choose(OFFICIAL);
  await page.getByText('3 questions found, each with an answer').waitFor();
  if (process.env.SHOT_CONVERT) await page.screenshot({ path: process.env.SHOT_CONVERT });
  for (const kind of ['Markdown', 'HTML', 'Text', 'CSV', 'JSON']) {
    const text = readFileSync((await click(page, kind)).file, 'utf8');
    assert.ok(['First question', 'Second question', 'Third question', 'without sources', 'example.net'].every((t) => text.includes(t)), kind);
  }
  assert.match((await image(page, 'NO_COPY')).name, /^First-question|^first-question.*\.png$/);
  const [print] = await Promise.all([context.waitForEvent('page'), page.getByRole('button', { name: 'PDF', exact: true }).click()]);
  await print.locator('#q3 table').waitFor();
  await print.waitForFunction(() => window.printAsked);
  assert.deepEqual(site.outside, []);
});

test('the Export button moves above a card in its corner, and back when the card closes', async () => {
  const page = await open(`/search/${THREAD}`, [{ slug: THREAD, entries: entries(1) }]);
  await page.getByRole('button', { name: 'Close', exact: true }).click();
  const pill = page.getByRole('button', { name: 'Export', exact: true });
  const start = await pill.boundingBox();
  // Perplexity's cookie and sign-in cards are fixed in the same corner.
  await page.evaluate(() => {
    const card = document.createElement('div');
    card.id = 'card';
    Object.assign(card.style, { position: 'fixed', right: '8px', bottom: '8px', width: '448px', height: '138px', background: '#ddd' });
    document.body.append(card);
  });
  await page.waitForFunction((y) => document.querySelector('#carryout-for-perplexity').shadowRoot.querySelector('.toggle').getBoundingClientRect().y < y, start.y - 50);
  const [moved, card] = [await pill.boundingBox(), await page.locator('#card').boundingBox()];
  assert.ok(moved.y + moved.height <= card.y, `button ends at ${moved.y + moved.height}, card starts at ${card.y}`);
  await page.locator('#card').evaluate((n) => n.remove());
  await page.waitForFunction((y) => document.querySelector('#carryout-for-perplexity').shadowRoot.querySelector('.toggle').getBoundingClientRect().y === y, start.y);
});

test('keeps the format buttons in place after a chat with a long title is saved', async () => {
  const page = await context.newPage();
  await page.goto(`chrome-extension://${extension.id}/convert.html`);
  const long = `First question ${'about baking a first loaf of sourdough bread '.repeat(8)}`.trim();
  await page.locator('#file').setInputFiles({ name: 'chat.md', mimeType: 'text/markdown', buffer: Buffer.from(OFFICIAL.replace('First question', long)) });
  await page.getByText('3 questions found').waitFor();
  const spot = async () => (await page.getByRole('button', { name: 'JSON', exact: true }).boundingBox()).y;
  const before = await spot();
  await click(page, 'CSV');
  await page.getByText('CSV saved').waitFor();
  assert.equal(await spot(), before);
});

test('a saved HTML file can print but cannot run anything else', async () => {
  const page = await open(`/search/${THREAD}`, [{ slug: THREAD, entries: [entry(1, { blocks: [{ intended_usage: 'ask_text_0_markdown', markdown_block: { answer: 'Hi <code><img/src=x onerror=window.ran=1></code>' } }] })] }]);
  const { file } = await click(page, 'HTML');
  const saved = await context.newPage();
  await saved.addInitScript(() => { window.print = () => { window.printAsked = true; }; });
  await saved.goto(pathToFileURL(file).href);
  assert.equal(await saved.locator('section img').count(), 0);
  const blocked = saved.evaluate(() => new Promise((done) => { document.addEventListener('securitypolicyviolation', (e) => { if (e.effectiveDirective === 'script-src-attr') done(true); }); document.body.insertAdjacentHTML('beforeend', '<button id="bad" onclick="window.ran=1">x</button>'); document.getElementById('bad').click(); setTimeout(() => done(false), 2000); }));
  assert.equal(await blocked, true);
  assert.equal(await saved.evaluate(() => window.ran), undefined);
  await saved.getByRole('button', { name: 'Save as PDF' }).click();
  assert.equal(await saved.evaluate(() => window.printAsked), true);
});

test('takes a file dropped on the bag and shows what it holds', async () => {
  const page = await context.newPage();
  await page.goto(`chrome-extension://${extension.id}/convert.html`);
  const held = await page.evaluateHandle((text) => { const d = new DataTransfer(); d.items.add(new File([text], 'chat.md', { type: 'text/markdown' })); return d; }, OFFICIAL.replace('An answer without sources.', ''));
  // With a type filter, the macOS picker in Comet greyed out valid .md files.
  assert.equal(await page.locator('#file').getAttribute('accept'), null);
  const bag = page.locator('#bag');
  await bag.dispatchEvent('dragover', { dataTransfer: held });
  assert.match(await page.locator('#drop').getAttribute('class'), /over/);
  await bag.dispatchEvent('drop', { dataTransfer: held });
  await page.getByText('No answer text for question 2').waitFor();
  assert.deepEqual(await page.locator('#counts div').evaluateAll((all) => all.map((d) => `${d.querySelector('dd').textContent} ${d.querySelector('dt').textContent}`)), ['3 questions', '2 answers', '4 sources']);
  assert.match(await page.locator('#status').getAttribute('class'), /bad/);
  assert.doesNotMatch(await page.locator('#drop').getAttribute('class') || '', /over/);
});

test('warns on screen and in the file when questions are missing', async () => {
  const page = await open(`/search/${THREAD}`, [{ slug: THREAD, entries: entries(4), count: 6 }]);
  const md = await click(page, 'Markdown');
  assert.match(readFileSync(md.file, 'utf8'), /INCOMPLETE: Perplexity lists 6 questions, but 4 came through/);
  await page.getByText('INCOMPLETE').waitFor();
  await context.grantPermissions(['clipboard-read', 'clipboard-write'], { origin: ORIGIN });
  await page.getByRole('button', { name: 'Copy details' }).click();
  await page.getByRole('button', { name: 'Copied' }).waitFor();
  const copied = await page.evaluate(() => navigator.clipboard.readText());
  assert.match(copied, /ask_text_0_markdown:markdown_block:\d+/);
  assert.doesNotMatch(copied, /Question number|Answer \d|example\.com|Can I bake|first-sourdough/);
});

test('saves all chats to a ZIP and reports the ones that failed', async () => {
  const page = await open('/library', [{ slug: 'a', entries: entries(2) }, { slug: 'b', entries: [entry(1, { blocks: [] })] }, { slug: 'gone', entries: entries(1), gone: true }]);
  const { file, name } = await click(page, 'All my chats (ZIP)');
  const now = new Date();
  const today = [now.getFullYear(), now.getMonth() + 1, now.getDate()].map((n) => String(n).padStart(2, '0')).join('-');
  assert.equal(name, `perplexity-history-${today}.zip`);
  assert.equal(execFileSync('/usr/bin/unzip', ['-Z1', file], { encoding: 'utf8' }).trim().split('\n').length, 5);
  const report = execFileSync('/usr/bin/unzip', ['-p', file, 'export-report.md'], { encoding: 'utf8' });
  assert.match(report, /1 of 3 chats confirmed complete/);
  assert.match(report, /covers the 3 chats Perplexity listed/);
  assert.match(report, /NOT EXPORTED: gone/);
  assert.match(report, /No answer text for question 1/);
});
