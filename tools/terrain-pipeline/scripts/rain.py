"""Step 4e — rain-day grid (how often the ground is wet after rain, by month): the wargame's odds of wet ground.

Inputs : work/raw/gsod/<year>/<station>.csv + stations_selected.json (fetch_gsod.py, the same station records as the
         visibility grid), work/climate/climate.json + .bin (the grid and the land mask), sources.lock
Outputs: work/rain/stations.json  per station and month: days read, share of days with 10 mm or more, share of days
                                  with wet ground; why a station was left out; the quality notes
         work/rain/rain.bin       little-endian int16, layers in the order of rain.json `layers`, each [rows][cols],
                                  north row first, the same 5 arc-minute grid as climate.bin; -32768 = no data (sea, or
                                  no usable station within 300 km)
         work/rain/rain.json      header: bounds, cell size, rows, cols, layer list with units and scale, the rule, caveats

Layers (per month 01..12, 0.1 % of days): r10_NN, days with 10 mm of rain or more (ETCCDI R10mm, the count of days with
PRCP >= 10 mm, taken as "moderate or greater rain"); wet_NN, days the ground is wet by the rule below. Plus `dist`: km to
the nearest station with at least 6 usable months (capped at 999).

The rule (rain.json `rule`):
  * FM 5-33 (1990) p B-5: "Light showers seldom affect trafficability ... However, moderate or greater rain will
    degrade it", and the choice of dry or wet values is "up to the analyst's judgement". No book in the library gives
    the amount or how long the ground stays wet.
  * A rain day is a day with RAIN_DAY_MM (10 mm) or more: ETCCDI's R10mm. ATP 2-01.3 Table B-13 grades rain by its
    hourly rate, which a daily station total cannot give.
  * The ground is wet on a rain day and on the WET_DAYS_AFTER (2) days after it (a decision: no figure found).

What the station records give (and do not):
  * PRCP is the day's total in inches to hundredths; 99.99 = no amount. Its attribute says how it was summed: G one
    24-hour report; A-F sums of 6- or 12-hour reports, which may miss part of the day (r10 can be understated); I = the
    station reported no amount and no rain in its hourly reports that day. An I day never carries the rain flag in
    these records, so it is read as no rain (0 mm). A day with 99.99 is not known.
  * A station that flags rain but gives no amount on most of those days (Larkana, Layyah, Mithi, Lahore airport ...)
    would look dry: it is left out when fewer than AMOUNT_SHARE_MIN (75 %) of its rain-flagged days carry an amount, or
    when it flags fewer than MIN_RAIN_FLAG_DAYS (5) rain days in the record.
  * A day is wet when any day of its window (itself and the 2 before) is known to have 10 mm or more; dry when all three
    are known to have less; else not known and not counted.
  * Inverse-distance from the nearest 4 stations within 300 km, no height correction: rain in the hills is heavier
    than at the nearest airport (Murree against Islamabad). Read a cell as "what the nearest stations record".

    python scripts/rain.py --raw work/raw --climate work/climate --out work/rain
"""
from __future__ import annotations

import argparse
import csv
import datetime as dt
from pathlib import Path

import numpy as np

from common import dump_json, load_json, load_yaml, setup_logging, source_ref
from visibility import IDW_K, IDW_MAX_KM, IDW_MIN_KM, IDW_POWER, MIN_DAYS, MIN_YEARS, MONTHS, haversine_km, idw

log = setup_logging("rain")

NODATA = -32768
IN_MM = 25.4
RAIN_DAY_MM = 10.0                # ETCCDI R10mm: "Annual count of days when PRCP >= 10mm"
WET_DAYS_AFTER = 2                # the ground stays wet on the rain day and the 2 days after (a decision)
AMOUNT_SHARE_MIN = 0.75           # a station must give an amount on this share of its rain-flagged days
MIN_RAIN_FLAG_DAYS = 5            # ... and flag rain on at least this many days in the record
DIST_CAP_KM = 999
DIST_MIN_MONTHS = 6
SCALE = 10                        # layers hold 0.1 % of days


def read_days(files: list[Path]) -> dict:
    """{date: mm or None} over the station's files, plus how many rain-flagged days carry an amount."""
    days: dict[dt.date, float | None] = {}
    flag = flag_amt = 0
    for f in files:
        with open(f, encoding="utf-8", errors="replace", newline="") as fh:
            for row in csv.DictReader(fh):
                try:
                    d = dt.date.fromisoformat(row["DATE"][:10])
                    p = float(row["PRCP"])
                except (KeyError, ValueError):
                    continue
                attr = (row.get("PRCP_ATTRIBUTES") or "").strip()
                fr = (row.get("FRSHTT") or "").strip().rjust(6, "0")
                if p >= 99.0:
                    mm = None                     # 99.99: no amount
                elif attr == "I":
                    mm = 0.0                      # no amount and no rain reported that day
                else:
                    mm = p * IN_MM
                if fr[1] == "1":
                    flag += 1
                    flag_amt += mm is not None and attr != "I"
                days[d] = mm
    return {"days": days, "flag": flag, "flagAmt": flag_amt}


