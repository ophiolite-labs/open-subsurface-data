# E57 evidence: Sodir's words on depth, the test case on the real data, the format measurement

Read 2 Dec 2026 by the E57 lane, by hand, outside the gate. Six requests to `factpages.sodir.no` with a
generic client name; `factpages.sodir.no/robots.txt` does not exist (404) and `www.sodir.no/robots.txt`
disallows only `/EPiServer/` and `/Util/`; terms NLOD 2.0 (records/sodir/factpages.yaml; evidence/e51/terms.md).
The downloaded files were kept outside the repository, read as text with `python3 -I`, never executed, and
deleted once these numbers were written. Only numbers and quoted words are here.

| file | address | bytes | sha256 |
|---|---|---|---|
| strat_litho_wellbore (CSV) | `https://factpages.sodir.no/public?/Factpages/external/tableview/strat_litho_wellbore&rs:Command=Render&rc:Toolbar=false&rc:Parameters=f&IpAddress=not_used&CultureCode=en&rs:Format=CSV&Top100=false` | 3,347,281 | `383f16ee2993d613033ff5691c11ad82815e2ef79c8978cedc322edfa881dbbc` |
| strat_litho_overview (CSV) | the same with `strat_litho_overview` | 518,176 | `8723650249747a64be96ab1e90b6179f436f83441e51d96b54ec9ee9e483b2b6` |

## 1. Sodir's own words on the depth of the formation tops

FactPages, Stratigraphy, Attributes, `https://factpages.sodir.no/en/strat/Attributes`, sub level "Wellbore",
read 2 Dec 2026:

> **Top depth [m]** (lsuTopDepth): "Measured length along the wellbore from kelly bushing to start of
> lithostratigraphic unit. Always the group/formation/member which the bit goes into. Note that in some
> situations, for example highly deviated wells, faults, drilling beyond salt walls, this might not be a true
> stratigraphic top. The start of a unit will be its stratigraphic base when drilled from underneath. In case
> of intercalating formations several top depths may occur for the same formation designating the top depths
> of the sub-packages. For some intervals in some wells only groups are interpreted and no formation tops have
> been assigned. Members have been assigned only near the type well area. [...] Norwegian Offshore Directorate
> interpretations. May be subject to changes."
>
> **Bottom depth [m]** (lsuBottomDepth): "Depth in meters to the bottom of the lithostratigraphic unit."
>
> **Level** (lsuLevel): "Indicates the level of the unit. Legal values: GROUP, FORMATION, MEMBER."

Wellbore page, `https://factpages.sodir.no/en/wellbore/PageView/Exploration/All/1382`, table
"Lithostratigraphy": column header "Top depth [mMD RKB]".

Stratigraphy page, `https://factpages.sodir.no/en/strat`: "Core intervals refer to the drillers depth, while
lithostratigraphic tops refer to the loggers depth." and "So far approximately 1100 released wells – mostly
exploration wells – are included".

