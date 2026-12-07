# Race Room

Training app for Josh & Anthony, HYROX Men's Open Doubles 2028. One file: `index.html`.

## Use
- Open `index.html` on a phone (or the published claude.ai artifact).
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
node tests/smoke.js        # every view, phone + desktop
node tests/contrast.js     # text contrast
```

Independent project. Not affiliated with or endorsed by HYROX.
