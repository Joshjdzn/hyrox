// Two phones on the shared backend. The claude.ai artifact `db` API is replaced by an in-memory
// stand-in held in Node (same call shapes: doc/collection, set/delete, onSnapshot with metadata).
const {chromium, devices} = require('playwright');
const fs = require('fs'), path = require('path');
const ROOT = path.join(__dirname, '..'), ORIGIN = 'https://raceroom.test/';
let passed = 0, failed = 0;
const done = async pg => { await pg.waitForTimeout(200); if (await pg.isVisible('#dlg[open]') && (await pg.textContent('#mt')) === 'Logged') { await pg.click('#msave'); await pg.waitForTimeout(150) } };
const ok = (c, m) => { c ? passed++ : failed++; console.log((c ? '  ✓ ' : '  ✗ ') + m) };

const store = new Map(); const pages = [];
const docSnap = p => ({path: p, exists: store.has(p), body: store.get(p) || null});
const collSnap = c => ({coll: c, docs: [...store.entries()].filter(([k]) => k.startsWith(c + '/') && k.split('/').length === c.split('/').length + 1).map(([k, v]) => ({id: k.split('/').pop(), body: v}))});
async function broadcast(p) {
  const coll = p.split('/').slice(0, -1).join('/');
  for (const pg of pages) { await pg.evaluate(([d, c]) => window.__dbDeliver(d, c), [docSnap(p), collSnap(coll)]).catch(() => {}) }
}
const MOCK = () => {
  const subs = [];
  const meta = {fromCache: false, hasPendingWrites: false};
  const mkDoc = d => ({id: d.path.split('/').pop(), exists: d.exists, data: () => d.body ? JSON.parse(JSON.stringify(d.body)) : undefined, metadata: meta});
  window.__dbDeliver = (d, c) => { for (const s of subs) { if (s.doc === d.path) s.next(mkDoc(d)); if (s.coll === c.coll) s.next({docs: c.docs.map(x => ({id: x.id, exists: true, data: () => JSON.parse(JSON.stringify(x.body)), metadata: meta})), size: c.docs.length, empty: !c.docs.length, docChanges: () => [], metadata: meta}) } };
  const ref = p => ({id: p.split('/').pop(), path: p, set: b => window.__dbSet(p, JSON.parse(JSON.stringify(b))), update: b => window.__dbSet(p, b), delete: () => window.__dbDel(p), get: async () => mkDoc(await window.__dbGet(p)),
    onSnapshot(next) { subs.push({doc: p, next}); window.__dbGet(p).then(d => next(mkDoc(d))); return () => {} }});
  const db = {doc: ref, collection: c => ({path: c, doc: id => ref(c + '/' + id), onSnapshot(next) { subs.push({coll: c, next}); window.__dbColl(c).then(s => window.__dbDeliver({path: '-'}, s)); return () => {} }})};
  window.claude = {use: async n => n === 'db' ? db : null};
};
async function phone(seed) {
  const b = await chromium.launch(), ctx = await b.newContext({...devices['iPhone 13']});
  await ctx.route('**/*', r => r.request().url().startsWith(ORIGIN) ? r.fulfill({status: 200, contentType: 'text/html', body: fs.readFileSync(path.join(ROOT, 'index.html'))}) : r.abort());
  await ctx.exposeFunction('__dbSet', async (p, body) => { store.set(p, body); await broadcast(p) });
  await ctx.exposeFunction('__dbDel', async p => { store.delete(p); await broadcast(p) });
  await ctx.exposeFunction('__dbGet', async p => docSnap(p));
  await ctx.exposeFunction('__dbColl', async c => collSnap(c));
  if (seed) await ctx.addInitScript(([k, v]) => { if (!localStorage.getItem('__s')) { localStorage.setItem(k, v); localStorage.setItem('__s', 1) } }, seed);
  await ctx.addInitScript(MOCK);
  const page = await ctx.newPage(); const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  await page.goto(ORIGIN + 'index.html'); await page.waitForTimeout(800);
  pages.push(page); return {b, page, errors};
}
const v1 = {state: {goal: 3900, run: 255, zone: 270, budgets: [250, 130, 170, 210, 240, 100, 210, 250], splits: Array(8).fill(50), openers: Array(8).fill('Josh'), date: '', city: '', start: '2026-12-07', phase: null,
  targets: {Josh: {five: 1200, loaded: 255, ski: 125, row: 120, wall: 65}, Anthony: {five: 1200, loaded: 255, ski: 125, row: 120, wall: 65}},
  logs: [{id: 'old-1', date: '2026-12-01', created: 1, note: '', who: 'Team', title: 'Old partner practice', minutes: 40}], bench: [], team: [], sims: []}};

