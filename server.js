// Race Room server: serves index.html, a shared team log for Josh & Anthony, and watch sync (Garmin → Strava → Race Room).
// No dependencies. Data lives in one JSON file on a Railway volume.
//   DATA_DIR               where to keep race-room.json (defaults to the Railway volume, else ./.data)
//   REQUIRE_PASSCODE=1     optional: lock the log behind TEAM_KEY (off by default: every phone syncs with no setup)
//   TEAM_KEY               the passcode, only used with REQUIRE_PASSCODE=1
//   STRAVA_CLIENT_ID / STRAVA_CLIENT_SECRET   optional: enables watch sync (strava.com/settings/api)
//   PORT                   set by Railway
'use strict';
const http = require('http'), fs = require('fs'), path = require('path'), crypto = require('crypto');

const KINDS = new Set(['logs', 'bench', 'team', 'sims']);
const NAMES = ['Josh', 'Anthony'];
const ID = /^[A-Za-z0-9_-]{1,64}$/;
const MAX_ENTRIES = 5000, MAX_ENTRY = 16 * 1024, MAX_SETTINGS = 256 * 1024;
const SYNC_EVERY = 15 * 60 * 1000, FIRST_IMPORT_DAYS = 60;

const CSP = ["default-src 'self'", "script-src 'unsafe-inline'", "style-src 'unsafe-inline' https://fonts.googleapis.com",
  "font-src https://fonts.gstatic.com", "img-src 'self' data: blob:", "connect-src 'self'", "base-uri 'none'", "form-action 'self'", "frame-ancestors 'none'"].join('; ');
const BASE = {'x-content-type-options': 'nosniff', 'referrer-policy': 'no-referrer', 'x-frame-options': 'DENY'};

