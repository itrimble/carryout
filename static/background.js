const SITE = 'https://www.perplexity.ai/';

// Comet keeps extensions off perplexity.ai. There, and on any other site, the
// button opens the convert page, which works from Perplexity's own export file.
chrome.action.onClicked.addListener(async (tab) => {
  try {
    if (!tab.url?.startsWith(SITE)) throw new Error('not a chat');
    try { await chrome.tabs.sendMessage(tab.id, { type: 'open' }); } catch {
      // The tab was open before the extension was installed.
      await chrome.scripting.executeScript({ target: { tabId: tab.id }, files: ['content.js'] });
      await chrome.tabs.sendMessage(tab.id, { type: 'open' });
    }
  } catch { await chrome.tabs.create({ url: chrome.runtime.getURL('convert.html'), index: tab.index + 1 }); }
});

chrome.runtime.onMessage.addListener((msg, sender, reply) => {
  if (msg.type !== 'page' || sender.id !== chrome.runtime.id) return false;
  (async () => {
    const key = `job-${crypto.randomUUID()}`;
    await chrome.storage.session.set({ [key]: { kind: msg.kind, html: msg.html, name: msg.name } });
    await chrome.tabs.create({ url: chrome.runtime.getURL(`page.html#${key}`), index: sender.tab.index + 1 });
  })().then(() => reply({ ok: true }), (err) => reply({ ok: false, error: err.message }));
  return true;
});
