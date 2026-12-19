import { Marked } from 'marked';

const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const safeUrl = (u) => (/^(https?:|mailto:)/i.test(u || '') ? u : '');
const mdText = (s) => String(s).replace(/\s+/g, ' ').replace(/([\\[\]<>])/g, '\\$1').trim();

// Perplexity sends UTC times, sometimes without saying so. Use the reader's own day.
export function day(s) {
  if (!/^\d{4}-\d{2}-\d{2}/.test(s || '')) return '';
  if (!s.includes('T')) return s.slice(0, 10);
  const at = new Date(/(Z|[+-]\d{2}:?\d{2})$/.test(s) ? s : `${s}Z`);
  return Number.isNaN(at.getTime()) ? s.slice(0, 10) : `${at.getFullYear()}-${String(at.getMonth() + 1).padStart(2, '0')}-${String(at.getDate()).padStart(2, '0')}`;
}

export function fileStem(thread) {
  const name = thread.title.normalize('NFKD').replace(/[^\p{L}\p{N}]+/gu, '-').replace(/^-+|-+$/g, '').slice(0, 80).replace(/-+$/, '').toLowerCase();
  return [day(thread.createdAt), name || 'thread'].filter(Boolean).join('-');
}

export function statusLine(result) {
  const n = `${result.got} question${result.got === 1 ? '' : 's'}`;
  if (result.status === 'complete') return `Complete: all ${n} exported, each with an answer.`;
  if (result.status === 'unconfirmed') return `${n} exported, each with an answer. Perplexity's own count was not available to compare.`;
  return `INCOMPLETE: ${result.problems.join(' ')}`;
}

export function toMarkdown(thread, result, url) {
  const out = [`# ${mdText(thread.title)}`, ''];
  if (url) out.push(`- Source: <${url}>`);
  if (day(thread.createdAt)) out.push(`- Started: ${day(thread.createdAt)}`);
  out.push(`- ${statusLine(result)}`, '');
  thread.entries.forEach((e, i) => {
    out.push('---', '', `## Question ${i + 1}`, '', ...e.question.split('\n').map((l) => `> ${l}`.trimEnd()), '', `### Answer ${i + 1}`, '');
    out.push(e.answer || '*No answer text came through for this question.*', '');
    if (e.sources.length) {
      out.push(`#### Sources ${i + 1}`, '');
      e.sources.forEach((s, j) => out.push(safeUrl(s.url) ? `${j + 1}. [${mdText(s.title)}](<${s.url.replace(/[<>\s]/g, encodeURIComponent)}>)` : `${j + 1}. ${mdText(s.title)}`));
      out.push('');
    }
    if (e.model) out.push(`*Model: ${mdText(e.model)}*`, '');
  });
  return out.join('\n');
}

