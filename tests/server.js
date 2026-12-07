// The Railway server for real: two phones over HTTP, passcode, CSP, persistence across a restart.
const {chromium, devices} = require('playwright');
const {createApp} = require('../server');
const fs = require('fs'), os = require('os'), path = require('path');
let passed = 0, failed = 0;
const done = async pg => { await pg.waitForTimeout(200); if (await pg.isVisible('#dlg[open]') && (await pg.textContent('#mt')) === 'Logged') { await pg.click('#msave'); await pg.waitForTimeout(150) } };
const ok = (c, m) => { c ? passed++ : failed++; console.log((c ? '  ✓ ' : '  ✗ ') + m) };
const KEY = 'test-passcode-28';
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'rr-'));
const start = (opts = {}) => new Promise(r => { const a = createApp({dataDir: dir, teamKey: KEY, log: {error() {}}, ...opts}); a.server.listen(0, '127.0.0.1', () => r({...a, url: `http://127.0.0.1:${a.server.address().port}/`})) });

(async () => {
  console.log('Railway server');
  let app = await start();
  const h = await (await fetch(app.url + 'api/health')).json();
  ok(h.app === 'race-room' && h.sync === true, 'health check answers');
  ok((await fetch(app.url + 'api/state')).status === 401, 'shared log refuses requests without the passcode');
  ok((await fetch(app.url + 'api/state', {headers: {'x-team-key': 'nope'}})).status === 401, 'wrong passcode refused');
  ok((await fetch(app.url + '../etc/passwd')).status === 404 && (await fetch(app.url + 'server.js')).status === 404, 'only the app page is served');

  const b = await chromium.launch();
  async function phone(url) {
    const ctx = await b.newContext({...devices['iPhone 13']});
    await ctx.route('**/*', r => r.request().url().startsWith(url) ? r.continue() : r.abort());
    const page = await ctx.newPage(); const errors = [];
    page.on('pageerror', e => errors.push(e.message));
    page.on('console', m => { if (m.type() === 'error' && /Content Security Policy/i.test(m.text())) errors.push(m.text()) });
    await page.goto(url); await page.waitForTimeout(600);
    if (await page.isVisible('#dlg[open]')) await page.click('#mcancel');
    return {ctx, page, errors};
  }
  async function connect(P, key = KEY) {
    await P.page.goto(app.url + '#setup'); await P.page.waitForTimeout(300);
    await P.page.fill('[data-form=teamkey] [name=key]', key);
    await Promise.all([P.page.waitForNavigation(), P.page.click('[data-form=teamkey] button.y')]);
    await P.page.waitForTimeout(900);
  }
  const J = await phone(app.url);
  ok((await J.page.innerText('#view')).includes('Enter the team passcode'), 'without a passcode: saves on this phone and says how to share');
  // a record made before connecting
  await J.page.goto(app.url + '#log'); await J.page.waitForTimeout(200);
  await J.page.evaluate(() => document.querySelector('[data-act^="log"]')?.click()); await J.page.waitForTimeout(200);
  if (await J.page.isVisible('#dlg[open]')) { await J.page.fill('#mf [name=title]', 'Solo run before sharing'); await J.page.fill('#mf [name=min]', '30'); await J.page.click('#msave'); await done(J.page) }
  await connect(J, 'wrong-one');
  ok((await J.page.innerText('#view')).includes('wrong passcode'), 'wrong passcode in the app shows a clear message');
  await connect(J);
  ok((await J.page.innerText('#sync')).includes('Shared team log'), 'Josh connects with the passcode');
  const st = await (await fetch(app.url + 'api/state', {headers: {'x-team-key': KEY}})).json();
  ok(Object.values(st.entries).some(e => e.title === 'Solo run before sharing'), 'record made before connecting is uploaded');
  ok(st.settings && st.settings.state, 'settings uploaded');

  const A = await phone(app.url); await connect(A);
  await A.page.goto(app.url + '#log'); await A.page.waitForTimeout(300);
  ok((await A.page.innerText('#view')).includes('Solo run before sharing'), 'Anthony sees Josh’s record');
  await J.page.goto(app.url + '#race'); await J.page.waitForTimeout(200);
  for (let i = 0; i < 10; i++) await J.page.click('[data-act="nudge:-15"]');
  await J.page.click('[data-act=commitgoal]');
  await A.page.waitForTimeout(6500);
  ok((await A.page.innerText('#trio .g strong')) === '1:02:30', 'Josh commits 1:02:30 → Anthony’s phone updates within seconds');
  const id = Object.values(st.entries).find(e => e.title === 'Solo run before sharing').id;
  await A.page.click(`[data-act="del:logs:${id}"]`); await A.page.click('#msave'); await A.page.waitForTimeout(400);
  await J.page.goto(app.url + '#log'); await J.page.waitForTimeout(6000);
  ok(!(await J.page.innerText('#view')).includes('Solo run before sharing'), 'deletion on Anthony’s phone reaches Josh’s');

  // restart the server: data must survive (Railway volume)
  await app.flush(); await new Promise(r => app.server.close(r)); app.server.closeAllConnections?.();
  app = await start();
  const P = await phone(app.url); await connect(P);
  ok((await P.page.innerText('#trio .g strong')) === '1:02:30', 'after a server restart the shared goal is still 1:02:30');
  ok(!J.errors.length && !A.errors.length && !P.errors.length, 'no script or CSP errors ' + [...J.errors, ...A.errors, ...P.errors].join('; '));
  await b.close(); app.server.close(); app.server.closeAllConnections?.();
  console.log(`\n${passed} passed, ${failed} failed`); process.exitCode = failed ? 1 : 0;
})().catch(e => { console.error(e); process.exitCode = 1; process.exit(1) });
