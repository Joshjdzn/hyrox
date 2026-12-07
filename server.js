// Race Room server: serves index.html and a small shared team log for Josh & Anthony.
// No dependencies. Data lives in one JSON file on a Railway volume.
//   TEAM_KEY   passcode both phones enter in Setup (required for sharing)
//   DATA_DIR   where to keep race-room.json (defaults to the Railway volume, else ./.data)
//   PORT       set by Railway
'use strict';
const http = require('http'), fs = require('fs'), path = require('path'), crypto = require('crypto');

const KINDS = new Set(['logs', 'bench', 'team', 'sims']);
const ID = /^[A-Za-z0-9_-]{1,64}$/;
const MAX_ENTRIES = 5000, MAX_ENTRY = 16 * 1024, MAX_SETTINGS = 256 * 1024;

const CSP = ["default-src 'self'", "script-src 'unsafe-inline'", "style-src 'unsafe-inline' https://fonts.googleapis.com",
  "font-src https://fonts.gstatic.com", "img-src 'self' data: blob:", "connect-src 'self'", "base-uri 'none'", "form-action 'self'", "frame-ancestors 'none'"].join('; ');
const BASE = {'x-content-type-options': 'nosniff', 'referrer-policy': 'no-referrer', 'x-frame-options': 'DENY'};

function createApp({dataDir, teamKey, root = __dirname, log = console} = {}) {
  dataDir = dataDir || process.env.DATA_DIR || process.env.RAILWAY_VOLUME_MOUNT_PATH || path.join(root, '.data');
  teamKey = teamKey ?? process.env.TEAM_KEY ?? '';
  fs.mkdirSync(dataDir, {recursive: true});
  const file = path.join(dataDir, 'race-room.json');
  let db = {rev: 0, settings: null, entries: {}};
  try { const d = JSON.parse(fs.readFileSync(file, 'utf8')); if (d && typeof d.rev === 'number' && d.entries) db = d } catch { /* first run */ }
  let saving = Promise.resolve();
  const save = () => {
    const snap = JSON.stringify(db), tmp = file + '.tmp';
    saving = saving.then(() => fs.promises.writeFile(tmp, snap)).then(() => fs.promises.rename(tmp, file)).catch(e => log.error('Could not save race-room.json:', e.message));
    return saving;
  };
  const page = fs.readFileSync(path.join(root, 'index.html'));
  const keyHash = crypto.createHash('sha256').update(teamKey).digest();
  const fails = new Map(); // ip -> {n, until}

  const send = (res, code, body, type = 'application/json; charset=utf-8', extra = {}) => {
    res.writeHead(code, {...BASE, 'content-type': type, 'cache-control': 'no-store', ...extra});
    res.end(typeof body === 'string' || Buffer.isBuffer(body) ? body : JSON.stringify(body));
  };
  const readBody = (req, limit) => new Promise((ok, bad) => {
    let size = 0; const parts = [];
    req.on('data', c => { size += c.length; if (size > limit) { bad(Object.assign(Error('too large'), {status: 413})); req.destroy() } else parts.push(c) });
    req.on('end', () => { try { const v = JSON.parse(Buffer.concat(parts).toString('utf8')); if (!v || typeof v !== 'object' || Array.isArray(v)) throw 0; ok(v) } catch { bad(Object.assign(Error('bad json'), {status: 400})) } });
    req.on('error', bad);
  });
  const authed = (req, res) => {
    const ip = (req.headers['x-forwarded-for'] || req.socket.remoteAddress || '').split(',')[0].trim();
    const f = fails.get(ip);
    if (f && f.n >= 20 && f.until > Date.now()) { send(res, 429, {error: 'Too many wrong passcodes. Try again later.'}); return false }
    const given = crypto.createHash('sha256').update(String(req.headers['x-team-key'] || '')).digest();
    if (teamKey && crypto.timingSafeEqual(given, keyHash)) { fails.delete(ip); return true }
    const n = f && f.until > Date.now() ? f.n + 1 : 1;
    fails.set(ip, {n, until: Date.now() + 15 * 60 * 1000});
    send(res, 401, {error: 'Wrong team passcode.'}); return false;
  };

  async function handle(req, res) {
    const url = new URL(req.url, 'http://x'), p = url.pathname;
    if (req.method === 'GET' && (p === '/' || p === '/index.html')) return send(res, 200, page, 'text/html; charset=utf-8', {'content-security-policy': CSP, 'cache-control': 'no-cache'});
    if (p === '/api/health' && req.method === 'GET') return send(res, 200, {app: 'race-room', sync: !!teamKey});
    if (!p.startsWith('/api/')) return send(res, 404, 'Not found', 'text/plain; charset=utf-8');
    if (!teamKey) return send(res, 503, {error: 'Sharing is off: set TEAM_KEY on the server.'});
    if (!authed(req, res)) return;
    if (p === '/api/state' && req.method === 'GET') {
      const since = url.searchParams.get('since');
      if (since !== null && Number(since) === db.rev) return send(res, 200, {changed: false, rev: db.rev});
      return send(res, 200, db);
    }
    if (p === '/api/settings' && req.method === 'PUT') {
      const b = await readBody(req, MAX_SETTINGS);
      if (!b.state || typeof b.state !== 'object') return send(res, 400, {error: 'state missing'});
      db.settings = {state: b.state, updatedAt: Date.now()}; db.rev++; await save();
      return send(res, 200, {rev: db.rev});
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
  return {server, dataDir, flush: () => saving};
}

module.exports = {createApp};

if (require.main === module) {
  const {server, dataDir} = createApp();
  if (!process.env.TEAM_KEY) console.warn('TEAM_KEY is not set: the app works, but each phone saves on its own device only.');
  if (!process.env.DATA_DIR && !process.env.RAILWAY_VOLUME_MOUNT_PATH) console.warn('No volume attached: the shared log is lost on every redeploy. Attach a Railway volume.');
  const port = Number(process.env.PORT) || 3000;
  server.listen(port, '0.0.0.0', () => console.log(`Race Room on :${port}, data in ${dataDir}`));
}
