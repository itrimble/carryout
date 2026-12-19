import { Marked } from 'marked';
import { statusLine, toHtml, toMarkdown } from './render.js';

// A leading = + - @ would run as a formula in Excel or Numbers, so it gets a quote mark.
const cell = (v) => `"${String(v ?? '').replace(/^(?=[=+\-@\t\r])/, "'").replace(/"/g, '""')}"`;

export function toCsv(thread, result) {
  const rows = [['Number', 'Question', 'Answer', 'Sources', 'Model', 'Date', 'Export check']];
  thread.entries.forEach((e, i) => rows.push([i + 1, e.question, e.answer, e.sources.map((s) => `${s.title} ${s.url}`.trim()).join('\n'), e.model, e.createdAt, result.status]));
  return `\ufeff${rows.map((r) => r.map(cell).join(',')).join('\r\n')}\r\n`;
}

export function toJson(thread, result, url) {
  return `${JSON.stringify({ title: thread.title, url, createdAt: thread.createdAt, exportCheck: { ...result, summary: statusLine(result) }, messages: thread.entries }, null, 2)}\n`;
}

const indent = (s, by) => s.replace(/\n(?=.)/g, `\n${by}`);
const plain = new Marked({
  gfm: true,
  renderer: {
    space: () => '',
    html: (t) => t.text,
    hr: () => '----------\n\n',
    br: () => '\n',
    code: (t) => `${t.text.replace(/^/gm, '    ')}\n\n`,
    codespan: (t) => t.text,
    checkbox: (t) => (t.checked ? '[x] ' : '[ ] '),
    blockquote(t) { return `${this.parser.parse(t.tokens).trim().replace(/^/gm, '> ')}\n\n`; },
    heading(t) { return `${this.parser.parseInline(t.tokens)}\n\n`; },
    paragraph(t) { return `${this.parser.parseInline(t.tokens)}\n\n`; },
    strong(t) { return this.parser.parseInline(t.tokens); },
    em(t) { return this.parser.parseInline(t.tokens); },
    del(t) { return this.parser.parseInline(t.tokens); },
    text(t) { return t.tokens ? `${this.parser.parseInline(t.tokens)}\n` : t.text; },
    link(t) { const s = this.parser.parseInline(t.tokens); return s === t.href ? s : `${s} (${t.href})`; },
    image: (t) => `${t.text || 'Image'} (${t.href})`,
    list(t) {
      return `${t.items.map((item, i) => {
        const mark = t.ordered ? `${Number(t.start || 1) + i}. ` : '- ';
        return `${mark}${indent(this.parser.parse(item.tokens).trim(), ' '.repeat(mark.length))}`;
      }).join('\n')}\n\n`;
    },
    table(t) {
      const row = (cells) => cells.map((c) => this.parser.parseInline(c.tokens)).join(' | ');
      return `${[t.header, ...t.rows].map(row).join('\n')}\n\n`;
    },
  },
});

export function toText(thread, result, url) {
  const out = [thread.title, ...(url ? [url] : []), statusLine(result), ''];
  thread.entries.forEach((e, i) => {
    out.push('='.repeat(60), `QUESTION ${i + 1}`, '', e.question, '', `ANSWER ${i + 1}`, '', e.answer ? plain.parse(e.answer).trim() : 'No answer text came through for this question.', '');
    if (e.sources.length) out.push('Sources:', ...e.sources.map((s, j) => `[${j + 1}] ${s.title} ${s.url}`.trim()), '');
  });
  return out.join('\n');
}

export const FILES = {
  Markdown: { ext: 'md', type: 'text/markdown', make: toMarkdown },
  HTML: { ext: 'html', type: 'text/html', make: toHtml },
  Text: { ext: 'txt', type: 'text/plain', make: toText },
  CSV: { ext: 'csv', type: 'text/csv', make: toCsv },
  JSON: { ext: 'json', type: 'application/json', make: toJson },
};
