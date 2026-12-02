# E57 strategy: Ask, the contract (wells/1, tops/1, units/1, ask/1)

Charter `E57-ask-the-contract.md`; family `ASK-family.md`; OSD-D47. Written 2 Dec 2026 on `ad9d4a8`
(branch base); main has since moved to `89852a4` (charters only, no code this lane reads). Evidence in
`docs/program/evidence/e57/` (README there holds the numbers and the quotes).

## 1. What the code gives today (verified)

- Well points exist only as outline features: `outlines/<record>.geojson`, `geometry.type == "Point"`,
  `properties.kind == "wellbore"`, `feature_id` = `<record-id>#[<scope>/]<publisher id>` (pattern in
  `schema/outline.schema.json` `feature_id`), `name` and `publisher_id` verbatim from the register.
  9 datasets, 166,412 points on `ad9d4a8` (sodir/factpages 9,805; nd-dmr/wells 44,022; ut-dogm/oil-gas-wells
  40,423; bcer/well-surface-holes-permitted 34,431; sgc/banco-informacion-petrolera-pozos 25,013; nlog/nlog
  6,738; wa-demirs/petroleum-wells 4,371; nzpam/petroleum-wells 1,302; sgudds/register-geotermalnych-vrtov 307).
- Areas: `src/osd/areas.py` counts per *dataset*, never per point. `KindIndex.candidates(...)` +
  `Part.contains(x, y)` (areas.py:317-370) is a point-in-shape that E58 can call per well. Area ids
  (areas/1, `schema/area.schema.json` allOf): country `^[A-Z]{2}$`, province
  `^([A-Z]{2}-[A-Z0-9]{1,3}|[A-Z]{3}-[0-9]+)$`, basin `^usgs-[0-9]+$`, licence `^[A-Z]{2}:\S+$`.
  OWN_SHAPE (areas.py:43, H7): country and licence only from the record's own features. Per well there is no
  box middle at all: a well row has its own point, so every kind is "own point" in these tables.
  PL 046 = `NO:21156` in `areas/licence/no.geojson` (blocks 15/8, 15/9).
