// Reads the Markdown file that Perplexity's own "Export as Markdown" makes.
// Questions are "# ..." headings, with "---" between them. Sources are footnotes
// numbered [^question_source].
const FOOTNOTE = /^\[\^(\d+)_(\d+)\]:\s*(\S+)\s*$/;

function sourceOf(url) {
  if (url.startsWith('pplx://memory/')) return { title: 'Your Perplexity memory', url: '' };
  try { return { title: new URL(url).hostname.replace(/^www\./, '') || url, url }; } catch { return { title: url, url: '' }; }
}

// Marks which lines sit inside a code block, where headings and rules mean nothing.
function codeLines(lines) {
  let fence = '';
  return lines.map((line) => {
    const m = /^\s*(?:>\s*)?(`{3,}|~{3,})(.*)$/.exec(line);
    if (!m) return Boolean(fence);
    if (!fence) { fence = m[1]; return true; }
    if (m[1][0] === fence[0] && m[1].length >= fence.length && !m[2].trim()) fence = '';
    return true;
  });
}

export function parseExport(text) {
  const lines = text.replace(/^\ufeff/, '').replace(/\r\n?/g, '\n').split('\n');
  const code = codeLines(lines);
  const nextText = (from) => { let i = from; while (i < lines.length && !lines[i].trim()) i++; return i; };
  const isQuestion = (i) => i < lines.length && !code[i] && /^# \S/.test(lines[i]);
  let first = nextText(0);
  if (/^<img [^>]*perplexity/i.test(lines[first] || '')) first = nextText(first + 1);
  if (!isQuestion(first)) throw new Error('This is not a Markdown file exported from Perplexity.');
  const starts = [first];
  const ends = [];
  for (let i = first + 1; i < lines.length; i++) {
    const q = nextText(i + 1);
    if (!code[i] && lines[i] === '---' && isQuestion(q)) { ends.push(i); starts.push(q); i = q; }
  }
  ends.push(lines.length);

  const warnings = [];
  const entries = starts.map((start, n) => {
    let at = start + 1;
    while (at < ends[n] && lines[at].trim()) at++;
    const question = [lines[start].slice(2), ...lines.slice(start + 1, at)].join('\n').trim();
    const sources = [];
    const answer = [];
    for (let i = at; i < ends[n]; i++) {
      const note = !code[i] && FOOTNOTE.exec(lines[i]);
      if (note) {
        if (Number(note[1]) !== n + 1) warnings.push(n + 1);
        sources[Number(note[2]) - 1] = sourceOf(note[3]);
      } else if (code[i]) answer.push(lines[i]);
      else if (!/^<div align="center">⁂<\/div>$/.test(lines[i]) && !/^<span style="display:none">(\[\^\d+_\d+\])+<\/span>$/.test(lines[i])) {
        answer.push(lines[i].replace(/\[\^\d+_(\d+)\]/g, '[$1]'));
      }
    }
    return { question, answer: answer.join('\n').replace(/\n{3,}$/, '\n').trim(), model: '', createdAt: '', sources: Array.from(sources, (s) => s || { title: 'Source not in the file', url: '' }) };
  });
  const odd = [...new Set(warnings)];
  return { title: entries[0].question.split('\n')[0], createdAt: '', entries, openEnd: false, warning: odd.length ? `The source numbers do not line up at question ${odd.join(', ')}, so check where the questions are split.` : '' };
}
