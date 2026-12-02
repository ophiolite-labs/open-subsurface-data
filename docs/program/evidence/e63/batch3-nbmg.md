# E63 slice 2, batch 3: Nevada's oil and gas wells drawn as their own points

2 Dec 2026, lane osd-e63, branch `e63-nbmg` from main `aa68418`. Supervisor answers 10 to 16.

## The wellbore rule (answer 15)

The publisher's words (record summary, from the layer and the open-data item): "This layer shows the location of
**oil and gas wells** through 2013 in Nevada", from NBMG's oil and gas well database. Oil and gas wells: `kind:
wellbore` holds.

## Terms and robots (read first; survey.md row 21)

- Terms: CC BY 4.0, as the record states ("Please credit the Nevada Bureau of Mines and Geology").
- Robots: `gisweb.unr.edu/robots.txt` answers 404, read as no rules.
- Requests: `uv run osd verify --outlines` only (robots, origin page, layer description, count, two pages under
  maxRecordCount 1000), User-Agent `open-subsurface-data-verifier`; run twice (the second to read the origin line).

## The record

| record | layer | the layer's count | drawn | unplaced | outline-derived | level (local) | bytes |
|---|---|---|---|---|---|---|---|
| nbmg/oil-gas-wells-through-2013 | OilAndGas/MapServer/1 | 1,061 | 1,061 | 0 | pass | L0 (origin page) | 381,244 |

Rule: `register-arcgis`, kind `wellbore`, uwi `API`, name `WELL`. Input crs EPSG:3857 (the layer states wkid
102100, latestWkid 3857). No dates (the record has no period), no "Inside".

Level L0 locally: the origin page (`data-nbmg.opendata.arcgis.com`) answers 404 to the verifier and 200 to a
browser agent ("blocked"), as sgudds and NZP&M's pages did in slice 1b; the outline check passes regardless.
Levels are not committed.

Positions: -119.91..-113.97 E, 35.53..41.63 N.

## Rows of the wells table (answer 14)

(a) No other record in the catalogue lists Nevada wells, so no row is shared with another source. Within the
layer, 7 API numbers occur twice (14 features): 27-001-05068, 27-011-05239, 27-023-05422, 27-023-05459,
27-023-05463, 27-023-05554 (a well and its "(Redrill)"), 27-023-05590 (the same name at the same place twice).
These are the publisher's rows as served; the table would hold 1,061 rows for 1,054 API numbers.

(b) `row_is`: "an oil and gas well in Nevada, through 2013" (the layer: "the location of oil and gas wells through
2013 in Nevada").

## Areas (H7: from the record's own points)

| before (box middle) | after (its points) |
|---|---|
| from the bbox middle | US; provinces US-NV, **US-UT**; basins usgs-5018, usgs-5019 |

US-UT from one well, North Willow Creek No. 1-28 (API 27-011-05270, an Elko County number) at -113.9717 E,
40.2472 N: east of the Nevada–Utah line (about -114.04), as the publisher places it.

## Containment (answer 10)

`stac.containment_problems(site/data/stac)` on the local build: none.

## Weight

As Pages sends it, from CI against main's own run: named in the pull request (stop +2 kB as sent).
