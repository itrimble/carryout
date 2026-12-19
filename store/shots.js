// Lays the real captures from capture.js out as the store's images.
import { build } from 'esbuild';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright-core';

const root = fileURLToPath(new URL('..', import.meta.url));
const b64 = (path) => readFileSync(root + path).toString('base64');
const real = (name) => `data:image/png;base64,${b64(`store/real/${name}.png`)}`;
const raw = (name) => `data:image/png;base64,${b64(`store/raw/${name}.png`)}`;
const { outputFiles } = await build({ entryPoints: [`${root}src/bag.js`], bundle: true, format: 'iife', globalName: 'bag', write: false });
const CSS = `@font-face{font-family:B;src:url(data:font/woff2;base64,${b64('static/fonts/bagel-fat-one-400-latin.woff2')})}
*{box-sizing:border-box;margin:0}body{position:relative;width:100vw;height:100vh;overflow:hidden;font:500 27px/1.4 system-ui,sans-serif;--bag:#2f2bff;--bag-face:#ffd21f;--bag-tongue:#ff6a4d}
h1{font:400 92px/.98 B;letter-spacing:-.015em}svg,img{display:block}.abs{position:absolute}
.sun{background:#ffd21f;color:#17134a}.blue{background:#2f2bff;color:#fff}.blue h1,.night h1{color:#ffd21f}.night{background:#17134a;color:#fff}
.sheet{position:absolute;background:#fff;border-radius:10px;overflow:hidden;box-shadow:0 18px 40px #17134a40}.sheet img{width:100%}
.win{position:absolute;border-radius:22px;overflow:hidden;box-shadow:0 24px 60px #0b083a80}.win img{width:100%}
.half{position:absolute;top:350px;width:568px;height:318px;border-radius:28px;background:#ffd21f;overflow:hidden;padding:22px}.half .crop{height:190px;overflow:hidden}.half img{width:100%}.half p{color:#17134a;font:400 32px/1.2 B;display:flex;gap:16px;align-items:center;margin-bottom:18px}.half p i{width:50px}`;
const bag = (face, style) => `<i class="abs" data-bag="${face}" style="${style}"></i>`;
const sheets = (x, y, k = 1) => `
<div class="sheet" style="left:${x}px;top:${y + 60 * k}px;width:${300 * k}px;height:${430 * k}px;transform:rotate(-13deg)"><img src="${raw('pdf-1')}"></div>
<div class="sheet" style="left:${x + 290 * k}px;top:${y + 50 * k}px;width:${300 * k}px;height:${430 * k}px;transform:rotate(12deg)"><img src="${raw('pdf-2')}"></div>
<div class="sheet" style="left:${x + 140 * k}px;top:${y}px;width:${310 * k}px;height:${450 * k}px;transform:rotate(-1deg)"><img src="${raw('chat')}"></div>`;
const SHOTS = {
  '1-to-go': [1280, 800, 'sun', `<div class="abs" style="left:262px;top:36px;width:1000px"><h1 style="font-size:88px">Your chats, to go.</h1><p style="margin-top:14px;font-size:28px">Carryout puts an Export button on Perplexity. Pick a format and it’s yours.</p></div><div class="win" style="left:262px;top:196px;width:920px;height:660px"><img src="${real('chrome-panel')}"></div>${bag('smile', 'left:22px;top:530px;width:232px')}`],
  '2-seven-formats': [1280, 800, 'blue', `<div class="abs" style="left:72px;top:150px;width:470px"><h1>Seven formats on the menu.</h1><p style="margin-top:30px;font-size:30px">Feed it one chat. Take home a file that fits the job.</p></div><div class="win" style="left:566px;top:68px;width:654px;padding:34px;background:#ffd21f"><img src="${raw('side-good')}"></div>`],
  '3-every-answer': [1280, 800, 'night', `<div class="abs" style="left:56px;top:72px;width:1160px"><h1>Every answer, counted.</h1><p style="margin-top:26px;font-size:30px;max-width:980px">Carryout checks that each question has its answer, and tells you when one is missing.</p></div>
<div class="half" style="left:56px"><p><i data-bag="full"></i>All there</p><div class="crop"><img src="${raw('side-good')}"></div></div><div class="half" style="left:656px"><p><i data-bag="worried"></i>One missing</p><div class="crop" style="height:214px"><img src="${raw('side-bad')}"></div></div>`],
  '4-on-paper': [1280, 800, 'sun', `<div class="abs" style="left:72px;top:190px;width:600px"><h1 style="font-size:104px">Looks good on paper.</h1><p style="margin-top:34px;font-size:30px">Questions listed up front. Sources under every answer. Ready to print or send.</p></div>${sheets(640, 40)}${bag('smile', 'left:745px;top:352px;width:420px')}`],
  '5-comet-too': [1280, 800, 'blue', `<div class="abs" style="left:72px;top:52px;width:1136px"><h1>On Comet? Feed the bag.</h1><p style="margin-top:18px">Comet keeps extensions off Perplexity’s pages. Export there as Markdown, then drop the file in.</p></div><div class="win" style="left:56px;top:250px;width:770px;height:600px"><img src="${real('comet-menu')}"></div><div class="win" style="left:806px;top:300px;width:430px;padding:22px;background:#ffd21f"><img src="${raw('side-good')}"></div>`],
  'promo-small': [440, 280, 'sun', `<h1 class="abs" style="left:26px;top:105px;font-size:54px">Carryout</h1>${bag('full', 'left:262px;top:34px;width:176px')}`],
  'promo-marquee': [1400, 560, 'sun', `<h1 class="abs" style="left:84px;top:196px;font-size:150px">Carryout</h1>${sheets(770, 34, 0.86)}${bag('smile', 'left:862px;top:196px;width:390px')}`],
};
const browser = await chromium.launch({ channel: 'chrome' });
await Promise.all(Object.entries(SHOTS).map(async ([name, [width, height, tone, html]]) => {
  const page = await browser.newPage({ viewport: { width, height } });
  await page.setContent(`<style>${CSS}</style><body class="${tone}">${html}</body>`);
  await page.addScriptTag({ content: outputFiles[0].text });
  await page.evaluate(async () => {
    document.querySelectorAll('[data-bag]').forEach((n) => n.append(globalThis.bag.drawBag(n.dataset.bag)));
    await document.fonts.ready;
    await Promise.all([...document.images].map((i) => i.decode()));
  });
  await page.screenshot({ path: `${root}store/${name}.png` });
}));
await browser.close();
