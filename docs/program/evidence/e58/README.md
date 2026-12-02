# E58 evidence: the wells table from the real outlines (acceptance 5, not in the gate)

Run 2 Dec 2026 on the controller (ophiolite-epic-01, 16 cores, load average 7 to 10 from other lanes), branch
`e58-wells-as-a-table` on main `3b9b434`, no network, nothing fetched. Output kept outside the repository and
deleted after these numbers were written.

`uv run python docs/program/evidence/e58/real_table.py <dir>`: `osd.tables.write_wells` over every committed
record and outline, a fresh point cache (cold), then again with it (warm).

**The day read.** The outlines do not record the day their inputs were read (outline/3), so the product writes
no table today (inbox `e58.md`, note 1). This run passes option B of that note, the committer day of the outline
file's last change, so that every other number is known now; the days in the table below are that rule's, not
a recorded fact.

## Numbers

| | |
|---|---|
| rows | 166,412 (every well point of nine outlines; none merged, none left out) |
| `wells.csv.gz` | 3,551,984 bytes (stop rule: 8 MB); 31,986,474 bytes of CSV inside |
| `wells.json` (header) | 242,928 bytes (most of it `area_names`: every area of every kind) |
| `write_wells`, cold (no point cached) | 14.8 s (665,648 lookups: 166,412 points x 4 kinds); stop rule 20 s |
| `write_wells`, warm (everything cached) | 8.4 s (0 lookups) |
| warm, by part (profile) | outlines read and parsed 1.5 s, cached answers and area files 1.1 s, `check_rows` 2.9 s, CSV 1.2 s, gzip 0.8 s, header with area names 0.9 s |
| cold and warm output | byte-identical |
| wells with `licence_area` NO:21156 (PL 046) | **114**, as E57's test case |

| source | outline well points | rows | read (option B) | row_is |
|---|---:|---:|---|---|
| bcer/well-surface-holes-permitted | 34,431 | 34,431 | 2026-10-24 | a permitted well surface hole |
| nd-dmr/wells | 44,022 | 44,022 | 2026-10-28 | a well of the register |
| nlog/nlog | 6,738 | 6,738 | 2026-10-23 | a borehole of the register |
| nzpam/petroleum-wells | 1,302 | 1,302 | 2026-10-23 | a well of the register |
| sgc/banco-informacion-petrolera-pozos | 25,013 | 25,013 | 2026-10-24 | a well of the register |
| sgudds/register-geotermalnych-vrtov | 307 | 307 | 2026-10-23 | a borehole of the register |
| sodir/factpages | 9,805 | 9,805 | 2026-10-23 | a wellbore of Sodir's register; each sidetrack its own row |
| ut-dogm/oil-gas-wells | 40,423 | 40,423 | 2026-10-28 | a well of the register |
| wa-demirs/petroleum-wells | 4,371 | 4,371 | 2026-10-28 | a well of the register |

Validation: whole-row jsonschema over 166,412 rows would take about 18 s (110 us a row, measured);
`check_rows` validates each distinct value of each column against its property (with the same FormatChecker)
and compares every row's keys, 2.9 s; the tests show it agrees with whole-row validation on the fixture and on
eleven broken tables.

## The E57 reference answerer over the real table

`tests/fixtures/ask/reference.py` (`read_table`, sha256 and row count checked, then `answer`), the wells table
only (tops and units are E59's, so empty here):

```
ask=wells_in_area&area_kind=licence&area=NO:21156&count_only=true
refused: null   counts: in_scope 114, matched 114, left_out_by_terms 0
sentence: "Wells in licence PL 046 (NO:21156): 114."
tables: wells/1 built 2026-12-02, nine sources with their read days
```

## Mutations

`uv run python docs/program/evidence/e58/mutations.py`: each patch applied to `src/osd/areas.py` or
`src/osd/tables.py`, the E58 tests run, the file restored. All 13 killed:

```
killed  M1 box test in place of the exact test
killed  M2 first match only
killed  M3 a record's areas copied to its wells
killed  M4 edge closed instead of half-open
killed  M5 a record without an outline gives its box middle
killed  M6 cache ignores the area files
killed  M7 cache key not the outline's digest
killed  M8 rows not sorted
killed  M9 gzip with a time stamp
killed  M10 a day not recorded written anyway
killed  M11 check_rows skips a column
killed  M12 duplicate well accepted
killed  M13 a point lookup not cached
```
