#!/usr/bin/env python3
"""Turn scraped official HYROX results (raw/*_full.json) into compact snapshots (data/*.json).

Source: results.hyrox.com (mika:timing), "HYROX DOUBLES - Overall", filter Men.
Every number in the output comes straight from the official pages; nothing is estimated.
Usage: python3 tools/build_data.py
"""
import json, os, re, statistics
from urllib.parse import quote

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
RETRIEVED = "2026-12-07"

EVENTS = [
    dict(id="yyz26", raw="tor26_full.json", label="Toronto 2026", name="HYROX Toronto 2026",
         season="26/27", resultsSeason="season-9", group="2026 Toronto", code="HD_YYZ26_OVERALL",
         standards="Verified against the 26/27 Doubles rulebook."),
    dict(id="yyz25", raw="tor_full.json", label="Toronto 2025", name="HYROX Toronto 2025",
         season="25/26", resultsSeason="season-8", group="2025 Toronto", code="HD_TORONTO25_OVERALL",
         standards="Same distances as 26/27. That season's rulebook was not re-checked here."),
    dict(id="yyz24", raw="tor24_full.json", label="Toronto 2024 (top 200)", name="HYROX Toronto 2024",
         season="24/25", resultsSeason="season-7", group="2024 Toronto", code="HD_CATOveralll",
         standards="Same distances as 26/27. That season's rulebook was not re-checked here."),
]

RUNS = [f"Running {i}" for i in range(1, 9)]
STATIONS = ["1000m SkiErg", "50m Sled Push", "50m Sled Pull", "80m Burpee Broad Jump",
            "1000m Row", "200m Farmers Carry", "100m Sandbag Lunges", "Wall Balls"]


def secs(s):
    h, m, x = map(int, s.split(":"))
    return h * 3600 + m * 60 + x


def build(ev):
    raw = json.load(open(os.path.join(ROOT, "raw", ev["raw"])))
    rows = raw["rows"]
    published = raw["total"]
    first = rows[0]["href"]
    q = dict(p.split("=", 1) for p in first.lstrip("?").split("&"))
    detail = (f"https://results.hyrox.com/{ev['resultsSeason']}/?content=detail&fpid=list&pid=list&idp={{idp}}"
              f"&lang=EN_CAP&event={q['event']}&search%5Bsex%5D=M&search_event={q['search_event']}")
    list_url = (f"https://results.hyrox.com/{ev['resultsSeason']}/?pid=list&event_main_group={quote(ev['group'])}"
                f"&event={ev['code']}&search%5Bsex%5D=M&num_results=100")
    teams, removed, seen = [], [], {}
    places = [int(r["place"]) for r in rows]
    assert places == list(range(1, len(rows) + 1)), "places must be contiguous from 1"
    totals = [secs(r["total"]) for r in rows]
    assert totals == sorted(totals), "official list must be sorted by time"
    split_diffs = []
    for r in rows:
        assert not r.get("err"), r
        a, b = r["names"].split(", ")
        if r.get("dq") not in (None, "–") or r.get("pen") not in (None, "–"):
            raise SystemExit(f"Unexpected judging decision on {r['names']}: {r['dq']} {r['pen']}")
        key = tuple(sorted([a.lower(), b.lower()]))
        total = secs(r["total"])
        if key in seen:  # rulebook 4.3: a team that races twice in a division counts once (fastest)
            removed.append(dict(place=int(r["place"]), names=[a, b], total=total, idp=r["idp"],
                                reason=f"Same pair as official place {seen[key]}; counted once"))
            continue
        seen[key] = int(r["place"])
        s = r["splits"]
        runs = [s[k][0] for k in RUNS]
        st = [s[k][0] for k in STATIONS]
        stp = [s[k][1] for k in STATIONS]
        rox = s["Roxzone Time"][0]
        parts = runs + st + [rox]
        if None not in parts:
            split_diffs.append(sum(parts) - total)
        teams.append([int(r["place"]), int(r["ageplace"]) if (r["ageplace"] or "").isdigit() else None,
                      r["age"], total, a, b, r["idp"], *runs, *st, rox, *stp, s["Run Total"][1]])
    n = len(rows)
    complete = n == published
    out = dict(
        id=ev["id"], label=ev["label"], name=ev["name"], season=ev["season"],
        division="Men's Doubles (Open)", official="HYROX DOUBLES - Overall · Men",
        code=ev["code"], source="results.hyrox.com (official HYROX results, mika:timing)",
        retrieved=RETRIEVED, listUrl=list_url, detailUrl=detail, standards=ev["standards"],
        published=published, covered=n, complete=complete, eligible=len(teams) if complete else None,
        removed=removed,
        splitSum=dict(median=statistics.median(split_diffs), min=min(split_diffs), max=max(split_diffs),
                      n=len(split_diffs)),
        cols="place,agPlace,ageGroup,total,athleteA,athleteB,idp,run1..run8,station1..station8,roxzone,"
             "stationPlace1..stationPlace8,runTotalPlace",
        teams=teams,
    )
    path = os.path.join(ROOT, "data", ev["id"] + ".json")
    json.dump(out, open(path, "w"), ensure_ascii=False, separators=(",", ":"))
    print(f"{ev['id']}: published {published}, covered {n}, kept {len(teams)}, removed {len(removed)}, "
          f"split-sum minus total median {out['splitSum']['median']}s -> {os.path.getsize(path)//1024} KB")


if __name__ == "__main__":
    for e in EVENTS:
        if os.path.exists(os.path.join(ROOT, "raw", e["raw"])):
            build(e)
