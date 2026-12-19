import assert from 'node:assert/strict';
import { test } from 'node:test';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { check, createClient, fetchThread, listThreads, threadIdFromPath, toEntry } from '../src/fetch.js';
import { toCsv, toJson, toText } from '../src/formats.js';
import { cuts } from '../src/page.js';
import { parseExport } from '../src/parse.js';
import { fileStem, toHtml, toMarkdown } from '../src/render.js';
import { zip } from '../src/zip.js';
import { OFFICIAL, detailPage, entries, entry } from './fixture.js';

const serve = (all, size) => async (path) => detailPage(all, new URL(path, 'https://x').searchParams.get('cursor'), size);
const answer = (text) => ({ title: 'T', createdAt: '', entries: [{ question: 'q', answer: text, model: '', createdAt: '', sources: [{ title: 'S', url: 'https://s.example/' }] }] });
const ok = { got: 1, problems: [], status: 'complete' };

test('reads every page of a long thread once, in order', async () => {
  const thread = await fetchThread(serve(entries(257), 100), 'x');
  assert.deepEqual(thread.entries.map((e) => e.question), entries(257).map((e) => e.query_str));
  assert.equal(check(thread, 257).status, 'complete');
});

test('stops with an error instead of saving a partial thread', async () => {
  const page = detailPage(entries(3), null);
  await assert.rejects(fetchThread(async () => ({ ...page, has_next_page: true, next_cursor: 'same' }), 'x'), /repeating/);
  let n = 0;
  await assert.rejects(fetchThread(async () => ({ ...page, has_next_page: true, next_cursor: `c${n++}` }), 'x'), /repeating/);
  await assert.rejects(fetchThread(async () => ({ detail: 'changed' }), 'x'), /data format/);
});

test('never calls an export complete when something is missing', async () => {
  const thread = await fetchThread(serve([entry(1), entry(2, { blocks: [] })]), 'x');
  assert.equal(check(thread, 2).status, 'incomplete');
  assert.match(check(thread, 2).problems.join(), /question 2/);
  assert.equal(check({ entries: [{ answer: 'a' }] }, 2).status, 'incomplete');
  assert.equal(check({ entries: [{ answer: 'a' }] }, 0).status, 'unconfirmed');
  assert.equal(check({ entries: [] }, 0).status, 'incomplete');
});

test('a leftover "more" flag at the end is settled by the question count', async () => {
  const thread = await fetchThread(async () => ({ ...detailPage(entries(3), null), has_next_page: true, next_cursor: null }), 'x');
  assert.equal(check(thread, 3).status, 'complete');
  assert.equal(check(thread, 5).status, 'incomplete');
  assert.equal(check(thread, 0).status, 'incomplete');
});

test('joins split answers in order and reads older formats', () => {
  const block = (usage, text) => ({ intended_usage: usage, markdown_block: { answer: text } });
  assert.equal(toEntry({ blocks: [block('ask_text_10_markdown', 'C'), block('ask_text_2_markdown', 'B'), block('ask_text_0_markdown', 'A')] }).answer, 'A\n\nB\n\nC');
  assert.equal(toEntry({ blocks: [block('ask_text_0_markdown', 'short'), block('ask_text', 'the longer whole')] }).answer, 'the longer whole');
  assert.equal(toEntry({ blocks: [{ intended_usage: 'ask_text', markdown_block: { answer: '', chunks: ['a', 'b'] } }] }).answer, 'ab');
  const text = JSON.stringify([{ step_type: 'FINAL', content: { answer: JSON.stringify({ answer: 'old', web_results: [{ name: 'n', url: 'https://n.example' }] }) } }]);
  assert.deepEqual([toEntry({ text }).answer, toEntry({ text }).sources.length], ['old', 1]);
});

test('retries when rate limited, and explains a sign-in problem', async () => {
  const waits = [];
  const replies = [[429, { 'retry-after': '7' }], [503, {}], [200, {}]];
  const request = createClient({ wait: async (ms) => waits.push(ms), fetchFn: async () => { const [status, headers] = replies.shift(); return new Response('{"a":1}', { status, headers }); } });
  assert.deepEqual(await request('/x'), { a: 1 });
  assert.deepEqual(waits, [7000, 2000]);
  await assert.rejects(createClient({ fetchFn: async () => new Response('', { status: 403 }) })('/x'), /signed in/);
});

