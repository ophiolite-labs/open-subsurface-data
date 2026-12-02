# E59 strategy: Norway's tops on a schedule, published as tables

Charter `E59-norways-tops-on-a-schedule.md`; contracts `schema/tops.schema.json` (tops/1) and
`schema/units.schema.json` (units/1) and the E57 fixtures (`tests/fixtures/ask/tables/`); E57's evidence
(`docs/program/evidence/e57/README.md`); E51's reader and workflow as the pattern. Written 2 Dec 2026 on main
`f6f441a`.

## 1. The charter's Context checked against main (verified)

- **True.** `src/osd/tables.py` `write_wells` writes `tables/wells.csv.gz` and `wells.json`, and `build.py:160`
  calls it once. The well id is the outline `feature_id`. The Sodir outline (`outlines/sodir__factpages.geojson`)
  has 9,830 well points, each with `publisher_id` = Sodir's `wlbNpdidWellbore` (E57 `testcase.py`, line 6),
  e.g. `sodir/factpages#wellbore/10`, publisher_id `10`.
- **True.** Nothing reads the stratigraphy tables, and no file of tops is committed. `tops/` does not exist.
- **True.** E51's pattern: `osd areas read <cc>` (`cli.py` `cmd_areas_read`, `areas.read_to_file`, the guards
  `SHRINK`, `ReadRefused`, `areas.http_get`: generic client name `areas-reader/1`, robots.txt obeyed, pause and
  retry) and `.github/workflows/areas.yml`, tested in `tests/test_areas_read.py` (acceptance 7).
- **Already done.** `write_files_list` (`build.py:251`) already lists every file under `tables/` with its size and
  fingerprint. So the four new files need no change there, only a test that names them.
- **Charter vs contract, design 2.** The charter says a tops row without a well point is "counted in the
  header". The tops/1 header is `additionalProperties: false`, with no member for that count. And tops/1
  `x-osd-references.well` points the row at wells/1 `well`, so such a row cannot be written either. Because the
  schema does not change, this lane:
  - writes no such row;
  - counts it in the build's notice line and in the reading's derivation document;
  - lists it in the evidence.

  Inbox note 1 says so; the default is to continue that way. E57 found 0 such rows.

## 2. Design

### `tops/no/`: the committed reading (charter design 1)

- **`tops/no/wellbore.csv`**: Sodir's `strat_litho_wellbore`, only the columns the tables use, under the
  publisher's own names: `wlbName`, `wlbNpdidWellbore`, `lsuNpdidLithoStrat`, `lsuName`, `lsuLevel`,
  `lsuTopDepth`, `lsuBottomDepth`. Values are verbatim. The file is sorted by (`wlbNpdidWellbore` as a number,
  top depth as a number, `lsuNpdidLithoStrat`, then the whole row), so a re-read diffs by row.
- **`tops/no/overview.csv`**: `strat_litho_overview`, columns `lsuNpdidLithoStrat`, `lsuName`, `lsuLevel`,
  `lsuNpdidLithoStratParent`, sorted by id as a number.
- **Why a column subset.** Sodir's tables also carry `datesyncNPD`, the day of their daily sync (E57: one value,
  02.12.2026, on every row). Kept whole, every weekly read would change every row and open a pull request each
  week. The subset keeps a re-read silent unless a top changed. Size: E57's whole files are 3.35 MB + 0.52 MB.
  The subset is smaller, under the 6 MB stop; it is measured at the first reading.