function createApp(opts = {}) {
  const env = process.env, log = opts.log || console, root = opts.root || __dirname;
  const volume = !!(opts.dataDir || env.DATA_DIR || env.RAILWAY_VOLUME_MOUNT_PATH);
  const dataDir = opts.dataDir || env.DATA_DIR || env.RAILWAY_VOLUME_MOUNT_PATH || path.join(root, '.data');
  const teamKey = opts.teamKey ?? env.TEAM_KEY ?? '';
  const requireKey = !!teamKey && (opts.requirePasscode ?? env.REQUIRE_PASSCODE === '1');
  const st = {clientId: '', clientSecret: '', oauth: 'https://www.strava.com/oauth', api: 'https://www.strava.com/api/v3', ...(opts.strava || {})};
  st.clientId = st.clientId || env.STRAVA_CLIENT_ID || ''; st.clientSecret = st.clientSecret || env.STRAVA_CLIENT_SECRET || '';
  const stravaOn = !!(st.clientId && st.clientSecret);

  fs.mkdirSync(dataDir, {recursive: true});
  const file = path.join(dataDir, 'race-room.json');
  let db = {rev: 0, settings: null, entries: {}, strava: {}};
  try { const d = JSON.parse(fs.readFileSync(file, 'utf8')); if (d && typeof d.rev === 'number' && d.entries) db = {strava: {}, ...d} } catch { /* first run */ }
  let saving = Promise.resolve();
  const save = () => {
    const snap = JSON.stringify(db), tmp = file + '.tmp';
    saving = saving.then(() => fs.promises.writeFile(tmp, snap)).then(() => fs.promises.rename(tmp, file)).catch(e => log.error('Could not save race-room.json:', e.message));
    return saving;
  };
  const page = fs.readFileSync(path.join(root, 'index.html'));
  const keyHash = crypto.createHash('sha256').update(teamKey).digest();
  const fails = new Map(), nonces = new Map(); // ip -> {n, until}; oauth state -> {who, until}

  const send = (res, code, body, type = 'application/json; charset=utf-8', extra = {}) => {
    res.writeHead(code, {...BASE, 'content-type': type, 'cache-control': 'no-store', ...extra});
    res.end(typeof body === 'string' || Buffer.isBuffer(body) ? body : JSON.stringify(body));
  };
  const readBody = (req, limit) => new Promise((ok, bad) => {
    let size = 0; const parts = [];
    req.on('data', c => { size += c.length; if (size > limit) { bad(Object.assign(Error('too large'), {status: 413})); req.destroy() } else parts.push(c) });
    req.on('end', () => { try { const v = JSON.parse(Buffer.concat(parts).toString('utf8') || '{}'); if (!v || typeof v !== 'object' || Array.isArray(v)) throw 0; ok(v) } catch { bad(Object.assign(Error('bad json'), {status: 400})) } });
    req.on('error', bad);
  });
  const authed = (req, res) => {
    if (!requireKey) return true;
    const ip = (req.headers['x-forwarded-for'] || req.socket.remoteAddress || '').split(',')[0].trim();
    const f = fails.get(ip);
    if (f && f.n >= 20 && f.until > Date.now()) { send(res, 429, {error: 'Too many wrong passcodes. Try again later.'}); return false }
    const given = crypto.createHash('sha256').update(String(req.headers['x-team-key'] || '')).digest();
    if (crypto.timingSafeEqual(given, keyHash)) { fails.delete(ip); return true }
    fails.set(ip, {n: f && f.until > Date.now() ? f.n + 1 : 1, until: Date.now() + 15 * 60 * 1000});
    send(res, 401, {error: 'Wrong team passcode.'}); return false;
  };
  const origin = req => `${String(req.headers['x-forwarded-proto'] || 'http').split(',')[0]}://${String(req.headers['x-forwarded-host'] || req.headers.host || 'localhost').split(',')[0]}`;

  // ---------- Strava (Garmin Connect auto-uploads to Strava) ----------
  async function stravaToken(body) {
    const r = await fetch(st.oauth + '/token', {method: 'POST', headers: {'content-type': 'application/x-www-form-urlencoded'},
      body: new URLSearchParams({client_id: st.clientId, client_secret: st.clientSecret, ...body}).toString()});
    if (!r.ok) throw Error('Strava token ' + r.status);
    return r.json();
  }
  async function access(who) {
    const a = db.strava[who]; if (!a) throw Error('not connected');
    if (a.expires_at - 120 < Date.now() / 1000) {
      const t = await stravaToken({grant_type: 'refresh_token', refresh_token: a.refresh_token});
      Object.assign(a, {access_token: t.access_token, refresh_token: t.refresh_token || a.refresh_token, expires_at: t.expires_at}); await save();
    }
    return a.access_token;
  }
  async function sget(who, p) {
    const r = await fetch(st.api + p, {headers: {authorization: 'Bearer ' + await access(who)}});
    if (r.status === 401) { const a = db.strava[who]; if (a) { a.error = 'Strava access was revoked. Connect again.'; await save() } throw Error('Strava 401') }
    if (!r.ok) throw Error('Strava ' + r.status);
    return r.json();
  }
  const deletedIds = () => new Set(db.settings?.state?.deleted || []);
  function toEntry(who, act, best5k) {
    const km = (act.distance || 0) / 1000, mt = act.moving_time || act.elapsed_time || 60, sport = String(act.sport_type || act.type || 'Workout');
    const run = /run/i.test(sport), pace = run && km > 0.5 ? ` · ${Math.floor(mt / km / 60)}:${String(Math.round(mt / km % 60)).padStart(2, '0')}/km` : '';
    const name = String(act.name || sport).trim().slice(0, 80) || sport;
    return {kind: 'logs', id: 'strava-' + act.id, date: String(act.start_date_local || act.start_date || '').slice(0, 10), created: Date.parse(act.start_date) || Date.now(),
      note: `${act.device_name ? String(act.device_name).slice(0, 60) + ' · ' : ''}via Strava${km ? ` · ${km.toFixed(2)} km` : ''}${pace}`.slice(0, 550),
      who, title: name, minutes: Math.max(1, Math.min(1440, Math.round(mt / 60))), src: 'strava', sport: sport.slice(0, 30), dist: Math.round(act.distance || 0), ...(best5k ? {best5k} : {})};
  }
  async function syncWho(who) {
    const a = db.strava[who]; if (!a) return 0;
    const del = deletedIds(); let added = 0, newest = a.after || Math.floor(Date.now() / 1000 - FIRST_IMPORT_DAYS * 86400);
    const after = newest;
    for (let pg = 1; pg <= 4; pg++) {
      const list = await sget(who, `/athlete/activities?after=${after}&per_page=50&page=${pg}`);
      if (!Array.isArray(list) || !list.length) break;
      for (const act of list) {
        const id = 'strava-' + act.id, t = Math.floor(Date.parse(act.start_date) / 1000);
        if (Number.isFinite(t)) newest = Math.max(newest, t);
        if (db.entries[id] || del.has(id) || !/^\d+$/.test(String(act.id))) continue;
        if (Object.keys(db.entries).length >= MAX_ENTRIES) break;
        let best5k = null;
        if (/run/i.test(act.sport_type || act.type || '') && act.distance >= 4900) {
          try { const d = await sget(who, `/activities/${act.id}`); const b = (d.best_efforts || []).find(e => /^5k$/i.test(e.name)); if (b && b.elapsed_time > 600 && b.elapsed_time < 3600) best5k = b.elapsed_time } catch { /* keep the session anyway */ }
        }
        const e = toEntry(who, act, best5k);
        if (!/^\d{4}-\d{2}-\d{2}$/.test(e.date)) continue;
        db.entries[id] = e; added++;
      }
      if (list.length < 50) break;
    }
    Object.assign(a, {after: newest, lastSync: Date.now(), error: ''}); a.count = (a.count || 0) + added;
    if (added) db.rev++;
    await save();
    return added;
  }
  let syncing = null, lastAuto = 0;
  function syncAll() {
    if (!stravaOn) return Promise.resolve(0);
    if (!syncing) syncing = (async () => { let n = 0; for (const who of NAMES) if (db.strava[who]) { try { n += await syncWho(who) } catch (e) { log.error('Strava sync', who, e.message); if (db.strava[who] && !db.strava[who].error) db.strava[who].error = 'Last sync failed. It retries automatically.' } } return n })().finally(() => { syncing = null });
    return syncing;
  }
  const maybeSync = () => { if (stravaOn && Date.now() - lastAuto > SYNC_EVERY && NAMES.some(n => db.strava[n])) { lastAuto = Date.now(); syncAll() } };
  const stravaStatus = () => ({configured: stravaOn, athletes: Object.fromEntries(NAMES.map(n => { const a = db.strava[n]; return [n, a ? {connected: true, name: a.name || '', lastSync: a.lastSync || null, count: a.count || 0, error: a.error || ''} : {connected: false}] }))});

  async function handle(req, res) {
    const url = new URL(req.url, 'http://x'), p = url.pathname;
    if (req.method === 'GET' && (p === '/' || p === '/index.html')) return send(res, 200, page, 'text/html; charset=utf-8', {'content-security-policy': CSP, 'cache-control': 'no-cache'});
    if (p === '/api/health' && req.method === 'GET') return send(res, 200, {app: 'race-room', sync: true, passcode: requireKey, storage: volume ? 'volume' : 'temporary', strava: stravaOn});
    if (p === '/strava/callback' && req.method === 'GET') { // browser redirect back from Strava; protected by a one-time state
      const n = nonces.get(url.searchParams.get('state') || ''); nonces.delete(url.searchParams.get('state') || '');
      const back = msg => send(res, 302, '', 'text/plain', {location: '/#setup' + (msg ? '?strava=' + encodeURIComponent(msg) : '')});
      if (!n || n.until < Date.now()) return back('expired');
      if (url.searchParams.get('error') || !url.searchParams.get('code')) return back('denied');
      if (!/activity:read/.test(url.searchParams.get('scope') || '')) return back('scope');
      try {
        const t = await stravaToken({code: url.searchParams.get('code'), grant_type: 'authorization_code'});
        db.strava[n.who] = {access_token: t.access_token, refresh_token: t.refresh_token, expires_at: t.expires_at, athleteId: t.athlete?.id || null,
          name: [t.athlete?.firstname, t.athlete?.lastname].filter(Boolean).join(' ').slice(0, 60), connectedAt: Date.now(), count: 0};
        await save(); syncWho(n.who).catch(e => log.error('First Strava import', e.message));
        return back('ok');
      } catch (e) { log.error('Strava connect', e.message); return back('failed') }
    }
    if (!p.startsWith('/api/')) return send(res, 404, 'Not found', 'text/plain; charset=utf-8');
    if (!authed(req, res)) return;
    if (p === '/api/state' && req.method === 'GET') {
      maybeSync();
      const since = url.searchParams.get('since');
      if (since !== null && Number(since) === db.rev) return send(res, 200, {changed: false, rev: db.rev});
      return send(res, 200, {rev: db.rev, settings: db.settings, entries: db.entries}); // never the Strava tokens
    }
    if (p === '/api/settings' && req.method === 'PUT') {
      const b = await readBody(req, MAX_SETTINGS);
      if (!b.state || typeof b.state !== 'object') return send(res, 400, {error: 'state missing'});
      db.settings = {state: b.state, updatedAt: Date.now()}; db.rev++; await save();
      return send(res, 200, {rev: db.rev});
    }
    if (p === '/api/strava' && req.method === 'GET') return send(res, 200, stravaStatus());
    if (p === '/api/strava/start' && req.method === 'POST') {
      if (!stravaOn) return send(res, 503, {error: 'Watch sync is not set up on the server.'});
      const b = await readBody(req, 1024); if (!NAMES.includes(b.who)) return send(res, 400, {error: 'who'});
      const state = crypto.randomBytes(18).toString('base64url'); nonces.set(state, {who: b.who, until: Date.now() + 10 * 60 * 1000});
      const q = new URLSearchParams({client_id: st.clientId, redirect_uri: origin(req) + '/strava/callback', response_type: 'code', approval_prompt: 'auto', scope: 'read,activity:read_all', state});
      return send(res, 200, {url: st.oauth + '/authorize?' + q});
    }
    if (p === '/api/strava/sync' && req.method === 'POST') { lastAuto = Date.now(); const added = await syncAll(); return send(res, 200, {added, rev: db.rev, ...stravaStatus()}) }
    if (p === '/api/strava/disconnect' && req.method === 'POST') {
      const b = await readBody(req, 1024); if (!NAMES.includes(b.who)) return send(res, 400, {error: 'who'});
      const a = db.strava[b.who];
      if (a) { try { await fetch(st.oauth + '/deauthorize', {method: 'POST', headers: {'content-type': 'application/x-www-form-urlencoded'}, body: new URLSearchParams({access_token: a.access_token}).toString()}) } catch { /* token removed anyway */ } delete db.strava[b.who]; await save() }
      return send(res, 200, stravaStatus());
    }
    const m = p.match(/^\/api\/entries\/([^/]+)$/);
    if (m) {
      const id = decodeURIComponent(m[1]);
      if (!ID.test(id)) return send(res, 400, {error: 'bad id'});
      if (req.method === 'PUT') {
        const b = await readBody(req, MAX_ENTRY);
        if (!KINDS.has(b.kind)) return send(res, 400, {error: 'bad kind'});
        if (!db.entries[id] && Object.keys(db.entries).length >= MAX_ENTRIES) return send(res, 413, {error: 'Shared log is full.'});
        db.entries[id] = {...b, id}; db.rev++; await save();
        return send(res, 200, {rev: db.rev});
      }
      if (req.method === 'DELETE') {
        if (db.entries[id]) { delete db.entries[id]; db.rev++; await save() }
        return send(res, 200, {rev: db.rev});
      }
    }
    return send(res, 404, {error: 'not found'});
  }

  const server = http.createServer((req, res) => handle(req, res).catch(e => send(res, e.status || 500, {error: e.status ? e.message : 'server error'})));
  const timer = stravaOn ? setInterval(() => maybeSync(), SYNC_EVERY) : null; if (timer) timer.unref();
  return {server, dataDir, flush: () => saving, syncAll, db: () => db};
}

module.exports = {createApp};

if (require.main === module) {
  const {server, dataDir} = createApp();
  if (!process.env.DATA_DIR && !process.env.RAILWAY_VOLUME_MOUNT_PATH) console.warn('No volume attached: the shared log resets on every redeploy (phones re-upload their copies). Attach a Railway volume.');
  if (!process.env.STRAVA_CLIENT_ID) console.log('Watch sync off: set STRAVA_CLIENT_ID and STRAVA_CLIENT_SECRET to enable it.');
  const port = Number(process.env.PORT) || 3000;
  server.listen(port, '0.0.0.0', () => console.log(`Race Room on :${port}, data in ${dataDir}`));
}
