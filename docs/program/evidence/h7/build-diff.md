# H7: records.json before and after, one local `osd build` each (2 Dec 2026, offline)

Before: main at a983adb. After: this branch (count rule `e46-count-2`). Same records, outlines and area files.

- Records that lose a licence: 3. Records that lose blocks: the same 3. No other record changes in any kind.

| record | licence before | blocks before | after |
|---|---|---|---|
| co2datashare/sleipner-2019-benchmark-model | NO:21156 | 15/8, 15/9 | none, none |
| co2datashare/sleipner-4d-seismic | NO:21156 | 15/8, 15/9 | none, none |
| nsta/production-data-by-field | GB:P2650 | 29/16, 29/17, 29/18, 29/19, 29/21, 29/22, 29/23, 29/27, 29/28 | none, none |

`nsta/production-data-by-field` after: `{"country": ["GB"], "province": [], "basin": ["usgs-4028"], "licence": []}`, no `blocks`.
Licences that hold data: 727 before, 726 after (P2650 held only this record); datasets placed in a licence: 3 now.

Counted, not changed (the same rule applied to the other kinds would move): of the 147 records placed by
their box middle, country 4, province 104, basin 144 records. The four countries: azu/data-room BA (region HR),
dov/boringen-geothermie NL (BE), ngu/grunnvannsborehull SE (NO), sodir/faults-and-boundaries FI (NO).
