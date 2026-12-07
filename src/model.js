// ---------- model: today's level from the log, its trend, and a race-day projection ----------
// Everything here is derived from your own entries plus the real published splits; nothing is stored.
const RUN_RULE = 1.15;   // only when no race run is logged: race km ≈ slower partner's 5 km pace × 1.15 (rule of thumb, labelled)
const TAU = 120;         // days: the observed improvement rate is assumed to fade, halving about every 12 weeks
const KNN = 25;          // real teams used to fill segments you have not measured
const SEGS = [...[...Array(8)].flatMap((_, i) => [{kind: 'runs', i, id: 'runs' + i}, {kind: 'st', i, id: 'st' + i}]), {kind: 'rox', id: 'rox'}];
const segOf = (x, g) => g.kind === 'rox' ? x.rox : x[g.kind][g.i];
const segName = g => g.kind === 'rox' ? 'Roxzone' : g.kind === 'st' ? STATIONS[g.i].name : `Run ${g.i + 1}`;
const BENCH_FOR = g => g.kind === 'runs' ? ['five', 'loaded'] : g.kind === 'st' ? ({0: ['ski'], 4: ['row'], 7: ['wall']})[g.i] || [] : [];
const SRC = {rehearsal: 'measured in a rehearsal', split: 'measured team split', derived: 'from 5 km tests (rule of thumb)', pattern: 'filled from similar real teams', plan: 'your plan'};

const pool = ev => ev._pool || (ev._pool = (() => {
  const P = ev.list.filter(x => full(x.runs) && full(x.st) && Number.isFinite(x.rox));
  const sd = SEGS.map(g => { const v = P.map(x => segOf(x, g)), m = sum(v) / v.length; return Math.sqrt(sum(v.map(y => (y - m) ** 2)) / v.length) || 1 });
  return {P, sd};
})());
const perfDates = s => [...new Set([...s.bench, ...s.team, ...s.sims].map(e => e.date))].sort();
const ord2 = (d, c) => d + ':' + String(Math.max(0, Math.round(c || 0))).padStart(15, '0');
const byTime = (a, b) => a.date.localeCompare(b.date) || a.created - b.created;

// Your level as of a date: measured segments first, then 5 km-derived runs, then the closest real teams for the rest.
function estimate(s, d, ev = EV[s.cmp]) {
  const known = {}, cons = [];
  const put = (id, v, date, src, created = 0) => { if (Number.isFinite(v)) known[id] = {v, date, src, at: ord2(date, created)} };
  const S = s.sims.filter(e => e.date <= d).sort(byTime), T = s.team.filter(e => e.date <= d);
  for (const e of [...S.map(x => ({...x, _k: 'sim'})), ...T.map(x => ({...x, _k: 'team'}))].sort(byTime)) {
    if (e._k === 'team') { put('st' + e.key, e.value, e.date, 'split', e.created); if (e.next && +e.key < 7) put('runs' + (+e.key + 1), e.next, e.date, 'split', e.created); continue }
    (e.runs || []).forEach((v, i) => put('runs' + i, v, e.date, 'rehearsal', e.created));
    (e.st || []).forEach((v, i) => put('st' + i, v, e.date, 'rehearsal', e.created));
    put('rox', e.parts[2], e.date, 'rehearsal', e.created);
    const rs = e.runs && full(e.runs), ss = e.st && full(e.st);
    if (!rs && Number.isFinite(e.parts[0])) cons.push({group: 'runs', v: e.parts[0], date: e.date});
    if (!ss && Number.isFinite(e.parts[1])) cons.push({group: 'st', v: e.parts[1], date: e.date});
    if (isT(e.total) && !e.parts.some(Number.isFinite)) cons.push({group: 'all', v: e.total, date: e.date});
  }
  // benchmarks logged after a measured split scale it (same athletes, same test, later date)
  const benchAt = (who, k, at, after) => benchOf(s, who, k).filter(b => b.date <= d && (after ? ord2(b.date, b.created) > at : ord2(b.date, b.created) <= at)).at(-1) || null;
  for (const g of SEGS) {
    const m = known[g.id]; if (!m) continue;
    const fs = [];
    for (const k of BENCH_FOR(g)) for (const who of NAMES) {
      const later = benchAt(who, k, m.at, true), before = benchAt(who, k, m.at, false) || benchOf(s, who, k)[0];
      if (later && before && later !== before) fs.push(later.value / before.value);
    }
    if (fs.length) { const f = Math.min(1.1, Math.max(0.85, sum(fs) / fs.length)); if (Math.abs(f - 1) > 0.001) { m.v = Math.round(m.v * f); m.adj = f } }
  }
  if (!SEGS.some(g => g.kind === 'runs' && known[g.id])) {
    const fives = NAMES.map(n => benchOf(s, n, 'five').filter(b => b.date <= d).at(-1)).filter(Boolean);
    if (fives.length) { const slow = fives.reduce((a, b) => b.value > a.value ? b : a); const v = Math.round(slow.value / 5 * RUN_RULE);
      for (let i = 0; i < 8; i++) known['runs' + i] = {v, date: slow.date, src: 'derived', who: slow.who, partial: fives.length < 2} }
  }
  const ids = Object.keys(known);
  if (!ids.length) return null;
  const {P, sd} = pool(ev), kn = SEGS.map((g, j) => known[g.id] ? j : -1).filter(j => j >= 0);
  const near = P.map(x => ({x, d: sum(kn.map(j => ((segOf(x, SEGS[j]) - known[SEGS[j].id].v) / sd[j]) ** 2)) / kn.length})).sort((a, b) => a.d - b.d).slice(0, KNN).map(o => o.x);
  const segs = SEGS.map(g => known[g.id] ? {...g, ...known[g.id]} : {...g, v: Math.round(median(near.map(x => segOf(x, g)))), src: 'pattern', date: null});
  // a later totals-only rehearsal rescales whatever it did not measure directly
  for (const c of cons.sort((a, b) => a.date.localeCompare(b.date))) {
    const inG = segs.filter(g => c.group === 'all' || g.kind === c.group), fixed = inG.filter(g => g.date && g.date >= c.date), free = inG.filter(g => !(g.date && g.date >= c.date));
    const fsum = sum(free.map(g => g.v)), f = (c.v - sum(fixed.map(g => g.v))) / fsum;
    if (fsum > 0 && f > 0.7 && f < 1.3) for (const g of free) { g.v = Math.round(g.v * f); g.date = c.date; if (g.src === 'pattern' || g.src === 'plan') g.src = 'rehearsal'; g.scaled = true }
  }
  const n = src => segs.filter(g => g.src === src).length;
  return {segs, total: sum(segs.map(g => g.v)), near, counts: {measured: n('rehearsal') + n('split'), derived: n('derived'), pattern: n('pattern')}, asOf: d};
}