- No tops are read. No Ask engine, no MCP code, no Parquet or DuckDB code; `pyproject.toml` unchanged by this
  lane. (E49 has `Dataset.tables()` and a CSV reader for a dataset's own files, `src/osd/api.py:81`,
  `src/osd/readers.py:70`: retrieval of a publisher's files, not a catalogue table; E57 does not use it.)
- Schema tests load a schema with `Draft202012Validator(..., format_checker=FormatChecker())`
  (`tests/test_schema.py:31`); no test globs `schema/*.json`, so four new files touch no old test.

## 2. What "well" is, per publisher

A wells row is one register point of kind `wellbore` as the outline holds it; its id is the outline's
`feature_id`, its `name` and `publisher_id` verbatim. What the point denotes is the publisher's:

| source | the publisher's row | example id |
|---|---|---|
| sodir/factpages | a wellbore (each sidetrack its own row: 15/9-19 A, 15/9-19 SR) | `sodir/factpages#wellbore/10` |
| nd-dmr/wells, ut-dogm/oil-gas-wells, nzpam/petroleum-wells, wa-demirs/petroleum-wells, sgc/banco-informacion-petrolera-pozos | a well (register "wells"/"pozos") | `nd-dmr/wells#1` |
| bcer/well-surface-holes-permitted | a permitted well surface hole | `bcer/well-surface-holes-permitted#124977788` |
| nlog/nlog, sgudds/register-geotermalnych-vrtov | a borehole | `nlog/nlog#A05-01` |

The answer's word is "wells" for all; the header document states per source what one row is
(`row_is`), so an answer over Sodir counts wellbores and says so in the table list.

## 3. Depth is a publisher fact (Sodir, read 2 Dec 2026)

Sodir, FactPages, Stratigraphy, Attributes (`https://factpages.sodir.no/en/strat/Attributes`), sub level
Wellbore: lsuTopDepth "Top depth [m]: Measured length along the wellbore from kelly bushing to start of
lithostratigraphic unit. Always the group/formation/member which the bit goes into. ..." ; lsuBottomDepth
"Bottom depth [m]: Depth in meters to the bottom of the lithostratigraphic unit." Wellbore page header
(`/en/wellbore/PageView/Exploration/All/1382`): "Top depth [mMD RKB]". Stratigraphy page
(`/en/strat`): "lithostratigraphic tops refer to the loggers depth".

So for Sodir: top = measured depth, from the kelly bushing, metres (stated); bottom = metres, measure and
reference **not stated**. The rows carry exactly that (per depth, not per row pair), and the answer says it.
Sodir also states several tops may exist for one unit in one wellbore (intercalation; 1,778 such
well/unit pairs) and that a unit drilled from below has its base as "top": the contract allows repeated
(well, unit) rows and the answer lists every matching top.

## 4. The four schemas

All JSON Schema 2020-12, `$id` `https://open-subsurface-data.org/schema/<name>/1`. Each table schema
describes **one row** (root) and its **header document** (`$defs/header`). Cross-table rules JSON Schema
cannot state are written in the root as an annotation `x-osd-references` (ignored by validators, read by the
test helper that is the executable contract; E58/E59 build checks use the same reading).

### Common row columns (all three tables)
`source` dataset id (record id pattern); `licence` (the record's SPDX id, else its licence name, verbatim;
min 1); `read` (date the publisher's file was read, `YYYY-MM-DD`). Each required: a row without them is
refused (acceptance 1).

### wells/1 row
`well` (feature_id pattern), `name` (string, may be empty: some registers have none), `publisher_id`
(string), `source`, `lon` (-180..180), `lat` (-90..90), `country`, `province`, `basin`, `licence_area`
(arrays of area ids, each with its areas/1 kind pattern, unique, sorted; may be empty), `licence`, `read`.
`additionalProperties: false`. The data licence is `licence`; the licence *area* is `licence_area`
(charter's "licence (area ids)").

### tops/1 row
`well` (references wells.well), `publisher` (slug), `unit` (the publisher's unit identifier, string),
`unit_name` (verbatim), `level` (the publisher's rank word verbatim, e.g. FORMATION, SUBGROUP: Sodir's table
has SUBGROUP though its attribute text lists three legal values, so this is an open string), `top`,
`bottom` (numbers or null), `length_unit` (`m`, `ft`, `not stated`), `top_measure`, `bottom_measure`
(closed list: `measured depth`, `true vertical depth`, `true vertical depth subsea`, `not stated`),
`top_reference`, `bottom_reference` (closed list: `kelly bushing`, `rotary table`, `drill floor`,
`mean sea level`, `ground level`, `sea floor`, `not stated`), `source`, `licence`, `read`.
References: (publisher, unit) in units; well in wells.

### units/1 row
`publisher` (slug), `unit` (identifier), `name` (verbatim), `level` (verbatim), `parent` (identifier or
null), `source`, `licence`, `read`. Key (publisher, unit); `parent` references (publisher, unit) of the same
publisher. No column names another publisher's unit: nothing is equated across publishers.

### Header document (one per table: `wells.json`, `tops.json`, `units.json`)
`version` (`wells/1` ...), `built` (date), `rows` (int), `files[]` {`file` (a name, relative, no `/`),
`format` (`csv`, `csv-gzip`, `parquet`), `bytes`, `sha256` of the bytes as served}: one or more encodings of
the same rows, at least one `csv` or `csv-gzip` (the schema's `contains`); `sources[]` {`source`, `publisher`,
`publisher_name`, `row_is`, `inputs[]` {`url`, `read`, `sha256`}, `licence`, `rows`}; `licences{}` {id:
{`name`, `url`, `statement`}}. tops adds per source `depth_words[]` (the publisher's quoted words with
address and day read, section 3); units adds per source `hierarchy` (true when the table gives parents);
wells adds `area_names` {kind: {id: name}} for every areas/1 area at build (so an empty area answers 0 and an
id that is no area is refused; the sentence says "PL 046", not only "NO:21156").

CSV rules (in the header schema's `format` description): RFC 4180, UTF-8 without BOM, CRLF, one header row of
the row schema's property names in schema order; a list cell is its items joined by one space (area ids hold
no space), empty for an empty list; a number cell is a JSON number literal; an empty cell is null where the
column allows null, else the empty string. Retrieval (OSD-D47): a reader fetches `<location>/<table>.json`,
then only files it names, checks `bytes` and `sha256` before reading a row, and checks the columns and the row
count against the header; it reads nothing else. The location is a directory or a URL root, the caller's.

### ask/1
`$defs/question`: `oneOf` four named questions, every argument required, `additionalProperties: false`:

| `ask` | arguments |
|---|---|
| `wells_in_area` | `area_kind` (areas/1 kind), `area` (id), `count_only` (bool) |
| `wells_reached_unit` | `publisher`, `unit`, `count_only` |
| `wells_in_area_reached_unit` | `area_kind`, `area`, `publisher`, `unit`, `count_only` |
| `units_met_by_well` | `well`, `count_only` |

"Counts of each" = the same question with `count_only: true` (rows empty, everything else equal).
Free text is not a question; an assistant maps words to one of these (e.g. "Hugin" to `sodir`/`69` from
units).

Canonical question: the JSON object, keys sorted, `separators=(",", ":")`, UTF-8, no ASCII escaping.
Address form (E61 reads it after `#`): `ask=<name>` then each argument in the table's order as
`&<arg>=<value>`, value percent-encoded with only RFC 3986 unreserved characters and `:` `/` left as is
(`urllib.parse.quote(v, safe=":/")`), booleans `true`/`false`. Example:
`ask=wells_in_area_reached_unit&area_kind=licence&area=NO:21156&publisher=sodir&unit=69&count_only=false`.
Round trip: parse(address(q)) == q for every golden question (acceptance 2).

`$defs/answer`: `version` `ask/1`; `question`; `address`; `refused` (null or one of `unknown area`,
`unknown unit`, `unknown well`, `withheld by terms`); `rule` (null, `unit or below`, `exactly the unit`); `counts` {`in_scope`,
`matched`, `with_publisher_tops`, `without_publisher_tops`, `left_out_by_terms`} (integers or null, by
question, table below); `sentence`; `depth` (sentence or null); `rows`; `tables[]` {`table`, `built`,
`sources[]` {`source`, `read`}}. Canonical answer: as the canonical question, plus a final newline; rows
sorted by `well` (code point order), tops inside a row and units_met rows by (`top`, nulls last; `publisher`;
`unit`).

Well rows: `well`, `name`, `publisher_id`, `source`, `licence`, `read`, `lon`, `lat`, `tops[]` (the matched
tops rows minus `well`, each with its own source, licence, read; empty for `wells_in_area`).

### "Reached" (charter design 3)
A well reached unit U of publisher P when it has a tops row of P whose unit is U or has U among its
ancestors by `parent` in P's units table. When P's units header says `hierarchy: false`, exactly U, and
`rule` = `exactly the unit` and the sentence says so. Sodir: `strat_litho_overview` gives
`lsuNpdidLithoStratParent` for 146 of 183 units (33 groups and 4 formations without parent) → `unit or below`.
Hugin Formation has no units below it, so the test case is the same under both rules (section 5).

### Counts and sentences (charter design 4; exact forms, `{}` filled, integers unformatted)

| ask | in_scope | matched | with / without publisher tops |
|---|---|---|---|
| wells_in_area | wells in the area | = in_scope | null / null |
| wells_reached_unit | wells with any top of P | reached | = in_scope / null |
| wells_in_area_reached_unit | wells in the area | reached | wells in area with a top of P, not reached / wells in area with no top of P |
| units_met_by_well | 1 | tops rows of the well | null / null |

Number words are avoided on purpose: every count follows a colon, so "1" never needs a singular.

- wells_in_area: `Wells in {kind} {area_name} ({area}): {n}.`
- wells_reached_unit: `Wells with a published top of {unit_name}{rule_words}: {m} of the {t} wells with published tops from {P}.`
- wells_in_area_reached_unit: `Wells in {kind} {area_name} ({area}) with a published top of {unit_name}{rule_words}: {m} of {n}. With published tops from {P} that do not include it: {x}. With no published tops from {P}, so not known: {y}.`
- units_met_by_well: `Published tops of {name or publisher_id} ({well}): {m}, from {P, P2}.` or `Published tops of {...} ({well}): none, so which units it met is not known.`
- `rule_words`: ` or of a unit below it in {P}'s hierarchy` or ` (exactly this unit: {P} gives no hierarchy)`.
- When `left_out_by_terms` > 0 the sentence ends ` Rows left out by terms: {k}.`
- `depth`, per publisher of the matched tops, top then bottom: `Top depths from {P}: measure {measure}, reference {reference}, unit {length_unit}.`
  (the closed-list words, `not stated` included); `... stated per row.` when the rows of one publisher differ.
- Refused: `Not in the tables: {area|unit|well} {value}.` or `Withheld by terms: what the question names.`;
  counts null; rows empty. `{P}` is the publisher's name from the units header.

"No published top" is never "did not reach": the `y` clause says "not known".

### Terms (design 5, acceptance 4)
The answerer takes `withhold`: a set of licence values (empty locally). Rows of any table whose `licence` is
in it are removed before answering; counts and sentence are over what remains. `left_out_by_terms` = rows the
answer lists without the filter and not with it: top-level rows, plus tops inside a well row that stays
(a well whose only matching top is withheld moves to "not known" and counts 1). Refusal precedence: a question
naming something not in the tables at all is `unknown ...`; one whose named area, unit or well only the filter
removes is `withheld by terms`, and every row the unfiltered answer lists is counted. Headers are not
filtered: `tables` names every source read. The location of the tables is an argument (a directory path or URL
root, resolved by the caller, never echoed into the answer).

## 5. The test case on the real data

`evidence/e57/testcase.py` (standard library, `python3 -I`): 114 Sodir wellbore points inside NO:21156
(even-odd, own point only), 23 of them with published tops, 91 without; **17** reached HUGIN FM (unit 69,
FORMATION, no units below it), the same 17 by exact id, by hierarchy and by name. 41,587 tops rows, 2,062
wellbores, 177 unit names in tops, 183 units in `strat_litho_overview`; every tops wellbore is a register
point. The planner's 17 of 114 stands; the sentence adds "6 have published tops from Sodir without it. 91
have no published tops from Sodir: whether they reached it is not known."

## 6. Format and engine (charter design 6)

Measured by `evidence/e57/build_tables.py` and `measure.py`; table in the evidence README. Real size: CSV gzip
4.0 MB, 0.86 s (stdlib) / 0.53 s (DuckDB); Parquet 3.4 MB, 0.18 s (DuckDB). Ten times: CSV gzip 8.3 s / 1.35 s;
Parquet 0.21 s. DuckDB installs 68 MB. **Choice (inbox `e57.md` note 1, default continued on):** the tables are
published as CSV, gzip for the real ones; Parquet is a named second form a later lane may list beside it in
`files[]` without a new version. No dependency in the build, the Python function or the page; the engine
(stdlib or DuckDB) is E60's to choose on these numbers. Fixtures are plain `csv` so they read in review.

## 7. Commits (one PR, squash)

1. Strategy, evidence scripts and README (this file). Test: none (docs).
2. `schema/units.schema.json`, `tops.schema.json`, `wells.schema.json`, the fixtures under
   `tests/fixtures/ask/` and `tests/test_ask_contract.py` part 1: each schema compiles, has a versioned `$id`,
   validates every fixture row and header, cross-table references hold (helper `check_tables`), and the
   mutations of acceptance 1 are refused.
3. `schema/ask.schema.json`, the reference answerer (`tests/fixtures/ask/reference.py`, a test helper inside the
   claim, loaded by path; E60 can load it the same way), the golden
   answers `tests/fixtures/ask/golden/*.json`; test part 2: every golden question validates, round-trips its
   address, and the answerer's canonical output equals the golden bytes; answers validate against
   `#/$defs/answer`; every golden's counts asserted by hand (not by the answerer); denominator sentence
   (acceptance 3); terms filter (acceptance 4). Acceptance 6 is the diff: `schema/` gains four files and
   changes none; every existing test passes unchanged.
4. Codex review dispositions (strategy edits).

## 8. Fixture

Fixture licence `ZZ:9046` "PL 9046" (country ZZ is not a Natural Earth code; patterns only). Two publishers:
`fixa` (hierarchy: group > formation > member, licence `NLOD-2.0`) and `fixb` (no hierarchy, licence
`fixture-noncommercial`, the one a filter withholds). Twelve wells: reached by the unit itself (twice, an
intercalated unit), reached by a member only, tops without the unit, no tops, a `fixb` well in the area with
a same-named unit of `fixb` (never matched: not equated), wells outside the area with the unit, a well in two
licences, a well whose tops are withheld but its row is not, a well whose row is withheld.

## 9. Mutations (each turned a test red when applied by hand; named in the PR)

Data mutations are parametrized tests (`test_mutations_are_refused`): M1 tops.well not in wells; M1b tops
(publisher, unit) not in units; M1c a parent outside its publisher; M2 each of source, licence, read missing
from each table, and an empty licence; M3 a top measure / bottom reference outside the closed list; M4 a
licence, basin, country id outside its areas/1 pattern; a duplicate well id; M11 a unit its own ancestor;
M12 a file whose bytes, row count or column order differ from its header (`test_reader_refuses_...`).
Code and schema mutations applied by hand to the answerer or schemas, each red: M5 hierarchy ignored; M6/M14
"no published tops" folded into "without it" (also a test that monkeypatches it); M7 filter not applied; M7b
filter not counted; M8 `#` left raw in the address; M9 a cross-publisher name match; M10 canonical separators;
M13 sha256 not checked; M15 "withheld by terms" reported as unknown; S-M1 a reference dropped from
`x-osd-references`; S-M2 `licence` optional in each table schema; S-M3 an open measure; S-M4 an open
licence-area pattern; the header's "at least one CSV" dropped. Address: missing, repeated, unknown,
out-of-order arguments, an unknown question and a non-boolean `count_only` are refused.

## 10. Codex round (one, 2 Dec 2026): dispositions

Review `E57-ask-the-contract-CODEX-REVIEW.md` (log `.log`): REWORK, F1-F12. None changes the charter's design.

- F1 (E49 tables/reader exist) — **taken**: section 1 says what they are and that E57 does not use them.
- F2 (README missing) — **taken**: written after the measurement finished.
- F3 (format not a contract) — **taken**: `files[]`, three named formats, CSV rules in the schema, at least one
  CSV per table; the choice in section 6.
- F4 (publisher/unit under-keyed) — **taken as a rule**: the publisher slug is the catalogue's publisher
  directory (one per publisher), (publisher, unit) is one namespace across that publisher's sources, and a
  second naming system of the same publisher prefixes its identifiers (units/1 `publisher` description).
  Adding `source` to the key would split one publisher's names when it publishes them in two files.
- F5 (answer rows not specified) — **taken**: ask/1 `$defs` `well_row`, `top_row`, `counts`, `tables`, `depth`,
  all required with types; every golden validates.
- F6 (terms ambiguous) — **taken**: section 4 Terms; nested tops counted; `withheld by terms` refusal; goldens 14,
  15, 16.
- F7 (URL-root integrity) — **taken**: retrieval rule in the header schema; the reference reader checks bytes,
  sha256, columns and row count (M12, M13).
- F8 (golden tautology) — **taken**: `BY_HAND` asserts every golden's counts and refusals from the fixture by
  hand; the test case's rows, tops and depth sentence by hand.
- F9 (mutations) — **taken**: cycles (M11), dangling parent (M1c), header/file mismatch (M12), address
  malformations, terms outcomes. "Same slug, other source" is not a defect under F4's rule.
- F10 (hash all schemas) — **declined**: a hash lock in the gate would fail every later lane's legitimate
  kernel change. Acceptance 6 is shown by the PR's `git diff --name-status main -- schema/` (four `A` lines)
  and the unchanged suite.
- F11 (unclaimed `tests/ask_reference.py`) — **taken**: the helper is `tests/fixtures/ask/reference.py`.
- F12 (E63 may touch `schema/**`) — **noted to the inbox** (`e57.md` note 2): E57 adds four new files only;
  E63's claim is conditional and announced.
