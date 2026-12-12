// #103875 C+ gesture matrix in a composer: type, double/triple-click (on text or blank space right of it), (copy), Backspace/Delete.
// Local record:  node gesture.cjs --port=8096 --record-har=out/fixture.har.zip
// macOS replay:  node gesture.cjs --port=8096 --har=fixture.har.zip --chrome --video=out
const fs = require('node:fs');
const arg = (n, d) => (process.argv.find((a) => a.startsWith(`--${n}=`)) ?? `--${n}=${d ?? ''}`).split('=').slice(1).join('=');
const {chromium} = require(process.env.PW_PATH || 'playwright');
const port = arg('port', '8096');
const origin = `http://localhost:${port}`;
const out = [];
const log = (s) => { out.push(s); console.log(s); };
(async () => {
  const launch = {headless: !process.argv.includes('--headed')};
  if (process.argv.includes('--chrome')) launch.channel = 'chrome';
  else launch.executablePath = '/home/manna/.cache/ms-playwright/chromium-1255/chrome-linux64/chrome';
  const browser = await chromium.launch(launch);
  const ctxOpts = {viewport: {width: 1440, height: 900}};
  if (arg('record-har')) ctxOpts.recordHar = {path: arg('record-har'), content: 'attach'};
  if (arg('video')) ctxOpts.recordVideo = {dir: arg('video'), size: {width: 1440, height: 900}};
  const ctx = await browser.newContext(ctxOpts);
  await ctx.grantPermissions(['clipboard-read', 'clipboard-write'], {origin});
  await ctx.route(/^(?!http:\/\/localhost:\d+\/).*/, (r) => r.abort());
  const page = await ctx.newPage();
  await page.addInitScript(() => (window.__lm = []));
  page.on('requestfailed', (r) => log('REQFAIL ' + r.url().slice(0, 140) + ' ' + r.failure()?.errorText));
  page.on('crash', () => log('CRASH'));
  page.on('close', () => log('CLOSED'));
  page.on('pageerror', (e) => log('PAGEERROR ' + e.message.slice(0, 150)));
  log(`UA ${await browser.version()} ${process.platform}`);
  await page.goto(`${origin}/r/1038750002`, {waitUntil: 'domcontentloaded'});
  const c = page.locator('[contenteditable="true"][aria-multiline="true"]').last();
  await c.waitFor({timeout: 240000}); await page.waitForTimeout(4000);
  const val = () => c.evaluate((el) => el.value);
  let bugs = 0, n = 0;
  for (const text of ['google.com', 'hikljhbhikljhbk']) for (const sel of ['dbl', 'dblright', 'triple']) for (const copy of [true, false]) for (const key of ['Backspace', 'Delete']) {
    for (let k = 0; k < 4; k++) {
      await c.click(); await page.keyboard.press('ControlOrMeta+a'); await page.keyboard.press('Backspace');
      await page.keyboard.type(text, {delay: 40}); await page.waitForTimeout(500);
      await page.mouse.click(700, 300); await page.waitForTimeout(700);
      if ((await val()) === text) break;
    }
    if ((await val()) !== text) { log(`SKIP ${text} ${sel}: value=${JSON.stringify(await val())}`); continue; }
    await page.evaluate(() => (window.__lm.length = 0));
    const tb = await c.evaluate((el) => { const t = [...el.querySelectorAll('[data-type="text"]')]; const r = document.createRange(); r.setStartBefore(t[0]); r.setEndAfter(t.at(-1)); const q = r.getBoundingClientRect(); return {left: q.left, right: q.right, y: q.y + q.height / 2}; });
    if (sel === 'dblright') await page.mouse.click(tb.right + 120, tb.y, {clickCount: 2});
    else await page.mouse.click(tb.left + 15, tb.y, {clickCount: sel === 'dbl' ? 2 : 3});
    await page.waitForTimeout(400);
    const st = await c.evaluate((el) => { const s = getSelection(); const r = s.rangeCount ? s.getRangeAt(0) : null; return {sel: String(s), cached: el.selection, range: r && [r.startContainer.nodeName + (r.startContainer.dataset?.type ? '.' + r.startContainer.dataset.type : ''), r.startOffset, r.endContainer.nodeName + (r.endContainer.dataset?.type ? '.' + r.endContainer.dataset.type : ''), r.endOffset]}; });
    if (copy) { await page.keyboard.press('ControlOrMeta+c'); await page.waitForTimeout(250); }
    const clip = copy ? await page.evaluate(() => navigator.clipboard.readText().catch((e) => 'ERR ' + e.message)) : '-';
    await page.keyboard.press(key); await page.waitForTimeout(600);
    const after = await val();
    const fb = await page.evaluate(() => window.__lm.filter((x) => x.k === 'FALLBACK').map((x) => x.cursorPosition));
    const bug = after.length > text.length; bugs += bug; n++;
    log(`${bug ? 'BUG ' : 'ok  '} ${text} ${sel} ${copy ? 'copy' : 'nocopy'} ${key} | sel=${JSON.stringify(st.sel)} range=${JSON.stringify(st.range)} cached=${JSON.stringify(st.cached)} clip=${JSON.stringify(clip)} -> ${JSON.stringify(after)} FALLBACK=${JSON.stringify(fb)}`);
    if (bug) await page.screenshot({path: `${arg('video') || 'out'}/bug-${n}.png`}).catch(() => {});
  }
  log(`BUGS ${bugs} / ${n}`);
  if (arg('video')) fs.writeFileSync(`${arg('video')}/results.txt`, out.join('\n') + '\n');
  await ctx.close(); await browser.close();
})();
