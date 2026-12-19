// Reads threads from the same endpoints the Perplexity web app uses.
// Paging rules follow Deplexity (MIT, github.com/clappingmonkey/Deplexity):
// the detail endpoint ignores offset and pages by next_cursor.
const VERSION = '2.18';
const MAX_IDLE_PAGES = 3;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

export function createClient({ fetchFn, wait = sleep, retries = 4 }) {
  return async function request(path, body) {
    for (let attempt = 0; ; attempt++) {
      let res;
      try {
        res = await fetchFn(path, body
          ? { method: 'POST', credentials: 'include', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }
          : { credentials: 'include' });
      } catch (err) {
        if (attempt >= retries) throw new Error(`Network error: ${err.message}`);
        await wait(1000 * 2 ** attempt);
        continue;
      }
      if (res.ok) {
        try { return await res.json(); } catch { throw new Error('Perplexity sent a reply that is not data. Reload the page and try again.'); }
      }
      if ((res.status === 429 || res.status >= 500) && attempt < retries) {
        const after = Number(res.headers.get('retry-after'));
        await wait(after > 0 ? Math.min(after, 60) * 1000 : 1000 * 2 ** attempt);
        continue;
      }
      if (res.status === 401 || res.status === 403) throw new Error(`Perplexity refused the request (${res.status}). Check that you are signed in.`);
      throw new Error(`Perplexity answered with error ${res.status}.`);
    }
  };
}

export function threadIdFromPath(pathname) {
  const parts = pathname.split('/').filter(Boolean);
  const known = parts.findIndex((p) => p === 'search' || p === 'tasks' || p === 'session' || p === 'sessions');
  const other = ['spaces', 'collections', 'settings', 'account', 'discover', 'page'].includes(parts[0]);
  // Thread addresses change over time, so an unknown one is tried by its last part.
  const id = known >= 0 ? parts[known + 1] : parts.length > 1 && !other ? parts.at(-1) : null;
  return id && id !== 'new' ? decodeURIComponent(id) : null;
}

function longest(...texts) {
  return texts.reduce((a, b) => ((b || '').length > a.length ? b : a), '');
}

function blockText(block) {
  const md = block.markdown_block;
  if (!md) return '';
  return longest(md.answer, Array.isArray(md.chunks) ? md.chunks.join('') : '');
}

// Older threads keep the answer in a JSON list of steps instead of blocks.
function legacyAnswer(entry) {
  try {
    const steps = typeof entry.text === 'string' ? JSON.parse(entry.text) : entry.text;
    const final = Array.isArray(steps) && steps.find((s) => s.step_type === 'FINAL');
    const raw = final?.content?.answer;
    if (!raw) return {};
    try {
      const inner = JSON.parse(raw);
      return { answer: inner.answer || '', web: inner.web_results };
    } catch { return { answer: raw }; }
  } catch { return {}; }
}

export function toEntry(raw) {
  const blocks = raw.blocks || [];
  // A long answer can be split over ask_text_0_markdown, ask_text_1_markdown, ...
  const split = blocks
    .map((b) => ({ n: /^ask_text_(\d+)_markdown$/.exec(b.intended_usage || '')?.[1], text: blockText(b) }))
    .filter((b) => b.n !== undefined && b.text)
    .sort((a, b) => a.n - b.n)
    .map((b) => b.text)
    .join('\n\n');
  const whole = blocks.filter((b) => b.intended_usage === 'ask_text').map(blockText).join('\n\n');
  const legacy = legacyAnswer(raw);
  const web = blocks.find((b) => b.web_result_block)?.web_result_block.web_results || legacy.web || [];
  return {
    question: raw.query_str || '',
    answer: longest(split, whole, legacy.answer).trim(),
    model: raw.display_model || '',
    createdAt: raw.entry_created_datetime || raw.created_at || '',
    sources: web.map((w) => ({ title: w.name || w.url || 'Untitled source', url: w.url || '' })),
  };
}