// Trend over dated estimates (needs two points at least 14 days apart, within the last 6 months).
function trendOf(s, today = localDate()) {
  const pts = perfDates(s).filter(d => d <= today).slice(-40).map(d => ({d, e: estimate(s, d)})).filter(p => p.e).map(p => ({d: p.d, t: p.e.total}));
  const last = pts.at(-1); if (!last) return {pts, ok: false};
  const win = pts.filter(p => days(last.d, p.d) <= 183), span = win.length ? days(last.d, win[0].d) : 0;
  if (win.length < 2 || span < 21) return {pts, ok: false, why: pts.length < 2 ? 'one dated result so far' : 'results span less than 3 weeks'};
  // median of pairwise slopes (Theil–Sen): one odd result cannot swing it; capped at 2% of today's level per month
  const sl = []; for (let i = 0; i < win.length; i++) for (let j = i + 1; j < win.length; j++) { const dx = days(win[j].d, win[i].d); if (dx >= 7) sl.push((win[j].t - win[i].t) / dx) }
  if (!sl.length) return {pts, ok: false, why: 'results too close together'};
  const cap = 0.02 * last.t / 30.4, raw = median(sl), slope = Math.max(-cap, raw);
  return {pts, ok: true, slope, capped: raw < -cap, span, n: win.length};
}
const raceDay = s => s.race.date || '2028-01-01';
const _pm = new WeakMap();
function project(s, today) {
  if (today) return projectAt(s, today);
  const d = localDate(), c = _pm.get(s); if (c && c.d === d) return c.v;
  const v = projectAt(s, d); _pm.set(s, {d, v}); return v;
}
function projectAt(s, today) {
  const now = estimate(s, today); if (!now) return null;
  const tr = trendOf(s, today), D = Math.max(0, days(raceDay(s), today));
  let gain = 0;
  if (tr.ok && tr.slope < 0) gain = Math.max(-0.1 * now.total, tr.slope * TAU * (1 - Math.exp(-D / TAU)));
  const r = x => Math.round(x);
  return {now, tr, D, proj: r(now.total + gain), lo: r(now.total + Math.max(-0.13 * now.total, gain * 1.5)), hi: r(now.total + gain * 0.5), gain: r(gain), improving: gain < 0};
}

