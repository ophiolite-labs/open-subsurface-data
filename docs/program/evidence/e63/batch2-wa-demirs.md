# E63 slice 2, batch 2: Western Australia's core-library drill holes and 3D survey outlines drawn

2 Dec 2026, lane osd-e63, branch `e63-wa-demirs` from main `f36b1ac`. Supervisor answers 10 to 12.

## Terms and robots (read first; survey.md rows 19, 20, 24)

- Terms: CC BY 4.0 as each record states (data.wa.gov.au packages); redistribution allowed, attribution required.
- Robots: `public-services.slip.wa.gov.au/robots.txt` answers 404, read as no rules.
- Requests: `uv run osd verify --outlines <id>` per record only (robots, origin page, layer description, count,
  one page each under maxRecordCount 10,000), User-Agent `open-subsurface-data-verifier`. No other download.

## Records

| record | layer | the layer's count | drawn | unplaced | outline-derived | level (local) | bytes |
|---|---|---|---|---|---|---|---|
| wa-demirs/core-library-drill-holes | Industry_and_Mining/MapServer/1 | 4,148 | 4,148 | 0 | pass | L3 | 1,536,257 |
| wa-demirs/3d-seismic-survey-polygons | Industry_and_Mining/MapServer/24 | 209 | 209 | 0 | pass | L3 | 171,899 |
| wa-demirs/2d-seismic-surveys | Industry_and_Mining/MapServer/23 | 35,082 | — | — | refused | — | **left a dot** |

Rules: core holes `register-arcgis`, kind `wellbore`, uwi `uwi`, name `drillhole_name` (no dates, no `file`:
`web_link` not used); 3D surveys kind `survey-3d`, name `survey_name`, `period_fields` start_date/end_date
(epoch-ms), simplified 50 m, 5 decimals, 0 rings dropped; every survey dated, latest end 2024-03-23.

2D, measured: the first page of 10,000 lines (asking only objectid and line_name) is larger than the
extractor's 64 MB read limit and was refused unread; the layer is thus over 200 MB of Esri JSON and far over the
2 MB bound for a non-register outline. Left as a dot, as the survey expected; its rule and input not committed,
the partial download deleted.

## Areas (H7: from the record's own shapes)

| record | before (box middle) | after (its shapes) |
|---|---|---|
| core-library-drill-holes | AU, AU-WA, basin usgs-3906 | AU; AU-WA, **AU-NT**; 20 basins |
| 3d-seismic-survey-polygons | AU, AU-WA, basin usgs-3953 | AU; AU-WA; 10 basins |

AU-NT from two Weaber Plains holes at 129.30 E and 129.0013 E, east of the 129th meridian (the border): true.

## Containment (answer 10)

`stac.containment_problems(site/data/stac)` on the local build: none (3D surveys end at the record's end,
2024-03-23).

## Weight (local, tippecanoe 2.49.0; bytes uncompressed as the old test counts)

| | main `f36b1ac` | with batch 2 | added |
|---|---|---|---|
| first load of `/` (site bytes) | 1,031,293 | 1,032,167 | **+874** |
| `records.json` | 529,234 | 529,575 | +341 |
| `outlines.pmtiles` | 115,438,042 | 119,503,740 | +4,065,698 |

Answer 12: the budget will be counted as sent (limit 440,000); this pull request is opened after that test
change merges, with its addition as sent.

## Gate

See the pull request.
