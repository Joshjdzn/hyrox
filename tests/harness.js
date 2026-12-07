// Loads index.html in Chromium under a fixed https origin (no server needed) so localStorage persists across reloads.
const {chromium, devices} = require('playwright');
const fs = require('fs'), path = require('path');
const ROOT = path.join(__dirname, '..');
const ORIGIN = 'https://raceroom.test/';

async function open({phone = true, storage} = {}) {
  const browser = await chromium.launch();
  const ctx = await browser.newContext(phone ? {...devices['iPhone 13']} : {viewport: {width: 1366, height: 900}, deviceScaleFactor: 1});
  await ctx.route('**/*', route => {
    const u = route.request().url();
    if (u.startsWith(ORIGIN)) return route.fulfill({status: 200, contentType: 'text/html; charset=utf-8', body: fs.readFileSync(path.join(ROOT, 'index.html'))});
    return route.abort(); // fonts etc.: test the offline fallback
  });
  if (storage) await ctx.addInitScript(([k, v]) => { if (!localStorage.getItem('__seeded')) { localStorage.setItem(k, v); localStorage.setItem('__seeded', '1') } }, storage);
  const page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', e => errors.push('pageerror: ' + e.message));
  page.on('console', m => { if (m.type() === 'error' && !/ERR_FAILED|net::/.test(m.text())) errors.push('console: ' + m.text()) });
  await page.goto(ORIGIN + 'index.html');
  await page.waitForSelector('#trio strong');
  return {browser, ctx, page, errors};
}
module.exports = {open, ORIGIN, ROOT};
