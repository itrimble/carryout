// Made-up thread data in the shape Deplexity documents for the live endpoints.
export const THREAD = 'first-sourdough-loaf-Ab.12';
export const entry = (n, over = {}) => ({
  uuid: `u${n}`, query_str: `Question number ${n}`, display_model: 'test-model', entry_created_datetime: '2026-12-18T10:00:00',
  blocks: [
    { intended_usage: 'ask_text_0_markdown', markdown_block: { answer: `Answer ${n} with **bold** and a source.[1]\n\n| a | b |\n|---|---|\n| 1 | 2 |\n\n\`\`\`bash\npython3 run.py --port ${n} # arr[1]\n\`\`\`` } },
    { intended_usage: 'web_results', web_result_block: { web_results: [{ name: 'Source [one]', url: 'https://example.com/a?b=1&c=2' }] } },
  ],
  ...over,
});
export const entries = (count) => Array.from({ length: count }, (_, i) => entry(i + 1));

// Serves pages by cursor and repeats the boundary entry, as the live endpoint can.
export function detailPage(all, cursor, size = 100) {
  const from = cursor ? Number(JSON.parse(cursor).at) : 0;
  const end = from + size;
  const more = end < all.length;
  return { entries: all.slice(Math.max(0, from - (from ? 1 : 0)), end), has_next_page: more, next_cursor: more ? JSON.stringify({ at: end }) : null, thread_metadata: { title: 'Can I bake sourdough this weekend?', created_at: '2026-12-18T10:00:00' } };
}

// Made-up text in the layout of Perplexity's own "Export as Markdown" file.
export const OFFICIAL = `<img src="https://frontend-cdn.perplexity.ai/logo.png" style="height:48px;margin-right:32px"/>

# First question, with a comma
and a second line

Answer **one**.[^1_1][^1_2]

---

## A heading after a rule

\`\`\`bash
# not a question
---

# still not a question
\`\`\`

<span style="display:none">[^1_3]</span>

<div align="center">⁂</div>

[^1_1]: https://www.example.com/a?b=1

[^1_2]: pplx://memory/123

[^1_3]: https://example.org/c


---

# Second question

An answer without sources.

---

# Third question

| a | b |
|---|---|
| 1 | 2 |

Done.[^3_1]

<div align="center">⁂</div>

[^3_1]: https://example.net/
`;
