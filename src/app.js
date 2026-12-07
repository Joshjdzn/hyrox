// ---------- utilities ----------
const $ = s => document.querySelector(s);
const esc = x => String(x ?? '').replace(/[&<>"']/g, c => ({'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'}[c]));
const pad = n => String(n).padStart(2, '0');
function fmt(n) {
  if (n == null || !isFinite(n)) return '—';
  n = Math.round(Math.abs(n));
  const h = Math.floor(n / 3600), m = Math.floor(n / 60) % 60, s = n % 60;
  return h ? `${h}:${pad(m)}:${pad(s)}` : `${Math.floor(n / 60)}:${pad(s)}`;
}
const sfmt = n => n == null ? '—' : (n > 0 ? '+' : n < 0 ? '−' : '±') + fmt(n); // signed
const nfmt = n => Number(n).toLocaleString('en-CA');
const ord = n => n + (n % 100 >= 11 && n % 100 <= 13 ? 'th' : ['th', 'st', 'nd', 'rd'][n % 10] || 'th');
const sum = a => a.reduce((x, y) => x + y, 0);
const full = a => Array.isArray(a) && a.length > 0 && a.every(v => Number.isFinite(v));
const median = a => { const b = [...a].sort((x, y) => x - y), m = b.length >> 1; return b.length ? (b.length % 2 ? b[m] : (b[m - 1] + b[m]) / 2) : null };
function parseTime(raw, {allowEmpty = false} = {}) {
  const s = String(raw ?? '').trim();
  if (!s) { if (allowEmpty) return null; throw Error('Enter a time, for example 4:15 or 1:02:30.') }
  let n;
  if (/^\d{3,6}$/.test(s)) { // digits only, phone keypad: 415 -> 4:15, 10230 -> 1:02:30
    const d = s.padStart(6, '0'); n = +d.slice(0, 2) * 3600 + +d.slice(2, 4) * 60 + +d.slice(4);
    if (+d.slice(2, 4) > 59 || +d.slice(4) > 59) n = NaN;
  } else if (/^\d{1,3}:[0-5]\d$/.test(s) || /^\d{1,2}:[0-5]\d:[0-5]\d$/.test(s)) n = s.split(':').reduce((a, x) => a * 60 + Number(x), 0);
  if (!Number.isFinite(n) || n < 1 || n > 360000) throw Error(`“${s}” is not a time. Use m:ss or h:mm:ss, for example 4:15.`);
  return n;
}
const localDate = (d = new Date()) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const utc = d => Date.parse(d + 'T12:00:00Z');
const days = (a, b) => Math.round((utc(a) - utc(b)) / 864e5);
const addDays = (d, n) => new Date(utc(d) + n * 864e5).toISOString().slice(0, 10);
const dayLabel = d => d ? new Date(utc(d)).toLocaleDateString('en-CA', {month: 'short', day: 'numeric', year: 'numeric', timeZone: 'UTC'}) : '';
const shortDay = d => new Date(utc(d)).toLocaleDateString('en-CA', {month: 'short', day: 'numeric', timeZone: 'UTC'});
const weekStart = d => addDays(d, -((new Date(utc(d)).getUTCDay() + 6) % 7));
const uid = () => (crypto.randomUUID ? crypto.randomUUID() : Date.now().toString(36) + Math.random().toString(36).slice(2));
const isDate = s => typeof s === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(s) && !isNaN(utc(s));
const isT = n => Number.isInteger(n) && n >= 1 && n <= 360000;
const str = (s, n) => typeof s === 'string' ? s.slice(0, n) : '';
const safeUrl = u => /^https:\/\//.test(u) ? u : '#';
const ICON = {
  race: 'M4 20V5m0 0c5-3 8 3 16 0v9c-8 3-11-3-16 0', budget: 'M4 6h16M4 12h10M4 18h7m9-6v6m-3-3h6', team: 'M15 8a3 3 0 1 1-6 0 3 3 0 1 1 6 0M5 20v-1a7 7 0 0 1 14 0v1',
  plan: 'M4 5h16v15H4zm0 5h16M8 3v4m8-4v4', log: 'M5 4h14v16H5zM8 9h8m-8 4h8m-8 4h5', lock: 'M7 11V8a5 5 0 0 1 10 0v3M5 11h14v9H5z', open: 'M7 11V8a5 5 0 0 1 9.5-2M5 11h14v9H5z'
};
const svg = k => `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="${ICON[k]}"/></svg>`;

// ---------- results snapshots ----------
const EV = {};
for (const d of DATASETS) {
  d.list = d.teams.map(t => ({place: t[0], agPlace: t[1], ag: t[2], total: t[3], a: t[4], b: t[5], idp: t[6],
    runs: t.slice(7, 15), st: t.slice(15, 23), rox: t[23], stp: t.slice(24, 32), runPlace: t[32]}));
  d.list.forEach(x => { x.runSum = full(x.runs) ? sum(x.runs) : null; x.stSum = full(x.st) ? sum(x.st) : null });
  d.floor = {runs: [...Array(8)].map((_, i) => Math.min(...d.list.map(x => x.runs[i]).filter(Number.isFinite))),
    st: [...Array(8)].map((_, i) => Math.min(...d.list.map(x => x.st[i]).filter(Number.isFinite))),
    rox: Math.min(...d.list.map(x => x.rox).filter(Number.isFinite))};
  EV[d.id] = d;
}
const teamUrl = (ev, x) => safeUrl(ev.detailUrl.replace('{idp}', encodeURIComponent(x.idp)));
const evFieldSize = ev => ev.complete ? ev.list.length : ev.published;

// Hypothetical place = 1 + teams strictly faster (each pair counted once; DNS/DNF/DSQ are not in the official ranking).
function placement(ev, t) {
  const L = ev.list; let faster = 0, ties = 0;
  for (const x of L) { if (x.total < t) faster++; else if (x.total === t) ties++ }
  const r = {faster, ties, of: evFieldSize(ev), exact: true, place: faster + 1};
  if (ev.complete) { r.beatsAll = faster === 0; r.behindAll = faster === L.length; return r }
  if (t <= L.at(-1).total) return r;
  return {...r, exact: false, place: null, min: ev.covered + 1};
}
function agPlacement(ev, t, ag) {
  if (!ag || !ev.complete) return null;
  const g = ev.list.filter(x => x.ag === ag); if (!g.length) return null;
  return {place: 1 + g.filter(x => x.total < t).length, of: g.length};
}
function neighbours(ev, t, k = 3) {
  const L = ev.list;
  return {faster: L.filter(x => x.total < t).slice(-k), tied: L.filter(x => x.total === t), slower: L.filter(x => x.total > t).slice(0, k)};
}
function refGroup(ev, t, n = 10) { // the n teams closest in finish time with complete splits
  const g = ev.list.filter(x => full(x.runs) && full(x.st) && Number.isFinite(x.rox))
    .map(x => ({x, d: Math.abs(x.total - t)})).sort((a, b) => a.d - b.d || a.x.total - b.x.total).slice(0, n).map(o => o.x);
  if (g.length < 3) return null;
  return {teams: g, lo: Math.min(...g.map(x => x.total)), hi: Math.max(...g.map(x => x.total)),
    runs: [...Array(8)].map((_, i) => median(g.map(x => x.runs[i]))), st: [...Array(8)].map((_, i) => median(g.map(x => x.st[i]))),
    rox: median(g.map(x => x.rox)), runSum: median(g.map(x => x.runSum)), stSum: median(g.map(x => x.stSum))};
}
const splitRank = (ev, kind, i, v) => { // position among all published splits; not an official rank
  const vals = ev.list.map(x => kind === 'rox' ? x.rox : x[kind][i]).filter(Number.isFinite);
  return {pos: 1 + vals.filter(w => w < v).length, of: vals.length};
};
const agSplitRank = (ev, i, v, ag) => {
  if (!ag || !ev.complete) return null; const vals = ev.list.filter(x => x.ag === ag).map(x => x.st[i]).filter(Number.isFinite);
  return vals.length ? {pos: 1 + vals.filter(w => w < v).length, of: vals.length} : null;
};
const closestSplit = (ev, kind, i, v, k = 2) => ev.list.filter(x => Number.isFinite(kind === 'rox' ? x.rox : x[kind][i]))
  .map(x => ({x, v: kind === 'rox' ? x.rox : x[kind][i]})).sort((a, b) => Math.abs(a.v - v) - Math.abs(b.v - v) || a.x.place - b.x.place).slice(0, k);

// ---------- state ----------
const LS1 = 'race-room-josh-anthony-v1', LS2 = 'race-room-josh-anthony-v2', LSUI = 'race-room-ui';
const V1_BUDGETS = [250, 130, 170, 210, 240, 100, 210, 250];
function blank() {
  return {v: 2, goal: 3900, plan: {runs: Array(8).fill(255), st: [...V1_BUDGETS], rox: 270},
    locks: {runs: Array(8).fill(false), st: Array(8).fill(false), rox: false},
    hand: STATIONS.map(s => ({opener: 'Josh', share: 50, turn: s.turn})),
    race: {date: '', city: '', start: '2026-12-07', phase: null}, cmp: DATASETS[0].id,
    profile: {onboarded: false, teamAge: '', ath: {Josh: {level: '', days: null}, Anthony: {level: '', days: null}}, eq: Object.fromEntries(EQUIP.map(e => [e[0], null]))},
    targets: Object.fromEntries(NAMES.map(n => [n, {five: 1200, loaded: 255, ski: 125, row: 120, wall: 65}])),
    logs: [], bench: [], team: [], sims: [], deleted: []};
}
const base = e => e && typeof e === 'object' && typeof e.id === 'string' && e.id.length <= 80 && isDate(e.date)
  ? {id: e.id, date: e.date, created: Number.isFinite(e.created) ? e.created : utc(e.date), note: str(e.note, 550)} : null;
const CLEAN = {
  logs: e => { const b = base(e); return b && [...NAMES, 'Team'].includes(e.who) && typeof e.title === 'string' && e.title.trim() && Number.isInteger(e.minutes) && e.minutes >= 1 && e.minutes <= 1440
    ? {...b, who: e.who, title: str(e.title, 80), minutes: e.minutes, ...(typeof e.session === 'string' ? {session: str(e.session, 20)} : {}),
      ...(e.src === 'strava' ? {src: 'strava', sport: str(e.sport, 30), ...(Number.isInteger(e.dist) && e.dist >= 0 && e.dist < 1e6 ? {dist: e.dist} : {}), ...(isT(e.best5k) ? {best5k: e.best5k} : {})} : {})} : null },
  bench: e => { const b = base(e); return b && NAMES.includes(e.who) && METRICS.some(m => m.k === e.key) && isT(e.value) ? {...b, who: e.who, key: e.key, value: e.value} : null },
  team: e => { const b = base(e); return b && /^[0-7]$/.test(String(e.key)) && isT(e.value) ? {...b, key: String(e.key), value: e.value,
    ...(isT(e.next) ? {next: e.next} : {}), ...(NAMES.includes(e.opener) ? {opener: e.opener} : {}), ...(Number.isInteger(e.share) && e.share >= 0 && e.share <= 100 ? {share: e.share} : {})} : null },
  sims: e => {
    const b = base(e); if (!b) return null;
    const arr = (a, n) => Array.isArray(a) && a.length === n ? a.map(v => isT(v) ? v : null) : null;
    const runs = arr(e.runs, 8), st = arr(e.st, 8), parts = arr(e.parts, 3) || [null, null, null];
    if (runs && runs.every(Number.isFinite)) parts[0] = sum(runs);
    if (st && st.every(Number.isFinite)) parts[1] = sum(st);
    const total = isT(e.total) ? e.total : null;
    if (!parts.some(Number.isFinite) && !(runs || []).some(Number.isFinite) && !(st || []).some(Number.isFinite) && !total) return null;
    return {...b, parts, ...(runs ? {runs} : {}), ...(st ? {st} : {}), ...(total ? {total} : {})};
  },
};
const KINDS = ['logs', 'bench', 'team', 'sims'];
function clean(o) { // accepts v1 or v2 shapes; never throws; drops only invalid entries
  const s = blank(); if (!o || typeof o !== 'object') return s;
  if (isT(o.goal)) s.goal = o.goal;
  if (o.v === 2) {
    const p = o.plan || {};
    if (Array.isArray(p.runs) && p.runs.length === 8 && p.runs.every(isT)) s.plan.runs = [...p.runs];
    if (Array.isArray(p.st) && p.st.length === 8 && p.st.every(isT)) s.plan.st = [...p.st];
    if (isT(p.rox)) s.plan.rox = p.rox;
    const l = o.locks || {};
    if (Array.isArray(l.runs) && l.runs.length === 8) s.locks.runs = l.runs.map(Boolean);
    if (Array.isArray(l.st) && l.st.length === 8) s.locks.st = l.st.map(Boolean);
    s.locks.rox = !!l.rox;
    if (Array.isArray(o.hand) && o.hand.length === 8) s.hand = o.hand.map((h, i) => ({opener: NAMES.includes(h?.opener) ? h.opener : 'Josh',
      share: Number.isInteger(h?.share) && h.share >= 0 && h.share <= 100 ? h.share : 50, turn: STATIONS[i].turns.includes(h?.turn) ? h.turn : STATIONS[i].turn}));
    const r = o.race || {};
    s.race = {date: isDate(r.date) ? r.date : '', city: str(r.city, 70), start: isDate(r.start) ? r.start : s.race.start, phase: Number.isInteger(r.phase) && r.phase >= 0 && r.phase <= 4 ? r.phase : null};
    if (EV[o.cmp]) s.cmp = o.cmp;
    const pr = o.profile || {};
    s.profile.onboarded = !!pr.onboarded; s.profile.teamAge = AGE_GROUPS.includes(pr.teamAge) ? pr.teamAge : '';
    for (const n of NAMES) { const a = pr.ath?.[n] || {}; s.profile.ath[n] = {level: LEVELS.some(l => l[0] === a.level) ? a.level : '', days: Number.isInteger(a.days) && a.days >= 1 && a.days <= 7 ? a.days : null} }
    for (const [k] of EQUIP) s.profile.eq[k] = typeof pr.eq?.[k] === 'boolean' ? pr.eq[k] : null;
    if (Array.isArray(o.deleted)) s.deleted = o.deleted.filter(x => typeof x === 'string').slice(-2000);
  } else { // Race Room v1
    if (isT(o.run)) s.plan.runs = Array(8).fill(o.run);
    if (isT(o.zone)) s.plan.rox = o.zone;
    if (Array.isArray(o.budgets) && o.budgets.length === 8 && o.budgets.every(isT)) s.plan.st = [...o.budgets];
    if (Array.isArray(o.splits) && Array.isArray(o.openers)) s.hand = s.hand.map((h, i) => ({...h, share: Number.isInteger(o.splits[i]) ? o.splits[i] : 50, opener: NAMES.includes(o.openers[i]) ? o.openers[i] : 'Josh'}));
    s.race = {date: isDate(o.date) ? o.date : '', city: str(o.city, 70), start: isDate(o.start) ? o.start : s.race.start, phase: Number.isInteger(o.phase) && o.phase >= 0 && o.phase <= 4 ? o.phase : null};
  }
  for (const n of NAMES) for (const m of METRICS) if (isT(o.targets?.[n]?.[m.k])) s.targets[n][m.k] = o.targets[n][m.k];
  const del = new Set(s.deleted);
  for (const k of KINDS) { const seen = new Set(); s[k] = (Array.isArray(o[k]) ? o[k] : []).map(CLEAN[k]).filter(e => e && !del.has(e.id) && !seen.has(e.id) && seen.add(e.id)) }
  return s;
}
const SETTINGS_KEYS = ['goal', 'plan', 'locks', 'hand', 'race', 'cmp', 'profile', 'targets', 'deleted'];
const settingsOf = s => Object.fromEntries(SETTINGS_KEYS.map(k => [k, s[k]]));
function mergeEntries(into, from) { // union by id; tombstones win
  const del = new Set([...(into.deleted || []), ...(from.deleted || [])]); into.deleted = [...del];
  for (const k of KINDS) { const m = new Map(); for (const e of from[k] || []) m.set(e.id, e); for (const e of into[k] || []) m.set(e.id, e); into[k] = [...m.values()].filter(e => !del.has(e.id)) }
  return into;
}

let state = blank(), storageOK = true;
const ui = {draft: null, editing: false, athlete: 'Josh', filter: 'All', phaseView: null, cmpTeam: null, cmpVs: 'sim', saving: false};
function readLS(k) { try { return localStorage.getItem(k) } catch { storageOK = false; return null } }
function loadLocal() {
  let s = null;
  const v2 = readLS(LS2), v1 = readLS(LS1);
  try { if (v2) s = clean(JSON.parse(v2).state) } catch { s = null }
  let old = null; try { if (v1) old = clean(JSON.parse(v1).state) } catch { old = null }
  if (!s) s = old || blank();
  else if (old) mergeEntries(s, old); // anything logged in the v1 page is kept; v1 storage stays untouched as a backup
  state = s;
}
function persistLocal() { try { localStorage.setItem(LS2, JSON.stringify({savedAt: Date.now(), state})) } catch { storageOK = false } }

// ---------- shared backend (claude.ai artifact db) ----------
const Sync = {db: null, mode: 'device', status: '', outbox: new Set(), ready: false};
// Self-hosted server (Railway): same calls as the artifact db, backed by /api with a team passcode.
const KEY_LS = 'race-room-team-key';
const Server = {available: false, key: ''};
try { Server.key = localStorage.getItem(KEY_LS) || '' } catch { /* storage blocked */ }
function httpDb(key) {
  const docSubs = [], collSubs = [], meta = {fromCache: false, hasPendingWrites: false};
  let cache = null, rev = -1, timer = 0, pending = 0, started = false;
  const clone = o => o == null ? undefined : JSON.parse(JSON.stringify(o));
  async function api(method, p, body) {
    const r = await fetch('api/' + p, {method, cache: 'no-store', headers: {'content-type': 'application/json', 'x-team-key': key}, body: body === undefined ? undefined : JSON.stringify(body)});
    if (!r.ok) throw Object.assign(Error('HTTP ' + r.status), {code: r.status === 401 ? 'wrong passcode' : r.status === 413 ? 'quota_exceeded' : r.status === 429 ? 'too many tries' : 'server ' + r.status});
    return r.json();
  }
  function deliver() {
    for (const s of docSubs) s.next({id: 'settings', exists: !!cache.settings, data: () => clone(cache.settings), metadata: meta});
    const docs = Object.entries(cache.entries || {}).map(([id, b]) => ({id, exists: true, data: () => clone(b), metadata: meta}));
    for (const s of collSubs) s.next({docs, size: docs.length, empty: !docs.length, metadata: meta});
  }
  async function poll() {
    clearTimeout(timer);
    try {
      const s = await api('GET', 'state?since=' + rev);
      if (!pending && s.changed !== false && s.rev > rev) { cache = s; rev = s.rev; deliver() }
    } catch (e) { if (!cache) { for (const s of [...docSubs, ...collSubs]) if (s.err) s.err(e); return } }
    timer = setTimeout(poll, document.hidden ? 30000 : 5000);
  }
  document.addEventListener('visibilitychange', () => { if (!document.hidden && cache) poll() });
  const write = async (method, p, body) => { pending++; try { await api(method, p, body) } finally { pending--; if (!pending) poll() } };
  const start = () => { if (!started) { started = true; queueMicrotask(poll) } };
  const ref = p => ({
    set: b => write('PUT', p === 'team/settings' ? 'settings' : 'entries/' + encodeURIComponent(p.split('/').pop()), b),
    delete: () => write('DELETE', 'entries/' + encodeURIComponent(p.split('/').pop())),
    onSnapshot(next, err) { docSubs.push({next, err}); start(); return () => {} }});
  return {doc: ref, collection: c => ({doc: id => ref(c + '/' + id), onSnapshot(next, err) { collSubs.push({next, err}); start(); return () => {} }})};
}
async function serverApi(method, p, body) {
  const r = await fetch('api/' + p, {method, cache: 'no-store', headers: {'content-type': 'application/json', 'x-team-key': Server.key}, body: body === undefined ? undefined : JSON.stringify(body)});
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw Error(j.error || 'Server error ' + r.status);
  return j;
}
async function watchStatus() { try { Server.watch = await serverApi('GET', 'strava'); if (['setup', 'log'].includes(route())) render() } catch { /* offline */ } }
async function serverDb() {
  if (!/^https?:$/.test(location.protocol) || window.claude) return null;
  let h = null;
  try { const r = await fetch('api/health', {cache: 'no-store'}); if (r.ok) h = await r.json() } catch { return null }
  if (!h || h.app !== 'race-room') return null;
  Object.assign(Server, {available: !!h.sync, passcode: !!h.passcode, storage: h.storage, strava: !!h.strava});
  if (!h.sync) return null;
  if (h.passcode && !Server.key) { Sync.status = 'Saving on this phone only. Enter the team passcode in Setup to share the log.'; render(); return null }
  if (h.storage === 'temporary') Sync.note = 'Server storage resets on redeploy until a Railway volume is attached. Each phone keeps a copy and re-uploads it.';
  if (h.strava) watchStatus();
  return httpDb(Server.key);
}
async function initShared() {
  let db = await serverDb();
  if (!db && !Server.available) {
    for (let i = 0; i < 20 && !(window.claude && typeof window.claude.use === 'function'); i++) await new Promise(r => setTimeout(r, 150));
    if (!window.claude || typeof window.claude.use !== 'function') return;
    try { db = await window.claude.use('db') } catch { db = null }
  }
  if (!db) return;
  Sync.db = db; Sync.mode = 'connecting'; render();
  const timer = setTimeout(() => { if (!Sync.ready) { Sync.status = 'Shared workspace not reachable yet. Saving on this device.'; render() } }, 10000);
  let firstEntries = true, firstSettings = true;
  db.doc('team/settings').onSnapshot(snap => {
    if (snap.metadata.fromCache && !snap.exists) return;
    if (snap.exists) {
      const remote = clean({v: 2, ...(snap.data().state || {})});
      const keep = {logs: state.logs, bench: state.bench, team: state.team, sims: state.sims};
      const localDel = state.deleted;
      state = {...remote, ...keep}; state.deleted = [...new Set([...remote.deleted, ...localDel])];
      for (const k of KINDS) state[k] = state[k].filter(e => !state.deleted.includes(e.id));
    } else if (firstSettings && !snap.metadata.fromCache) writeSettings();
    firstSettings = false; persistLocal();
    if (state.profile.onboarded && $('#dlg').open && $('#mt').textContent.startsWith('Welcome')) $('#dlg').close();
    render();
  }, e => { Sync.status = 'Shared settings unavailable (' + e.code + '). Saving on this device.'; Sync.mode = 'device'; render() });
  db.collection('entries').onSnapshot(q => {
    const remote = {logs: [], bench: [], team: [], sims: []};
    for (const d of q.docs) { const b = d.data() || {}; const k = b.kind; if (CLEAN[k]) { const e = CLEAN[k](b); if (e) remote[k].push(e) } }
    if (firstEntries && !q.metadata.fromCache) { // first confirmed read: upload anything only this device has
      firstEntries = false; clearTimeout(timer); Sync.ready = true; Sync.mode = 'shared'; Sync.status = '';
      const have = new Set(q.docs.map(d => d.id));
      for (const k of KINDS) for (const e of state[k]) if (!have.has(e.id) && !state.deleted.includes(e.id)) { Sync.outbox.add(e.id); pushEntry(k, e) }
    }
    const del = new Set(state.deleted);
    for (const k of KINDS) {
      const m = new Map(remote[k].map(e => [e.id, e]));
      for (const e of state[k]) if (Sync.outbox.has(e.id)) m.set(e.id, e);
      state[k] = [...m.values()].filter(e => !del.has(e.id));
    }
    persistLocal(); render();
  }, e => { clearTimeout(timer); Sync.status = 'Shared log unavailable (' + e.code + '). Saving on this device; use Export to share.'; Sync.mode = 'device'; render() });
}
async function pushEntry(kind, e) {
  try { await Sync.db.collection('entries').doc(e.id).set({kind, ...e}); Sync.outbox.delete(e.id) }
  catch (err) { Sync.status = err?.code === 'quota_exceeded' ? 'Shared storage is full.' : 'Could not reach the shared log; kept on this device.'; render() }
}
let settingsBusy = Promise.resolve();
function writeSettings() {
  if (!Sync.db) return;
  const body = {state: JSON.parse(JSON.stringify(settingsOf(state))), updatedAt: Date.now()};
  settingsBusy = settingsBusy.then(() => Sync.db.doc('team/settings').set(body)).catch(err => { Sync.status = 'Settings saved on this device only (' + (err?.code || 'error') + ').'; render() });
}

// One way to change data: copy, mutate, validate, persist locally, sync the difference.
async function commit(mut) {
  const before = state, next = structuredClone(state);
  mut(next);
  const cleaned = clean(next);
  for (const k of KINDS) if (cleaned[k].length !== next[k].filter(e => !cleaned.deleted.includes(e.id)).length) throw Error('Check the entry: one of the values is not valid.');
  state = cleaned; persistLocal();
  if (Sync.db) {
    if (JSON.stringify(settingsOf(before)) !== JSON.stringify(settingsOf(state))) writeSettings();
    for (const k of KINDS) {
      const old = new Map(before[k].map(e => [e.id, e]));
      for (const e of state[k]) if (!old.has(e.id) || JSON.stringify(old.get(e.id)) !== JSON.stringify(e)) { Sync.outbox.add(e.id); pushEntry(k, e) }
      for (const e of before[k]) if (!state[k].some(x => x.id === e.id)) Sync.db.collection('entries').doc(e.id).delete().catch(() => {});
    }
  }
  render();
}

// ---------- derived ----------
const benchOf = (s, who, key) => s.bench.filter(b => b.who === who && b.key === key).sort((a, b) => a.date.localeCompare(b.date) || a.created - b.created);
const hasBench = (s, who, key) => s.bench.some(b => b.who === who && b.key === key);
function simView(r) {
  if (!r) return null;
  const runs = r.runs || null, st = r.st || null;
  const runSum = runs && full(runs) ? sum(runs) : r.parts[0], stSum = st && full(st) ? sum(st) : r.parts[1], rox = r.parts[2];
  const total = [runSum, stSum, rox].every(Number.isFinite) ? runSum + stSum + rox : isT(r.total) ? r.total : null;
  return {...r, runSum, stSum, rox, total, detail: !!(runs && full(runs) && st && full(st))};
}
const sims = s => [...(s.sims || [])].sort((a, b) => b.date.localeCompare(a.date) || b.created - a.created).map(simView);
const latestSim = s => sims(s)[0] || null;
const latestFull = s => sims(s).find(r => r.total != null) || null;
const planSum = s => sum(s.plan.runs) + sum(s.plan.st) + s.plan.rox;
function phaseWindows(s) {
  const st = s.race.start, d = s.race.date, w = [];
  const b0 = st, b1 = addDays(st, 14);
  if (!d) return [{i: 0, from: b0, to: b1}, {i: 1, from: b1, to: null}];
  const t0 = addDays(d, -14), p0 = addDays(d, -56), u0 = addDays(d, -168);
  const clip = (a, b) => a < b;
  w.push({i: 0, from: b0, to: b1});
  if (clip(b1, u0)) w.push({i: 1, from: b1, to: u0});
  w.push({i: 2, from: b1 > u0 ? b1 : u0, to: p0}, {i: 3, from: b1 > p0 ? b1 : p0, to: t0}, {i: 4, from: t0, to: d});
  return w.filter(x => x.from < (x.to || '9999'));
}
function currentPhase(s) {
  if (s.race.phase !== null) return s.race.phase;
  const today = localDate();
  for (const x of phaseWindows(s)) if (today >= x.from && (!x.to || today < x.to)) return x.i;
  return today < s.race.start ? 0 : (s.race.date && today >= s.race.date ? 4 : 1);
}
const level = (s, n) => s.profile.ath[n].level || 'steady';
const daysFor = (s, n) => s.profile.ath[n].days || 3;
function eqNote(s, eq) {
  const out = [];
  for (const k of eq) { const v = s.profile.eq[k]; if (v === false) out.push(SUBS[k]); else if (v === null) out.push(`Check ${EQUIP.find(e => e[0] === k)[1]} access.`) }
  return out.join(' ');
}
function soloPlan(s, i, n) {
  const P = PHASES[i], partners = partnerPlan(s, i).length, k = Math.max(1, Math.min(P.solo.length, daysFor(s, n) - partners));
  return P.solo.slice(0, k).map(x => ({...x, text: x.d(level(s, n)), sub: eqNote(s, x.eq)}));
}
function partnerPlan(s, i) {
  const both5 = NAMES.every(n => daysFor(s, n) >= 5), lv = NAMES.map(n => level(s, n));
  const slow = ['new', 'steady', 'trained', 'fast'].find(l => lv.includes(l)) || 'steady';
  return PHASES[i].partner.filter(p => !p.extra || both5).map(p => ({...p, text: p.d(slow), sub: eqNote(s, p.eq)}));
}
function nextUp(s) {
  const i = currentPhase(s), wk = weekStart(localDate());
  const doneThisWeek = (who, id) => s.logs.some(l => l.who === who && l.session === id && l.date >= wk) ||
    (id.startsWith('b-') && PHASES[0].solo.find(x => x.id === id)?.bench && s.bench.some(b => b.who === who && b.key === PHASES[0].solo.find(x => x.id === id).bench && b.date >= wk));
  const out = {};
  for (const n of NAMES) { const list = soloPlan(s, i, n); out[n] = list.find(x => !doneThisWeek(n, x.id)) || null; out[n + 'Count'] = list.length }
  const pl = partnerPlan(s, i); out.Team = pl.find(x => !doneThisWeek('Team', x.id) && !(x.sim && (s.sims || []).some(r => r.date >= wk))) || null;
  out.phase = i; return out;
}

// ---------- rendering ----------
const ROUTES = {race: 'Race', budget: 'Budget', athletes: 'Athletes', plan: 'Plan', log: 'Log', compare: 'Compare', setup: 'Setup'};
const TABS = [['race', 'Race', 'race'], ['budget', 'Budget', 'budget'], ['athletes', 'Athletes', 'team'], ['plan', 'Plan', 'plan'], ['log', 'Log', 'log']];
const route = () => { const h = location.hash.slice(1).split('?')[0]; return ROUTES[h] ? h : 'race' };
const act = (a, label, cls = 'btn') => `<button type="button" class="${cls}" data-act="${esc(a)}">${label}</button>`;
const av = n => `<span class="av ${n === 'Anthony' ? 'a' : ''}">${esc(n[0])}</span>`;
const target = () => ui.draft ?? state.goal;

function renderShell() {
  const r = route();
  $('#navm').innerHTML = TABS.map(([k, l]) => `<a href="#${k}" ${r === k ? 'aria-current="page"' : ''}>${l}</a>`).join('');
  $('#tabs').innerHTML = TABS.map(([k, l, i]) => `<a href="#${k}" ${r === k ? 'aria-current="page"' : ''}>${svg(i)}<span>${l}</span></a>`).join('');
  const sy = $('#sync');
  sy.className = 'sync ' + (Sync.mode === 'shared' ? 'shared' : '');
  sy.innerHTML = `<b></b>${Sync.mode === 'shared' ? 'Shared team log' : Sync.mode === 'connecting' ? 'Connecting…' : storageOK ? 'On this device' : 'Not saving: export'}`;
  const sim = latestFull(state), ps = planSum(state);
  $('#trio').innerHTML = `<div class="g"><span>Goal</span><strong>${fmt(state.goal)}</strong></div>
    <div><span>Planned<i> splits</i></span><strong>${fmt(ps)}</strong><em>${ps === state.goal ? 'on goal' : sfmt(ps - state.goal) + ' vs goal'}</em></div>
    <div><span><i>Latest rehearsal</i><b>Rehearsal</b></span><strong>${sim ? fmt(sim.total) : '—'}</strong><em>${sim ? shortDay(sim.date) + ' · measured' : 'none yet'}</em></div>`;
}
function render() {
  renderShell();
  const r = route();
  const warn = (!storageOK && Sync.mode !== 'shared' ? '<div class="note warn">This browser blocks storage, so nothing will survive a reload. Use Log → Export before closing.</div>' : '') +
    (Sync.status ? `<div class="note warn">${esc(Sync.status)}</div>` : '');
  $('#view').innerHTML = warn + ({race: viewRace, budget: viewBudget, athletes: viewAthletes, plan: viewPlan, log: viewLog, compare: viewCompare, setup: viewSetup}[r])();
  document.title = (r === 'race' ? 'Race Room' : ROUTES[r] + ' · Race Room');
  if (r === 'race') drawDist();
  initDecks();
  if (ui.editing) { const i = $('#clockin'); if (i) { i.focus(); i.select() } }
}

// ----- Race (home) -----
function viewRace() {
  const s = state, t = target(), ev = EV[s.cmp], P = placement(ev, t), nb = neighbours(ev, t), dirty = t !== s.goal;
  const agp = agPlacement(ev, t, s.profile.teamAge);
  const clock = ui.editing
    ? `<form class="clockedit" data-form="clock"><label class="sr" for="clockin" style="position:absolute;left:-999px">Exact target time</label><input id="clockin" name="t" value="${fmt(t)}" inputmode="numeric" autocomplete="off" enterkeyhint="done" aria-describedby="clockhelp"><button class="btn y">Set</button></form><div id="clockhelp" class="tiny dim">Type h:mm:ss, or digits only: 10230 = 1:02:30.</div>`
    : `<div class="clockwrap"><button class="clock ${dirty ? '' : 'same'}" data-act="editclock" aria-label="Target ${fmt(t)}. Tap to type an exact time.">${fmt(t)}</button><button class="nudge" data-act="nudge:-15" aria-label="15 seconds faster">−15 s</button><button class="nudge" data-act="nudge:15" aria-label="15 seconds slower">+15 s</button></div>`;
  const status = dirty
    ? `<span class="tag y">Preview</span><span>Team goal ${fmt(s.goal)} · this is <b>${sfmt(t - s.goal)}</b></span>`
    : `<span class="tag">Team goal</span><span>Committed. Move it by 15 s or tap to type.</span>`;
  const placeTxt = P.exact ? `<span class="big num">${P.place}</span><span class="of">of ${nfmt(P.of)}</span>`
    : `<span class="big num">${P.min}+</span><span class="of">of ${nfmt(P.of)}</span>`;
  const extremes = P.beatsAll ? '<p class="small"><b>Faster than every team in this field</b> — it would have won the division.</p>'
    : P.behindAll ? '<p class="small"><b>Slower than every ranked team.</b> It would place after the last finisher.</p>' : '';
  const tieTxt = P.ties ? `<p class="small">${P.ties} team${P.ties > 1 ? 's' : ''} finished in exactly ${fmt(t)}. A tie shares the faster place, so you’d be #${P.place} alongside them.</p>` : '';
  const cov = ev.complete ? `Complete field · ${nfmt(ev.list.length)} ranked teams${ev.removed.length ? ` (${ev.removed.length} duplicate entry counted once)` : ''}`
    : `Partial snapshot · places 1–${ev.covered} of ${nfmt(ev.published)} published`;
  return `<h1 class="sr" style="position:absolute;left:-999px">Race Room</h1>
  ${forecastPanel()}
  <div class="racegrid sec">
    <section class="target ga-t" aria-label="Team finish target">
      <div class="row between"><span class="k">Team finish target · Men’s Open Doubles</span>${s.race.date ? `<span class="tag">${esc(dayLabel(s.race.date))}</span>` : '<span class="tag">2028</span>'}</div>
      ${clock}
      <div class="tstatus">${status}</div>
      ${dirty ? `<div class="tactions">${act('commitgoal', 'Make this our goal', 'btn y')}${act('discard', 'Discard')}</div>` : ''}
    </section>
    <section class="panel ga-b" aria-label="Teams around the target">
    <div class="row between"><h2>Real teams around ${fmt(t)}</h2><a class="link" href="#compare">Compare splits</a></div>
    <p class="small muted">Published places and official times. Gap = their time minus your target.</p>
    <div class="board">${boardRows(ev, nb, t, P)}</div>
    </section>
    <section class="panel ga-c" aria-label="Historical comparison">
      <div class="place">${placeTxt}<span class="tag plan">Hypothetical place</span></div>
      <div class="evsel" style="margin-top:12px"><label class="k" for="evpick">Real field compared</label>
      <select id="evpick" data-change="cmp">${DATASETS.map(d => `<option value="${d.id}" ${d.id === s.cmp ? 'selected' : ''}>${esc(d.label)}</option>`).join('')}</select></div>
      <p class="small muted">${P.exact ? `${fmt(t)} would have placed <b>#${P.place}</b>${ev.complete ? ` — ${P.faster} team${P.faster === 1 ? '' : 's'} finished faster` : ''}.` : `${fmt(t)} is slower than all ${ev.covered} teams in this partial snapshot, so the place is at least #${P.min}. The exact place needs the full leaderboard.`}
      ${agp ? ` In age group ${esc(s.profile.teamAge)}: <b>#${agp.place} of ${agp.of}</b> (hypothetical).` : ''}</p>
      ${extremes}${tieTxt}
      <div class="fig" id="dist" aria-label="Finish-time distribution of the field with your target marked"><svg></svg><div class="tip"></div></div>
      <div class="facts"><div><span>Event</span><b>${esc(ev.name)}</b></div><div><span>Season</span><b>${esc(ev.season)}</b></div>
      <div><span>Division</span><b>${esc(ev.division)}</b></div><div><span>Field</span><b>${esc(cov)}</b></div></div>
      <p class="tiny dim" style="margin-top:8px">Official results.hyrox.com, retrieved ${esc(dayLabel(ev.retrieved))}. Place = 1 + teams strictly faster. DNS, DNF and DSQ are not in the official ranking. <a href="${safeUrl(ev.listUrl)}" target="_blank" rel="noopener">Leaderboard ↗</a></p>
    </section>
  ${refPanel(ev, t)}</div>
  ${findTime(ev, t)}
  ${nextPanel()}`;
}
function teamRow(ev, x, t) {
  const g = x.total - t;
  const sp = [['Runs', x.runSum], ['Stations', x.stSum], ['Roxzone', x.rox]];
  return `<article class="brow tcard" aria-label="Place ${x.place}, ${esc(x.a)} and ${esc(x.b)}, ${fmt(x.total)}">
    <div class="tc-top"><span class="pl">#${x.place}</span><span class="meta">Official · AG ${esc(x.ag)}${x.agPlace ? ' #' + x.agPlace : ''}</span></div>
    <div class="nm">${esc(x.a)} &amp; ${esc(x.b)}</div>
    <div class="tm"><b>${fmt(x.total)}</b><span class="${g < 0 ? 'sign-f' : 'sign-s'}">${g === 0 ? 'tied' : sfmt(g)}</span></div>
    <div class="tc-splits">${sp.map(([k, v]) => `<div><span>${k}</span><b>${fmt(v)}</b></div>`).join('')}</div>
    <div class="tc-perf" aria-hidden="true"></div>
    <div class="acts"><button class="link" data-act="cmpteam:${esc(x.idp)}">Compare</button><a class="link" href="${teamUrl(ev, x)}" target="_blank" rel="noopener">Official result ↗</a></div></article>`;
}
function boardRows(ev, nb, t, P) {
  const sim = latestFull(state);
  const me = `<article class="brow tcard me" aria-label="Your target">
    <div class="tc-top"><span class="pl">${P.exact ? '#' + P.place : P.min + '+'}</span><span class="meta">Hypothetical${nb.tied.length ? ' · tied ×' + nb.tied.length : ''}</span></div>
    <div class="nm">Josh &amp; Anthony</div>
    <div class="tm"><b>${fmt(t)}</b><span>target</span></div>
    <div class="tc-splits"><div><span>Goal</span><b>${fmt(state.goal)}</b></div><div><span>Planned</span><b>${fmt(planSum(state))}</b></div><div><span>Rehearsal</span><b>${sim ? fmt(sim.total) : '—'}</b></div></div>
    <div class="tc-perf" aria-hidden="true"></div>
    <div class="acts"><span class="meta">Swipe ← faster · slower →</span></div></article>`;
  const f = nb.faster.length ? nb.faster.map(x => teamRow(ev, x, t)).join('') : '<p class="empty tcard ghostc">No team in this field was faster than this target.</p>';
  const tied = nb.tied.map(x => teamRow(ev, x, t)).join('');
  const sl = nb.slower.length ? nb.slower.map(x => teamRow(ev, x, t)).join('') : (ev.complete ? '<p class="empty tcard ghostc">No ranked team finished slower.</p>'
    : `<p class="empty tcard ghostc">This snapshot stops at place ${ev.covered} (${fmt(ev.list.at(-1).total)}). Slower teams aren’t included, so none are shown.</p>`);
  return deck('teams', f + me + tied + sl);
}
const deck = (id, inner) => `<div class="deckwrap"><div class="deck" id="deck-${id}" tabindex="0" aria-roledescription="carousel">${inner}</div>
  <div class="deckbar"><button class="dbtn" data-act="deck:${id}:-1" aria-label="Previous card">←</button><span class="dcount" id="dc-${id}"></span><button class="dbtn" data-act="deck:${id}:1" aria-label="Next card">→</button></div></div>`;
function deckGo(id, dir) {
  const d = $('#deck-' + id); if (!d) return;
  const cards = [...d.children], c = deckIndex(d), n = Math.max(0, Math.min(cards.length - 1, c + dir));
  d.scrollTo({left: cards[n].offsetLeft - (d.clientWidth - cards[n].clientWidth) / 2, behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth'});
}
function deckIndex(d) {
  const mid = d.scrollLeft + d.clientWidth / 2; let best = 0, bd = Infinity;
  [...d.children].forEach((c, i) => { const dd = Math.abs(c.offsetLeft + c.clientWidth / 2 - mid); if (dd < bd) { bd = dd; best = i } });
  return best;
}
function initDecks() {
  for (const d of document.querySelectorAll('.deck')) {
    const id = d.id.slice(5), out = $('#dc-' + id), cards = [...d.children];
    const start = d.querySelector('.me') || cards[0];
    if (start && d.scrollWidth > d.clientWidth) d.scrollLeft = start.offsetLeft - (d.clientWidth - start.clientWidth) / 2;
    const upd = () => { const i = deckIndex(d); if (out) out.textContent = `${i + 1} / ${cards.length}`; cards.forEach((c, k) => c.classList.toggle('on', k === i)) };
    let raf; d.onscroll = () => { cancelAnimationFrame(raf); raf = requestAnimationFrame(upd) };
    d.onkeydown = e => { if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') { e.preventDefault(); deckGo(id, e.key === 'ArrowLeft' ? -1 : 1) } };
    upd();
  }
}
function refPanel(ev, t) {
  const g = refGroup(ev, t); if (!g) return '';
  const max = Math.max(...g.st, g.rox);
  return `<section class="panel ga-r"><h2>How teams near ${fmt(t)} raced</h2>
  <p class="small muted">Median of the ${g.teams.length} teams closest to the target (${fmt(g.lo)}–${fmt(g.hi)}), from their official splits. Runs exclude Roxzone, as published.</p>
  <div class="facts" style="grid-template-columns:repeat(3,minmax(0,1fr))"><div><span>8 runs</span><b class="num" style="font-size:24px">${fmt(g.runSum)}</b></div><div><span>8 stations</span><b class="num" style="font-size:24px">${fmt(g.stSum)}</b></div><div><span>Roxzone</span><b class="num" style="font-size:24px">${fmt(g.rox)}</b></div></div>
  <div class="bars">${STATIONS.map((x, i) => `<div class="bar"><span>${esc(x.name)}</span><span class="tr"><i style="width:${(g.st[i] / max * 100).toFixed(1)}%"></i></span><span class="v">${fmt(g.st[i])}</span></div>`).join('')}
  <div class="bar"><span>Average run</span><span class="tr"><i class="g" style="width:${(g.runSum / 8 / max * 100).toFixed(1)}%"></i></span><span class="v">${fmt(g.runSum / 8)}</span></div></div>
  <p class="tiny dim">Teams: ${g.teams.map(x => `#${x.place} ${esc(x.a.split(' ').at(-1))}/${esc(x.b.split(' ').at(-1))}`).join(', ')}. Published splits are rounded per segment and sum to ~${ev.splitSum.median} s over the official finish.</p></section>`;
}
function segCompare(ours, g) { // per-segment differences, ours minus reference; only where both are measured
  const out = [];
  if (ours.detail) {
    ours.runs.forEach((v, i) => out.push({k: 'run', i, name: `Run ${i + 1}`, us: v, ref: g.runs[i]}));
    ours.st.forEach((v, i) => out.push({k: 'st', i, name: STATIONS[i].name, us: v, ref: g.st[i]}));
  } else {
    if (Number.isFinite(ours.runSum)) out.push({k: 'runs', name: '8 runs', us: ours.runSum, ref: g.runSum});
    if (Number.isFinite(ours.stSum)) out.push({k: 'sts', name: '8 stations', us: ours.stSum, ref: g.stSum});
  }
  if (Number.isFinite(ours.rox)) out.push({k: 'rox', name: 'Roxzone', us: ours.rox, ref: g.rox});
  return out.map(o => ({...o, d: o.us - o.ref}));
}
function findTime(ev, t) {
  const r = latestFull(state), g = refGroup(ev, t);
  if (!r) return `<section class="panel sec"><h2>Where we find the time</h2><p class="muted">Log a team rehearsal (all 8 runs, 8 stations and Roxzone, or the three totals) and this section shows where your measured race is slower than teams who finished near ${fmt(t)}.</p>${act('sim', 'Log a rehearsal', 'btn y')}</section>`;
  const need = r.total - t;
  const segs = g ? segCompare(r, g) : [];
  const pos = segs.filter(x => x.d > 0).sort((a, b) => b.d - a.d);
  const posSum = sum(pos.map(x => x.d));
  const maxD = Math.max(1, ...pos.map(x => x.d));
  const runsUs = r.runSum, runsRef = g?.runSum;
  return `<section class="panel sec"><div class="row between"><h2>Where we find ${need > 0 ? fmt(need) : 'the time'}</h2><span class="tag meas">Measured · ${esc(dayLabel(r.date))}</span></div>
  <p class="muted">Latest rehearsal <b class="num" style="font-size:20px">${fmt(r.total)}</b> is <b>${need > 0 ? fmt(need) + ' slower than' : need < 0 ? fmt(-need) + ' faster than' : 'exactly on'}</b> ${fmt(t)}${t !== state.goal ? ` (your committed goal is ${fmt(state.goal)})` : ''}.</p>
  ${!g ? '' : pos.length ? `<p class="small">Against the ${g.teams.length} real teams near ${fmt(t)}, you are slower in ${pos.length} of ${segs.length} measured segments, by ${fmt(posSum)} in total. Largest first:</p>
  <div class="bars">${pos.slice(0, 8).map(x => `<div class="bar"><span>${esc(x.name)}</span><span class="tr"><i style="width:${(x.d / maxD * 100).toFixed(1)}%"></i></span><span class="v">+${fmt(x.d)}</span></div>`).join('')}</div>
  ${need > 0 && posSum < need ? `<p class="note warn" style="margin-top:12px">Matching those teams on every slower segment closes ${fmt(posSum)} of the ${fmt(need)}. The rest has to come from going faster than them somewhere.</p>` : ''}
  ${Number.isFinite(runsUs) && Number.isFinite(runsRef) ? `<p class="small" style="margin-top:10px">Runs: you ${fmt(runsUs)} vs ${fmt(runsRef)} median (${sfmt(runsUs - runsRef)}). ` + (r.detail ? '' : 'Log per-run splits next time to see which kilometres.') + '</p>' : ''}`
    : '<p class="small">You are at or faster than the nearby teams’ median on every measured segment.</p>'}
  ${recommendPanel(r)}</section>`;
}
function recommendPanel(r) {
  const s = state, g = refGroup(EV[s.cmp], s.goal), rows = [];
  const add = (k, i, name, us, plan, ref) => rows.push({k, i, name, us, plan, ref});
  if (r.detail) {
    r.runs.forEach((v, i) => add('run', i, `Run ${i + 1}`, v, s.plan.runs[i], g?.runs[i]));
    r.st.forEach((v, i) => add('st', i, STATIONS[i].name, v, s.plan.st[i], g?.st[i]));
  } else {
    if (Number.isFinite(r.runSum)) add('runs', 0, '8 runs', r.runSum, sum(s.plan.runs), g?.runSum);
    if (Number.isFinite(r.stSum)) add('sts', 0, '8 stations', r.stSum, sum(s.plan.st), g?.stSum);
  }
  if (Number.isFinite(r.rox)) add('rox', 0, 'Roxzone', r.rox, s.plan.rox, g?.rox);
  const byRef = !!g; rows.forEach(x => x.d = x.us - (byRef ? x.ref : x.plan)); rows.sort((a, b) => b.d - a.d);
  const top = rows[0], refName = byRef ? `the ${g.teams.length} real teams near your ${fmt(s.goal)} goal (${esc(EV[s.cmp].label)} median)` : 'your planned splits';
  if (!top || top.d <= 0) return `<hr class="rule"><h3>Biggest opportunity</h3><p class="small">Every measured segment of this rehearsal was at or under ${refName}.</p>`;
  const avgRun = fmt(sum(s.plan.runs) / 8);
  const w = top.k === 'st' ? WORKOUT.st[top.i]() : top.k === 'rox' ? WORKOUT.rox() : top.k === 'sts' ? 'Log the stations one by one in your next rehearsal to find the slowest; meanwhile repeat the Build “Run under fatigue” session.' : WORKOUT.runs(avgRun);
  return `<hr class="rule"><h3>Biggest opportunity: ${esc(top.name)}</h3>
  <p class="small">Measured <b>${fmt(top.us)}</b>${byRef ? ` vs <b>${fmt(top.ref)}</b> for ${refName}` : ''} → <b>+${fmt(top.d)}</b>, the largest gap of ${rows.length} measured segments. Your plan: <span class="tag plan">plan ${fmt(top.plan)}</span></p>
  <div class="note"><b>Test it:</b> ${esc(w)}</div>
  <p class="tiny dim">Splits behind this (rehearsal ${esc(dayLabel(r.date))}): ${rows.slice(0, 3).map(x => `${esc(x.name)} ${fmt(x.us)} vs ${fmt(byRef ? x.ref : x.plan)} (${sfmt(x.d)})`).join(' · ')}.</p>`;
}
function nextPanel() {
  const n = nextUp(state), P = PHASES[n.phase];
  const card = (who, x, label, k) => `<article class="scard ${who === 'Team' ? 'team' : ''}">
    <div class="tc-top"><span class="who">${who === 'Team' ? av('Josh') + av('Anthony') : av(who)}<span>${label}</span></span><span class="meta">${String(k).padStart(2, '0')} / 03</span></div>
    ${x ? `<h3>${esc(x.t)}</h3><div class="sc-min"><b>${x.min}</b><span>min · ${esc(P.name)}</span></div><p class="small muted">${esc(x.text)}</p>${x.sub ? `<p class="tiny dim">${esc(x.sub)}</p>` : ''}
    <div class="tc-perf" aria-hidden="true"></div>${act(`do:${who}:${x.id}`, x.bench ? 'Record result' : x.sim ? 'Log rehearsal' : 'Log session', 'btn y')}`
    : `<h3>Week done</h3><p class="small muted">All planned sessions for this week are logged. Recover, or add an easy run.</p><div class="tc-perf" aria-hidden="true"></div>${act('log:' + who, 'Log extra session', 'btn')}`}</article>`;
  return `<section class="sec"><div class="row between"><h2>Next up · ${esc(P.name)}</h2><a class="link" href="#plan">Full plan</a></div>
  <div class="next">${deck('next', card('Josh', n.Josh, 'Josh next', 1) + card('Anthony', n.Anthony, 'Anthony next', 2) + card('Team', n.Team, 'Together next', 3))}</div></section>`;
}
function drawDist() {
  const box = $('#dist'); if (!box) return;
  const s = box.querySelector('svg'), tip = box.querySelector('.tip'), ev = EV[state.cmp], t = target();
  const draw = () => {
    const W = box.clientWidth, H = box.clientHeight; if (!W) return;
    const L = ev.list, lo = Math.floor(L[0].total / 60) * 60, hiAll = L.at(-1).total;
    const hi = Math.min(Math.max(hiAll, t + 60), Math.max(lo + 3600, t + 600, Math.min(hiAll, lo + 5400)));
    const bin = W < 520 ? 120 : 60, nb = Math.ceil((hi - lo) / bin), counts = Array(nb).fill(0);
    for (const x of L) { const b = Math.floor((x.total - lo) / bin); if (b >= 0 && b < nb) counts[b]++ }
    const mx = Math.max(...counts), bw = W / nb, X = v => (v - lo) / (hi - lo) * W, axis = H - 18;
    let g = `<line x1="0" x2="${W}" y1="${axis}" y2="${axis}" stroke="#2e332d"/>`;
    counts.forEach((c, i) => { const h = c / mx * (axis - 8); g += `<rect x="${(i * bw + 1).toFixed(1)}" y="${(axis - h).toFixed(1)}" width="${Math.max(1, bw - 2).toFixed(1)}" height="${h.toFixed(1)}" fill="${lo + i * bin <= t && t < lo + (i + 1) * bin ? '#ffe600' : '#4a4f48'}" data-b="${i}"/>` });
    const step = W < 520 ? 1200 : 600;
    for (let v = Math.ceil(lo / step) * step; v <= hi; v += step) if (X(v) > 26 && X(v) < W - 26) g += `<text x="${X(v).toFixed(1)}" y="${H - 4}" fill="#9a978d" font-size="11" text-anchor="middle">${fmt(v)}</text>`;
    if (t >= lo && t <= hi) g += `<line x1="${X(t)}" x2="${X(t)}" y1="0" y2="${axis}" stroke="#ffe600" stroke-width="2"/>`;
    if (state.goal !== t && state.goal >= lo && state.goal <= hi) g += `<line x1="${X(state.goal)}" x2="${X(state.goal)}" y1="0" y2="${axis}" stroke="#bdbab0" stroke-dasharray="3 3"/>`;
    s.innerHTML = g;
    s.onpointermove = e => { const r = s.getBoundingClientRect(), i = Math.floor((e.clientX - r.left) / bw); if (i < 0 || i >= nb) { tip.style.display = 'none'; return }
      tip.textContent = `${fmt(lo + i * bin)}–${fmt(lo + (i + 1) * bin)} · ${counts[i]} team${counts[i] === 1 ? '' : 's'}`; tip.style.display = 'block'; tip.style.left = Math.min(W - 70, Math.max(70, e.clientX - r.left)) + 'px'; tip.style.top = '20px' };
    s.onpointerleave = () => tip.style.display = 'none';
  };
  draw(); drawDist.fn = draw;
  if (!drawDist.ro) drawDist.ro = new ResizeObserver(() => drawDist.fn && drawDist.fn());
  if (drawDist.box !== box) { drawDist.ro.disconnect(); drawDist.ro.observe(box); drawDist.box = box }
}

// ----- Compare -----
function viewCompare() {
  const s = state, ev = EV[s.cmp], t = target();
  let x = ui.cmpTeam && ev.list.find(y => y.idp === ui.cmpTeam);
  if (!x) { const nb = neighbours(ev, t, 1); x = nb.faster.at(-1) || nb.tied[0] || nb.slower[0] }
  const r = latestFull(s), sim = ui.cmpVs === 'sim' && r ? r : null;
  const us = sim ? {runs: sim.detail ? sim.runs : null, st: sim.detail ? sim.st : null, rox: sim.rox, runSum: sim.runSum, stSum: sim.stSum, total: sim.total, label: 'Rehearsal', meas: true}
    : {runs: s.plan.runs, st: s.plan.st, rox: s.plan.rox, runSum: sum(s.plan.runs), stSum: sum(s.plan.st), total: planSum(s), label: 'Plan', meas: false};
  const nb = neighbours(ev, t, 4), opts = [...nb.faster, ...nb.tied, ...nb.slower];
  if (!opts.includes(x)) opts.unshift(x);
  const rows = [];
  for (let i = 0; i < 8; i++) {
    rows.push({name: `Run ${i + 1}`, them: x.runs[i], us: us.runs ? us.runs[i] : null});
    rows.push({name: STATIONS[i].name, them: x.st[i], us: us.st ? us.st[i] : null, stp: x.stp[i], st: true});
  }
  rows.push({name: 'Roxzone', them: x.rox, us: us.rox});
  const big = rows.filter(o => Number.isFinite(o.us) && Number.isFinite(o.them)).map(o => ({...o, d: o.us - o.them})).sort((a, b) => Math.abs(b.d) - Math.abs(a.d)).slice(0, 3);
  const bigSet = new Set(big.map(o => o.name));
  const cats = [{n: 'the runs', u: us.runSum, th: x.runSum}, {n: 'the stations', u: us.stSum, th: x.stSum}, {n: 'Roxzone', u: us.rox, th: x.rox}]
    .filter(c => Number.isFinite(c.u) && Number.isFinite(c.th)).map(c => ({...c, d: c.u - c.th})).sort((a, b) => b.d - a.d);
  let insight = '';
  if (Number.isFinite(us.total)) {
    const dt = us.total - x.total, lead = dt > 0 ? `finished ${fmt(dt)} ahead of your ${us.label.toLowerCase()}` : dt < 0 ? `finished ${fmt(-dt)} behind your ${us.label.toLowerCase()}` : `matched your ${us.label.toLowerCase()} exactly`;
    const c = cats[0];
    insight = `This pair ${lead}` + (c && c.d > 0 ? ` and gained ${fmt(c.d)} on ${c.n}.` : c && c.d < 0 ? `; you were faster in every category, most on ${cats.at(-1).n} (${fmt(-cats.at(-1).d)}).` : '.');
    if (big[0] && (us.runs || us.st)) insight += ` Largest single difference: ${big[0].name} (${sfmt(big[0].d)} for you).`;
  }
  return `<h1>Compare splits</h1><p class="lede">One real team against your ${sim ? 'latest measured rehearsal' : 'planned splits'}, segment by segment.</p>
  <div class="panel sec"><div class="duo"><label class="f">Real team (${esc(ev.label)})<select data-change="cmpteam">${opts.map(o => `<option value="${esc(o.idp)}" ${o === x ? 'selected' : ''}>#${o.place} ${esc(o.a)} & ${esc(o.b)} · ${fmt(o.total)}</option>`).join('')}</select></label>
  <label class="f">Compare against<select data-change="cmpvs"><option value="sim" ${ui.cmpVs === 'sim' ? 'selected' : ''} ${r ? '' : 'disabled'}>Latest rehearsal${r ? ' · ' + fmt(r.total) : ' (none yet)'}</option><option value="plan" ${!sim ? 'selected' : ''}>Planned splits · ${fmt(planSum(s))}</option></select></label></div>
  ${insight ? `<div class="note">${esc(insight)}</div>` : ''}
  ${!sim && ui.cmpVs === 'sim' ? '<p class="small dim">No complete rehearsal yet, so this compares against your plan.</p>' : ''}
  <div class="scroll"><table style="margin-top:10px"><thead><tr><th>Segment</th><th class="r">${esc(x.a.split(' ')[0])} &amp; ${esc(x.b.split(' ')[0])}</th><th class="r">${us.label} ${us.meas ? '<span class="tag meas">measured</span>' : '<span class="tag plan">plan</span>'}</th><th class="r">You vs them</th></tr></thead><tbody>
  ${rows.map(o => { const d = Number.isFinite(o.us) && Number.isFinite(o.them) ? o.us - o.them : null; return `<tr class="${bigSet.has(o.name) ? 'hi' : ''}"><td>${esc(o.name)}${o.st && o.stp ? `<div class="tiny dim">their AG station place ${o.stp}</div>` : ''}</td><td class="r num">${fmt(o.them)}</td><td class="r num">${fmt(o.us)}</td><td class="r num ${d < 0 ? 'sign-f' : ''}">${d == null ? '—' : sfmt(d)}</td></tr>` }).join('')}
  <tr><td><b>8 runs</b></td><td class="r num">${fmt(x.runSum)}</td><td class="r num">${fmt(us.runSum)}</td><td class="r num">${Number.isFinite(us.runSum) && Number.isFinite(x.runSum) ? sfmt(us.runSum - x.runSum) : '—'}</td></tr>
  <tr><td><b>8 stations</b></td><td class="r num">${fmt(x.stSum)}</td><td class="r num">${fmt(us.stSum)}</td><td class="r num">${Number.isFinite(us.stSum) && Number.isFinite(x.stSum) ? sfmt(us.stSum - x.stSum) : '—'}</td></tr>
  <tr><td><b>Finish</b><div class="tiny dim">theirs: official time</div></td><td class="r num">${fmt(x.total)}</td><td class="r num">${fmt(us.total)}</td><td class="r num">${Number.isFinite(us.total) ? sfmt(us.total - x.total) : '—'}</td></tr></tbody></table></div>
  <p class="tiny dim">Highlighted: the three largest measured differences. “+” means you were slower. Their published splits are rounded per segment and sum to about ${ev.splitSum.median} s over their official time. Station places on HYROX result pages are age-group places (checked against every team in this field).</p>
  <div class="row"><a class="btn" href="${teamUrl(ev, x)}" target="_blank" rel="noopener">Official result ↗</a><a class="btn ghost" href="#race">Back to target</a></div></div>`;
}

// ----- Budget -----
function budgetModel(s, ev) {
  const segs = [];
  for (let i = 0; i < 8; i++) { segs.push({kind: 'runs', i, v: s.plan.runs[i], lock: s.locks.runs[i], floor: ev.floor.runs[i]}); segs.push({kind: 'st', i, v: s.plan.st[i], lock: s.locks.st[i], floor: ev.floor.st[i]}) }
  segs.push({kind: 'rox', v: s.plan.rox, lock: s.locks.rox, floor: ev.floor.rox});
  const locked = sum(segs.filter(x => x.lock).map(x => x.v)), open = segs.filter(x => !x.lock), openSum = sum(open.map(x => x.v));
  const room = s.goal - locked, floors = sum(open.map(x => x.floor));
  return {segs, locked, open, openSum, room, floors, shortfall: open.length ? Math.max(0, floors - room) : Math.max(0, locked - s.goal), nLocked: segs.length - open.length};
}
function fitOpen(s, ev) { // scale open segments to fill the goal; never below the fastest published split
  const m = budgetModel(s, ev); if (!m.open.length) throw Error('Every segment is locked. Unlock one to fit the goal.');
  if (m.shortfall > 0) throw Error(`Impossible with these locks: ${fmt(m.shortfall)} short even at the fastest published splits.`);
  let open = m.open.map(x => ({...x})), room = m.room;
  for (let guard = 0; guard < 20; guard++) {
    const free = open.filter(x => !x.pinned), fs = sum(free.map(x => x.v)), r = room - sum(open.filter(x => x.pinned).map(x => x.nv));
    let changed = false;
    for (const x of free) { x.nv = Math.round(x.v * r / fs); if (x.nv < x.floor) { x.nv = x.floor; x.pinned = true; changed = true } }
    if (!changed) break;
  }
  const diff = room - sum(open.map(x => x.nv)); const big = open.filter(x => !x.pinned).sort((a, b) => b.nv - a.nv)[0] || open[0]; big.nv += diff;
  for (const x of open) { if (x.kind === 'rox') s.plan.rox = x.nv; else s.plan[x.kind][x.i] = x.nv }
}
function viewBudget() {
  const s = state, ev = EV[s.cmp], m = budgetModel(s, ev), ps = planSum(s), g = refGroup(ev, s.goal), sim = latestFull(s);
  const est = project(s)?.now, estOf = Object.fromEntries((est?.segs || []).map(x => [x.id, x]));
  const need = s.goal - m.locked;
  const seg = x => {
    const id = x.kind === 'rox' ? 'rox' : x.kind + x.i, isSt = x.kind === 'st';
    const name = x.kind === 'rox' ? 'Roxzone' : isSt ? STATIONS[x.i].name : `Run ${x.i + 1}`;
    const spec = x.kind === 'rox' ? 'All transitions, total' : isSt ? STATIONS[x.i].spec : RUN_SPEC.split(' (')[0] + ' · together';
    const refV = g ? (x.kind === 'rox' ? g.rox : g[x.kind][x.i]) : null;
    const rk = splitRank(ev, x.kind, x.i, x.v), cl = closestSplit(ev, x.kind, x.i, x.v, 1)[0];
    const agr = isSt ? agSplitRank(ev, x.i, x.v, s.profile.teamAge) : null;
    const ref = `${refV ? `Teams near ${fmt(s.goal)}: ${fmt(refV)} median. ` : ''}${ev.complete ? (isSt ? `Would be ${ord(rk.pos)} fastest of ${rk.of} published ${esc(STATIONS[x.i].name)} splits` : `${ord(rk.pos)} of ${rk.of} published ${x.kind === 'rox' ? 'Roxzone totals' : 'run ' + (x.i + 1) + ' splits'} (no official place for this split)`) + (agr ? `; AG ${esc(s.profile.teamAge)} station position ${agr.pos}/${agr.of}` : '') + '. ' : ''}${cl ? `Closest real: #${cl.x.place} ${esc(cl.x.a.split(' ').at(-1))}/${esc(cl.x.b.split(' ').at(-1))} ${fmt(cl.v)}, finished ${fmt(cl.x.total)}.` : ''}`;
    const e = estOf[id], nowTxt = e ? `<em class="now ${e.src === 'pattern' ? 'est' : ''}" title="${esc(SRC[e.src])}">Now ~${fmt(e.v)} · ${e.src === 'pattern' ? 'estimate' : e.src === 'derived' ? 'from 5 km' : 'measured'}${e.v <= x.v ? ' ✓' : ' · ' + fmt(e.v - x.v) + ' to find'}</em>` : '';
    return `<div class="seg ${isSt ? 'station' : ''} ${x.lock ? 'locked' : ''}"><div class="lab"><b>${esc(name)}</b><span>${esc(spec)}</span>${nowTxt}</div>
      <input aria-label="${esc(name)} budget" value="${fmt(x.v)}" data-seg="${id}" inputmode="numeric" autocomplete="off">
      <button class="lock" data-act="lock:${id}" aria-pressed="${x.lock}" aria-label="${x.lock ? 'Unlock' : 'Lock'} ${esc(name)}">${svg(x.lock ? 'lock' : 'open')}</button>
      <div class="ref">${ref}</div>${isSt ? handover(x.i) : ''}</div>`;
  };
  return `<h1>Race budget</h1><p class="lede">All 8 runs, 8 stations in race order and Roxzone. Lock the splits you trust; the open ones must absorb the rest. Timing matches official results: a run is Roxzone-exit to Roxzone-entry; Roxzone is every transition added up.</p>
  <div class="absorb sec"><div><span>Team goal</span><b style="color:var(--y)">${fmt(s.goal)}</b></div><div><span>Sum of planned splits</span><b>${fmt(ps)}</b><span>${ps === s.goal ? 'exactly on goal' : sfmt(ps - s.goal) + ' vs goal'}</span></div>
  <div><span>Locked · ${m.nLocked} of 17</span><b>${fmt(m.locked)}</b></div><div><span>Open segments must absorb</span><b>${need > 0 ? fmt(need) : '0:00'}</b><span>now ${fmt(m.openSum)} (${sfmt(m.openSum - need)})</span></div></div>
  ${m.shortfall > 0 ? `<div class="note warn sec"><b>Not possible with these locks.</b> The ${m.open.length} open segments would need ${fmt(Math.max(0, need))}, but even the fastest split published at ${esc(ev.label)} for each of them adds up to ${fmt(m.floors)}. Shortfall: <b>${fmt(m.shortfall)}</b>. Unlock a split or move the goal.</div>`
    : `<div class="row sec">${act('fit', 'Fit open segments to goal', 'btn y')}<span class="small dim">Scales the open splits proportionally; never below the fastest split published at ${esc(ev.label)}.</span></div>`}
  ${sim ? `<p class="small">Latest rehearsal <b>${fmt(sim.total)}</b> <span class="tag meas">measured</span>${sim.detail ? '' : ' (totals only)'} — stays as recorded when you change the goal or budget.</p>` : ''}
  <section class="panel sec" aria-label="Segments">${m.segs.map(seg).join('')}</section>
  <p class="tiny dim">Standards: HYROX Doubles rulebook ${STANDARDS_SEASON}, Doubles Men. <a href="${RULEBOOK_URL}" target="_blank" rel="noopener">Rulebook ↗</a> Comparison splits: ${esc(ev.name)}, official results.</p>`;
}
function turnPlan(i) {
  const S = STATIONS[i], h = state.hand[i];
  const q = {Josh: Math.round(S.total * h.share / 100 / S.step) * S.step}; q.Anthony = S.total - q.Josh;
  const seq = []; let who = h.opener; const left = {...q};
  if (left[who] <= 0) who = NAMES.find(n => n !== who);
  while (left.Josh + left.Anthony > 0 && seq.length < 200) {
    const other = NAMES.find(n => n !== who); if (left[who] <= 0) who = other;
    const amt = Math.min(h.turn, left[who]); seq.push({who, amt}); left[who] -= amt; who = left[other] > 0 ? other : who;
  }
  return {q, seq};
}
const unitTxt = (S, v) => S.unit === 'length' ? `${v} length${v === 1 ? '' : 's'} (${v * S.lenM} m)` : `${nfmt(v)} ${S.unit}`;
function handover(i) {
  const S = STATIONS[i], h = state.hand[i], {q, seq} = turnPlan(i);
  const turnsOf = n => seq.filter(x => x.who === n).length;
  const hist = state.team.filter(t => t.key === String(i)).sort((a, b) => b.date.localeCompare(a.date)).slice(0, 4);
  const shares = S.unit === 'length' ? [0, 25, 50, 75, 100] : [0, 10, 20, 25, 30, 40, 50, 60, 70, 75, 80, 90, 100];
  return `<details class="hand" data-i="${i}" ${ui.openHand === i ? 'open' : ''}><summary>Handover · ${esc(h.opener)} opens · Josh ${h.share}% / Anthony ${100 - h.share}%</summary>
    <div class="minigrid"><label class="f">Opens<select data-change="hand:${i}:opener">${NAMES.map(n => `<option ${n === h.opener ? 'selected' : ''}>${n}</option>`).join('')}</select></label>
    <label class="f">Josh’s share<select data-change="hand:${i}:share">${shares.map(v => `<option value="${v}" ${v === h.share ? 'selected' : ''}>${v}%</option>`).join('')}</select></label>
    <label class="f">Turn size<select data-change="hand:${i}:turn">${S.turns.map(v => `<option value="${v}" ${v === h.turn ? 'selected' : ''}>${S.unit === 'length' ? v + ' × 12.5 m' : v + ' ' + S.unit}</option>`).join('')}</select></label></div>
    <div class="turns" aria-label="Turn order">${seq.map(x => `<span class="${x.who === 'Josh' ? 'j' : ''}">${x.who[0]} ${S.unit === 'length' ? x.amt * S.lenM + 'm' : x.amt}</span>`).join('')}</div>
    <p class="small">Josh: ${turnsOf('Josh')} turn${turnsOf('Josh') === 1 ? '' : 's'}, ${unitTxt(S, q.Josh)} · Anthony: ${turnsOf('Anthony')} turn${turnsOf('Anthony') === 1 ? '' : 's'}, ${unitTxt(S, q.Anthony)}. ${seq.length - 1} exchange${seq.length === 2 ? '' : 's'}.</p>
    ${hist.length ? `<table><thead><tr><th>Logged</th><th class="r">Station</th><th class="r">Next run</th><th class="r">Both</th></tr></thead><tbody>${hist.map(t => `<tr><td>${esc(shortDay(t.date))}${t.share != null ? `<div class="tiny dim">${esc(t.opener || '')} opened · J${t.share}%</div>` : ''}</td><td class="r num">${fmt(t.value)}</td><td class="r num">${t.next ? fmt(t.next) : '—'}</td><td class="r num">${t.next ? fmt(t.value + t.next) : '—'}</td></tr>`).join('')}</tbody></table><p class="tiny dim">Compare “Both”: a faster station that costs the next kilometre didn’t help.</p>` : '<p class="tiny dim">No team split logged for this station yet.</p>'}
    ${act('team:' + i, 'Log a team split', 'btn sm')}</details>`;
}


// ----- Projection (race page) -----
function forecastPanel() {
  const s = state, p = project(s), ev = EV[s.cmp];
  if (!p) return `<section class="panel fc" aria-label="Race-day projection"><div class="row between"><h2>Race-day projection</h2><span class="tag plan">Waiting for data</span></div>
    <p class="muted">Log one result and Race Room works out where you are today, where the trend points on race day, and the place that would earn at Toronto ${raceDay(s).slice(0, 4)}: a 5 km test, a station split or a rehearsal all count.</p>
    <div class="row">${act('quick', 'Quick log', 'btn y')}<span class="small dim">e.g. “Anthony 5k 21:30”</span></div></section>`;
  const Pn = placement(ev, p.now.total), P28 = place28(s, p.proj, p.lo, p.hi), c = p.now.counts, gap = p.proj - s.goal;
  const rate = p.tr.ok ? -p.tr.slope * 30.4 : null;
  const built = [c.measured && `${c.measured} measured`, c.derived && `${c.derived} runs from 5 km tests`, c.pattern && `${c.pattern} filled from the ${KNN} ${esc(ev.label)} teams most like you`].filter(Boolean).join(' · ');
  return `<section class="panel fc" aria-label="Race-day projection">
  <div class="row between"><h2>Race-day projection</h2><span class="tag plan">Projection · not a result</span></div>
  <div class="fcgrid">
    <div class="fcbox"><span class="k">Today</span><b class="num">${fmt(p.now.total)}</b>
      <p class="small">${Pn.exact ? `#${Pn.place} of ${nfmt(Pn.of)}` : `#${Pn.min}+`} at ${esc(ev.label)}</p></div>
    <div class="fcbox hi"><span class="k">Race day · ${esc(dayLabel(raceDay(s)))}${s.race.date ? '' : ' (date not set)'}</span><b class="num">${fmt(p.proj)}</b>
      <p class="small">${p.improving ? `likely ${fmt(p.lo)}–${fmt(p.hi)}` : 'if nothing changes'} · <span class="${gap <= 0 ? 'sign-f' : ''}">${gap === 0 ? 'on goal' : fmt(Math.abs(gap)) + (gap < 0 ? ' under' : ' over') + ' goal'}</span></p></div>
    ${P28 ? `<div class="fcbox"><span class="k">Place · Toronto ${P28.yr} (projected field)</span><b class="num">~#${nfmt(P28.place)}</b>
      <p class="small">range #${nfmt(P28.lo)}–#${nfmt(P28.hi)} of ~${nfmt(P28.N)} teams</p></div>` : ''}
  </div>
  ${fcChart(p, s)}
  <p class="small muted">${p.tr.ok ? (rate > 0 ? `Improving about <b>${fmt(Math.round(rate))} per month</b> across ${p.tr.n} dated results${p.tr.capped ? ' (capped: the raw trend is steeper than 2% a month, which rarely lasts)' : ''}; the model lets that rate fade (halving every ~12 weeks) and caps the total gain at 10%.` : `No improvement in the last ${p.tr.n} dated results, so race day is held at today’s level.`) : `Trend not available yet (${esc(p.tr.why || 'needs more results')}); race day is held at today’s level. Retest in 3+ weeks to unlock it.`}</p>
  <details class="why"><summary>How this is worked out</summary>
    <p class="small muted">Today: ${built}. Segments you measured win; a later benchmark of the same test scales an older split. ${c.derived ? `Runs without a logged race km use the slower partner’s latest 5 km pace × ${RUN_RULE} (rule of thumb). ` : ''}Everything else is the median of the ${KNN} real teams whose published splits are closest to yours.</p>
    ${P28 ? `<p class="small muted">Toronto ${P28.yr}: the field grew ${nfmt(P28.a.list.length)} → ${nfmt(P28.b.list.length)} teams (${P28.ya}→${P28.yb}); assumed +${nfmt(P28.per)} per year to ~${nfmt(P28.N)}. Finishing-time spread held as ${P28.ya} and ${P28.yb} (top-quarter times moved under ±1.5% between them). The range covers both spreads and no further growth.</p>` : ''}
    <p class="tiny dim">Gives no official place. Real 2028 results will differ.</p></details>
</section>`;
}
function fcChart(p, s) {
  const today = localDate(), race = raceDay(s), pts = p.tr.pts.filter(x => x.d < today).concat([{d: today, t: p.now.total}]);
  const x0 = pts[0].d < addDays(today, -21) ? pts[0].d : addDays(today, -21), span = Math.max(1, days(race, x0));
  const g = x => p.improving ? Math.max(-0.1 * p.now.total, p.tr.slope * TAU * (1 - Math.exp(-x / TAU))) : 0;
  const D = Math.max(0, days(race, today)), steps = 32, curve = k => [...Array(steps + 1)].map((_, i) => { const x = D * i / steps; return [x, p.now.total + g(x) * k] });
  const ys = [...pts.map(q => q.t), p.lo, p.hi, p.now.total, s.goal], lo = Math.min(...ys) - 60, hi = Math.max(...ys) + 60;
  const W = Math.round(Math.min(1200, Math.max(300, ($('#view')?.clientWidth || 640) - 44))), H = W < 520 ? 170 : 210, L = 50, R = 14, T = 12, B = 26, X = d => L + days(d, x0) / span * (W - L - R), Xn = x => X(today) + x / span * (W - L - R), Y = t => T + (t - lo) / (hi - lo) * (H - T - B);
  const line = a => a.map(([x, t], i) => `${i ? 'L' : 'M'}${Xn(x).toFixed(1)},${Y(t).toFixed(1)}`).join('');
  const band = p.improving ? line(curve(1.5)) + curve(0.5).reverse().map(([x, t]) => `L${Xn(x).toFixed(1)},${Y(t).toFixed(1)}`).join('') + 'Z' : '';
  const ticks = [lo + 60, (lo + hi) / 2, hi - 60].map(t => Math.round(t / 30) * 30);
  return `<figure class="fcchart" aria-label="Your estimated finish over time and the projection to race day"><svg viewBox="0 0 ${W} ${H}" role="img">
    ${ticks.map(t => `<line x1="${L}" x2="${W - R}" y1="${Y(t)}" y2="${Y(t)}" class="gl"/><text x="${L - 6}" y="${Y(t) + 4}" text-anchor="end">${fmt(t)}</text>`).join('')}
    <line x1="${L}" x2="${W - R}" y1="${Y(s.goal)}" y2="${Y(s.goal)}" class="goal"/><text x="${W - R}" y="${Y(s.goal) - 5}" text-anchor="end" class="gt">GOAL ${fmt(s.goal)}</text>
    ${band ? `<path d="${band}" class="band"/>` : ''}<path d="${line(curve(1))}" class="proj"/>
    <path d="${pts.map((q, i) => `${i ? 'L' : 'M'}${X(q.d).toFixed(1)},${Y(q.t).toFixed(1)}`).join('')}" class="hist"/>
    ${pts.map(q => `<circle cx="${X(q.d).toFixed(1)}" cy="${Y(q.t).toFixed(1)}" r="3.5" class="pt"><title>${esc(shortDay(q.d))}: ${fmt(q.t)}</title></circle>`).join('')}
    <circle cx="${Xn(D).toFixed(1)}" cy="${Y(p.proj).toFixed(1)}" r="5" class="end"/>
    <line x1="${X(today)}" x2="${X(today)}" y1="${T}" y2="${H - B}" class="now"/>
    <text x="${X(today)}" y="${H - 8}" text-anchor="middle">Today</text><text x="${L}" y="${H - 8}">${esc(shortDay(x0))}</text><text x="${W - R}" y="${H - 8}" text-anchor="end">Race ${esc(shortDay(race))}</text>
  </svg></figure>`;
}

// ----- Athletes -----
function spark(a) {
  if (a.length < 2) return '';
  const v = a.map(x => x.value), lo = Math.min(...v), hi = Math.max(...v), W = 96, H = 28, X = i => i / (v.length - 1) * (W - 4) + 2, Y = x => hi === lo ? H / 2 : 3 + (x - lo) / (hi - lo) * (H - 6);
  return `<svg class="spark" viewBox="0 0 ${W} ${H}" aria-hidden="true"><polyline fill="none" stroke="#ffe600" stroke-width="2" points="${v.map((x, i) => `${X(i).toFixed(1)},${Y(x).toFixed(1)}`).join(' ')}"/><circle cx="${X(v.length - 1)}" cy="${Y(v.at(-1))}" r="3" fill="#ffe600"/></svg>`;
}
function viewAthletes() {
  const s = state, n = ui.athlete, lv = s.profile.ath[n].level;
  const rows = METRICS.map(m => {
    const a = benchOf(s, n, m.k), first = a[0], last = a.at(-1), prev = a.at(-2), tg = s.targets[n][m.k];
    const trend = last && prev ? `${sfmt(last.value - prev.value)} vs previous` : '';
    return `<tr><td class="h"><b>${esc(m.name)}</b>${trend ? `<div class="tiny ${last.value < prev.value ? 'sign-f' : 'dim'}">${trend}</div>` : ''}</td><td class="r num" data-l="Baseline">${first ? fmt(first.value) : ''}</td><td class="r num" data-l="Latest">${last ? fmt(last.value) : ''}</td>
      <td class="r" data-l="Test date">${last ? esc(shortDay(last.date)) : ''}</td><td class="r" data-l="Target"><span class="tag plan">${fmt(tg)}</span></td><td class="r" data-l="Trend">${spark(a)}${last ? (last.value <= tg ? '<div class="tiny sign-f">target met</div>' : `<div class="tiny dim">${fmt(last.value - tg)} to go</div>`) : ''}</td></tr>`;
  }).join('');
  const recorded = METRICS.filter(m => hasBench(s, n, m.k)).length;
  return `<h1>Athletes</h1><p class="lede">Solo tests track each athlete against their own history. A solo 5 km has no HYROX doubles equivalent, so it gets no race rank.</p>
  <div class="pills sec">${NAMES.map(x => `<button class="pill" data-act="ath:${x}" aria-pressed="${x === n}">${x}</button>`).join('')}</div>
  <div class="grid2 sec"><section class="panel"><div class="row between"><div class="row">${av(n)}<h2>${n}</h2></div>${act('bench:' + n, 'Record test', 'btn y')}</div>
  <p class="small muted">${recorded} of ${METRICS.length} benchmarks recorded · running level: ${esc(LEVELS.find(l => l[0] === lv)?.[1] || 'not set')} · ${s.profile.ath[n].days ? s.profile.ath[n].days + ' days/week' : 'availability not set'} <a class="link" href="#setup">edit</a></p>
  <div class="scroll"><table class="stack"><thead><tr><th>Test</th><th class="r">Baseline</th><th class="r">Latest</th><th class="r">Date</th><th class="r">Target</th><th class="r">Trend</th></tr></thead><tbody>${rows}</tbody></table></div>
  <p class="tiny dim">Blank = not tested yet. <span class="tag plan">dashed</span> targets are provisional; measured results are plain numbers.</p>${act('targets:' + n, 'Edit personal targets', 'link')}</section>
  <aside class="panel"><h3>Baseline week for ${n}</h3><p class="small muted">Three sessions, at least 48 h apart. Repeat the same protocol at every retest.</p>
  ${[['Day 1', 'five'], ['Day 3', 'ski', 'row'], ['Day 5', 'wall', 'loaded']].map(([d, ...ks]) => `<div class="sess"><span class="d">${d}</span><div>${ks.map(k => { const m = METRICS.find(x => x.k === k); return `<h4>${esc(m.name)}${hasBench(s, n, k) ? ' <span class="tag meas">done</span>' : ''}</h4><p class="small muted">${esc(m.how)}</p>` }).join('')}${act(`bench:${n}:${ks[0]}`, 'Record result', 'btn sm')}</div></div>`).join('')}
  </aside></div>`;
}

// ----- Plan -----
function viewPlan() {
  const s = state, c = currentPhase(s), i = ui.phaseView ?? c, P = PHASES[i], w = phaseWindows(s);
  const dated = w.length > 2;
  const tot = dated ? Math.max(1, days(w.at(-1).to, w[0].from)) : 1, nowPct = dated ? Math.min(100, Math.max(0, days(localDate(), w[0].from) / tot * 100)) : 0;
  const tl = dated ? `<div class="ptl" aria-hidden="true">${w.map(x => `<i class="${x.i === c ? 'cur' : x.i < c ? 'past' : ''}" style="flex:${Math.max(1, days(x.to || x.from, x.from))}"></i>`).join('')}<b style="left:${nowPct.toFixed(1)}%"></b></div>
    <p class="tiny dim">${Math.max(0, days(s.race.date, localDate()))} days to race day · bar widths are real phase lengths</p>` : '<p class="small muted">Set the 2028 race date in Setup to schedule Build, Race prep and Taper backward from race day (24, 8 and 2 weeks out).</p>';
  const winOf = k => w.find(x => x.i === k);
  const ck = P.check.f(s);
  const ath = n => soloPlan(s, i, n).map(x => `<div class="sess"><span class="d">${esc(n)}</span><div><h4>${esc(x.t)} · ${x.min} min</h4><p class="small muted">${esc(x.text)}</p>${x.sub ? `<p class="tiny dim">${esc(x.sub)}</p>` : ''}</div></div>`).join('');
  return `<h1>Training plan</h1><p class="lede">Five phases from your first test to race day. Each week: individual work shaped by your onboarding answers, a partner session, a retest rhythm and a checkpoint measured from your records.</p>
  <section class="panel sec"><div class="row between"><h3>${s.race.date ? 'Race ' + esc(dayLabel(s.race.date)) + (s.race.city ? ' · ' + esc(s.race.city) : '') : 'Race date not set'}</h3><a class="link" href="#setup">Setup</a></div>${tl}
  <div class="rail" role="group" aria-label="Phases">${PHASES.map((p, k) => `<button class="${k === c ? 'cur' : ''}" data-act="phase:${k}" aria-pressed="${k === i}" aria-label="${p.name}"><span class="lg">${p.name}</span><span class="sm">${['Test', 'Base', 'Build', 'Prep', 'Taper'][k]}</span>${winOf(k) && dated ? `<em>${esc(shortDay(winOf(k).from))}${winOf(k).to ? '–' + esc(shortDay(winOf(k).to)) : ''}</em>` : ''}</button>`).join('')}</div></section>
  <div class="grid2 sec"><section class="panel"><div class="row between"><h2>${P.name}</h2>${i === c ? '<span class="tag y">Current</span>' : act('setphase:' + i, 'Make current', 'btn sm')}</div>
  <p class="muted">${esc(P.window)} · ${esc(P.aim)}</p><hr class="rule"><h3>Week template</h3>
  ${ath('Josh')}${ath('Anthony')}
  ${partnerPlan(s, i).map(p => `<div class="sess"><span class="d">Both</span><div><h4>${esc(p.t)} · ${p.min} min</h4><p class="small muted">${esc(p.text)}</p>${p.sub ? `<p class="tiny dim">${esc(p.sub)}</p>` : ''}</div></div>`).join('')}
  <div class="sess"><span class="d">Retest</span><div><p class="small">${esc(P.retest)}</p></div></div>
  <p class="tiny dim">Sessions per athlete follow weekly availability (${NAMES.map(n => `${n} ${s.profile.ath[n].days || '3 (default)'}`).join(', ')}) minus the partner day. Running doses follow running level${NAMES.some(n => !s.profile.ath[n].level) ? ' (default “steady” where not set)' : ''}.</p></section>
  <aside class="panel"><h3>Checkpoint to advance</h3><div class="chk ${ck ? 'done' : ''}"><i></i><div><p>${esc(P.check.t)}</p><p class="tiny dim">${ck ? 'Met by your records.' : 'Not met yet: checked against your logged results.'}</p></div></div>
  ${i === 0 ? NAMES.map(n => `<p class="small">${n}: ${METRICS.filter(m => hasBench(s, n, m.k)).map(m => m.name).join(', ') || 'no tests yet'}</p>`).join('') : ''}
  ${act('log', 'Log a session', 'btn y')}</aside></div>`;
}

// ----- Log -----
function activity() {
  const s = state, out = [];
  for (const x of s.logs) out.push({...x, kind: 'logs', line: x.title, val: x.minutes + ' min', who: x.who, type: x.src === 'strava' ? 'Watch · ' + (x.sport || 'activity') : 'Session'});
  for (const x of s.bench) out.push({...x, kind: 'bench', line: METRICS.find(m => m.k === x.key).name, val: fmt(x.value), type: 'Benchmark'});
  for (const x of s.team) out.push({...x, kind: 'team', line: STATIONS[+x.key].name + (x.next ? ` + next km ${fmt(x.next)}` : ''), val: fmt(x.value), who: 'Team', type: 'Team split'});
  for (const x of sims(s)) out.push({...x, kind: 'sims', line: x.total ? 'Race rehearsal' : 'Partial rehearsal', val: x.total ? fmt(x.total) : [x.runSum, x.stSum, x.rox].filter(Number.isFinite).map(fmt).join(' / '), who: 'Team', type: 'Rehearsal'});
  return out.sort((a, b) => b.date.localeCompare(a.date) || b.created - a.created);
}
function viewLog() {
  const rows = activity().filter(x => ui.filter === 'All' || x.who === ui.filter);
  return `<h1>Training log</h1><p class="lede">Sessions, individual tests, team station splits and rehearsals. ${Sync.mode === 'shared' ? 'Shared between both of you.' : 'Stored on this device.'}</p>
  <div class="row sec">${act('log', 'Log session', 'btn y')}${act('team', 'Team split', 'btn')}${act('sim', 'Rehearsal', 'btn')}${act('bench', 'Benchmark', 'btn')}${Server.available ? `<a class="link" href="#setup">${Server.watch && NAMES.some(n => Server.watch.athletes?.[n]?.connected) ? 'Garmin watch sync ✓' : 'Connect Garmin watch →'}</a>` : ''}</div>
  ${watchSuggestions().map(l => `<div class="sugg sec"><div><span class="tag meas">From ${esc(l.who)}’s watch</span><p><b>${esc(l.who)} ran a ${fmt(l.best5k)} 5 km</b> inside “${esc(l.title)}” on ${esc(shortDay(l.date))}. Count it as a 5 km test?</p><p class="tiny dim">Tests are best on rested legs and the same route; a 5 km inside a longer run is usually a bit slower.</p></div><div class="row">${act('w5:' + l.id, 'Add as 5 km test', 'btn sm y')}${act('w5no:' + l.id, 'Not a test', 'btn sm ghost')}</div></div>`).join('')}
  <section class="panel sec"><div class="pills">${['All', ...NAMES, 'Team'].map(n => `<button class="pill" data-act="filter:${n}" aria-pressed="${ui.filter === n}">${n}</button>`).join('')}</div>
  ${rows.length ? rows.map(x => `<div class="entry"><div><b>${esc(x.line)}</b><div class="small dim">${esc(dayLabel(x.date))} · ${esc(x.who)} · ${x.type}</div>${x.note ? `<p class="small muted">${esc(x.note)}</p>` : ''}</div><div style="text-align:right"><span class="tag ${x.kind === 'logs' ? '' : 'meas'}">${esc(x.val)}</span><br>${act(`del:${x.kind}:${x.id}`, 'Delete', 'link tiny')}</div></div>`).join('') : '<p class="empty">Nothing logged yet. Your first session or test appears here.</p>'}</section>
  <section class="panel sec"><h2>Team data</h2><p class="small muted">${Sync.mode === 'shared' ? 'Entries sync through the shared workspace. Export still gives you a backup file.' : 'This copy lives in this browser only. Export after training; your partner imports it to combine both phones. Each entry is counted once, however often you import.'}</p>
  <div class="row">${act('export', 'Export team data', 'btn')}${act('copy', 'Copy as text', 'btn ghost')}${act('import', 'Import / merge', 'btn')}</div></section>`;
}


// ----- Watch sync (Garmin → Strava → Race Room) -----
function watchPanel() {
  if (!Server.available) return '';
  const W = Server.watch;
  if (!Server.strava) return `<section class="panel sec" id="watch"><h3>Garmin watch</h3><p class="small muted">Not switched on yet. Garmin only shares data with approved companies, so Race Room reads your watch through Strava: Garmin Connect uploads every activity to Strava automatically, and Race Room imports it from there.</p>
    <ol class="small muted steps"><li>On strava.com/settings/api create an app. Authorization Callback Domain: <b>${esc(location.hostname)}</b></li><li>In Railway → Variables add <b>STRAVA_CLIENT_ID</b> and <b>STRAVA_CLIENT_SECRET</b> from that page.</li><li>In the Garmin Connect app: Settings → Connected Apps → Strava → connect.</li><li>Come back here and tap Connect for each of you.</li></ol></section>`;
  const row = n => { const a = W?.athletes?.[n] || {}; return `<div class="wrow"><div class="row">${av(n)}<div><b>${n}</b><div class="tiny dim">${a.connected ? `Strava${a.name ? ' · ' + esc(a.name) : ''} · ${a.count} imported${a.lastSync ? ' · synced ' + esc(ago(a.lastSync)) : ''}` : 'Not connected'}</div>${a.error ? `<div class="tiny warn-t">${esc(a.error)}</div>` : ''}</div></div>
    ${a.connected ? act('wdis:' + n, 'Disconnect', 'btn sm ghost') : act('wcon:' + n, 'Connect', 'btn sm y')}</div>` };
  return `<section class="panel sec" id="watch"><div class="row between"><h3>Garmin watch</h3>${W && NAMES.some(n => W.athletes?.[n]?.connected) ? act('wsync', 'Sync now', 'btn sm') : ''}</div>
    <p class="small muted">Through Strava: turn on Garmin Connect → Settings → Connected Apps → Strava once, then connect here. New activities arrive every 15 minutes as sessions; runs with a fast 5 km inside are offered as tests on the Log.</p>
    ${W ? NAMES.map(row).join('') : '<p class="tiny dim">Checking…</p>'}</section>`;
}
const ago = t => { const m = Math.round((Date.now() - t) / 60000); return m < 1 ? 'just now' : m < 60 ? m + ' min ago' : m < 1440 ? Math.round(m / 60) + ' h ago' : Math.round(m / 1440) + ' d ago' };
function watchSuggestions() { // runs from the watch with a 5 km best effort, not yet turned into a test (or dismissed)
  const s = state, cut = addDays(localDate(), -30);
  return s.logs.filter(l => l.src === 'strava' && l.best5k && l.date >= cut && NAMES.includes(l.who) && !s.bench.some(b => b.id === 'w5-' + l.id) && !s.deleted.includes('w5-' + l.id))
    .sort((a, b) => b.date.localeCompare(a.date)).slice(0, 3);
}

// ----- Setup -----
function viewSetup() {
  const s = state, p = s.profile;
  const eqSel = k => `<select name="eq_${k}"><option value="" ${p.eq[k] === null ? 'selected' : ''}>Not sure</option><option value="1" ${p.eq[k] === true ? 'selected' : ''}>Yes</option><option value="0" ${p.eq[k] === false ? 'selected' : ''}>No</option></select>`;
  return `<h1>Setup</h1><p class="lede">Everything here is optional. Skip what you don’t know; the plan uses sensible defaults and labels them.</p>
  <form class="panel sec" data-form="setup">${setupFields(s, eqSel)}<div class="dact">${'<button class="btn y">Save setup</button>'}</div></form>
  ${watchPanel()}
  ${Server.available && Server.passcode ? `<section class="panel sec"><h3>Shared team log</h3><p class="small muted">${Sync.mode === 'shared' ? 'Connected: both phones see the same log.' : 'This server is locked with a passcode (REQUIRE_PASSCODE). Enter it once on this phone.'}</p>
  <form data-form="teamkey" class="duo"><label class="f">Team passcode<input type="password" name="key" autocomplete="current-password" required placeholder="${Server.key ? 'Saved. Type to change' : ''}"></label><div class="dact"><button class="btn y">Connect</button>${Server.key ? act('forgetkey', 'Forget', 'btn ghost') : ''}</div></form></section>` : ''}
  <section class="panel sec"><h3>Storage</h3><p class="small muted">${Sync.mode === 'shared' ? 'Saved automatically to the shared team log: every phone that opens this app sees the same data, no setup needed. This phone also keeps its own copy.' : 'Saved in this browser (localStorage). Your Race Room v1 data was carried over and left untouched as a backup.'}</p>${Sync.note ? `<p class="small warn-t">${esc(Sync.note)}</p>` : ''}</section>`;
}
function setupFields(s, eqSel) {
  const p = s.profile;
  return `<h3>Athletes</h3><div class="grid2 even">${NAMES.map(n => `<div><b>${n}</b>
    <label class="f">Current running level<select name="lv_${n}">${LEVELS.map(([v, t]) => `<option value="${v}" ${p.ath[n].level === v ? 'selected' : ''}>${esc(t)}</option>`).join('')}</select></label>
    <label class="f">Training days per week<select name="d_${n}"><option value="">Not sure</option>${[2, 3, 4, 5, 6].map(d => `<option ${p.ath[n].days === d ? 'selected' : ''}>${d}</option>`).join('')}</select></label></div>`).join('')}</div>
  <h3 style="margin-top:14px">Equipment you can use</h3><div class="quad">${EQUIP.map(([k, t]) => `<label class="f">${esc(t)}${eqSel(k)}</label>`).join('')}</div>
  <h3 style="margin-top:14px">Race</h3><div class="duo"><label class="f">2028 race date<input type="date" name="race" value="${esc(s.race.date)}" min="2028-01-01" max="2028-12-31"></label>
  <label class="f">Race city or event<input name="city" value="${esc(s.race.city)}" maxlength="70" placeholder="To be decided"></label></div>
  <div class="duo"><label class="f">Training start<input type="date" name="start" value="${esc(s.race.start)}" required></label>
  <label class="f">Team age group on race day<select name="age"><option value="">Not sure</option>${AGE_GROUPS.map(a => `<option ${p.teamAge === a ? 'selected' : ''}>${a}</option>`).join('')}</select><small>Average age of you both. Unlocks age-group places.</small></label></div>
  <label class="f">Phase scheduling<select name="phase"><option value="auto">Automatic from dates</option>${PHASES.map((x, i) => `<option value="${i}" ${s.race.phase === i ? 'selected' : ''}>${x.name}</option>`).join('')}</select></label>`;
}
function applySetup(f, s) {
  for (const n of NAMES) { s.profile.ath[n].level = f.get('lv_' + n) || ''; const d = f.get('d_' + n); s.profile.ath[n].days = d ? +d : null }
  for (const [k] of EQUIP) { const v = f.get('eq_' + k); s.profile.eq[k] = v === '' ? null : v === '1' }
  s.race.date = f.get('race') || ''; s.race.city = (f.get('city') || '').trim(); s.race.start = f.get('start') || s.race.start;
  if (s.race.date && !s.race.date.startsWith('2028-')) throw Error('Pick a race date in 2028.');
  if (s.race.date && s.race.start >= s.race.date) throw Error('Training start must be before race day.');
  s.profile.teamAge = f.get('age') || ''; const ph = f.get('phase'); s.race.phase = ph === 'auto' || ph == null ? null : +ph; s.profile.onboarded = true;
}

// ---------- dialogs ----------
let onSubmit = null;
function modal(title, html, fn, label = 'Save') {
  $('#mt').textContent = title; $('#mf').innerHTML = html; $('#ferr').textContent = ''; $('#msave').textContent = label; onSubmit = fn;
  const d = $('#dlg'); if (!d.open) d.showModal();
  const first = d.querySelector('#mf input:not([type=hidden]),#mf select'); if (first) first.focus();
}
const fieldT = (label, name, v = '', req = true) => `<label class="f">${esc(label)}<input name="${name}" value="${v ? fmt(v) : ''}" ${req ? 'required' : ''} placeholder="m:ss" inputmode="numeric" autocomplete="off"></label>`;
const dateF = () => `<label class="f">Date<input type="date" name="date" value="${localDate()}" max="${localDate()}" required></label>`;
const noteF = () => '<label class="f">Notes (optional)<textarea name="note" maxlength="550" rows="2" placeholder="Equipment, effort, what to repeat"></textarea></label>';
const entry = f => ({id: uid(), date: f.get('date'), created: Date.now(), note: (f.get('note') || '').trim()});
const sel = (label, name, items, v) => `<label class="f">${esc(label)}<select name="${name}">${items.map(x => { const [val, t] = Array.isArray(x) ? x : [x, x]; return `<option value="${esc(val)}" ${String(val) === String(v) ? 'selected' : ''}>${esc(t)}</option>` }).join('')}</select></label>`;
function compareNote(kind, i, v) { // live comparable splits for a typed time
  const ev = EV[state.cmp];
  if (kind === 'bench') return 'Solo test: compared with this athlete’s own history only. No HYROX doubles rank exists for it.';
  const rk = splitRank(ev, kind, i, v), cl = closestSplit(ev, kind, i, v, 2);
  const nm = kind === 'st' ? STATIONS[i].name : kind === 'rox' ? 'Roxzone' : 'run ' + (i + 1);
  return `${esc(ev.label)}: ${ev.complete ? `${ord(rk.pos)} fastest of ${rk.of} published ${esc(nm)} splits${kind === 'runs' ? ' (no official per-run place)' : ''}. ` : 'Partial field: no position shown. '}` +
    cl.map(c => `#${c.x.place} ${esc(c.x.a.split(' ').at(-1))}/${esc(c.x.b.split(' ').at(-1))} did ${fmt(c.v)}${kind === 'st' && c.x.stp[i] ? ` (AG station place ${c.x.stp[i]})` : ''} and finished ${fmt(c.x.total)}`).join('; ') + '.';
}
function openForm(kind, arg, extra = {}) {
  const s = state;
  if (kind === 'log') {
    modal('Log a session', sel('Who', 'who', ['Team', ...NAMES], extra.who || arg || 'Team') + `<label class="f">Session<input name="title" required maxlength="80" value="${esc(extra.title || '')}" placeholder="e.g. Easy aerobic run"></label>
      <div class="duo">${dateF()}<label class="f">Minutes<input name="min" type="number" min="1" max="1440" required value="${extra.min || ''}"></label></div>` + noteF() + (extra.session ? `<input type="hidden" name="session" value="${esc(extra.session)}">` : ''),
    (f, n) => { const t = f.get('title').trim(); if (!t) throw Error('Name the session.'); const m = Number(f.get('min')); if (!Number.isInteger(m) || m < 1 || m > 1440) throw Error('Minutes must be 1–1440.');
      n.logs.push({...entry(f), who: f.get('who'), title: t, minutes: m, ...(f.get('session') ? {session: f.get('session')} : {})}) }, 'Save session');
  } else if (kind === 'bench') {
    const who = NAMES.includes(arg) ? arg : ui.athlete;
    modal('Record a benchmark', `<div class="duo">${sel('Athlete', 'who', NAMES, who)}${sel('Test', 'key', METRICS.map(m => [m.k, m.name]), extra.key || 'five')}</div><div class="duo">${dateF()}${fieldT('Elapsed time', 'time')}</div><p class="tiny dim" id="livecmp">${compareNote('bench')}</p>` + noteF(),
      (f, n) => n.bench.push({...entry(f), who: f.get('who'), key: f.get('key'), value: parseTime(f.get('time'))}), 'Save benchmark');
  } else if (kind === 'team') {
    const i = arg != null && arg !== '' ? +arg : 0, h = s.hand[i];
    modal('Log a team split', sel('Station', 'key', STATIONS.map((x, k) => [k, x.name]), i) + `<div class="duo">${dateF()}${fieldT('Station time', 'time')}</div>` + fieldT('Following 1 km run (optional)', 'next', '', false) +
      `<div class="duo">${sel('Who opened', 'opener', NAMES, h.opener)}${sel('Josh’s share used', 'share', [0, 10, 20, 25, 30, 40, 50, 60, 70, 75, 80, 90, 100].map(v => [v, v + '%']), h.share)}</div><p class="tiny dim" id="livecmp" data-kind="st">Type a time to see comparable published splits.</p>` + noteF(),
      (f, n) => { const nx = parseTime(f.get('next'), {allowEmpty: true}); n.team.push({...entry(f), key: String(f.get('key')), value: parseTime(f.get('time')), ...(nx ? {next: nx} : {}), opener: f.get('opener'), share: +f.get('share')}) }, 'Save split');
  } else if (kind === 'sim') {
    modal('Log a rehearsal', `${dateF()}<div class="pills" style="margin:8px 0">${['Every split', 'Totals only'].map((t, k) => `<button type="button" class="pill" data-act="simmode:${k}" aria-pressed="${(ui.simMode || 0) === k}">${t}</button>`).join('')}</div>` +
      ((ui.simMode || 0) === 0 ? `<p class="small dim">Leave a box empty if you skipped that part (e.g. a half simulation). Runs exclude Roxzone, like official splits.</p><div class="duo">${[...Array(8)].map((_, i) => fieldT(`Run ${i + 1}`, 'r' + i, '', false) + fieldT(STATIONS[i].name, 's' + i, '', false)).join('')}</div>${fieldT('Roxzone total', 'rox', '', false)}`
        : `<div class="trioi">${fieldT('8 runs total', 'runs', '', false)}${fieldT('8 stations total', 'work', '', false)}${fieldT('Roxzone', 'rox', '', false)}</div>${fieldT('Or just the finish time', 'total', '', false)}`) + noteF(),
      (f, n) => {
        const T = k => parseTime(f.get(k), {allowEmpty: true}), e = entry(f);
        if ((ui.simMode || 0) === 0) { const runs = [...Array(8)].map((_, i) => T('r' + i)), st = [...Array(8)].map((_, i) => T('s' + i)), rox = T('rox');
          if (![...runs, ...st, rox].some(Number.isFinite)) throw Error('Enter at least one split.'); n.sims.push({...e, runs, st, parts: [null, null, rox]}) }
        else { const p = [T('runs'), T('work'), T('rox')], tot = T('total'); if (!p.some(Number.isFinite) && !tot) throw Error('Enter at least one total.'); n.sims.push({...e, parts: p, ...(tot && !p.some(Number.isFinite) ? {total: tot} : {})}) }
      }, 'Save rehearsal');
  } else if (kind === 'quick') {
    const ex = ['Anthony 5k 21:30', 'Josh 500 ski 1:52', 'Sled push 2:05 then 4:20', 'Full sim 1:08:40', 'Josh 45 min easy run'];
    modal('Quick log', `<label class="f">What did you do?<input name="q" id="qin" autocomplete="off" autocapitalize="sentences" placeholder="Anthony 5k 21:30" enterkeyhint="done" required></label>
      <div id="qprev" class="qprev" aria-live="polite"><span class="dim">Type a line: who, what, time. “yesterday” works too.</span></div>
      <div class="chips">${ex.map(x => `<button type="button" class="chip" data-qfill="${esc(x)}">${esc(x)}</button>`).join('')}</div>
      <p class="tiny dim" style="margin-top:14px">Or the full forms</p><div class="row">${act('log', 'Session', 'btn sm')}${act('bench', 'Benchmark', 'btn sm')}${act('team', 'Team split', 'btn sm')}${act('sim', 'Rehearsal', 'btn sm')}</div>`,
      (f, n) => { const r = parseQuick(f.get('q')); if (!r || r.err) throw Error(r?.err || 'Type what you did.'); n[r.kind].push(r.e) }, 'Save');
  } else if (kind === 'targets') {
    modal(`${arg}’s targets`, '<p class="small dim">Provisional goals for each solo test. They never change recorded results.</p>' + METRICS.map(m => fieldT(m.name, m.k, s.targets[arg][m.k])).join(''),
      (f, n) => { for (const m of METRICS) n.targets[arg][m.k] = parseTime(f.get(m.k)) });
  } else if (kind === 'onboard') {
    const p = s.profile, eqSel = k => `<select name="eq_${k}"><option value="">Not sure</option><option value="1" ${p.eq[k] === true ? 'selected' : ''}>Yes</option><option value="0" ${p.eq[k] === false ? 'selected' : ''}>No</option></select>`;
    modal('Welcome to Race Room', '<p class="small muted">Three quick questions shape your plan. Skip anything — you can fill it in later under Setup.</p>' + setupFields(s, eqSel), (f, n) => applySetup(f, n), 'Save and start');
    $('#mcancel').textContent = 'Skip for now';
  }
}
function quickPreview() {
  const box = $('#qprev'), v = $('#qin')?.value || ''; if (!box) return;
  const r = parseQuick(v);
  if (!r) { box.innerHTML = '<span class="dim">Type a line: who, what, time. “yesterday” works too.</span>'; return }
  if (r.err) { box.innerHTML = `<span class="warn">${esc(r.err)}</span>`; return }
  const before = project(state), after = project({...state, [r.kind]: [...state[r.kind], r.e]});
  const ch = after && (!before || after.proj !== before.proj) ? `<span class="small">${before ? `Projection ${fmt(before.proj)} → <b>${fmt(after.proj)}</b>` : `Unlocks your projection: <b>${fmt(after.proj)}</b>`}</span>` : '';
  box.innerHTML = `<b>${esc(r.label)}</b><span class="small dim">${esc(dayLabel(r.e.date))}</span>${ch}`;
}
function showImpact(added, lines) {
  const what = added.kind === 'logs' ? `${added.e.who} · ${added.e.title} · ${added.e.minutes} min` : added.kind === 'bench' ? `${added.e.who} · ${METRICS.find(m => m.k === added.e.key).name} · ${fmt(added.e.value)}`
    : added.kind === 'team' ? `Team · ${STATIONS[+added.e.key].name} · ${fmt(added.e.value)}` : `Team · rehearsal${simView(added.e).total ? ' · ' + fmt(simView(added.e).total) : ''}`;
  const chip = x => x.delta == null ? '' : `<em class="${x.delta < 0 ? 'sign-f' : 'sign-s'}">${x.unit === 'place' ? (x.delta < 0 ? '▲ ' + nfmt(-x.delta) : '▼ ' + nfmt(x.delta)) : sfmt(x.delta)}</em>`;
  modal('Logged', `<p class="imphead"><span class="tag meas">Saved${Sync.mode === 'shared' ? ' · shared' : ''}</span> ${esc(what)}</p>
    ${lines.length ? `<div class="imp">${lines.map(x => `<div class="${x.good ? 'good' : ''} ${x.bad ? 'bad' : ''}"><span>${esc(x.k)}</span><b>${esc(x.v)}</b>${chip(x)}</div>`).join('')}</div>`
      : `<p class="muted">${added.kind === 'logs' ? 'Sessions build the fitness; your projection moves when you log a test, a station split or a rehearsal.' : 'No change to the projection from this one.'}</p>`}
    <p class="tiny dim">Projection and place are estimates from your log and real published results, not official results.</p>`, null, 'Done');
  ui.impactOpen = true; $('#mcancel').hidden = true;
}
function importForm() {
  let incoming = null;
  modal('Import / merge team data', `<label class="f">Race Room export file<input type="file" id="tfile" accept=".json,application/json"></label><label class="f">…or paste exported text<textarea id="tpaste" rows="3" placeholder='{"format":"race-room-v2",…}'></textarea></label>
    ${sel('Settings', 'mode', [['keep', 'Keep my goal, budget and settings'], ['restore', 'Use goal, budget and settings from the import']], 'keep')}<p id="finfo" class="small muted">Sessions, tests, splits and rehearsals from both copies are combined. Each entry counts once.</p>`,
  (f, n) => {
    if (!incoming) { const t = $('#tpaste').value.trim(); if (t) incoming = readPack(t) }
    if (!incoming) throw Error('Choose an export file or paste exported text first.');
    if (f.get('mode') === 'restore') Object.assign(n, settingsOf(incoming));
    mergeEntries(n, incoming);
  }, 'Merge');
  const fe = $('#tfile'); fe.onchange = async () => { incoming = null; try { incoming = readPack(await fe.files[0].text()); $('#finfo').textContent = `Ready: ${KINDS.reduce((a, k) => a + incoming[k].length, 0)} entries in the file.` } catch (e) { $('#finfo').textContent = e.message } };
}
function readPack(text) {
  let p; try { p = JSON.parse(text) } catch { throw Error('That is not a Race Room export.') }
  if (!p || !['race-room-v1', 'race-room-v2'].includes(p.format) || typeof p.state !== 'object') throw Error('That is not a Race Room export.');
  return clean(p.format === 'race-room-v1' ? p.state : {...p.state, v: 2});
}
const packText = () => JSON.stringify({format: 'race-room-v2', exported: new Date().toISOString(), state}, null, 1);
async function exportFile() {
  const name = 'Race-Room-' + localDate() + '.json', data = packText();
  try { const dl = window.claude?.use ? await window.claude.use('downloads') : null; if (dl) { await dl.save({filename: name, data}); toast('Export saved.'); return } } catch { /* fall back */ }
  const url = URL.createObjectURL(new Blob([data], {type: 'application/json'})), a = document.createElement('a'); a.href = url; a.download = name; document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(url), 3000); toast('Export downloaded.');
}
let tt; function toast(t) { $('#toast').textContent = t; clearTimeout(tt); tt = setTimeout(() => $('#toast').textContent = '', 3200) }

// ---------- events ----------
async function handle(cmd, el) {
  const [a, b, c] = cmd.split(':');
  const go = h => { if (location.hash !== '#' + h) location.hash = h; else render() };
  if (a === 'nudge') { ui.draft = Math.max(60, target() + Number(b)); render() }
  else if (a === 'editclock') { ui.editing = true; render() }
  else if (a === 'discard') { ui.draft = null; ui.editing = false; render(); toast('Preview discarded. Team goal unchanged.') }
  else if (a === 'commitgoal') { const t = target(); await commit(n => { n.goal = t }); ui.draft = null; render(); toast(`Team goal is now ${fmt(t)}.`) }
  else if (a === 'deck') deckGo(b, +c);
  else if (a === 'cmpteam') { ui.cmpTeam = b; go('compare') }
  else if (a === 'lock') await commit(n => { if (b === 'rox') n.locks.rox = !n.locks.rox; else { const k = b.slice(0, -1), i = +b.slice(-1); n.locks[k][i] = !n.locks[k][i] } });
  else if (a === 'fit') { try { await commit(n => fitOpen(n, EV[n.cmp])); toast('Open segments fitted to the goal.') } catch (e) { toast(e.message) } }
  else if (a === 'ath') { ui.athlete = b; render() }
  else if (a === 'phase') { ui.phaseView = +b; render() }
  else if (a === 'setphase') await commit(n => { n.race.phase = +b });
  else if (a === 'filter') { ui.filter = b; render() }
  else if (a === 'simmode') { ui.simMode = +b; openForm('sim') }
  else if (a === 'log') openForm('log', b);
  else if (a === 'quick') openForm('quick');
  else if (a === 'wcon') { try { const r = await serverApi('POST', 'strava/start', {who: b}); location.href = r.url } catch (e) { toast(e.message) } }
  else if (a === 'wdis') { modal(`Disconnect ${b}’s watch?`, '<p>Stops importing new activities. Sessions already imported stay in the log.</p>', () => {}, 'Disconnect'); onSubmit.direct = async () => { Server.watch = await serverApi('POST', 'strava/disconnect', {who: b}) } }
  else if (a === 'wsync') { el.disabled = true; try { const r = await serverApi('POST', 'strava/sync'); Server.watch = r; toast(r.added ? `${r.added} new activit${r.added === 1 ? 'y' : 'ies'} from the watch.` : 'Up to date.'); render() } catch (e) { toast(e.message) } finally { el.disabled = false } }
  else if (a === 'w5' || a === 'w5no') {
    const id = cmd.slice(a.length + 1), l = state.logs.find(x => x.id === id); if (!l) return;
    if (a === 'w5no') { await commit(n => { n.deleted.push('w5-' + id) }); return }
    const before = snapshot(state); await commit(n => { n.bench.push({id: 'w5-' + id, who: l.who, key: 'five', date: l.date, created: l.created + 1, value: l.best5k, note: 'From the watch: fastest 5 km inside “' + l.title + '”'}) });
    showImpact({kind: 'bench', e: state.bench.find(x => x.id === 'w5-' + id)}, impact(before, snapshot(state), state, {kind: 'bench'}));
  }
  else if (a === 'bench') openForm('bench', b, {key: c});
  else if (a === 'team') openForm('team', b);
  else if (a === 'sim') openForm('sim');
  else if (a === 'targets') openForm('targets', b);
  else if (a === 'export') exportFile();
  else if (a === 'forgetkey') { try { localStorage.removeItem(KEY_LS) } catch { /* ignore */ } location.reload() }
  else if (a === 'copy') { try { await navigator.clipboard.writeText(packText()); toast('Copied. Paste it into your partner’s Import box.') } catch { toast('Copy was blocked; use Export instead.') } }
  else if (a === 'import') importForm();
  else if (a === 'del') modal('Delete entry?', '<p>This removes the entry from the log' + (Sync.mode === 'shared' ? ' for both of you' : '') + '. It cannot be undone.</p>', (f, n) => { n[b] = n[b].filter(e => e.id !== c); n.deleted.push(c) }, 'Delete');
  else if (a === 'do') {
    const who = b, i = currentPhase(state), x = (who === 'Team' ? partnerPlan(state, i) : soloPlan(state, i, who)).find(y => y.id === c); if (!x) return;
    if (x.bench) openForm('bench', who, {key: x.bench});
    else if (x.sim) openForm('sim');
    else openForm('log', who, {who, title: x.t, min: x.min, session: x.id});
  }
}
document.addEventListener('click', e => {
  const t = e.target.closest('[data-act]');
  if (t) { e.preventDefault(); handle(t.dataset.act, t); return }
  const q = e.target.closest('[data-qfill]'); if (q) { const i = $('#qin'); if (i) { i.value = q.dataset.qfill; i.focus(); quickPreview() } return }
  if (e.target.closest('.mclose')) $('#dlg').close();
});
document.addEventListener('change', async e => {
  const t = e.target, ch = t.dataset.change;
  if (ch === 'cmp') { ui.cmpTeam = null; await commit(n => { n.cmp = t.value }) }
  else if (ch === 'cmpteam') { ui.cmpTeam = t.value; render() }
  else if (ch === 'cmpvs') { ui.cmpVs = t.value; render() }
  else if (ch && ch.startsWith('hand:')) { const [, i, k] = ch.split(':'); ui.openHand = +i; await commit(n => { n.hand[+i][k] = k === 'opener' ? t.value : +t.value; if (n.hand[+i].share === 0 && n.hand[+i].opener === 'Josh') n.hand[+i].opener = 'Anthony'; if (n.hand[+i].share === 100 && n.hand[+i].opener === 'Anthony') n.hand[+i].opener = 'Josh' }) }
  else if (t.dataset.seg) {
    const id = t.dataset.seg; let v; try { v = parseTime(t.value) } catch (err) { toast(err.message); t.value = fmt(id === 'rox' ? state.plan.rox : state.plan[id.slice(0, -1)][+id.slice(-1)]); return }
    await commit(n => { if (id === 'rox') n.plan.rox = v; else n.plan[id.slice(0, -1)][+id.slice(-1)] = v }); toast('Budget updated.');
  }
});
document.addEventListener('input', e => {
  if (e.target.id === 'qin') { quickPreview(); return }
  const live = $('#livecmp'); if (!live || !live.dataset.kind) return;
  const f = $('#mf'), tv = f.querySelector('[name=time]')?.value, key = +(f.querySelector('[name=key]')?.value || 0);
  try { live.innerHTML = compareNote('st', key, parseTime(tv)) } catch { live.textContent = 'Type a time to see comparable published splits.' }
});
document.addEventListener('toggle', e => { if (e.target.matches?.('details.hand')) { if (e.target.open) ui.openHand = +e.target.dataset.i; else if (ui.openHand === +e.target.dataset.i) ui.openHand = null } }, true);
document.addEventListener('submit', async e => {
  const f = e.target; e.preventDefault();
  if (f.dataset.form === 'clock') { try { ui.draft = parseTime(new FormData(f).get('t')); ui.editing = false; render() } catch (err) { toast(err.message) } return }
  if (f.dataset.form === 'teamkey') { const k = String(new FormData(f).get('key') || '').trim(); if (!k) return toast('Enter the passcode.'); try { localStorage.setItem(KEY_LS, k) } catch { return toast('This browser blocks storage.') } location.reload(); return }
  if (f.dataset.form === 'setup') { try { await commit(n => applySetup(new FormData(f), n)); toast('Setup saved.') } catch (err) { toast(err.message) } return }
  if (f.id === 'mform') {
    if (ui.impactOpen || !onSubmit) { $('#dlg').close(); return }
    if (ui.saving) return; ui.saving = true; const btn = $('#msave'); btn.disabled = true;
    try {
      const fd = new FormData(f), before = snapshot(state), ids = new Set(KINDS.flatMap(k => state[k].map(x => x.id)));
      if (onSubmit.direct) { await onSubmit.direct(); $('#dlg').close(); render(); return }
      await commit(n => onSubmit(fd, n));
      const news = KINDS.flatMap(k => state[k].filter(x => !ids.has(x.id)).map(x => ({kind: k, e: x}))), added = news.length === 1 ? news[0] : null;
      if (added) showImpact(added, impact(before, snapshot(state), state, added));
      else { $('#dlg').close(); toast(Sync.mode === 'shared' ? 'Saved to the shared log.' : storageOK ? 'Saved on this device.' : 'Added. Export before closing.') }
    }
    catch (err) { $('#ferr').textContent = err.message }
    finally { ui.saving = false; btn.disabled = false }
  }
});
$('#dlg').addEventListener('close', () => { $('#mcancel').textContent = 'Cancel'; $('#mcancel').hidden = false; ui.impactOpen = false; if (!state.profile.onboarded && onSubmit && $('#mt').textContent.startsWith('Welcome')) commit(n => { n.profile.onboarded = true }) });
document.addEventListener('keydown', e => { if (e.key === 'Escape' && ui.editing) { ui.editing = false; render() } });
let lastW = innerWidth; window.addEventListener('resize', () => { clearTimeout(ui.rz); ui.rz = setTimeout(() => { if (Math.abs(innerWidth - lastW) > 40 && route() === 'race' && !$('#dlg').open && !ui.editing) { lastW = innerWidth; render() } }, 250) });
function stravaReturn() {
  const m = location.hash.match(/strava=([a-z]+)/); if (!m) return;
  toast({ok: 'Watch connected. Importing the last 60 days…', denied: 'Strava access was not granted.', scope: 'Allow “View data about your activities” to import them.', expired: 'That took too long. Tap Connect again.', failed: 'Could not connect to Strava. Try again.'}[m[1]] || 'Strava: ' + m[1]);
  history.replaceState(null, '', '#setup'); if (m[1] === 'ok') { setTimeout(watchStatus, 2500); setTimeout(watchStatus, 8000) }
}
window.addEventListener('hashchange', () => { if (['setup', 'log'].includes(route()) && Server.strava) watchStatus(); stravaReturn(); ui.editing = false; render(); window.scrollTo(0, 0) });
window.addEventListener('storage', e => { if (e.key === LS2 && Sync.mode !== 'shared') { loadLocal(); render() } });

loadLocal();
render();
if (!state.profile.onboarded) openForm('onboard');
initShared().then(stravaReturn);
