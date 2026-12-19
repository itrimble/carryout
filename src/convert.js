// The extension's own page: turns Perplexity's Markdown export into other formats.
import { drawBag, drawMark } from './bag.js';
import { check } from './fetch.js';
import { FILES } from './formats.js';
import { MENU } from './menu.js';
import { parseExport } from './parse.js';
import { fileStem, toHtml } from './render.js';
import { save } from './save.js';

const $ = (id) => document.getElementById(id);
const el = (tag, ...kids) => { const n = document.createElement(tag); n.append(...kids); return n; };
const zone = $('drop');
const bag = drawBag();
$('bag').append(bag);
let current = null;
let face = 'smile';

function say(text, mood) {
  $('status').className = mood;
  $('status').replaceChildren(drawMark(mood), el('span', text));
  face = mood === 'bad' ? 'worried' : 'full';
  bag.wear(face);
}

function ticket(thread, result) {
  const counts = [['question', result.got], ['answer', thread.entries.filter((e) => e.answer).length], ['source', thread.entries.reduce((n, e) => n + e.sources.length, 0)]];
  $('title').textContent = $('title').title = thread.title;
  $('counts').replaceChildren(...counts.map(([word, n]) => el('div', el('dt', n === 1 ? word : `${word}s`), el('dd', n.toLocaleString()))));
}

async function load(file) {
  if (!file) return;
  current = null;
  zone.classList.remove('fed');
  $('ticket').hidden = $('formats').hidden = true;
  try {
    const thread = parseExport(await file.text());
    const result = check(thread, 0);
    if (thread.warning) { result.problems.push(thread.warning); result.status = 'incomplete'; }
    current = { thread, result };
    const n = `${result.got} question${result.got === 1 ? '' : 's'}`;
    ticket(thread, result);
    $('steps').hidden = true;
    $('ticket').hidden = $('formats').hidden = false;
    zone.querySelector('strong').textContent = 'Drop in another chat';
    zone.classList.add('fed');
    if (result.problems.length) say(`${n} found. ${result.problems.join(' ')}`, 'bad');
    else say(`${n} found, each with an answer. How would you like it?`, 'good');
  } catch (err) { $('steps').hidden = false; say(err.message, 'bad'); }
}

async function convert(kind) {
  const { thread, result } = current;
  const name = fileStem(thread);
  const file = FILES[kind];
  try {
    if (file) save(new Blob([file.make(thread, result, '')], { type: file.type }), `${name}.${file.ext}`);
    else {
      const reply = await chrome.runtime.sendMessage({ type: 'page', kind, name, html: toHtml(thread, result, '') });
      if (!reply?.ok) throw new Error(reply?.error || 'The export tab did not open.');
    }
    say(file ? `${kind} saved to your downloads folder.` : 'Opened in a new tab.', 'good');
  } catch (err) { say(`Nothing was saved. ${err.message}`, 'bad'); }
}

for (const [heading, items] of MENU) {
  const row = el('div');
  for (const [label, kind, use] of items) {
    const hint = el('span', use);
    hint.id = `use-${kind}`;
    const b = el('button', el('b', label), hint);
    b.type = 'button';
    b.setAttribute('aria-label', label);
    b.setAttribute('aria-describedby', hint.id);
    b.onclick = () => convert(kind);
    row.append(b);
  }
  const group = el('section', el('h3', heading), row);
  group.className = 'row';
  $('formats').append(group);
}
$('file').onchange = (e) => { load(e.target.files[0]); e.target.value = ''; };
const hover = (on) => { zone.classList.toggle('over', on); bag.wear(on ? 'open' : face); };
addEventListener('dragover', (e) => { e.preventDefault(); if (!zone.classList.contains('over')) hover(true); });
addEventListener('dragleave', (e) => { if (!e.relatedTarget) hover(false); });
addEventListener('drop', (e) => { e.preventDefault(); hover(false); load(e.dataTransfer.files[0]); });