def classify(days: dict, rain_mm: float = RAIN_DAY_MM, after: int = WET_DAYS_AFTER) -> dict:
    """{date: (rain day True / False / None, wet ground True / False / None)} for every day in the record."""
    out = {}
    for d, mm in days.items():
        r = None if mm is None else mm >= rain_mm
        win = [days.get(d - dt.timedelta(days=k), None) for k in range(0, after + 1)]
        if any(x is not None and x >= rain_mm for x in win):
            w = True
        elif all(x is not None for x in win):
            w = False
        else:
            w = None
        out[d] = (r, w)
    return out


def station_record(st: dict, data: dict, min_days: int = MIN_DAYS, min_years: int = MIN_YEARS,
                   rain_mm: float = RAIN_DAY_MM, after: int = WET_DAYS_AFTER) -> dict:
    flag, flag_amt = data["flag"], data["flagAmt"]
    share = flag_amt / flag if flag else 0.0
    why = None
    if flag < MIN_RAIN_FLAG_DAYS:
        why = f"flags rain on {flag} days in the record (needs {MIN_RAIN_FLAG_DAYS})"
    elif share < AMOUNT_SHARE_MIN:
        why = f"gives an amount on {share * 100:.0f} % of its {flag} rain-flagged days (needs {AMOUNT_SHARE_MIN * 100:.0f} %)"
    cls = classify(data["days"], rain_mm, after)
    nr, kr, nw, kw = (np.zeros(13) for _ in range(4))
    years: dict[int, set] = {m: set() for m in range(1, 13)}
    for d, (r, w) in cls.items():
        if r is not None:
            nr[d.month] += 1
            kr[d.month] += r
        if w is not None:
            nw[d.month] += 1
            kw[d.month] += w
            years[d.month].add(d.year)
    months = {}
    for m in range(1, 13):
        ok = why is None and nw[m] >= min_days and nr[m] >= min_days and len(years[m]) >= min_years
        months[str(m)] = {"days": int(nw[m]), "years": len(years[m]),
                          "r10_pct": round(100 * kr[m] / nr[m], 1) if ok else None,
                          "wet_pct": round(100 * kw[m] / nw[m], 1) if ok else None}
    return {"id": st["id"], "name": st["name"], "country": st["country"], "lat": st["lat"], "lon": st["lon"],
            "elev": st["elev"], "rainFlagDays": flag, "amountShare": round(share, 2), "leftOut": why,
            "years": sorted({d.year for d in data["days"]}), "months": months}