**What the contract carries for Sodir:** top: `measured depth`, `kelly bushing`, `m` (stated). Bottom: `m`,
measure `not stated`, reference `not stated` (the bottom's words give the unit only). Nothing is inferred
from the numbers. Two further facts from the words, both in the contract: one unit may have several tops in
one well (1,778 well/unit pairs in the table do), and the table has a fourth level word, `SUBGROUP` (5 rows,
3 units), which the attribute text does not list: `level` is the publisher's word, an open string.

## 2. The test case on the real data

`python3 -I testcase.py outlines/sodir__factpages.geojson areas/licence/no.geojson <strat_litho_wellbore.csv> <strat_litho_overview.csv>`
(standard library; even-odd point in shape over the licence's own rings; the H7 rule: the well's own point).

| | |
|---|---|
| Sodir register points, kind wellbore (outline at `ad9d4a8`) | 9,805 |
| inside PL 046 (`NO:21156`, areas/licence/no.geojson, edition 2026-11-27) | **114** |
| of those with any published top | 23 |
| of those with no published top | 91 |
| reached HUGIN FM (unit 69, FORMATION) | **17** |
| the same by exact unit, by hierarchy (unit or below), by name | 17 / 17 / 17 |
| units below HUGIN FM in Sodir's hierarchy | none |
| tops rows / wellbores with tops / unit names in tops / units in the overview | 41,587 / 2,062 / 177 / 183 |
| tops wellbores not among the register points | 0 |
| rows with no top / no bottom depth | 0 / 0 |
| level words in tops | FORMATION 28,222, GROUP 13,324, MEMBER 36, SUBGROUP 5 |
| units with a parent in the overview | 146 of 183 (33 groups and 4 formations without) |
| `datesyncNPD` of every row | 02.12.2026 |

The planner's **17 of 114** stands, with no difference. The 17: 15/9-1, 15/9-2, 15/9-3, 15/9-4, 15/9-5,
15/9-6, 15/9-7, 15/9-8, 15/9-11, 15/9-12, 15/9-13, 15/9-18, 15/9-19 A, 15/9-19 B, 15/9-19 SR, 15/9-19 SR2,
15/9-21 S (wellbores: sidetracks are their own rows). ask/1's sentence for it:
"Wells in licence PL 046 (NO:21156) with a published top of HUGIN FM or of a unit below it in Norwegian
Offshore Directorate (Sodir)'s hierarchy: 17 of 114. With published tops from Norwegian Offshore Directorate
(Sodir) that do not include it: 6. With no published tops from Norwegian Offshore Directorate (Sodir), so not
known: 91."

## 3. Format and engine (charter design 6)

`build_tables.py` (repository code for the area per well, `uv run python -I`) writes the three tables at real
size in the contract's row shape: 166,412 wells (every wellbore point of nine datasets, with country, province,
basin and licence by own point), 41,587 tops, 183 units. `measure.py` (a throwaway virtual environment outside
the repository with `duckdb` 2.0.1; nothing added to pyproject.toml or uv.lock) writes ten times that (ids
suffixed) and times a fresh process per run (start, import, read, answer the test case), median of five, on
the controller (ophiolite-epic-01), files in the page cache. Both scales give the right answer (17 of 114;
170 of 1,140).

| format, engine | bytes (3 tables) | answer, s | bytes x10 | answer x10, s |
|---|---:|---:|---:|---:|
| CSV, Python `csv` | 38,762,268 | 0.77 | 391,248,933 | 7.25 |
| CSV gzip, Python `csv` + `gzip` | 3,962,829 | 0.86 | 39,947,729 | 8.34 |
| NDJSON, Python `json` | 69,753,963 | 0.86 | 701,026,095 | 7.86 |
| NDJSON gzip, Python `json` + `gzip` | 4,303,825 | 0.98 | 43,001,914 | 9.36 |
| CSV, DuckDB | 38,762,268 | 0.30 | 391,248,933 | 0.42 |
| CSV gzip, DuckDB | 3,962,829 | 0.53 | 39,947,729 | 1.35 |
| Parquet (zstd), DuckDB | 3,372,652 | 0.18 | 33,355,014 | 0.21 |

Python start alone 0.017 s; `import duckdb` alone 0.118 s. Installed size: `duckdb` 2.0.1 wheel, 68 MB
(`_duckdb.abi3.so` 66 MB); the standard library: 0. DuckDB 2.0.1 needed the CSV dialect named
(`quote='"', escape='"'`): its sniffer refused a quoted name with a comma in `nd-dmr/wells`.

Browser, without a server of ours (E61; not measured here, the lane runs no browser): CSV gzip is read by
`fetch` and the browser's own `DecompressionStream('gzip')`, no library; Parquet needs a JavaScript reader
(a library such as hyparquet, or DuckDB-WASM), loaded by the page. Both can be served as static files.

**The choice (inbox `e57.md`, note 1):** the contract names CSV (RFC 4180, rules in the header schema) as the
form every table is published in, gzip-compressed for the real tables (`csv-gzip`); `parquet` is a named
second form a later lane may add beside it in the same header (`files[]`), not instead of it. Reason: no
dependency anywhere (the build that writes it, E58; the Python function; the browser), DuckDB reads the same
files in 0.53 s now and 1.35 s at ten times; Parquet is faster (0.18 s, 0.21 s) and 15 % smaller but needs
a 68 MB dependency in the build and a library in the page, which is E58's and E60's decision to take with
these numbers.
