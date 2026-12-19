import { drawBag, drawMark } from './bag.js';
import { check, createClient, fetchThread, listThreads, sameThread, threadIdFromPath } from './fetch.js';
import { FILES } from './formats.js';
import { MENU } from './menu.js';
import { day, fileStem, statusLine, toHtml, toMarkdown } from './render.js';
import { save } from './save.js';
import { zip } from './zip.js';

const PAUSE_MS = 400;
const COUNT_PAGES = 5;
const EDGE = 20;
const CSS = `
:host{color-scheme:light;--bag:#2f2bff;--bag-face:#ffd21f;--bag-tongue:#ff6a4d;--paper:#fff;--ink:#17134a;--ink-2:#55517d;--soft:#eeedff;--over:#dcdaff;--key:#2f2bff;--on-key:#fff;--key-over:#1a16c9;--mark-cut:#fff}
@media (prefers-color-scheme:dark){:host{color-scheme:dark;--paper:#1d1950;--ink:#fff;--ink-2:#c9c5f2;--soft:#322d74;--over:#423c8f;--key:#ffd21f;--on-key:#17134a;--key-over:#ffe36b;--mark-cut:#17134a}}
*{box-sizing:border-box}[hidden]{display:none!important}
.wrap{position:fixed;right:20px;bottom:20px;z-index:2147483647;display:flex;flex-direction:column;align-items:flex-end;gap:10px;font:14px/1.45 system-ui,sans-serif;color:var(--ink)}
.box{width:328px;max-height:calc(100vh - 96px);overflow:auto;border-radius:20px;background:var(--paper);box-shadow:0 14px 44px #17134a52}
.head{display:flex;align-items:center;gap:12px;padding:14px 18px;background:#ffd21f;color:#17134a}.head svg{width:44px;flex:none;--bag:#2f2bff;--bag-face:#ffd21f}
h2{font:800 21px/1.15 ui-rounded,system-ui,sans-serif;margin:0}.body{padding:14px 18px 18px}
h3{font-size:13px;font-weight:600;margin:12px 0 6px;color:var(--ink-2)}h3:first-child{margin-top:0}
button{font:700 15px/1.3 ui-rounded,system-ui,sans-serif;padding:10px 8px;border:0;border-radius:12px;background:var(--soft);color:var(--ink);cursor:pointer}
.row{display:grid;grid-auto-flow:column;grid-auto-columns:1fr;gap:8px}.body>button{width:100%;margin-top:14px}
button:hover{background:var(--over)}button:focus-visible{outline:3px solid var(--key);outline-offset:2px}button:disabled{opacity:.5;cursor:default}
.all{background:var(--key);color:var(--on-key)}.all:hover{background:var(--key-over)}
.toggle{display:flex;align-items:center;gap:8px;padding:9px 18px 9px 12px;border-radius:999px;font-size:16px;background:#ffd21f;color:#17134a;box-shadow:0 6px 20px #17134a47}.toggle:hover{background:#ffe04f}.toggle:focus-visible{outline-color:#2f2bff}.toggle svg{width:24px;--bag:#2f2bff;--bag-face:#ffd21f}
p{display:flex;gap:8px;align-items:flex-start;margin:14px 0 0;overflow-wrap:anywhere;font-weight:600}p:empty{display:none}p svg{flex:none;width:20px;color:var(--key)}
p.bad{padding:10px 12px;border-radius:12px;background:#17134a;color:#fff;--mark-cut:#17134a}p.bad svg{color:#ffd21f}
@media (prefers-color-scheme:dark){p.bad{background:#fff;color:#17134a;--mark-cut:#fff}p.bad svg{color:#17134a}}`;

function makeUi() {
  const host = document.createElement('div');
  host.id = 'carryout-for-perplexity';
  const root = host.attachShadow({ mode: 'open' });
  const sheet = new CSSStyleSheet();
  sheet.replaceSync(CSS);
  root.adoptedStyleSheets = [sheet];
  const el = (tag, cls, ...kids) => { const n = document.createElement(tag); n.className = cls; n.append(...kids); return n; };
  const status = el('p', '');
  status.setAttribute('role', 'status');
  const stop = el('button', '', 'Stop');
  const copy = el('button', '', 'Copy details (no chat text)');
  stop.hidden = copy.hidden = true;
  const bag = drawBag();
  const body = el('div', 'body', status, stop, copy);
  const box = el('div', 'box', el('div', 'head', bag, el('h2', '', 'This chat, to go')), body);
  box.hidden = true;
  box.setAttribute('role', 'dialog');
  box.setAttribute('aria-label', 'Carryout: export Perplexity chats');
  const word = el('span', '', 'Export');
  const toggle = el('button', 'toggle', drawBag(), word);
  toggle.setAttribute('aria-expanded', 'false');
  const wrap = el('div', 'wrap', box, toggle);
  root.append(wrap);
  document.documentElement.append(host);
  // Perplexity puts its cookie and sign-in cards in this corner. Sit above them, not on their buttons.
  const settle = () => {
    let bottom = EDGE;
    if (box.hidden) {
      for (const under of document.elementsFromPoint(innerWidth - 60, innerHeight - 40)) {
        if (under === host || getComputedStyle(under).position !== 'fixed') continue;
        const { top, width } = under.getBoundingClientRect();
        if (width < innerWidth * 0.6 && top > 80) bottom = Math.max(bottom, innerHeight - top + 12);
      }
    }
    wrap.style.bottom = `${bottom}px`;
  };
  setInterval(() => { if (!document.hidden) settle(); }, 500);
  const buttons = [];
  const ui = {
    cancelled: false,
    open(show = true) { box.hidden = !show; settle(); toggle.setAttribute('aria-expanded', String(show)); word.textContent = show ? 'Close' : 'Export'; },
    // mood: undefined while working, then 'good' or 'bad'.
    say(text, mood) {
      status.className = mood || '';
      status.replaceChildren(...(mood ? [drawMark(mood)] : []), el('span', '', text));
      bag.wear({ good: 'full', bad: 'worried' }[mood] || 'open');
    },
    details(info) {
      copy.hidden = !info;
      copy.textContent = 'Copy details (no chat text)';
      copy.onclick = async () => { await navigator.clipboard.writeText(JSON.stringify(info)); copy.textContent = 'Copied'; };
    },
    button(text, run, { row, hint, stoppable } = {}) {
      const b = el('button', row ? '' : 'all', text);
      if (hint) b.title = hint;
      b.onclick = async () => {
        buttons.forEach((x) => { x.disabled = true; });
        ui.cancelled = false;
        stop.hidden = !stoppable;
        ui.details(null);
        try { await run(); } catch (err) { ui.say(`Nothing was saved. ${err.message}`, 'bad'); }
        stop.hidden = true;
        buttons.forEach((x) => { x.disabled = false; });
      };
      buttons.push(b);
      if (row) row.append(b); else body.insertBefore(b, status);
    },
    group(heading) {
      const row = el('div', 'row');
      body.insertBefore(el('h3', '', heading), status);
      body.insertBefore(row, status);
      return row;
    },
  };
  stop.onclick = () => { ui.cancelled = true; };
  toggle.onclick = () => ui.open(box.hidden);
  return ui;
}