def main() -> int:
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--raw", type=Path, default=Path("work/raw"))
    ap.add_argument("--climate", type=Path, default=Path("work/climate"), help="climate.json / .bin: the grid and the land mask")
    ap.add_argument("--lock", type=Path, default=Path("sources.lock"))
    ap.add_argument("--out", type=Path, default=Path("work/rain"))
    ap.add_argument("--rain-mm", type=float, default=RAIN_DAY_MM, help="a rain day: this many mm or more in the day")
    ap.add_argument("--wet-days-after", type=int, default=WET_DAYS_AFTER, help="days the ground stays wet after a rain day")
    ap.add_argument("--min-days", type=int, default=MIN_DAYS, help="known days a station-month needs")
    ap.add_argument("--min-years", type=int, default=MIN_YEARS)
    args = ap.parse_args()

    root = args.raw / "gsod"
    sel = load_json(root / "stations_selected.json")
    cj = load_json(args.climate / "climate.json")
    w, s, e, n = cj["bounds"]
    cell, cols, rows = cj["cell"], cj["cols"], cj["rows"]
    ids = [L["id"] for L in cj["layers"]]
    clim = np.fromfile(args.climate / cj["file"], dtype="<i2").reshape(len(ids), rows, cols)
    land = clim[ids.index("tmin_01")] != cj["nodata"]

    all_recs, recs = [], []
    for st in sel["stations"]:
        files = sorted(root.glob(f"[0-9][0-9][0-9][0-9]/{st['id']}.csv"))
        if not files:
            continue
        rec = station_record(st, read_days(files), args.min_days, args.min_years, args.rain_mm, args.wet_days_after)
        all_recs.append(rec)
        if any(m["wet_pct"] is not None for m in rec["months"].values()):
            recs.append(rec)
    left = [r for r in all_recs if r["leftOut"]]
    log.info("%d of %d stations with records have at least one usable month (%d left out for their rain amounts)",
             len(recs), len(all_recs), len(left))
    if not recs:
        log.error("no station data under %s - run fetch_gsod.py", root)
        return 1

    notes = [f"{r['id']} {r['name']} ({r['country']}): left out, {r['leftOut']}" for r in left]
    for r in recs:
        usable = sum(m["wet_pct"] is not None for m in r["months"].values())
        if usable < 12:
            notes.append(f"{r['id']} {r['name']}: only {usable} usable months")

    lon_c = w + (np.arange(cols) + 0.5) * cell
    lat_c = n - (np.arange(rows) + 0.5) * cell
    rr, cc = np.nonzero(land)
    D = haversine_km(lat_c[rr][:, None], lon_c[cc][:, None],
                     np.array([r["lat"] for r in recs])[None, :], np.array([r["lon"] for r in recs])[None, :]).astype("float32")

    layers, blocks = [], []
    for g, key in (("r10", "r10_pct"), ("wet", "wet_pct")):
        for m in range(1, 13):
            v = np.array([np.nan if r["months"][str(m)][key] is None else r["months"][str(m)][key] for r in recs])
            ok = np.isfinite(v)
            out = idw(np.where(ok[None, :], D, np.inf).astype("float32"), v)
            grid = np.full((rows, cols), NODATA, dtype="int16")
            good = np.isfinite(out)
            grid[rr[good], cc[good]] = np.clip(np.rint(out[good] * SCALE), 0, 1000).astype("int16")
            layers.append({"id": f"{g}_{m:02d}", "unit": "% of days", "scale": SCALE})
            blocks.append(grid)
    core = np.array([sum(r["months"][str(m)]["wet_pct"] is not None for m in range(1, 13)) >= DIST_MIN_MONTHS for r in recs])
    Du = np.where((core if core.any() else np.ones(len(recs), bool))[None, :], D, np.inf)
    dgrid = np.full((rows, cols), NODATA, dtype="int16")
    dgrid[rr, cc] = np.minimum(np.rint(Du.min(axis=1)), DIST_CAP_KM).astype("int16")
    layers.append({"id": "dist", "unit": "km", "scale": 1})
    blocks.append(dgrid)

    args.out.mkdir(parents=True, exist_ok=True)
    np.stack(blocks).astype("<i2").tofile(args.out / "rain.bin")
    years = sorted({y for r in recs for y in r["years"]})
    rule = {"rainDayMm": args.rain_mm, "wetDaysAfter": args.wet_days_after,
            "text": f"A rain day has {args.rain_mm:g} mm or more; the ground is wet on a rain day and on the {args.wet_days_after} days after it.",
            "refs": ["FM 5-33 (1990) p B-5: light showers seldom affect trafficability; moderate or greater rain will degrade it",
                     "ETCCDI core index R10mm: the count of days when PRCP >= 10 mm (taken as moderate or greater rain)"],
            "decided": "2026-12-02, for the wargame's odds of wet ground (the user asked for the rain-day layer); no book or paper "
                       "read gives the amount of rain that wets the ground or how long it stays wet"}
    dump_json(args.out / "stations.json", {
        "note": "per station and month: days read, %% of days with %g mm or more, %% of days with wet ground by the rule; None = "
                "fewer than %d days or %d years, or the station left out (leftOut says why)" % (args.rain_mm, args.min_days, args.min_years),
        "rule": rule, "years": [years[0], years[-1]], "count": len(recs), "leftOut": len(left), "qa": notes, "stations": all_recs})
    dump_json(args.out / "rain.json", {
        "format": "pams-rain-grid", "version": 1,
        "source": "NOAA NCEI Global Summary of the Day, %d-%d, %d stations (daily precipitation and weather flags)" % (years[0], years[-1], len(recs)),
        "sourceRef": source_ref(load_yaml(args.lock) if args.lock.exists() else None, "gsod"),
        "bounds": [w, s, e, n], "cell": cell, "cols": cols, "rows": rows, "dtype": "int16-le", "nodata": NODATA,
        "layout": "layers x rows x cols; row 0 is the north row; value = file value / scale; no data at sea or with no usable station within 300 km",
        "months": list(MONTHS), "years": [years[0], years[-1]], "stations": len(recs), "rule": rule,
        "thresholds": {"amountShareMin": AMOUNT_SHARE_MIN, "minRainFlagDays": MIN_RAIN_FLAG_DAYS,
                       "minDaysPerMonth": args.min_days, "minYearsPerMonth": args.min_years,
                       "idw": {"nearestStations": IDW_K, "maxKm": IDW_MAX_KM, "power": IDW_POWER, "minKm": IDW_MIN_KM},
                       "distCapKm": DIST_CAP_KM, "distMinMonths": DIST_MIN_MONTHS},
        "caveats": [
            "PRCP summed from 6- or 12-hour reports (attributes A-F) may miss part of the day: r10 and wet can be understated",
            "a day with no amount and no rain reported (attribute I) is read as no rain; a day with no amount (99.99) is not known",
            "stations that flag rain but seldom give its amount are left out (stations.json leftOut)",
            "inverse-distance from the nearest 4 stations within 300 km, no height correction: rain in the hills is heavier than at the nearest airport",
            "2025 stops on 2025-08-24 where NCEI's record ends",
        ],
        "layers": layers, "file": "rain.bin"})
    log.info("rain: %d x %d cells, %d layers, %d stations used, %d left out -> %s (%.1f MB)",
             cols, rows, len(layers), len(recs), len(left), args.out, (args.out / "rain.bin").stat().st_size / 1e6)
    for t in notes:
        log.warning("%s", t)
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