// Toronto 2028 field: the two latest complete Toronto fields give growth per year; finishing-time shape held as 2025/2026.
function field28(s) {
  const F = DATASETS.filter(d => d.complete).map(d => ({d, y: +(d.label.match(/(\d{4})/) || [])[1]})).filter(o => o.y).sort((a, b) => a.y - b.y);
  if (F.length < 2) return null;
  const a = F.at(-2), b = F.at(-1), yr = +raceDay(s).slice(0, 4), per = (b.d.list.length - a.d.list.length) / (b.y - a.y);
  return {a: a.d, b: b.d, ya: a.y, yb: b.y, yr, per: Math.round(per), N: Math.max(b.d.list.length, Math.round(b.d.list.length + per * (yr - b.y)))};
}
function place28(s, t, tlo = t, thi = t) { // range covers the time range, both finishing-time spreads, and growth vs no growth
  const f = field28(s); if (!f) return null;
  const frac = (ev, x) => ev.list.filter(y => y.total < x).length / ev.list.length;
  const c = [tlo, thi].flatMap(x => [frac(f.a, x), frac(f.b, x)]).flatMap(p => [f.b.list.length, f.N].map(N => 1 + Math.round(p * N)));
  return {...f, place: 1 + Math.round(frac(f.b, t) * f.N), lo: Math.min(...c), hi: Math.max(...c)};
}

// A compact picture of what the log says, for "what changed" after a save.
function snapshot(s) {
  const p = project(s), pbs = {}, met = {};
  for (const n of NAMES) for (const m of METRICS) { const a = benchOf(s, n, m.k); if (a.length) { pbs[n + m.k] = Math.min(...a.map(b => b.value)); met[n + m.k] = pbs[n + m.k] <= s.targets[n][m.k] } }
  const c = currentPhase(s), wk = weekStart(localDate());
  return {p, now: p?.now.total ?? null, proj: p?.proj ?? null, pl28: p ? place28(s, p.proj, p.lo, p.hi) : null, pl: p ? placement(EV[s.cmp], p.now.total) : null,
    pbs, met, phase: c, check: PHASES[c].check.f(s), week: Object.fromEntries([...NAMES, 'Team'].map(n => [n, s.logs.filter(l => l.who === n && l.date >= wk).length]))};
}
function impact(before, after, s, added) {
  const out = [], d = (a, b) => b - a;
  if (after.proj != null && before.proj == null) out.push({k: 'Projection unlocked', v: `Race day ${fmt(after.proj)}`, good: true});
  else if (after.proj != null && after.proj !== before.proj) out.push({k: 'Projected race day', v: `${fmt(before.proj)} → ${fmt(after.proj)}`, delta: d(before.proj, after.proj)});
  if (after.now != null && before.now != null && after.now !== before.now) out.push({k: 'Your level today', v: `${fmt(before.now)} → ${fmt(after.now)}`, delta: d(before.now, after.now)});
  if (after.pl28 && (!before.pl28 || after.pl28.place !== before.pl28.place)) out.push({k: `Projected place · Toronto ${after.pl28.yr}`, v: before.pl28 ? `~#${before.pl28.place} → ~#${after.pl28.place}` : `~#${after.pl28.place} of ~${nfmt(after.pl28.N)}`, delta: before.pl28 ? after.pl28.place - before.pl28.place : null, unit: 'place'});
  for (const n of NAMES) for (const m of METRICS) {
    const k = n + m.k, a = before.pbs[k], b = after.pbs[k];
    if (b != null && (a == null || b < a)) out.push({k: a == null ? `First ${m.name} · ${n}` : `Personal best · ${n}`, v: a == null ? fmt(b) : `${m.name} ${fmt(b)} (${sfmt(b - a)})`, good: true});
    if (after.met[k] && !before.met[k]) out.push({k: `Target met · ${n}`, v: `${m.name} under ${fmt(s.targets[n][m.k])}`, good: true});
  }
  if (added && added.kind === 'team') {
    const i = +added.e.key, b = s.plan.st[i], v = added.e.value;
    out.push({k: `${STATIONS[i].name} vs budget`, v: `${fmt(v)} vs ${fmt(b)} · ${v <= b ? fmt(b - v) + ' inside budget' : fmt(v - b) + ' over budget'}`, good: v <= b, bad: v > b});
  }
  if (after.check && !before.check && after.phase === before.phase) out.push({k: `Checkpoint met · ${PHASES[after.phase].name}`, v: after.phase < 4 ? `Ready for ${PHASES[after.phase + 1].name}` : 'Ready to race', good: true});
  if (added && added.kind === 'logs') { const w = added.e.who; out.push({k: `This week · ${w}`, v: `${after.week[w]} session${after.week[w] === 1 ? '' : 's'} logged`}) }
  return out;
}

