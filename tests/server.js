// The Railway server for real: phones sync with no setup, optional passcode, persistence across a restart,
// and watch sync (Garmin → Strava → Race Room) against a local stand-in for the Strava API.
const {chromium, devices} = require('playwright');
const {createApp} = require('../server');
const http = require('http'), fs = require('fs'), os = require('os'), path = require('path');
let passed = 0, failed = 0;
const done = async pg => { await pg.waitForTimeout(200); if (await pg.isVisible('#dlg[open]') && (await pg.textContent('#mt')) === 'Logged') { await pg.click('#msave'); await pg.waitForTimeout(150) } };
const ok = (c, m) => { c ? passed++ : failed++; console.log((c ? '  ✓ ' : '  ✗ ') + m) };
const KEY = 'test-passcode-28';
const day = n => new Date(Date.now() - n * 864e5).toISOString().slice(0, 10);

// ---- Strava stand-in ----
const calls = {token: 0, refresh: 0, deauth: 0, list: 0, detail: 0, after: []};
const acts = [
  {id: 101, name: 'Morning Run', sport_type: 'Run', distance: 8020, moving_time: 2400, start_date: day(2) + 'T12:00:00Z', start_date_local: day(2) + 'T07:00:00Z', device_name: 'Garmin Forerunner 265'},
  {id: 102, name: 'Lunch Ride', sport_type: 'Ride', distance: 20000, moving_time: 3000, start_date: day(1) + 'T16:00:00Z', start_date_local: day(1) + 'T11:00:00Z', device_name: 'Garmin Forerunner 265'},
  {id: 103, name: 'Strength', sport_type: 'WeightTraining', distance: 0, moving_time: 2700, start_date: day(1) + 'T22:00:00Z', start_date_local: day(1) + 'T17:00:00Z'},
];
const mock = http.createServer((req, res) => {
  const u = new URL(req.url, 'http://x'); let body = '';
  req.on('data', c => body += c); req.on('end', () => {
    const j = (o, c = 200) => { res.writeHead(c, {'content-type': 'application/json'}); res.end(JSON.stringify(o)) };
    if (u.pathname === '/oauth/authorize') { const r = new URL(u.searchParams.get('redirect_uri')); r.search = new URLSearchParams({code: 'abc', scope: 'read,activity:read_all', state: u.searchParams.get('state')}); res.writeHead(302, {location: r.toString()}); return res.end() }
    if (u.pathname === '/oauth/token') { const f = new URLSearchParams(body);
      if (f.get('client_secret') !== 'sec') return j({}, 401);
      if (f.get('grant_type') === 'authorization_code') { calls.token++; return j({access_token: 'old', refresh_token: 'r1', expires_at: Math.floor(Date.now() / 1000) - 10, athlete: {id: 9, firstname: 'Test', lastname: 'Athlete'}}) }
      calls.refresh++; return j({access_token: 'fresh', refresh_token: 'r2', expires_at: Math.floor(Date.now() / 1000) + 21600}) }
    if (u.pathname === '/oauth/deauthorize') { calls.deauth++; return j({}) }
    if (req.headers.authorization !== 'Bearer fresh') return j({message: 'Authorization Error'}, 401);
    if (u.pathname === '/api/v3/athlete/activities') { calls.list++; calls.after.push(+u.searchParams.get('after')); return j(+u.searchParams.get('page') > 1 ? [] : acts.filter(a => Date.parse(a.start_date) / 1000 > +u.searchParams.get('after'))) }
    if (u.pathname === '/api/v3/activities/101') { calls.detail++; return j({...acts[0], best_efforts: [{name: '1k', elapsed_time: 250}, {name: '5k', elapsed_time: 1335}]}) }
    j({}, 404);
  });
});