function answerHtml(entry) {
  const cite = {
    name: 'cite',
    level: 'inline',
    start: (src) => src.search(/\[\d+\]/),
    tokenizer(src) {
      const m = /^\[(\d+)\](?!\()/.exec(src);
      return m ? { type: 'cite', raw: m[0], n: Number(m[1]) } : undefined;
    },
    renderer(t) {
      const s = entry.sources[t.n - 1];
      return s && safeUrl(s.url) ? `<a class="cite" href="${esc(s.url)}" title="${esc(s.title)}">${t.n}</a>` : esc(t.raw);
    },
  };
  const md = new Marked({
    gfm: true,
    extensions: [cite],
    renderer: {
      html: (t) => esc(t.text),
      // Marked passes text inside tags like <code> through as markup. Escape it
      // here, keeping entities such as &amp; that are already written out.
      text(t) { return t.tokens ? this.parser.parseInline(t.tokens) : esc(t.text).replace(/&amp;(#\d+|#x[\da-f]+|[a-z][\da-z]*);/gi, '&$1;'); },
      link(t) {
        const text = this.parser.parseInline(t.tokens);
        return safeUrl(t.href) ? `<a href="${esc(t.href)}">${text}</a>` : text;
      },
      image: (t) => (safeUrl(t.href) ? `<a href="${esc(t.href)}">Image: ${esc(t.text || t.href)}</a>` : esc(t.text)),
    },
  });
  return md.parse(entry.answer).replace(/<table>/g, '<div class="scroll"><table>').replace(/<\/table>/g, '</table></div>');
}

// A saved file may run the print button and nothing else.
const PRINT = 'window.print()';
const POLICY = "default-src 'none'; style-src 'unsafe-inline'; script-src 'unsafe-hashes' 'sha256-MguIPR6qNR8D3B+eAlK+bIRTZe8t3wkOY4B/56Me9FU='; base-uri 'none'; form-action 'none'";

const CSS = `
:root{color-scheme:light dark;--bg:#fff;--fg:#1b1938;--dim:#5b5878;--line:#d8d6e6;--soft:#f3f2fb;--link:#2f2bff;--ask:#ffd21f;--on-ask:#17134a;--bad:#17134a;--on-bad:#fff}
@media screen and (prefers-color-scheme:dark){:root{--bg:#131130;--fg:#eceaf8;--dim:#b3afd3;--line:#37336a;--soft:#211d4d;--link:#b9b7ff;--bad:#fff;--on-bad:#17134a}}
*{box-sizing:border-box}body{margin:0 auto;max-width:46rem;padding:2.5rem 1.25rem 4rem;background:var(--bg);color:var(--fg);font:1.0625rem/1.6 ui-serif,Georgia,serif;overflow-wrap:anywhere}
h1,h2,h3,h4{font-family:system-ui,sans-serif;line-height:1.25;text-wrap:balance}h1{font-size:2.125rem;font-weight:800;letter-spacing:-.02em;margin:0 0 .75rem}h2{font-size:1.375rem}h3{font-size:1.1875rem}a{color:var(--link);text-underline-offset:.15em}
.meta,nav,button,.n,.sources,.model{font-family:system-ui,sans-serif;font-size:.875rem;color:var(--dim)}.n{font-weight:600;margin:0 0 .5rem}.bad{display:inline-block;padding:.5rem .75rem;border-radius:.5rem;background:var(--bad);color:var(--on-bad);font-family:system-ui,sans-serif;font-weight:600}
nav ol{padding-left:1.5rem}button{font-size:.9375rem;font-weight:700;padding:.625rem 1rem;border:0;border-radius:.75rem;background:var(--ask);color:var(--on-ask);cursor:pointer}
section{border-top:1px solid var(--line);margin-top:2.5rem;padding-top:1.5rem}.q{white-space:pre-wrap;background:var(--ask);color:var(--on-ask);border-radius:1rem;padding:.875rem 1.125rem;font:600 1.0625rem/1.5 system-ui,sans-serif;print-color-adjust:exact;-webkit-print-color-adjust:exact}
pre{background:var(--soft);padding:.875rem 1rem;border-radius:.625rem;overflow-x:auto;font-size:.8125rem;line-height:1.5}code{font-family:ui-monospace,Menlo,monospace;font-size:.875em}pre code{font-size:inherit}
.scroll{overflow-x:auto;margin:0 0 1.25rem}table{border-collapse:collapse;font:.9375rem/1.45 system-ui,sans-serif}th,td{border-bottom:1px solid var(--line);padding:.5rem .875rem .5rem 0;text-align:left;vertical-align:top}th{border-bottom:2px solid var(--fg)}
.cite{font:600 .6875rem system-ui,sans-serif;text-decoration:none;background:var(--soft);border-radius:.25rem;padding:.0625rem .3125rem;margin-left:.125rem}
@page{size:portrait;margin:14mm 15mm}
@media print{button{display:none}body{max-width:none;padding:0;font-size:11pt}pre{white-space:pre-wrap}.scroll{overflow:visible}h2,h3,h4,.n,.q{break-after:avoid}.sources strong{display:block;break-after:avoid}tr{break-inside:avoid}}
`;

export function toHtml(thread, result, url) {
  const link = safeUrl(url);
  const body = thread.entries.map((e, i) => `<section id="q${i + 1}"><p class="n">Question ${i + 1}</p><div class="q">${esc(e.question)}</div>
${e.answer ? answerHtml(e) : '<p class="bad">No answer text came through for this question.</p>'}
${e.sources.length ? `<div class="sources"><strong>Sources</strong><ol>${e.sources.map((s) => `<li>${safeUrl(s.url) ? `<a href="${esc(s.url)}">${esc(s.title)}</a>` : esc(s.title)}</li>`).join('')}</ol></div>` : ''}
${e.model ? `<p class="model">Model: ${esc(e.model)}</p>` : ''}</section>`).join('\n');
  return `<!DOCTYPE html>
<html lang="en"><head><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="${POLICY}"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${esc(thread.title)}</title><style>${CSS}</style></head>
<body><h1>${esc(thread.title)}</h1>
<p class="meta">${day(thread.createdAt) ? `Started ${day(thread.createdAt)}. ` : ''}${link ? `<a href="${esc(link)}">Open on Perplexity</a>` : ''}</p>
<p class="meta${result.status === 'incomplete' ? ' bad' : ''}">${esc(statusLine(result))}</p>
<button type="button" onclick="${PRINT}">Save as PDF</button>
<nav><ol>${thread.entries.map((e, i) => `<li><a href="#q${i + 1}">${esc(e.question.split('\n')[0].slice(0, 140) || `Question ${i + 1}`)}</a></li>`).join('')}</ol></nav>
${body}
</body></html>
`;
}