// Quick log: "Anthony 5k 21:30", "sled push 2:05 then 4:20", "full sim 1:08:40", "Josh 45 min easy run yesterday".
const ST_RX = [/\bski/, /sled\s*push|\bpush\b/, /sled\s*pull|\bpull\b/, /burpee|\bbbj\b|broad\s*jump/, /\brow/, /farmer|\bcarry\b/, /lunge|sandbag/, /wall\s*-?\s*balls?|\bwb\b/];
function parseQuick(raw) {
  const t = ' ' + String(raw || '').toLowerCase().replace(/[,;]/g, ' ').replace(/\s+/g, ' ') + ' ';
  if (!t.trim()) return null;
  const who = /\b(both|team|we|us|together)\b/.test(t) ? 'Team' : /\bjosh\b/.test(t) ? 'Josh' : /\banthony\b|\bant\b/.test(t) ? 'Anthony' : null;
  const ago = t.match(/\b(\d{1,2}) days? ago\b/), date = /yesterday/.test(t) ? addDays(localDate(), -1) : ago ? addDays(localDate(), -+ago[1]) : localDate();
  let times; try { times = [...t.matchAll(/(?<![\d:])(\d{1,2}:\d{2}(?::\d{2})?)(?![\d:])/g)].map(m => parseTime(m[1])) } catch (e) { return {err: e.message} }
  const mins = t.match(/(?<![\d:])(\d{1,4})\s*(?:min|mins|minutes|m)\b/);
  const st = ST_RX.findIndex(r => r.test(t));
  const five = /\b5\s*k\b|\b5\s*km\b|five\s*k/.test(t), loaded = /loaded|after (?:a )?station|compromised/.test(t);
  const reh = /rehearsal|\bsim\b|simulation|full (?:race|hyrox)|mock race|race sim/.test(t);
  const base = {id: uid(), date, created: Date.now(), note: String(raw).trim().slice(0, 550)};
  if (reh && times.length) return {kind: 'sims', e: {...base, parts: [null, null, null], total: Math.max(...times)}, label: `Team · race rehearsal · ${fmt(Math.max(...times))}`};
  if ((five || loaded) && times.length) {
    if (!NAMES.includes(who)) return {err: 'Who ran it? Add Josh or Anthony.'};
    const key = five ? 'five' : 'loaded';
    return {kind: 'bench', e: {...base, who, key, value: times[0]}, label: `${who} · ${METRICS.find(m => m.k === key).name} · ${fmt(times[0])}`};
  }
  if (st >= 0 && times.length) {
    const solo = NAMES.includes(who), k = STATIONS[st].k, v = times[0];
    const benchKey = k === 'ski' ? 'ski' : k === 'row' ? 'row' : k === 'wb' ? 'wall' : null;
    const isBench = benchKey && solo && (/\b500\b/.test(t) || /\b25\b/.test(t) || v < (benchKey === 'wall' ? 150 : 200));
    if (isBench) return {kind: 'bench', e: {...base, who, key: benchKey, value: v}, label: `${who} · ${METRICS.find(m => m.k === benchKey).name} · ${fmt(v)}`};
    const next = times[1];
    return {kind: 'team', e: {...base, key: String(st), value: v, ...(next ? {next} : {}), opener: s0().hand[st].opener, share: s0().hand[st].share},
      label: `Team · ${STATIONS[st].name} · ${fmt(v)}${next ? ` + next km ${fmt(next)}` : ''}`};
  }
  if (mins && !times.length) {
    const m = +mins[1]; if (m < 1 || m > 1440) return {err: 'Minutes must be 1–1440.'};
    let title = String(raw).replace(/\b(josh|anthony|both|team|together|we|us|yesterday|today|\d+ days? ago)\b/gi, '').replace(/(\d{1,4})\s*(min|mins|minutes|m)\b/i, '').replace(/\s+/g, ' ').trim();
    title = title ? title[0].toUpperCase() + title.slice(1, 80) : 'Training session';
    return {kind: 'logs', e: {...base, note: '', who: who || 'Team', title, minutes: m}, label: `${who || 'Team'} · ${title} · ${m} min`};
  }
  if (times.length) return {err: 'Got a time, but not what it was for. Try “Anthony 5k 21:30” or “sled push 2:05”.'};
  return {err: 'Add a time (21:30) or minutes (45 min).'};
}
const s0 = () => state;