(async () => {
  console.log('Shared workspace: two phones');
  const J = await phone(['race-room-josh-anthony-v1', JSON.stringify(v1)]);
  ok((await J.page.innerText('#sync')).includes('Shared team log'), 'Josh’s phone connects to the shared log');
  ok([...store.keys()].includes('entries/old-1') && store.has('team/settings'), 'Josh’s existing local records and settings are uploaded once');
  await J.page.click('#mcancel').catch(() => {});
  const A = await phone();
  ok(!(await A.page.isVisible('#dlg[open]')), 'Anthony’s phone skips onboarding Josh already completed');
  await A.page.evaluate(() => location.hash = 'log'); await A.page.waitForTimeout(200);
  ok((await A.page.innerText('#view')).includes('Old partner practice'), 'Anthony sees Josh’s records');
  await A.page.evaluate(() => location.hash = 'athletes'); await A.page.waitForTimeout(150);
  await A.page.click('[data-act="ath:Anthony"]'); await A.page.click('[data-act="bench:Anthony"]');
  await A.page.fill('#mf [name=time]', '22:10'); await A.page.click('#msave'); await done(A.page); await A.page.waitForTimeout(400);
  await J.page.evaluate(() => location.hash = 'athletes'); await J.page.waitForTimeout(150); await J.page.click('[data-act="ath:Anthony"]');
  ok((await J.page.innerText('#view table')).includes('22:10'), 'Anthony’s benchmark appears on Josh’s phone');
  await J.page.evaluate(() => location.hash = 'race'); await J.page.waitForTimeout(150);
  for (let i = 0; i < 10; i++) await J.page.click('[data-act="nudge:-15"]');
  await J.page.click('[data-act=commitgoal]'); await J.page.waitForTimeout(400);
  ok((await A.page.innerText('#trio .g strong')) === '1:02:30', 'Josh commits 1:02:30 → Anthony’s goal updates');
  await A.page.evaluate(() => location.hash = 'log'); await A.page.waitForTimeout(150);
  await A.page.click('[data-act^="del:logs:old-1"]'); await A.page.click('#msave'); await A.page.waitForTimeout(400);
  await J.page.evaluate(() => location.hash = 'log'); await J.page.waitForTimeout(200);
  ok(!(await J.page.innerText('#view')).includes('Old partner practice') && !store.has('entries/old-1'), 'a deletion on one phone removes it on both');
  await J.page.reload(); await J.page.waitForTimeout(800); await J.page.evaluate(() => location.hash = 'log'); await J.page.waitForTimeout(200);
  ok(!(await J.page.innerText('#view')).includes('Old partner practice'), 'deleted entry is not re-uploaded from Josh’s local cache after reload');
  ok((await J.page.innerText('#trio .g strong')) === '1:02:30', 'shared goal persists after reload');
  ok(!J.errors.length && !A.errors.length, 'no script errors' + [...J.errors, ...A.errors].join('; '));
  await J.b.close(); await A.b.close();
  console.log(`\n${passed} passed, ${failed} failed`); process.exitCode = failed ? 1 : 0;
})().catch(e => { console.error(e); process.exitCode = 1 });
