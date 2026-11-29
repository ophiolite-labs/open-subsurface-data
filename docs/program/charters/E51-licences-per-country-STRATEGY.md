## E51 slice 1 strategy: Norway's licences read from Sodir, with the contract (25 Nov 2026)

Charter `E51-licences-per-country.md` (dispositions of the Codex round at its end), OSD-D29, D37, D38.
Kernel class: a test per acceptance line, a mutation shown to fail per guard. The surface part
(design 5, acceptance 6, J13) is a second pull request after E48 merges; the United States is slice 3.

**What was read on 25 Nov** (one real read, generic client name, no project name sent). Sodir
FactMaps `FactMapsWGS84` FeatureServer, WGS84 (wkid 4326), `maxRecordCount` 1000, pages:
616 "Production licence, all - current with geometry" has **1,813 rows, 536 `prlStatus` ACTIVE and
1,277 INACTIVE** (relinquished: the "current" filter is real, not decorative); one row per licence;
`prlName` holds spaces ("091 F"), `prlNpdidLicence` is the stable id. 616 has no block attribute;
615 "Production licence, current - by block and operator" has 1,113 rows naming exactly the 536
active licences, each with `blcNpdidBlock`; every one is a block of 802 (1,827) with the same name.

**The contract** (`areas/licence/<cc>.yaml`, read by `osd.areas.read_config`, refused when a key is
missing): `country`, `service` (an ArcGIS FeatureServer), `licences` {`layer`, `id` (the stable id
field, area_id = `<CC>:<id>`), `name`, `name_prefix`, `current` {`field`, `op` (`=` or `in`),
`value`}, `edition` (a date field: its latest value is `source.edition`)}, `blocks` {`layer` (rows
per licence and block), `licence` (join key, equal to the licence layer's `join` field), `join`,
`block` (key into the block layer)}, `block_layer` {`layer`, `id`, `name`}, `tolerance_m`,
`decimals`, `source` {`name`, `url`, `licence`, `credit`}. Every layer is read whole by the
verifier's `layers.export_layer` (E35: paging, id list, edit date, the 50,000 cap) through an
injected `get`; the filter is applied to the whole read (616 is 1,813 rows; BLM's server-side
filter before paging is slice 3's change, F19). Output: area/1 unchanged (`blocks` and `country`
already in E46's feature), one feature per current licence, `blocks` naturally sorted.

**Guards** (each: the committed file stays byte-identical, exit 1, the finding printed and in the
summary): no current licence; an HTTP or paging failure (`Incomplete`, `NotWhole`); more than a
fifth of the committed licences missing from the read (covers both a count that falls and the same
count with other ids); a missing or repeated id or name; the filter's field absent from the layer;
a licence without block rows, a block row of no current licence, a block id absent from the block
layer or named twice differently; a layer not in WGS84; a geometry that is not a valid polygon after
simplification (area/1 and `geometry_problems`). `osd validate` refuses a licence file whose
`source.url` or `source.credit` is not written in `areas/SOURCES.md` (binds geometry to the terms,
F15). An unchanged read rewrites nothing (inbox note 2).

**The count and the row.** E46's count is unchanged: `kind: licence` is counted when a file exists.
`osd build` adds `records[].blocks` (the union of the block names of the record's licences, natural
order) when the record sits in 1 to 25 licences; above 25 it has none and the row shows the length
of `areas.licence` (F9).

**The date on the page** (supervisor, answer 2): `retrieved` is the date of the read that produced the
content, so the surface PR writes "Licences: Sodir, as of <date>", never "read <date>".

**The schedule.** `.github/workflows/areas.yml`: weekly cron (Monday 05:17 UTC), dispatch (input
`dry`, default true) and pull requests touching the workflow or `areas/licence/*.yaml` (always dry:
acceptance 7 on this pull request). Permissions `contents: write`, `pull-requests: write`,
`issues: write`; GitHub calls: `git push` of branch `areas-read` only, `gh pr create|edit` for
"Licences read <date>", `gh issue comment` on "Licences: <CC> read refused" (created once). Never
main. `make check` never runs it or `osd areas read` (test).

| Acceptance | Test (`tests/test_areas_read.py` unless named) |
|---|---|
| 2 golden file, pagination, one feature per licence, blocks sorted | `test_read_writes_the_golden_file_across_pages`, `test_relinquished_licence_is_not_read` |
| 3 empty, failed, shrunken reads | `test_empty_read_leaves_the_file`, `test_http_error_leaves_the_file`, `test_a_fifth_missing_is_read`, `test_more_than_a_fifth_missing_is_refused`, `test_same_count_other_ids_is_refused` |
| 3, F14 guards | `test_refused_reads_leave_the_file` (8 cases), `test_validate_refuses_a_licence_file_not_in_sources_md`, `test_unchanged_read_leaves_the_file` |
| 4 the count, blocks, 26 licences | `test_licence_holding_a_well_is_written_and_the_other_not`, `test_record_blocks_are_its_licences_blocks`, `test_26_licences_give_no_block_list` |
| 5 real numbers | `test_real_licences_hold_datasets` (full build), numbers in the PR body |
| 7 the workflow | `test_workflow_never_pushes_main_and_states_its_permissions`, `test_pr_and_issue_texts`; a dry run on this pull request |
| 8 offline, size | `test_check_never_reads_regulators`, `test_real_licence_file_under_5_mb`; `make check` timed |

Mutations (shown in the PR): each guard removed in turn makes its test fail. Time added to
`make check`: the fixture tests (no network, about a second) and the licence kind in the real
build's count (measured, stated in the PR).

## Slice 3: the United States offshore (BOEM), 25 Nov 2026

**Read.** BOEM `MMC_Layers` MapServer 15 "BOEM Oil and Gas Leases": 1,875 rows, one per lease, NAD83
geographic (wkid 4269), `maxRecordCount` 10,000. Statuses PRIMRY 1,110, UNIT 450, PROD 260, DSO 11, SOP 7,
OPERNS 3 and RENACV 34 (renewable-energy leases, no mineral type). The block is on the lease row (`ACLABS`,
e.g. "SM127", "HIA 384"); 80 lease numbers start with a blank (" 00016"). Robots: 404 (allows).

**Contract changes, small.** `blocks: {field}` names the block on the licence row (no join layer); `wkid`
names the served geographic CRS (4326 default, 4269 allowed: NAD83 lies within 2 m of WGS84, below the
100 m simplification), and the layer must serve exactly it. Ids and names are trimmed; inner spaces in an
id become "-". `current` for BOEM: `LEASE_STATUS_CD in [PROD, PRIMRY, UNIT, SOP, DSO, OPERNS]`.

**BLM is a finding, not drawn.** MLRS oil and gas leases: 466,838 cases, 32,406 `Authorized`. A sample
page of 2,000 Authorized cases (38 MB served) simplified at 100 m measures 754 bytes a lease: about 24 MB
for all, over the 5 MB stop rule, and a weekly read would move about 600 MB. Drawing only BLM leases that
hold a dataset would make the read depend on the catalogue; that is a decision for a later charter.

| Acceptance | Test |
|---|---|
| 2 golden BOEM file, pages, blank-prefixed id | `test_boem_read_writes_the_golden_file` |
| current filter (`in`) | `test_boem_renewable_lease_is_not_read` |
| 3 guards | `test_boem_refused_reads_leave_the_file` (no block on the row; served WGS84 while NAD83 is named), `test_config_refuses_a_projected_wkid` |
| 5, 8 real file, sizes | `test_real_us_file_under_5_mb_and_valid` (also: all licence files under 10 MB) |

## J13: Licences on /shop.html, and the licences out of the first load (26 Nov 2026)

**The switch.** The kinds are those with an index file in `files.txt`; Licences is the fourth part when
`areas-licence.json` exists (none without a licence file: E48's test of three parts stands). A click on a
licence filters the list to its `ids`, as for basins. While Licences are drawn the row names the blocks of the
dataset's licences (`records[].blocks`, at most four and "+N"), else "in N licences"; the names hide when
another kind is drawn. The attribution, per licence source whose areas are drawn: "Licences: <regulator>,
as of <retrieved>." then the credit line word for word; <regulator> is the abbreviation in brackets in
`source.name` (Sodir, BOEM, NSTA). Never "read" (supervisor, answer 2).

**The first load.** The build writes, beside `areas.json` (unchanged, area/1 `#/$defs/index`), one file a
kind, `areas-<kind>.json` = `{version, kind, sources, areas}`, the kind's entry of `areas.json` as it is
(`osd.areas.kind_index`; test: equal to `areas.json`'s entry, one file a kind). The page reads
`areas-country.json` (it places records without a box) and the drawn kind's at the first load, another
kind's when it is chosen; it no longer reads `areas.json`. No schema change: a file is added, the contract
file keeps its shape and content.

| Acceptance | Test (`tests/site/shop.test.mjs` unless named) |
|---|---|
| 6 the switch, the click, the row's blocks, the attribution with "as of" | `J13 switches to Licences: ...` (fixture build with `licence/xa.geojson`) |
| 6 no Licences part without licence data | `J8 switches Countries / Provinces / Basins: ...` (three parts) |
| the first load holds no licence index; bytes before and after | `budget: the first load ...` (real catalogue); numbers in the PR |
| the per-kind files | `tests/test_areas_read.py::test_each_kind_has_its_own_index_file_equal_to_areas_json` |

## United Kingdom: NSTA, non-commercial (OSD-D38), 29 Nov 2026

**Read.** NSTA ArcGIS Online, "UKCS offshore petroleum licence blocks WGS84" and "England onshore petroleum
licence blocks WGS84" FeatureServer/0. Both are under the same NSTA User Agreement (June 2023), so England is
read too. There is one row per licence and block (698 + 193 rows, 345 + 75 licences, all `LICSTATUS` Extant).
The licence is `LICREF`, the block is `BLOCKREF` on the row, and `edition` is the latest `BLCKSTRTDT` of the licence's
rows.

**Contract changes, small (schema unchanged).**
- `service` may be a list of addresses, read in turn, but only with `blocks: {field}`.
- `licences.dissolve: true` dissolves the rows of one id within one service (`osd.areas.dissolve`: shared edges
  cancel after a split at T-junctions; the rest chains into rings).
- Without `dissolve`, a second row of the same id is refused as before.
- Refused, and the committed file is kept: the same id from two services; a block row without its block name; a
  block row without a polygon; rows whose boundary does not close ("its block rows do not dissolve").

**Scope.** `gb.geojson` is outside the CC0 dedication. The scope limit "non-commercial use only under the NSTA
User Agreement (June 2023); not for reuse in commercial products" is in `gb.yaml`, `SOURCES.md` and `README.md`.

| Acceptance | Test (`tests/test_areas_read.py`) |
|---|---|
| 2 golden NSTA file: two services, pages, block rows dissolved, T-junction, Surrendered left out | `test_nsta_read_dissolves_block_rows_into_the_golden_file` |
| 3 guards | `test_nsta_refused_reads_leave_the_file` (onshore not answering, a licence in both services, a block row without a name, rows that do not close), `test_rows_of_one_licence_without_dissolve_are_refused` |
| dissolve | `test_dissolve_cancels_shared_edges_and_splits_at_t_junctions` |
| 5 real numbers | `test_real_licences_hold_datasets` (full build: NO and GB hold datasets), numbers in `evidence/e51/slice-gb-read.md` |
| 8 real file, sizes, non-commercial | `test_real_gb_file_valid_non_commercial_and_all_under_10_mb` |
| 7 the workflow reads `no us gb` | `test_workflow_never_pushes_main_and_states_its_permissions`; a dry run on this pull request |