// Field names and sizes only. Safe to share: it never holds chat text.
function shapeOf(page) {
  const entries = Array.isArray(page?.entries) ? page.entries : [];
  return {
    keys: Object.keys(page || {}), entries: entries.length, hasNext: page?.has_next_page, cursor: typeof page?.next_cursor,
    entryKeys: [...new Set(entries.flatMap(Object.keys))],
    blocks: entries.map((e) => (e.blocks || []).map((b) => `${b.intended_usage}:${Object.keys(b).filter((k) => k !== 'intended_usage').join('+')}:${blockText(b).length}`)),
  };
}

export async function fetchThread(request, id, onPage = () => {}, shapes = []) {
  const thread = { id, title: '', createdAt: '', entries: [], openEnd: false };
  const seen = new Set();
  const cursors = new Set();
  let cursor = '';
  let idle = 0;
  for (;;) {
    const page = await request(`/rest/thread/${encodeURIComponent(id)}?with_schematized_response=true&version=${VERSION}`
      + '&source=default&limit=100&offset=0&from_first=true&supported_block_use_cases=answer_modes'
      + `&supported_block_use_cases=preserve_latex${cursor ? `&cursor=${encodeURIComponent(cursor)}` : ''}`);
    shapes.push(shapeOf(page));
    if (!Array.isArray(page?.entries)) throw new Error('Perplexity changed its data format: no list of questions in the reply.');
    const meta = page.thread_metadata || {};
    thread.title ||= meta.title || page.entries[0]?.thread_title || '';
    thread.createdAt ||= meta.created_at || '';
    let added = 0;
    for (const raw of page.entries) {
      const key = raw.uuid || raw.backend_uuid || JSON.stringify(raw);
      if (seen.has(key)) continue;
      seen.add(key);
      thread.entries.push(toEntry(raw));
      added++;
    }
    onPage(thread.entries.length);
    if (!page.has_next_page) break;
    // The flag can stay on at the true end. The question count settles it in check().
    if (!page.next_cursor) { thread.openEnd = true; break; }
    idle = added ? 0 : idle + 1;
    if (cursors.has(page.next_cursor) || idle >= MAX_IDLE_PAGES) throw new Error('Perplexity kept repeating the same page, so the thread could not be read to the end.');
    cursor = page.next_cursor;
    cursors.add(cursor);
  }
  thread.title ||= thread.entries[0]?.question.split('\n')[0] || 'Untitled thread';
  thread.createdAt ||= thread.entries[0]?.createdAt || '';
  return thread;
}

export async function listThreads(request, { onPage = () => {}, until = () => false } = {}) {
  const limit = 20;
  const all = new Map();
  for (let offset = 0; ;) {
    const page = await request(`/rest/thread/list_ask_threads?version=${VERSION}&source=default`,
      { limit, ascending: false, offset, search_term: '', exclude_asi: false });
    if (!Array.isArray(page)) throw new Error('Perplexity changed its data format: no list of threads in the reply.');
    const before = all.size;
    for (const t of page) all.set(t.uuid || t.slug, t);
    onPage(all.size);
    if (page.length < limit || all.size === before || until(page)) return [...all.values()];
    offset += page.length;
  }
}

export const sameThread = (listed, id) => [listed.uuid, listed.slug, listed.context_uuid].includes(id);

// The export is only called complete when Perplexity's own count agrees.
export function check(thread, expected) {
  const got = thread.entries.length;
  const empty = thread.entries.flatMap((e, i) => (e.answer ? [] : [i + 1]));
  const problems = [];
  if (!got) problems.push('No questions were found in this thread.');
  if (expected > 0 && got !== expected) problems.push(`Perplexity lists ${expected} questions, but ${got} came through.`);
  if (thread.openEnd && !(expected > 0)) problems.push('Perplexity hinted at more questions but gave no way to fetch them, so check the end of the thread.');
  if (empty.length) problems.push(`No answer text for question ${empty.join(', ')}.`);
  return { got, expected: expected || null, problems, status: problems.length ? 'incomplete' : expected > 0 ? 'complete' : 'unconfirmed' };
}
