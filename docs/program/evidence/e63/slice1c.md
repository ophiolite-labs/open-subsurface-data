# E63 slice 1c: NLOG and Sodir outlines record the day they were read

2 Dec 2026 (supervisor answer 9). `uv run osd verify --outlines nlog/nlog`, then `sodir/factpages`, on branch
`e63-wfs-read` from main `8f6457d` (after #158). Both files now name `"read":"2026-12-02"` on every input.

## Features per input, before (23 Oct) → after (2 Dec)

| record | input | before | after | the service's own count |
|---|---|---|---|---|
| nlog/nlog | boreholes | 6,738 | 6,740 | hits = pages served (checked) |
| nlog/nlog | surveys-3d | 482 | 486 | as above |
| sodir/factpages | wellbores | 9,805 | 9,830 (+ 2,589 unplaced, unchanged) | as above |
| sodir/factpages | seismic-finished | 1,401 | 1,406 | as above |
| sodir/factpages | seismic-ongoing | 3 | 2 | as above |
| sodir/factpages | seismic-paused | 1 | **0** | **numberMatched="0"** |

outline-derived: nlog pass (7,226 features from 2 inputs); sodir pass (11,238 features from 3 inputs, 2,589
listed without a position). min_features raised to these counts in `rules.yaml`.

Bytes: `nlog__nlog.geojson` 3,664,314 → 3,667,823; `sodir__factpages.geojson` 5,888,635 → 5,903,535.

## The guard that failed, and what decided it

Sodir's first run was refused: "seismic-paused: empty response". The service's own hit count for
`Seismic_surveys__paused` is `numberMatched="0"`: the one paused survey of October (ABP26010) is finished now.
`register_wfs` refused every empty input; it now believes an empty one only when the stored hit count states 0
(no count, still refused; a count that differs from the features served, still refused). Test:
`test_an_empty_layer_passes_only_when_the_service_counts_zero`; mutations (the old guard back; no guard) red.

## What the registers changed since October

- NLOG: 2 boreholes and 4 3D surveys added (e.g. BX-MS-1, BX-MS-2, L3EBN2025C-1..3); one gone, MS-BTR
  "MIJNSCHACHT BEATRIX" (a mine shaft); 4 boreholes' drilling dates changed; no position moved.
- Sodir: 25 wellbores and 5 surveys added, none gone; 4 surveys moved to finished (VE26004, SHE26003,
  ABP26015 from ongoing, ABP26010 from paused) with end dates; 54 wellbores have new dates; 52 wellbore
  positions moved (median 3.2 m, largest 1,886 m: corrected positions as Sodir serves them).

## Tiles and first load (answer 9: checked first; tippecanoe 2.49.0 on this host)

| | main `8f6457d` | with slice 1c |
|---|---|---|
| `outlines.pmtiles` | 115,450,922 | 115,438,043 |
| `records.json` | 527,825 | 527,825 |
| first load of `/` (budget 1,020,000) | 1,015,736 | 1,016,062 (+326), ok |

CI (merge with main, tippecanoe 2.79): 1,026,879 under main's line, now 1,030,000 (E56 slice 2): about 3.1 kB left
on CI. Slice 2's batches state their own additions against it.

Gate: `make test-rest` 874 passed; `make test-real-build` only the known tile test on tippecanoe 2.49.0.

## Containment (answer 10)

`stac.containment_problems(site/data/stac)` on a local build of this branch merged with main `57848bb`: 16
Items outside their Collection's interval, every one a feature this read added or re-dated: nlog/nlog 1
(HHW-GT-01, ends 2026-11-04) and sodir/factpages 15 (latest wellbore/10605, ends 2026-11-24), each Collection
ending 2026-10-23. Both records' `period.end` set to the day read, 2026-12-02 (and their `stated` lines say so;
NLOG's also names today's 6,740 boreholes, latest drilling start 2026-10-28). After: 0 problems.