async function exportOne(ui, request, kind) {
  // Read the address now: Perplexity changes chats without reloading the page.
  const { pathname, origin } = location;
  const id = threadIdFromPath(pathname);
  if (!id) throw new Error('Open a chat first.');
  const route = pathname.split('/')[1];
  const shapes = [];
  let thread;
  try { thread = await fetchThread(request, id, (n) => ui.say(`Reading… ${n} questions so far`), shapes); } catch (err) {
    ui.details({ error: err.message, route, shapes });
    throw err;
  }
  let expected = 0;
  try {
    let pages = 0;
    const listed = await listThreads(request, { until: (page) => page.some((t) => sameThread(t, id)) || ++pages >= COUNT_PAGES });
    expected = listed.find((t) => sameThread(t, id))?.query_count || 0;
  } catch { /* The count is a cross-check. Without it the result says so. */ }
  const result = check(thread, expected);
  if (result.status !== 'complete') ui.details({ status: result.status, got: result.got, expected: result.expected, route, shapes });
  if (!result.got) throw new Error(result.problems[0]);
  const name = fileStem(thread);
  const url = origin + pathname;
  const file = FILES[kind];
  if (file) save(new Blob([file.make(thread, result, url)], { type: file.type }), `${name}.${file.ext}`);
  else {
    const reply = await chrome.runtime.sendMessage({ type: 'page', kind, name, html: toHtml(thread, result, url) });
    if (!reply?.ok) throw new Error(`The export tab could not open: ${reply?.error || 'no reply'}. Use HTML instead.`);
  }
  ui.say(statusLine(result), result.status === 'incomplete' ? 'bad' : 'good');
}

async function exportAll(ui, request) {
  const listed = await listThreads(request, { onPage: (n) => ui.say(`Finding chats… ${n}`), until: () => ui.cancelled });
  if (!listed.length) throw new Error('No chats were found on this account.');
  const files = [];
  const report = [];
  const used = new Set();
  let good = 0;
  for (const [i, item] of listed.entries()) {
    if (ui.cancelled) throw new Error('Stopped.');
    ui.say(`Reading chat ${i + 1} of ${listed.length}…`);
    const id = item.slug || item.uuid;
    try {
      const thread = await fetchThread(request, id);
      const result = check(thread, item.query_count);
      const base = fileStem(thread);
      let stem = base;
      for (let n = 2; used.has(stem); n++) stem = `${base}-${n}`;
      used.add(stem);
      const url = `${location.origin}/search/${encodeURIComponent(id)}`;
      files.push({ name: `markdown/${stem}.md`, text: toMarkdown(thread, result, url) }, { name: `html/${stem}.html`, text: toHtml(thread, result, url) });
      if (result.status === 'complete') good++;
      else report.push(`- ${stem}: ${statusLine(result)}`);
    } catch (err) {
      report.push(`- NOT EXPORTED: ${item.title || id}: ${err.message}`);
    }
    await new Promise((r) => setTimeout(r, PAUSE_MS));
  }
  const summary = `${good} of ${listed.length} chats confirmed complete.`;
  files.unshift({ name: 'export-report.md', text: `# Export report\n\n${summary}\n\nThis covers the ${listed.length} chats Perplexity listed. A chat missing from its list would be missing here too, so compare with your sidebar.\n\n${report.length ? `Check these:\n\n${report.join('\n')}\n` : 'Nothing needs checking.\n'}` });
  save(zip(files), `perplexity-history-${day(new Date().toISOString())}.zip`);
  ui.say(report.length ? `${summary} ${report.length} need checking: see export-report.md in the ZIP.` : `${summary} Compare that number with your sidebar.`, report.length ? 'bad' : 'good');
}

if (!globalThis.carryoutForPerplexity) {
  globalThis.carryoutForPerplexity = true;
  const ui = makeUi();
  const request = createClient({ fetchFn: (...args) => fetch(...args) });
  for (const [heading, items] of MENU) {
    const row = ui.group(heading);
    for (const [label, kind, hint] of items) ui.button(label, () => exportOne(ui, request, kind), { row, hint });
  }
  ui.button('All my chats (ZIP)', () => exportAll(ui, request), { stoppable: true });
  chrome.runtime.onMessage.addListener((msg) => { if (msg.type === 'open') ui.open(); });
}
