# E63 slice 2, batch 1: Washington's oil and gas wells and geothermal wells drawn as their own points

2 Dec 2026, lane osd-e63, branch `e63-wa-dnr` from main `234eb15`. Supervisor answers 3, 10 and 11.

## Terms and robots (read first; survey.md rows 17 and 18)

- Terms: Washington Geological Survey Disclaimers and Citation Guidelines, quoted in each record: "free for you
  to use in any way you choose, for both commercial and non-commercial purposes ... as long as you cite us".
  Redistribution allowed, attribution required (already in the records).
- Robots: `gis.dnr.wa.gov/robots.txt` answers 404, read as no rules (as the verifier does).
- Requests: `uv run osd verify --outlines <id>` per record (robots, origin page, layer description, count,
  one page each: 830 and 489 fit one page under maxRecordCount 2000), User-Agent
  `open-subsurface-data-verifier`; geothermal-wells run twice (the first run's guard below). No other download.

## Records

| record | layer | the layer's count | drawn | unplaced | outline-derived | level (local) | bytes |
|---|---|---|---|---|---|---|---|
| wa-dnr/oil-gas-wells | Oil_and_Gas_Wells/MapServer/1 | 830 | 830 | 0 | pass | L3 | 275,670 |
| wa-dnr/geothermal-wells | Geothermal/MapServer/7 | 489 | 488 | 1 | pass | L3 | 151,185 |

Rules (`rules.yaml`): `register-arcgis`, kind `wellbore`; oil-gas names `WELL_NAME` and uwi `API_NUMBER`;
geothermal names `SITE_NAME`. No dates are drawn (no `period_fields`), no "Inside" (no rule names an attribute
to count by). CRS: the layers state wkid 2927 (NAD83(HARN) / Washington South, ftUS); the input says so.

Guard: geothermal's first run failed "488 features, fewer than the 489 the rules record". The layer counts 489,
and one feature, MSH17-24 (object id 488), is served without a geometry: it is listed without a position, as
Sodir's 2,589 are. min_features 488 (the count decides, answer 8 form).

Positions: every point lies in -124.60..-116.98 E, 45.58..49.00 N, Washington.

## Areas (H7: from the record's own points)

| record | before (box middle) | after (its points) |
|---|---|---|
| wa-dnr/oil-gas-wells | from the bbox middle | country US; provinces US-OR, US-WA; basins usgs-5004, usgs-5005; no licence |
| wa-dnr/geothermal-wells | from the bbox middle | country **CA**, US; provinces **CA-BC**, US-OR, US-WA; basins usgs-5004, usgs-5005 |

Finding (not this lane's file, `src/osd/areas.py` and `areas/*.geojson`): eight geothermal holes 100 to 700 m
south of the 49th parallel (e.g. DDH-E at 48.9989 N, DDH-7011 at 48.9944 N) fall inside Canada's generalised
outline, so the record names CA and CA-BC; 30 wells along the Columbia fall in US-OR (29 geothermal, one
oil-gas well, Kady-Olsen No. 1). The rule is kept (a country only from the record's own shapes); the outlines
of the areas are coarser than a border well. Inbox note 8.

## Containment (answer 10)

`stac.containment_problems(site/data/stac)` on the local build with both outlines: none (no dates drawn).

## Weight (answer 10: +2 kB stop per batch; tippecanoe 2.49.0 locally)

| | main `234eb15` | with batch 1 | added |
|---|---|---|---|
| first load of `/` (site bytes) | 1,028,666 | 1,029,251 | **+585** |
| `records.json` | 528,385 | 528,438 | +53 |
| `outlines.pmtiles` | 115,438,043 | 116,210,666 | +772,623 |

CI's number is named in the pull request.

## Gate

`make test-rest` 874 passed; `osd validate` 237 records, 0 problems.
