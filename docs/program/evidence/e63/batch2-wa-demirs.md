# E63 slice 2, batch 2: Western Australia's 3D survey outlines drawn

2 Dec 2026, lane osd-e63, branch `e63-wa-demirs` from main `f36b1ac`. Supervisor answers 10 to 12.

## Terms and robots (read first; survey.md rows 19, 20, 24)

- Terms: CC BY 4.0 as each record states (data.wa.gov.au packages); redistribution allowed, attribution required.
- Robots: `public-services.slip.wa.gov.au/robots.txt` answers 404, read as no rules.
- Requests: `uv run osd verify --outlines <id>` per record only (robots, origin page, layer description, count,
  one page each under maxRecordCount 10,000), User-Agent `open-subsurface-data-verifier`. No other download.

## Records

| record | layer | the layer's count | drawn | unplaced | outline-derived | level (local) | bytes |
|---|---|---|---|---|---|---|---|
| wa-demirs/core-library-drill-holes | Industry_and_Mining/MapServer/1 | 4,148 | (4,148) | 0 | (pass) | — | **taken out, answer 15** |
| wa-demirs/3d-seismic-survey-polygons | Industry_and_Mining/MapServer/24 | 209 | 209 | 0 | pass | L3 | 171,899 |
| wa-demirs/2d-seismic-surveys | Industry_and_Mining/MapServer/23 | 35,082 | — | — | refused | — | **left a dot** |

Rules: 3D surveys `register-arcgis`, kind `survey-3d`, name `survey_name`, `period_fields` start_date/end_date
(epoch-ms), simplified 50 m, 5 decimals, 0 rings dropped; every survey dated, latest end 2024-03-23.

2D, measured: the first page of 10,000 lines (asking only objectid and line_name) is larger than the
extractor's 64 MB read limit and was refused unread; the layer is thus over 200 MB of Esri JSON and far over the
2 MB bound for a non-register outline. Left as a dot, as the survey expected; its rule and input not committed,
the partial download deleted.

## The core-library holes, taken out (answer 15)

Drawn and checked first (rule `register-arcgis`, kind `wellbore`, uwi `uwi`, name `drillhole_name`: 4,148 points,
outline-derived pass, L3 locally), then taken out: the publisher's words are "Index to mineral core stored by the
Department of Mines, Industry Regulation and Safety"; the holes are mineral drill holes (every uwi begins "M"; 0
shared with wa-demirs/petroleum-wells, whose uwis begin "W"), and whether they count as wells is the planner's.
The record keeps no input and stays a dot. The measured outline is kept aside, outside the repository, so it need
not be read again: `~/.local/share/osd-program/e63-aside/wa-demirs__core-library-drill-holes.geojson`, 1,536,257
bytes, sha256 8fe0a4d04aa14d3bcc4b835742c624c76f25f0bd25dc6214133c155cd820c18b, read 2026-12-02 (inputs in
`build/inputs/wa-demirs__core-library-drill-holes/` on the controller until the next clean).

## Areas (H7: from the record's own shapes)

| record | before (box middle) | after (its shapes) |
|---|---|---|
| 3d-seismic-survey-polygons | AU, AU-WA, basin usgs-3953 | AU; AU-WA; 10 basins |


## Containment (answer 10)

`stac.containment_problems(site/data/stac)` on the local build: none (3D surveys end at the record's end,
2024-03-23).

## Weight

Measured with the core holes in (CI, as Pages sends it): +347 bytes on main 353eb38. After the split the weight is
the 3D outlines' alone; CI's number on the split branch is named in the pull request (stop: +2 kB as sent).

## Gate

See the pull request.