test('lists all threads and stops if the list repeats', async () => {
  const all = Array.from({ length: 45 }, (_, i) => ({ uuid: `t${i}` }));
  assert.equal((await listThreads(async (_, b) => all.slice(b.offset, b.offset + b.limit))).length, 45);
  assert.equal((await listThreads(async () => all.slice(0, 20))).length, 20);
});

test('finds the thread in the address', () => {
  assert.equal(threadIdFromPath('/search/what-type-Ab.1'), 'what-type-Ab.1');
  assert.equal(threadIdFromPath('/computer/tasks/job-Xy'), 'job-Xy');
  assert.equal(threadIdFromPath('/session/00000000-aaaa-4bbb-8ccc-000000000000'), '00000000-aaaa-4bbb-8ccc-000000000000');
  assert.equal(threadIdFromPath('/some-new-route/abc-Xy'), 'abc-Xy');
  for (const p of ['/', '/library', '/spaces/mine', '/search/new', '/search']) assert.equal(threadIdFromPath(p), null);
});

test('HTML links citations but leaves code alone, and neutralises active content', () => {
  const html = toHtml(answer('See [1][9].\n\n```js\na[1] < 2\n```\n\n<script>alert(1)</script> <img src=x onerror=alert(1)> [x](javascript:alert(1))'), ok, 'https://www.perplexity.ai/search/a');
  assert.match(html, /class="cite" href="https:\/\/s\.example\/"/);
  assert.match(html, /\[9\]/);
  assert.match(html, /a\[1\] &lt; 2/);
  assert.doesNotMatch(html, /<script|<img|href="javascript/i);
});

test('Markdown keeps the answer untouched and quotes every line of the question', () => {
  const thread = answer('Use `x`.\n\n```swift\nlet a = 1\n```');
  thread.entries[0].question = 'line one\n\nline three';
  const md = toMarkdown(thread, ok, 'https://www.perplexity.ai/search/a');
  assert.ok(md.includes(thread.entries[0].answer));
  assert.ok(md.includes('> line one\n>\n> line three'));
});

test('CSV survives commas, quotes and line breaks, and defuses formulas', () => {
  const thread = answer('=SUM(A1)\nline "two", end');
  const py = 'import csv,io,json,sys;print(json.dumps(list(csv.reader(io.StringIO(sys.stdin.buffer.read().decode("utf-8-sig"),newline="")))))';
  const rows = JSON.parse(execFileSync('/usr/bin/python3', ['-I', '-c', py], { input: toCsv(thread, ok), encoding: 'utf8' }));
  assert.equal(rows.length, 2);
  assert.equal(rows[1][2], '\'=SUM(A1)\nline "two", end');
  assert.equal(rows[1][6], 'complete');
});

test('JSON holds the untouched answer and the completeness check', () => {
  const data = JSON.parse(toJson(answer('a **b** [1]'), { got: 1, problems: ['x'], status: 'incomplete' }, 'u'));
  assert.equal(data.messages[0].answer, 'a **b** [1]');
  assert.equal(data.exportCheck.status, 'incomplete');
});

test('text drops the Markdown marks and keeps the content', () => {
  const text = toText(answer('# Head\n\nUse **bold** & `a<b` [site](https://e.example).[1]\n\n1. one\n   - inner *x*\n2. two\n\n| a | b |\n|---|---|\n| 1 | **2** |\n\n```js\nif (a) {\n  b(1 < 2)\n}\n```'), ok, 'u');
  for (const part of ['Head\n', 'Use bold & a<b site (https://e.example).[1]', '1. one\n   - inner x\n2. two', 'a | b\n1 | 2', '    if (a) {\n      b(1 < 2)\n    }']) assert.ok(text.includes(part), `${part}\n---\n${text}`);
  assert.doesNotMatch(text, /\*\*|```|&amp;|&lt;|undefined/);
});

test('image slices touch, stay under the limit and cut between blocks', () => {
  assert.deepEqual(cuts([900, 1500, 2100], 2300, 1000), [0, 900, 1500, 2300]);
  assert.deepEqual(cuts([], 2500, 1000), [0, 1000, 2000, 2500]);
  assert.deepEqual(cuts([50], 80, 1000), [0, 80]);
});

test('reads the Markdown file Perplexity exports', () => {
  const { entries: got, title, warning } = parseExport(OFFICIAL);
  assert.equal(title, 'First question, with a comma');
  assert.deepEqual(got.map((e) => e.question), ['First question, with a comma\nand a second line', 'Second question', 'Third question']);
  assert.match(got[0].answer, /^Answer \*\*one\*\*\.\[1\]\[2\]\n\n---\n\n## A heading after a rule/);
  assert.match(got[0].answer, /# not a question\n---\n\n# still not a question\n```$/);
  assert.deepEqual(got[0].sources, [{ title: 'example.com', url: 'https://www.example.com/a?b=1' }, { title: 'Your Perplexity memory', url: '' }, { title: 'example.org', url: 'https://example.org/c' }]);
  assert.equal(got[1].answer, 'An answer without sources.');
  assert.equal(got[2].sources.length, 1);
  assert.equal(warning, '');
  assert.equal(parseExport(OFFICIAL.replace(/\n/g, '\r\n')).entries.length, 3);
});

test('warns when the source numbers disagree with the questions, and refuses other files', () => {
  assert.match(parseExport(OFFICIAL.replace('# Second question\n\nAn answer without sources.\n\n---\n\n', '')).warning, /question 2/);
  assert.throws(() => parseExport('hello'), /not a Markdown file exported/);
});

test('leaves out the link when the address is unknown', () => {
  const thread = parseExport(OFFICIAL);
  for (const make of [toMarkdown, toHtml, toText]) assert.doesNotMatch(make(thread, ok, ''), /undefined|<>|Open on Perplexity/);
});

test('file names are safe', () => {
  assert.equal(fileStem({ title: '../What/is: "this"? \u65e5\u672c', createdAt: '2026-12-18T12:00:00' }), '2026-12-18-what-is-this-\u65e5\u672c');
  assert.equal(fileStem({ title: '???', createdAt: '' }), 'thread');
});

test('the ZIP opens with the system unzip', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'pplx-'));
  try {
    writeFileSync(join(dir, 'a.zip'), Buffer.from(await zip([{ name: 'markdown/caf\u00e9.md', text: 'h\u00e9llo' }, { name: 'b.md', text: '' }]).arrayBuffer()));
    execFileSync('/usr/bin/unzip', ['-tq', join(dir, 'a.zip')]);
    execFileSync('/usr/bin/ditto', ['-xk', join(dir, 'a.zip'), join(dir, 'out')]);
    assert.equal(readFileSync(join(dir, 'out/markdown/caf\u00e9.md'), 'utf8'), 'h\u00e9llo');
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test('dates a chat by the reader\'s own day, not the UTC day Perplexity sends', () => {
  const zone = process.env.TZ;
  process.env.TZ = 'America/Chicago';
  try {
    const thread = { title: 'Late chat', createdAt: '2026-12-19T00:55:21.313820', entries: [] };
    assert.equal(fileStem(thread), '2026-12-18-late-chat');
    assert.equal(fileStem({ ...thread, createdAt: '2026-12-19T00:55:21.344792+00:00' }), '2026-12-18-late-chat');
    assert.equal(fileStem({ ...thread, createdAt: '2026-12-19' }), '2026-12-19-late-chat');
    assert.equal(fileStem({ ...thread, createdAt: 'soon' }), 'late-chat');
  } finally { if (zone === undefined) delete process.env.TZ; else process.env.TZ = zone; }
});

test('HTML from an answer never becomes live markup, even inside code, kbd or pre tags', () => {
  const hostile = ['<code><img/src=x onerror=alert(1)></code>', '<kbd><svg/onload=alert(1)></kbd>', '<pre><b><iframe src=//x></pre>', 'text <code>\n\n<img src=x onerror=alert(1)>', '- <code><a href="javascript:alert(1)">x</a></code>', '| a |\n|---|\n| <code><img/src=x onerror=alert(1)> |'];
  for (const answer of hostile) {
    const thread = { title: 't', createdAt: '', entries: [{ question: 'q', answer, sources: [], model: '', createdAt: '' }] };
    const html = toHtml(thread, check(thread, 0), '');
    assert.doesNotMatch(html.slice(html.indexOf('class="q"')), /<(img|svg|iframe|script|a href="javascript)/i, answer);
  }
  const plain = { title: 't', createdAt: '', entries: [{ question: 'q', answer: 'Fish &amp; chips, AT&T, 1 < 2', sources: [], model: '', createdAt: '' }] };
  assert.match(toHtml(plain, check(plain, 0), ''), /Fish &amp; chips, AT&amp;T, 1 &lt; 2/);
});