- **`tops/no/reading.json`**, the derivation document:
  - `reader` (`no`), `source` (`sodir/factpages`), `publisher` (`sodir`);
  - `read` (the day);
  - `inputs` {wellbore, overview: url, bytes, sha256 of the bytes as served, rows};
  - `columns` kept;
  - `terms` (the record's licence, plus robots.txt as found on the day);
  - `depth_words` (Sodir's words with address and day, from E57);
  - `rows` per file.

  It is rewritten only when a CSV changes. A re-read that changes nothing leaves all three files as they were
  (the areas rule), so `read` stays the day the content committed was read.

### `src/osd/tops.py` (new): readers by country, guards, the file writer

- **`READERS = {"no": SODIR}`.** `SODIR` holds the Sodir rules: the two URLs (E57's addresses), the columns
  kept, the integer sort columns, the source record, the depth words (top: measured depth, kelly bushing, m;
  bottom: m, not stated, not stated; quoted with address and day) and `row_is`. Nothing Sodir-specific sits
  elsewhere (charter design 8).
- **`read_to_file(cc, get, today, tops_dir) -> summary`.** It fetches the two tables with `get` (injected in
  tests; in the product `tops.http_get`, the areas client with the generic client name, robots obeyed and recorded, one request at a time: F3) and
  parses them with `csv` from text (`utf-8-sig`, never executed). Then it applies the guards (charter design 4),
  each refusing with a sentence that names the file:
  - an empty body or no data row;
  - a kept column missing (names it);
  - a depth that is not a number, or empty where Sodir's words say every row has one (E57: 0 empty);
  - a table shrunk by more than `SHRINK = 0.2` (a fifth, the areas rule) against the committed rows.

  A refusal writes nothing. Otherwise it writes the CSVs and `reading.json` when the content changed. It returns
  {country, status written|unchanged|refused, before/after rows per file, wellbores, units, read, finding}.
- **`pr_text`, `issue_text`.** The workflow's texts, as in areas: the counts before and after; the refusal with
  the day the committed reading was read.

### `src/osd/tables.py`: tops and units writers (charter design 7)

- **`tops_rows(tops_dir, records, outlines_dir)`.** For each `tops/<cc>/reading.json` (sorted), the reader's rules
  turn the CSV rows into tops/1 and units/1 rows:
  - `well`: the outline feature whose `publisher_id` equals `wlbNpdidWellbore` (charter design 2; the join map
    comes from the source record's outline well points, `tables.well_points`);
  - `publisher`; `unit`, `unit_name`, `level` verbatim;
  - `top` and `bottom` as numbers: an integer text gives an int, otherwise a float; empty gives null;
  - the four depth words from the rules; `source`; `licence` (the record's, the E57 rule); `read` from
    `reading.json`.

  Units come from the overview: `parent` is the parent id, or null when empty. Rows are sorted: tops by (well,
  top, unit, bottom), units by (publisher, unit as a number where numeric). Several tops of one unit in one
  wellbore stay several rows (acceptance 3). Rows whose wellbore has no well point are counted and named, not
  written (section 1).
- **Validation, before writing.** `check_rows(rows, schema, key=...)` is generalised: a key per table (wells
  `well`; units `publisher, unit`; tops none), each checked unique. Then the cross references: every tops
  (publisher, unit) is in units, every units parent resolves, and every tops `well` is in the wells table's
  wells (the same outline map). A failure raises: nothing is written (stop rule: a real row that does not
  validate).
- **Headers.** tops/1 (with `depth_words`) and units/1 (with `hierarchy: true` when the overview has the parent
  column), `files` = one csv-gzip each, `licences` from the record. Writing uses the wells rules (CRLF, repr
  numbers, gzip mtime 0, level 9), so the output is byte-identical.
- **`write_tops(out_dir, records, built, tops_dir, outlines_dir, wells_written)`.** It writes
  `tables/{tops,units}.{csv.gz,json}` and removes an older set first. It writes nothing when there is no
  reading, and no tops when the wells table was not written (a tops row must point at a published well),
  printing a notice. Units are written whenever a reading exists.
- **The build line** (`build.py`): one call after `write_wells`, passing whether wells were written.
  `files.txt` is unchanged (it already lists `tables/*`). Every other output is byte-identical; the test is a
  build with and without the call, as E58's.
- **Cost.** E57: 41,587 rows and 183 units; parse, validate and gzip in about 1 to 2 s. No cache. The 10 s stop
  is measured cold and warm.

### `src/osd/cli.py`: `osd tops read <cc> [--tops DIR] [--summary DIR]`

The same shape as `areas read`: one line per country; exit 1 on a refusal. `--summary` writes `<cc>.json`,
`pr-title.txt`, `pr-body.md` and `issue-<cc>.md`.

### `.github/workflows/tops.yml` (charter design 5)

A copy of `areas.yml` in form:
- weekly cron (Tuesday, apart from areas' Monday) and `workflow_dispatch` (dry by default); a `pull_request`
  touching the workflow runs it dry;
- permissions `contents`, `pull-requests`, `issues` write;
- it runs `uv run osd tops read no --summary build/tops-read`;
- when `tops/` changed: it pushes the branch `tops-read` (never main) and comments the before/after counts on
  the standing issue "Tops read: open the pull request from branch tops-read". It creates that issue when absent
  (so no issue is needed beforehand; the PR body names it);
- on a refusal: it comments on "Tops: NO read refused";
- it never runs `gh pr create`.

### `AGENTS.md`, `CLAUDE.md` (charter design 6)

The network sentence gains: `osd tops read <cc>`, which reads the named regulator's public stratigraphy
tables into `tops/` (run by the `tops` workflow, which pushes the branch `tops-read` and comments on a
standing issue so that the supervisor opens the pull request, never main; or by a maintainer) (E59). The pull
request title names it.

## 3. Fixtures and tests

- **`tests/fixtures/tops/`**:
  - **`served/`**: the two tables as a publisher serves them, with extra columns (`datesyncNPD`) and a BOM.
  - **`readings/no/`**: the committed reading those give, with source `fixa/register`. The E58 fixture
    outlines (`tests/fixtures/tables/outlines`) give well points 1..12; the tops repeat E57's `fixa` rows (unit
    ids G1, F1, M1, ...), plus a wellbore with two tops of one unit and a row for wellbore 99, which has no well
    point.
  - **`golden/`**: tops.csv, tops.json, units.csv, units.json.
- **`tests/test_tops.py`** (the reader):
  - the injected fetcher writes the fixture reading;
  - a second read of the same bodies is `unchanged`, the files byte-identical;
  - refusals, each with its sentence, files untouched: an empty body, a missing column, a shrunk table, a depth
    not a number;
  - a 5xx is retried and robots.txt is obeyed (through `areas.http_get`, already tested; here only that
    `read_to_file` uses it);
  - the CLI summary files and exit codes;
  - the workflow file, as E51's: never pushes main, hands over on the standing issue, comments on a refusal,
    dry on dispatch by default, and `make check` and `ci.yml` never run it;
  - the network sentence present in AGENTS.md and CLAUDE.md.
- **`tests/test_tables_tops.py`** (the tables):
  - the fixture reading builds the goldens; they validate whole against tops/1 and units/1, and the second run
    is byte-identical;
  - the rows agree with the E57 fixture where (well, unit, top) overlap: same values in every column but
    `licence` and `read`;
  - two tops of one unit give two rows; the wellbore without a well point is counted and not written;
  - with no wells table, no tops are written;
  - `check_rows` with keys: duplicate units refused, and agreement with jsonschema on the mutations;
  - the build with and without the call is byte-identical in every other file; `files.txt` names the four.

## 4. Mutations (each must fail a test; named in the PR)

| | mutation |
|---|---|
| M1 | empty-body guard removed |
| M2 | column guard removed |
| M3 | shrink guard removed |
| M4 | the non-number depth guard removed |
| M5 | refusal writes anyway |
| M6 | unchanged read rewrites `reading.json` (today's date) |
| M7 | duplicate tops collapsed |
| M8 | a row without a well point written |
| M9 | `read` taken from the build day |
| M10 | bottom words copied from top words |
| M11 | the units key not checked unique |
| M12 | the workflow pushes main |
| M13 | the workflow does not comment on a refusal |

## 5. The first real reading (acceptance 5, not in the gate)

`uv run osd tops read no --summary <scratch>` on this host, once: robots.txt plus the two tables, three
requests, client `areas-reader/1`. The terms are already recorded (NLOD 2.0, the record; E57: no robots file on
factpages.sodir.no); the reader records robots.txt again. The files it writes are the committed reading (CSV,
text, sorted, read by the reader as text). The raw bodies are never kept.

Evidence in `docs/program/evidence/e59/`:
- rows, wellbores, units, bytes, the day;
- the build's added seconds, cold and warm (a fresh process, then again);
- the E57 reference answerer (`tests/fixtures/ask/reference.py`) over the real `tables/`, for the test case
  (PL 046, HUGIN FM), with the answer pasted: 17 of 114 expected, or the difference explained row by row;
- the wellbores without a well point, listed;
- the gate's wall time.

## 6. Pull requests (squash each)

1. **PR 1, the reader, the tables, the build line and the network sentence.** Strategy and review, `tops.py`,
   `tables.py`, `cli.py`, `build.py`, `tops/no/**` (the first real reading), tests, fixtures, evidence, the
   `changes/` file, and the AGENTS.md / CLAUDE.md sentence. `osd tops read` reaches the network from this pull
   request on, so the sentence comes with it, and the title names it.
2. **PR 2, the workflow.** `.github/workflows/tops.yml` and its tests, nothing else.

## 7. Codex round (one), dispositions

Review `E59-norways-tops-on-a-schedule-CODEX-REVIEW.log`, verdict REWORK, six findings.

- **F1 (the count "in the header" vs tops/1): taken as a decision for the supervisor.** Inbox note 1 names it.
  The default I continue on: the row is not written; the count is in the build's notice, the evidence and the
  summary. The schema stays as it is (brief). If the count belongs in the header, that is a tops/2 for a later
  lane.
- **F2 (transport failures): taken.** Every failure of the read becomes a refusal with its sentence. That covers
  no answer, a final 5xx, a 4xx, robots refusing (`layers.Incomplete` from the client), text that is not UTF-8
  and CSV that does not parse. A refusal writes nothing and the CLI writes the issue text. There is a test per
  failure.
- **F3 (robots as found): taken.** `tops.http_get()` is the areas client, built with an opener that records each
  robots.txt answer: the address and the status (200 with its sha256, or the HTTP status, or no answer). The
  `get` it returns carries that record, and `read_to_file` writes it to `reading.json` `robots`. Only
  `osd tops read` builds it. The client name stays the generic `areas-reader/1` (robots rules are evaluated for
  that token). The first real reading is taken once with this code; the trial read before it is replaced.
- **F4 (cycles in the hierarchy): taken.** `references()` refuses a parent cycle per publisher, both a self
  parent and a longer ring, and there are tests for both. `hierarchy` is true only when the overview names a
  parent column, and is written only after the check.
- **F5 (header mapping): taken.** Both headers get every member from three places:

  | header member | taken from |
  |---|---|
  | `source`, `publisher` | `reading.json` |
  | `publisher_name`, `licence` | the catalogue record (`publisher.name`; spdx, else name) |
  | `licences{}` | the record's licence: name, url or null, statement or null |
  | `row_is` | the reader's rules |
  | `inputs[]` | `reading.json` (url, sha256 of the bytes served, `read`): the wellbore table for tops, the overview for units |
  | `rows` | the rows written |
  | `depth_words` (tops) | the rules, Sodir's quoted words with address and day |
  | `hierarchy` (units) | section 2 above |

  The golden test validates both headers whole and compares them with the goldens.
- **F6 (the split contradicted itself): taken.** Section 6 is rewritten: the sentence goes in PR 1, and PR 2 is
  the workflow only.