(async () => {
  await new Promise(r => mock.listen(0, '127.0.0.1', r));
  const M = `http://127.0.0.1:${mock.address().port}`;
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'rr-'));
  const start = (o = {}) => new Promise(r => { const a = createApp({dataDir: dir, log: {error() {}}, strava: {clientId: 'cid', clientSecret: 'sec', oauth: M + '/oauth', api: M + '/api/v3'}, ...o}); a.server.listen(0, '127.0.0.1', () => r({...a, url: `http://127.0.0.1:${a.server.address().port}/`})) });
  const stop = async a => { await a.flush(); await new Promise(r => { a.server.close(r); a.server.closeAllConnections?.() }) };
  const b = await chromium.launch();
  async function phone(app) {
    const ctx = await b.newContext({...devices['iPhone 13']});
    await ctx.route('**/*', r => r.request().url().startsWith('http://127.0.0.1:') ? r.continue() : r.abort());
    const page = await ctx.newPage(); const errors = [];
    page.on('pageerror', e => errors.push(e.message));
    page.on('console', m => { if (m.type() === 'error' && /Content Security Policy/i.test(m.text())) errors.push(m.text()) });
    await page.goto(app.url); await page.waitForTimeout(700);
    if (await page.isVisible('#dlg[open]')) await page.click('#mcancel');
    return {ctx, page, errors};
  }
  const go = async (P, app, h) => { await P.page.goto(app.url + '#' + h); await P.page.waitForTimeout(400) };

  console.log('Railway server · automatic sync (no passcode)');
  let app = await start();
  const h = await (await fetch(app.url + 'api/health')).json();
  ok(h.app === 'race-room' && h.sync && !h.passcode && h.strava === true, 'health: sync on, no passcode, watch sync configured');
  ok((await fetch(app.url + 'server.js')).status === 404 && (await fetch(app.url + 'raw/tor26_full.json')).status === 404, 'only the app page is served');
  const J = await phone(app);
  ok((await J.page.innerText('#sync')).includes('Shared team log'), 'Josh’s phone joins the shared log with no setup');
  await go(J, app, 'log'); await J.page.click('[data-act=log]');
  await J.page.fill('#mf [name=title]', 'Phone one session'); await J.page.fill('#mf [name=min]', '30'); await J.page.click('#msave'); await done(J.page);
  const A = await phone(app);
  await go(A, app, 'log');
  ok((await A.page.innerText('#view')).includes('Phone one session'), 'Anthony’s phone sees it with no setup either');
  await go(J, app, 'race'); for (let i = 0; i < 10; i++) await J.page.click('[data-act="nudge:-15"]');
  await J.page.click('[data-act=commitgoal]'); await A.page.waitForTimeout(6000);
  ok((await A.page.innerText('#trio .g strong')) === '1:02:30', 'goal change reaches the other phone within seconds');
  await go(J, app, 'setup');
  ok(!(await J.page.$('[data-form=teamkey]')), 'no passcode box anywhere');

  console.log('Watch sync (Garmin → Strava → Race Room)');
  await J.page.click('[data-act="wcon:Josh"]'); await J.page.waitForURL(/#setup/); await J.page.waitForTimeout(1500);
  ok(calls.token === 1 && calls.refresh >= 1, 'connect: code exchanged, expired token refreshed before importing');
  let s1 = await (await fetch(app.url + 'api/state')).json();
  const imported = Object.values(s1.entries).filter(e => e.src === 'strava');
  ok(imported.length === 3 && imported.every(e => e.who === 'Josh' && e.kind === 'logs'), 'imports the last 60 days of activities as Josh’s sessions: ' + imported.map(e => e.title).join(', '));
  ok(JSON.stringify(s1).indexOf('fresh') < 0 && JSON.stringify(s1).indexOf('r2') < 0, 'Strava tokens never leave the server');
  const run = s1.entries['strava-101'];
  ok(run.minutes === 40 && run.dist === 8020 && run.best5k === 1335 && run.note.includes('Garmin Forerunner 265') && run.note.includes('8.02 km'), 'run carries device, distance, pace and its fastest 5 km');
  ok(!s1.entries['strava-102'].best5k && calls.detail === 1, 'only runs over 5 km are inspected for a 5 km effort');
  await go(J, app, 'setup'); await J.page.waitForTimeout(500);
  ok((await J.page.innerText('#watch')).includes('Test Athlete') && (await J.page.innerText('#watch')).includes('3 imported'), 'Setup shows Josh connected, 3 imported');
  await go(J, app, 'log'); await J.page.waitForTimeout(400);
  const logTxt = await J.page.innerText('#view');
  ok(logTxt.includes('Watch · Run') && logTxt.includes('Morning Run'), 'watch activities appear in the log, marked as from the watch');
  ok(logTxt.includes('22:15 5 km'), 'the 5 km inside the run is offered as a test');
  await J.page.click('[data-act="w5:strava-101"]'); await J.page.waitForTimeout(300);
  ok((await J.page.textContent('#mt')) === 'Logged' && /first 5 km run/i.test(await J.page.textContent('#mf')), 'accepting it records Josh’s 5 km test and shows what changed');
  await J.page.click('#msave'); await J.page.waitForTimeout(200);
  ok(!(await J.page.innerText('#view')).includes('Count it as a 5 km test'), 'suggestion goes away once accepted');
  await J.page.click('[data-act="del:logs:strava-103"]'); await J.page.click('#msave'); await J.page.waitForTimeout(500);
  const before = calls.list; await J.page.evaluate(() => fetch('api/strava/sync', {method: 'POST', headers: {'content-type': 'application/json'}, body: '{}'}));
  s1 = await (await fetch(app.url + 'api/state')).json();
  ok(calls.list > before && Object.values(s1.entries).filter(e => e.src === 'strava').length === 2 && !s1.entries['strava-103'], 'sync again: no duplicates, and a deleted activity is not re-imported');
  ok(calls.after.at(-1) >= Math.floor(Date.parse(acts[2].start_date) / 1000), 'later syncs ask Strava only for newer activities');
  await go(A, app, 'log'); await A.page.waitForTimeout(5500);
  ok((await A.page.innerText('#view')).includes('Morning Run'), 'Anthony’s phone shows Josh’s watch activities too');

  console.log('Restart and passcode mode');
  await stop(app); app = await start();
  ok((await (await fetch(app.url + 'api/state')).json()).entries['strava-101'] && (await (await fetch(app.url + 'api/strava')).json()).athletes.Josh.connected, 'after a restart: log and watch connection kept (volume)');
  await J.page.goto(app.url + '#setup'); await J.page.waitForTimeout(800);
  await J.page.click('[data-act="wdis:Josh"]'); await J.page.click('#msave'); await J.page.waitForTimeout(400);
  ok(calls.deauth === 1 && !(await (await fetch(app.url + 'api/strava')).json()).athletes.Josh.connected, 'disconnect revokes Strava access and removes the token');
  await stop(app); app = await start({teamKey: KEY, requirePasscode: true});
  ok((await fetch(app.url + 'api/state')).status === 401 && (await fetch(app.url + 'api/state', {headers: {'x-team-key': KEY}})).status === 200, 'optional passcode mode (REQUIRE_PASSCODE=1) still locks the log');
  const P = await phone(app);
  ok((await P.page.innerText('#view')).includes('Enter the team passcode'), 'locked server: the app asks for the passcode once');

  ok(![J, A, P].some(x => x.errors.length), 'no script or CSP errors ' + [J, A, P].flatMap(x => x.errors).join('; '));
  await b.close(); await stop(app); mock.close();
  console.log(`\n${passed} passed, ${failed} failed`); process.exitCode = failed ? 1 : 0;
})().catch(e => { console.error(e); process.exitCode = 1; process.exit(1) });
