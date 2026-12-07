// Acceptance test for Race Room. Run: node tests/acceptance.js  (needs Playwright + Chromium)
// Placement is re-derived independently from the raw official scrape (raw/*.json), not from the app's code.
const {open, ORIGIN, ROOT} = require('./harness');
const fs = require('fs'), path = require('path');
const shots = path.join(__dirname, 'shots'); fs.mkdirSync(shots, {recursive: true});
let passed = 0, failed = 0;
const ok = (c, msg) => { if (c) { passed++; console.log('  ✓ ' + msg) } else { failed++; console.log('  ✗ ' + msg) } };
const sec = s => { const p = s.split(':').map(Number); return p.reduce((a, x) => a * 60 + x, 0) };
const fmt = n => { const h = Math.floor(n / 3600), m = Math.floor(n / 60) % 60, s = n % 60; return h ? `${h}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}` : `${m}:${String(s).padStart(2, '0')}` };

// Independent reference: official list, pairs counted once.
function officialField(raw) {
  const rows = JSON.parse(fs.readFileSync(path.join(ROOT, 'raw', raw))).rows, seen = new Set(), out = [];
  for (const r of rows) { const k = r.names.toLowerCase().split(', ').sort().join('|'); if (seen.has(k)) continue; seen.add(k); out.push({place: +r.place, total: sec(r.total), names: r.names}) }
  return out;
}
const F26 = officialField('tor26_full.json'), F25 = officialField('tor_full.json'), F24 = officialField('tor24_full.json');
const done = async pg => { await pg.waitForTimeout(150); if (await pg.isVisible('#dlg[open]') && (await pg.textContent('#mt')) === 'Logged') { await pg.click('#msave'); await pg.waitForTimeout(150) } };
const expectPlace = (F, t) => 1 + F.filter(x => x.total < t).length;

// Race Room v1 data, in the exact shape the original page stored.
const v1 = {revision: 'r1', state: {date: '', city: '', start: '2026-12-07', phase: null, goal: 3900, run: 255, zone: 270, budgets: [250, 130, 170, 210, 240, 100, 210, 250], splits: [50, 50, 50, 50, 50, 50, 50, 50], openers: ['Josh', 'Josh', 'Anthony', 'Josh', 'Josh', 'Josh', 'Josh', 'Josh'],
  targets: {Josh: {five: 1200, loaded: 255, ski: 125, row: 120, wall: 65}, Anthony: {five: 1200, loaded: 255, ski: 125, row: 120, wall: 65}},
  logs: [{id: 'v1-log-1', date: '2026-12-01', created: 1764590000000, note: 'From the old page', who: 'Team', title: 'Saturday partner practice', minutes: 40}],
  bench: [{id: 'v1-bench-1', date: '2026-11-28', created: 1764300000000, note: '', who: 'Josh', key: 'five', value: 1395}],
  team: [{id: 'v1-team-1', date: '2026-11-30', created: 1764500000000, note: '', key: '7', value: 262}],
  sims: [{id: 'v1-sim-1', date: '2026-11-20', created: 1763600000000, note: 'Old totals-only rehearsal', parts: [2280, 1700, 330]}]}};

