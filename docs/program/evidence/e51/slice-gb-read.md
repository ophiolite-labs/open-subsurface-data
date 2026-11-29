# E51 United Kingdom: the licences read from NSTA, non-commercial (OSD-D38), 26 to 29 Nov 2026

`uv run osd areas read gb` (client name `areas-reader/1`; services-eu1.arcgis.com robots.txt answers 403, which
allows) on 26 Nov 2026 wrote `GB: written, licences 0 -> 420`. Both layers serve geographic WGS84 (wkid 4326),
and `maxRecordCount` is 2,000.

| What | Number |
|---|---|
| UKCS offshore rows / licences (one row per licence and block) | 698 / 345 |
| England onshore rows / licences | 193 / 75 |
| `LICSTATUS` of every row | Extant (relinquished blocks are another NSTA layer) |
| Blocks / blocks in two licences | 891 / 0 |
| LICREF in both services | 0 |
| `areas/licence/gb.geojson` (100 m, 4 decimals) | 168,021 bytes; the three licence files together 852,282 (< 10 MB) |
| Licences holding a dataset (full build, 29 Nov) | **195** of 420 (Norway 536, United States 0) |
| Datasets in a United Kingdom licence | 3: `nlog/nlog` (8 licences), `nsta/production-data-by-field` (1), `sodir/factpages` (722 licences in all, over 26: no block list) |
| Datasets that gained `blocks` | **2**: `nlog/nlog` (44/19b, 44/21d, 44/22, …), `nsta/production-data-by-field` (29/16, 29/17, 29/18, …) |
| `areas.json` / `areas-licence.json` / `areas-licence.geojson` | 217,037 / 137,553 / 280,189 bytes. The first load reads none of them; `areas-country.json` stays at 17,413 (J13) |

**Dissolve.** The rows of one LICREF are dissolved into one outline: shared edges cancel after each edge is split
where another ring's vertex lies on it (a T-junction, as when one block edge borders two smaller blocks).
NSTA also publishes its own licence outlines ("UKCS offshore / England onshore petroleum licences WGS84"). Compared
with those, on 26 Nov the worst relative area difference was 6.1e-5 (PEDL316), and 48 of the 420 licences differ
in ring count only. NSTA's licence layer was a cross-check, read once; it is not read by `osd areas read`.

**Terms.** Both items' `licenseInfo` is "NSTA Open User Licence", which leads through the access-to-information
page to the NSTA User Agreement (June 2023, PDF of 122,115 bytes, re-opened 26 Nov 2026). The two sentences quoted
in `areas/SOURCES.md` are copied word for word from it. The scope limit "non-commercial use only under the NSTA User Agreement (June
2023); not for reuse in commercial products" is in `gb.yaml` (source licence), `gb.geojson`, `SOURCES.md` and
`README.md`; the credit line is the agreement's attribution statement word for word. The fetched files were read
as data outside the worktree and deleted.

Mutations (each guard removed or changed in turn, `tests/test_areas_read.py`; the code was restored after each):

```
caught: a licence read from two services merged: ['1 failed, 3 passed, 41 deselected in 0.08s'] ['test_nsta_refused_reads_leave_the_file[a licence in both services-read from two services]']
caught: onshore service not read (first address only): ['3 failed, 2 passed, 40 deselected in 0.11s'] ['test_nsta_read_dissolves_block_rows_into_the_golden_file', 'test_nsta_refused_reads_leave_the_file[onshore not answering-not r
caught: block row without a block name kept: ['1 failed, 3 passed, 41 deselected in 0.08s'] ['test_nsta_refused_reads_leave_the_file[a block row without a name-a block row without BLOC']
caught: open boundary taken: ['1 failed, 4 passed, 40 deselected in 0.08s'] ['test_nsta_refused_reads_leave_the_file[block rows that do not close-do not dissolve]']
caught: rows of one licence kept without dissolve: ['1 failed, 44 deselected in 0.05s'] ['test_rows_of_one_licence_without_dissolve_are_refused']
caught: no split at T-junctions: ['2 failed, 43 deselected in 0.07s'] ['test_nsta_read_dissolves_block_rows_into_the_golden_file', 'test_dissolve_cancels_shared_edges_and_splits_at_t_junctions']
caught: shared edges not cancelled: ['2 failed, 43 deselected in 0.08s'] ['test_nsta_read_dissolves_block_rows_into_the_golden_file', 'test_dissolve_cancels_shared_edges_and_splits_at_t_junctions']
```
