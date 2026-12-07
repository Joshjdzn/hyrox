# Race Room

Training app for Josh & Anthony, HYROX Men's Open Doubles 2028. One file: `index.html`.

## Deploy on Railway
1. railway.com → **New Project → Deploy from GitHub repo** → `joshjdzn/hyrox` (branch `main`).
2. Service → right-click → **Attach Volume**, mount path `/data` (keeps the log across redeploys).
3. Service → **Settings → Networking → Generate Domain**.
4. Open the URL on any phone: it syncs automatically, no setup. Each phone also keeps its own copy and re-uploads anything the server is missing.

Optional lock: set `REQUIRE_PASSCODE=1` and `TEAM_KEY=<passcode>`; each phone then asks for the passcode once.

### Garmin watch (via Strava)
Garmin's API is for approved companies only, so Race Room reads the watch through Strava (Garmin Connect uploads to Strava automatically).
1. strava.com/settings/api → create an app. *Authorization Callback Domain*: your Railway domain (e.g. `hyrox-production-xxxx.up.railway.app`).
2. Railway → Variables: `STRAVA_CLIENT_ID`, `STRAVA_CLIENT_SECRET`.
3. Garmin Connect app → Settings → Connected Apps → Strava → connect (each of you).
4. Race Room → Setup → Garmin watch → **Connect** for Josh and for Anthony.

Imports the last 60 days, then new activities every 15 minutes, as sessions (who, duration, distance, pace, device). Runs over 5 km with a fast 5 km inside are offered on the Log as a 5 km test (you choose). Tokens stay on the server.

Runs `node server.js` (no dependencies). Health check: `/api/health`.

## Use
- Railway URL: every phone shares one log automatically.
- Or open `index.html` on a phone, or the published claude.ai artifact.
- Published artifact: records sync between both of you (shared team log).
- Opened as a plain file: records stay on that device. Use **Log → Export / Import** to merge between phones.
- Records from the old v1 app (`race-room-josh-anthony-v1`) are read and merged automatically.

## Comparison data
Official results from results.hyrox.com, retrieved 2026-12-07, Men's Doubles (Open):

| Event | Season | Coverage |
|---|---|---|
| Toronto 2026 (default) | 26/27 | complete, 1,357 teams |
| Toronto 2025 | 25/26 | complete, 1,038 teams (1 duplicate pair removed) |
| Toronto 2024 | 24/25 | partial, places 1–200 of 346 |

Placement = 1 + teams strictly faster. DNS/DNF/DSQ are not in the ranking.

## Projection (estimate, not a result)
- **Today:** measured segments (rehearsals, team splits) win; a later benchmark of the same test scales an older split; runs with no logged race km use the slower partner's 5 km pace × 1.15; the rest is the median of the 25 real teams whose splits are closest to yours.
- **Race day:** trend over dated results (median of pairwise slopes, ≥ 3 weeks of data), fading with a 120-day time constant, capped at 2%/month and 10% total.
- **Toronto 2028 place:** field grows by the 2025→2026 increase per year (1,038 → 1,357 → ~1,995); finishing-time spread held as 2025/2026. Range covers both spreads, no growth, and the time range.

Code: `src/model.js`.

## Rebuild
```
python3 tools/scrape_list.py ...      # list pages  -> raw/*.json
python3 tools/scrape_detail.py ...    # split pages
python3 tools/build_data.py           # raw -> data/*.json
python3 build.py                      # src + data -> index.html
```

## Update for the 2028 rulebook
Edit `STANDARDS_SEASON`, `STATIONS` and `RUN_SPEC` in `src/data.js`, then `python3 build.py`.

## Tests (Playwright)
```
node tests/acceptance.js   # full acceptance walk-through
node tests/shared.js       # two phones on the shared log
node tests/server.js       # Railway server: passcode, two phones, restart
node tests/smoke.js        # every view, phone + desktop
node tests/contrast.js     # text contrast
```

Independent project. Not affiliated with or endorsed by HYROX.