(async () => {
  const A = await open({phone: true, storage: ['race-room-josh-anthony-v1', JSON.stringify(v1)]});
  const p = A.page;
  const txt = s => p.locator(s).first().innerText();
  const placeNow = async () => (await txt('.place .big')).trim();
  const clock = async () => (await txt('.clock')).trim();
  const boardNames = () => p.$$eval('.board .brow:not(.me) .nm', a => a.map(x => x.textContent.trim()));
  const typeTarget = async v => { await p.click('.clock'); await p.fill('#clockin', v); await p.press('#clockin', 'Enter'); await p.waitForTimeout(150) };
  const dlgFill = async (name, v) => p.fill(`#mf [name="${name}"]`, v);
  const go = async r => { await p.evaluate(h => location.hash = h, r); await p.waitForTimeout(200) };

  console.log('1. Upgrade from Race Room v1 keeps records');
  ok(await p.isVisible('#dlg[open]'), 'onboarding opens on first run');
  await p.selectOption('#mf [name=lv_Josh]', 'trained'); await p.selectOption('#mf [name=d_Josh]', '4');
  await p.selectOption('#mf [name=lv_Anthony]', 'steady'); await p.selectOption('#mf [name=eq_ski]', '1'); await p.selectOption('#mf [name=eq_sled]', '0');
  await p.screenshot({path: path.join(shots, 'acc-onboarding.png')});
  await p.click('#msave'); await p.waitForTimeout(200);
  ok(!(await p.isVisible('#dlg[open]')), 'onboarding saved (unknowns skipped)');
  ok((await txt('#trio .g strong')) === '1:05:00', 'committed goal migrated: 1:05:00');
  await go('log'); const logText = await txt('#view');
  ok(logText.includes('Saturday partner practice') && logText.includes('5 km run') && logText.includes('Wall balls') && logText.includes('Partial rehearsal') === false, 'v1 session, benchmark, team split and rehearsal all listed');
  ok(logText.includes('Race rehearsal'), 'v1 totals-only rehearsal shown as a complete rehearsal');
  ok(await p.evaluate(() => !!localStorage.getItem('race-room-josh-anthony-v1')), 'v1 storage left intact as backup');
  await go('plan'); await p.click('[data-act="phase:2"]'); await p.waitForTimeout(150); const planTxt = await txt('#view');
  ok(planTxt.includes('No sled') && planTxt.includes('5 × 1 km at goal race-km pace'), 'Build plan uses onboarding answers (no sled → substitution; Josh “trained” dose)');
  ok((planTxt.match(/<h4>|Josh\n/g) || []).length >= 0 && (await p.$$eval('.sess .d', a => a.filter(x => x.textContent === 'Josh').length)) === 3, 'Josh: 4 days − 1 partner day = 3 solo sessions');

  console.log('2. Teams around 1:05:00 (Toronto 2026)');
  await go('race');
  ok((await clock()) === '1:05:00', 'target editor starts at the 1:05:00 goal');
  const p65 = expectPlace(F26, 3900);
  ok(await placeNow() === String(p65), `hypothetical place for 1:05:00 = ${p65} (independent count of 1,357 official results)`);
  const n65 = await boardNames();
  const exp65 = [...F26.filter(x => x.total < 3900).slice(-3), ...F26.filter(x => x.total > 3900).slice(0, 3)].map(x => x.names.replace(', ', ' & '));
  ok(JSON.stringify(n65) === JSON.stringify(exp65), 'board shows the 3 real teams on each side: ' + n65.join(' | '));

  console.log('3. Change 1:05:00 → 1:02:30 with the ±15 s control');
  for (let i = 0; i < 10; i++) await p.click('[data-act="nudge:-15"]');
  ok((await clock()) === '1:02:30', 'ten taps of −15 s → 1:02:30');
  ok((await txt('.tstatus')).includes('Preview') && (await txt('#trio .g strong')) === '1:05:00', 'shown as preview; committed goal unchanged until committed');
  const p6230 = expectPlace(F26, 3750);
  ok(await placeNow() === String(p6230), `preview place updates immediately: ${p6230}`);
  const n6230 = await boardNames();
  const exp6230 = [...F26.filter(x => x.total < 3750).slice(-3), ...F26.filter(x => x.total > 3750).slice(0, 3)];
  ok(JSON.stringify(n6230) === JSON.stringify(exp6230.map(x => x.names.replace(', ', ' & '))), 'board around 1:02:30: ' + n6230.join(' | '));
  const gaps = await p.$$eval('.board .brow:not(.me) .tm span', a => a.map(x => x.textContent));
  ok(gaps[0] === '−' + fmt(3750 - exp6230[0].total) && gaps[3] === '+' + fmt(exp6230[3].total - 3750), 'signed gaps correct: ' + gaps.join(' '));
  const links = await p.$$eval('.board a[href^="https://results.hyrox.com/season-9/?content=detail"]', a => a.length);
  ok(links === 6, 'each real team links to its official result page');
  await p.screenshot({path: path.join(shots, 'acc-preview-10230.png')});
  await p.click('[data-act=discard]');
  ok((await clock()) === '1:05:00', 'discard returns to the committed goal');
  for (let i = 0; i < 10; i++) await p.click('[data-act="nudge:-15"]');
  await p.click('[data-act=commitgoal]'); await p.waitForTimeout(200);
  ok((await txt('#trio .g strong')) === '1:02:30', 'committed: team goal 1:02:30');

  console.log('4. Race budget: lock a station and fit');
  await go('budget');
  await p.fill('[data-seg=st1]', '2:05'); await p.press('[data-seg=st1]', 'Tab'); await p.waitForTimeout(150);
  await p.click('[data-act="lock:st1"]'); await p.waitForTimeout(150);
  ok((await txt('.absorb')).toLowerCase().includes('locked · 1 of 17'), 'sled push locked at 2:05');
  ok((await txt('.absorb')).includes(fmt(3750 - 125)), 'open segments must absorb 1:02:30 − 2:05 = ' + fmt(3750 - 125));
  await p.click('[data-act=fit]'); await p.waitForTimeout(150);
  const planned = await p.$eval('#trio div:nth-child(2) strong', e => e.textContent);
  ok(planned === '1:02:30', 'fit: sum of planned splits now equals goal (' + planned + ')');
  ok(await p.inputValue('[data-seg=st1]') === '2:05', 'locked split unchanged by fit');
  await p.fill('[data-seg=rox]', '59:00'); await p.press('[data-seg=rox]', 'Tab'); await p.waitForTimeout(100);
  await p.click('[data-act="lock:rox"]'); await p.waitForTimeout(150);
  ok((await txt('#view')).includes('Not possible with these locks') && (await txt('#view')).includes('Shortfall'), 'impossible locks show a shortfall');
  await p.click('[data-act="lock:rox"]'); await p.fill('[data-seg=rox]', '4:30'); await p.press('[data-seg=rox]', 'Tab'); await p.waitForTimeout(100);
  await p.click('[data-act=fit]'); await p.waitForTimeout(150);
  await p.locator('details.hand').nth(7).locator('summary').click();
  await p.selectOption('[data-change="hand:7:turn"]', '15'); await p.waitForTimeout(150);
  ok((await p.locator('details.hand').nth(7).innerText()).includes('Josh: 4 turns, 50 reps'), 'wall balls 50/50 in sets of 15 → practical turns');
  await p.screenshot({path: path.join(shots, 'acc-budget.png'), fullPage: true});

  console.log('5. Log Anthony’s benchmark');
  await go('athletes'); await p.click('[data-act="ath:Anthony"]'); await p.click('[data-act="bench:Anthony"]');
  await p.selectOption('#mf [name=key]', 'five'); await dlgFill('time', '21:30'); await p.click('#msave'); await done(p);
  ok((await txt('#view table')).includes('21:30'), 'Anthony 5 km 21:30 appears as baseline and latest');

  console.log('6. Record a team rehearsal');
  await go('log'); await p.click('[data-act=sim]');
  const runs = ['4:20', '4:35', '4:40', '4:38', '4:45', '4:40', '4:42', '4:30'], sts = ['4:05', '2:05', '3:10', '3:40', '4:20', '1:45', '3:50', '4:30'];
  for (let i = 0; i < 8; i++) { await dlgFill('r' + i, runs[i]); await dlgFill('s' + i, sts[i]) }
  await dlgFill('rox', '5:10'); await p.click('#msave'); await done(p);
  const simTotal = runs.concat(sts, ['5:10']).map(sec).reduce((a, b) => a + b);
  ok((await txt('#trio div:nth-child(3) strong')) === fmt(simTotal), 'latest rehearsal shown as third number: ' + fmt(simTotal));
  await go('race');
  const ft = (await txt('#view')).toLowerCase();
  ok(ft.includes('where we find ' + fmt(simTotal - 3750)), 'gap from rehearsal to 1:02:30 shown: ' + fmt(simTotal - 3750));
  ok(ft.includes('biggest opportunity') && ft.includes('test it:'), 'biggest measured opportunity + one workout recommended');
  ok(ft.includes('splits behind this'), 'shows the recorded splits behind the recommendation');
  await p.click('.board [data-act^=cmpteam]'); await p.waitForTimeout(200);
  const cmp = await txt('#view');
  ok(/This pair finished \d+:\d\d (ahead of|behind) your rehearsal/.test(cmp), 'side-by-side insight: ' + (cmp.match(/This pair[^.]*\./) || [''])[0]);
  await p.screenshot({path: path.join(shots, 'acc-compare.png'), fullPage: true});

  console.log('7. Reload: everything persists');
  await p.reload(); await p.waitForSelector('#trio strong'); await p.waitForTimeout(200);
  ok(!(await p.isVisible('#dlg[open]')), 'onboarding not shown again');
  ok((await txt('#trio .g strong')) === '1:02:30', 'goal 1:02:30 persisted');
  ok((await txt('#trio div:nth-child(3) strong')) === fmt(simTotal), 'rehearsal persisted');
  await go('budget'); ok(await p.getAttribute('[data-act="lock:st1"]', 'aria-pressed') === 'true' && await p.inputValue('[data-seg=st1]') === '2:05', 'sled-push lock persisted');
  await go('athletes'); await p.click('[data-act="ath:Anthony"]'); ok((await txt('#view table')).includes('21:30'), 'Anthony benchmark persisted');
  await go('log'); ok((await txt('#view')).includes('Saturday partner practice'), 'v1 records still present');

  console.log('8. Tied result (Toronto 2025)');
  await go('race'); await p.selectOption('#evpick', 'yyz25'); await p.waitForTimeout(200);
  const tieT = F25.find((x, i) => F25.filter(y => y.total === x.total).length >= 2 && x.total > 3500).total;
  await typeTarget(fmt(tieT));
  const tiedN = F25.filter(x => x.total === tieT).length;
  ok(await placeNow() === String(expectPlace(F25, tieT)), `target ${fmt(tieT)} equals ${tiedN} real teams → place ${expectPlace(F25, tieT)} (shared faster place)`);
  ok((await txt('#view')).includes(`${tiedN} teams finished in exactly ${fmt(tieT)}`), 'tie explained');
  ok((await p.$$eval('.board .brow .tm span', a => a.filter(x => x.textContent === 'tied').length)) === tiedN, 'tied teams listed with gap “tied”');
  ok((await txt('.facts')).includes('1,038 ranked teams (1 duplicate entry counted once)'), 'duplicate pair counted once: 1,039 published → 1,038');
  await typeTarget('1:17:30');
  ok(await placeNow() === String(expectPlace(F25, 4650)), `place after duplicate removal = ${expectPlace(F25, 4650)}`);

  console.log('9. Incomplete leaderboard (Toronto 2024, places 1–200 of 346)');
  await p.selectOption('#evpick', 'yyz24'); await p.waitForTimeout(200);
  await typeTarget('1:02:30');
  ok(await placeNow() === String(expectPlace(F24, 3750)) && (await txt('.facts')).includes('Partial snapshot · places 1–200 of 346'), `inside covered range: exact place ${expectPlace(F24, 3750)}, coverage labelled`);
  await typeTarget('1:45:00');
  ok(await placeNow() === '201+', 'beyond covered range: “201+”, no invented exact place');
  ok((await txt('.board')).includes('This snapshot stops at place 200'), 'no teams invented beyond the snapshot');
  await p.screenshot({path: path.join(shots, 'acc-partial.png')});

  console.log('10. Faster / slower than the whole field');
  await p.selectOption('#evpick', 'yyz26'); await p.waitForTimeout(150);
  await typeTarget('45:00'); ok(await placeNow() === '1' && (await txt('#view')).includes('Faster than every team'), 'faster than all: place 1');
  await typeTarget('3:30:00'); ok(await placeNow() === String(F26.length + 1) && (await txt('#view')).includes('Slower than every ranked team'), 'slower than all: place ' + (F26.length + 1));

  console.log('11. Mobile target editor');
  await p.click('.clock'); ok(await p.getAttribute('#clockin', 'inputmode') === 'numeric', 'numeric keypad');
  await p.fill('#clockin', '10230'); await p.press('#clockin', 'Enter'); await p.waitForTimeout(100);
  ok((await clock()) === '1:02:30', 'digits-only “10230” → 1:02:30');
  await p.click('.clock'); await p.fill('#clockin', '1:75:00'); await p.press('#clockin', 'Enter'); await p.waitForTimeout(100);
  ok((await txt('#toast')).includes('not a time'), 'invalid time rejected with a message');
  await p.keyboard.press('Escape');
  const box = await p.locator('.clock').boundingBox(), nud = await p.locator('[data-act="nudge:-15"]').boundingBox();
  ok(box.height >= 60 && nud.height >= 44 && nud.width >= 44, `clock ${Math.round(box.height)} px tall; ±15 buttons ${Math.round(nud.width)}×${Math.round(nud.height)} px`);
  await p.screenshot({path: path.join(shots, 'acc-mobile-target.png')});
  for (const r of ['race', 'budget', 'athletes', 'plan', 'log', 'compare', 'setup']) {
    await go(r); const w = await p.evaluate(() => document.documentElement.scrollWidth - innerWidth);
    if (w > 0) ok(false, `${r}: page wider than phone by ${w}px`);
  }
  ok(true, 'no view scrolls sideways at 390 px');

  console.log('12. Dark everywhere (computed styles)');
  const white = [];
  for (const r of ['race', 'budget', 'athletes', 'plan', 'log', 'compare', 'setup', 'dialog']) {
    if (r === 'dialog') { await go('log'); await p.click('[data-act=sim]') } else await go(r);
    white.push(...await p.evaluate(r => [...document.querySelectorAll('*')].filter(e => e.getClientRects().length).flatMap(e => {
      const cs = getComputedStyle(e), o = [];
      if (/^rgba?\((25[0-5]|24\d|23\d), (25[0-5]|24\d|23\d), (25[0-5]|24\d|23\d)(, 1)?\)$/.test(cs.backgroundColor)) o.push(r + ' bg ' + e.tagName + '.' + e.className);
      if (cs.color === 'rgb(255, 255, 255)') o.push(r + ' text ' + e.tagName + '.' + e.className);
      return o;
    }), r));
    if (r === 'dialog') await p.click('#mcancel');
  }
  ok(white.length === 0, 'no white/near-white backgrounds or pure-white text' + (white.length ? ': ' + white.slice(0, 5).join(', ') : ''));
  ok(await p.evaluate(() => getComputedStyle(document.documentElement).colorScheme) === 'dark', 'native controls use color-scheme: dark');

  console.log('13. Export → import merge between two phones');
  await go('log');
  const [dl] = await Promise.all([p.waitForEvent('download'), p.click('[data-act=export]')]);
  const file = path.join(shots, 'export-josh.json'); await dl.saveAs(file);
  const exported = JSON.parse(fs.readFileSync(file));
  ok(exported.format === 'race-room-v2' && exported.state.bench.length === 2 && exported.state.sims.length === 2, 'export holds both athletes’ benchmarks and both rehearsals');
  const B = await open({phone: true}); const q = B.page;
  await q.click('#mcancel');
  await q.evaluate(() => location.hash = 'log'); await q.waitForTimeout(150);
  await q.click('[data-act=log]'); await q.selectOption('#mf [name=who]', 'Anthony'); await q.fill('#mf [name=title]', 'Anthony easy run'); await q.fill('#mf [name=min]', '35'); await q.click('#msave'); await done(q); await q.waitForTimeout(150);
  for (let k = 0; k < 2; k++) {
    await q.click('[data-act=import]'); await q.setInputFiles('#tfile', file); await q.waitForTimeout(200); await q.click('#msave'); await q.waitForTimeout(200);
  }
  const cnt = await q.$$eval('.entry', a => a.length);
  ok(cnt === exported.state.logs.length + exported.state.bench.length + exported.state.team.length + exported.state.sims.length + 1, `merged twice: ${cnt} entries, each counted once`);
  ok((await q.innerText('#view')).includes('Anthony easy run') && (await q.innerText('#view')).includes('Saturday partner practice'), 'both phones’ entries present');
  ok((await q.innerText('#trio .g strong')) === '1:05:00', '“keep my settings” left this phone’s goal alone');
  await q.reload(); await q.waitForSelector('#trio strong'); await q.evaluate(() => location.hash = 'log'); await q.waitForTimeout(150);
  ok(await q.$$eval('.entry', a => a.length) === cnt, 'merge persisted after reload');
  await B.browser.close();

  console.log('14. Projection from the log + smart quick log');
  await go('race');
  const fcTxt = await txt('.fc');
  ok(fcTxt.includes('Race-day projection') || fcTxt.toLowerCase().includes('race-day projection'), 'projection panel on the race page');
  ok((await txt('.fc .fcbox:nth-child(1) b')) === fmt(simTotal), 'today’s level = the fully measured rehearsal: ' + fmt(simTotal));
  const projT = sec(await txt('.fc .fcbox.hi b')), shownPl = +(await txt('.fc .fcbox:nth-child(3) b')).replace(/[^\d]/g, '');
  const N28 = F26.length + (F26.length - F25.length) * 2, expPl = 1 + Math.round(F26.filter(x => x.total < projT).length / F26.length * N28);
  ok(shownPl === expPl, `Toronto 2028 place re-derived from raw results: ~#${expPl} of ~${N28} for ${fmt(projT)}`);
  ok((await txt('.fc')).includes('not a result'), 'projection labelled as not a result');
  await p.click('.fab'); await p.waitForTimeout(150);
  const prev = async v => { await p.fill('#qin', v); await p.waitForTimeout(120); return txt('#qprev') };
  ok((await prev('sled push 2:05 then 4:20')).includes('Team · Sled push · 2:05 + next km 4:20'), 'quick log: “sled push 2:05 then 4:20” → team split + next run');
  ok((await prev('full sim 1:08:40')).includes('race rehearsal · 1:08:40'), 'quick log: “full sim 1:08:40” → rehearsal');
  const yest = await prev('Josh 45 min easy run yesterday');
  ok(yest.includes('Josh · Easy run · 45 min'), 'quick log: “Josh 45 min easy run yesterday” → session for Josh');
  ok((await prev('Josh 500 ski 1:52')).includes('Josh · 500 m SkiErg · 1:52'), 'quick log: “Josh 500 ski 1:52” → SkiErg benchmark');
  ok((await prev('21:30')).includes('not what it was for'), 'quick log: a bare time asks what it was');
  ok((await prev('Anthony 5k 21:00')).includes('Projection'), 'live preview shows the projection change before saving');
  await p.click('#msave'); await p.waitForTimeout(250);
  const impTxt = await txt('#mf');
  ok((await p.textContent('#mt')) === 'Logged' && /personal best/i.test(impTxt) && impTxt.includes('21:00'), 'after saving: “what changed” sheet with the personal best');
  ok(/Projected race day/i.test(impTxt) && /Projected place/i.test(impTxt), 'the same entry updates projected time and projected place');
  await p.screenshot({path: path.join(shots, 'acc-impact.png')});
  await p.click('#msave'); await p.waitForTimeout(150);
  ok(!(await p.isVisible('#dlg[open]')), 'Done closes the sheet');
  await go('athletes'); await p.click('[data-act="ath:Anthony"]');
  ok((await txt('#view table')).includes('21:00'), 'quick-logged 5 km appears on Anthony’s profile');
  await go('budget');
  ok((await txt('.seg em.now')).includes('Now ~'), 'budget shows today’s level per segment');
  await go('plan');
  ok(!(await p.$('.timeline')) && (await p.$$eval('.rail button', b => b.every(x => x.scrollWidth <= x.clientWidth + 1))), 'plan phases: no clipped labels');
  await go('setup'); await p.fill('[name=race]', '2028-01-01'); await p.click('[data-form=setup] button.y'); await p.waitForTimeout(200); await go('plan');
  ok(await p.$('.ptl') && (await p.textContent('.rail')).includes('Jan 1'), 'with a race date: real-length timeline + dates on each phase');

  ok(A.errors.length === 0, 'no script errors' + (A.errors.length ? ': ' + A.errors.join('; ') : ''));
  await A.browser.close();
  console.log(`\n${passed} passed, ${failed} failed`);
  process.exitCode = failed ? 1 : 0;
})().catch(e => { console.error(e); process.exitCode = 1 });
