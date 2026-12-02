# E58 strategy: wells as a table at every build

Charter `E58-wells-as-a-table.md`; contract `schema/wells.schema.json` (wells/1, E57 #150) and the E57
fixtures; family `ASK-family.md`; OSD-D47. Written 2 Dec 2026 on main `3b9b434`.

## 1. What the code gives today (verified)

- Well points: Point features of kind `wellbore` in `outlines/*.geojson`, 166,412 in nine files, every one
  `approximate: false` with `feature_id`, `publisher_id` (non-empty) and `name` (never null). Each outline
  collection has `licence` and `inputs{name: {url, sha256, period_fields?}}`: **no day read** (outline/3,
  `schema/outline.schema.json` `$defs/collection`). Nothing else in the repository records it.
- `src/osd/areas.py`: `KindIndex` (cells of 1 degree) + `Part.contains(x, y)` (bbox, then even-odd on the
  part's edges in latitude bands, half-open in y: `parity`) is exactly what `count` uses for a record's points
  (`KindIndex.hits`, first loop). No per-point function. The count's cache: `write(..., cache_dir)` keeps
  `areas-<area_set_digest[:16]>.json` in `build/areas-cache` and deletes other `areas-*.json` there;
  `area_set_digest` hashes COUNT_RULE and every area file. CI restores `build/areas-cache`
  (`.github/workflows/ci.yml`, key includes `src/osd/areas.py`).
- `src/osd/build.py:build()` loads records, then each outline (`load_outline`), calls `areas.write` with
  `cache_dir=build/areas-cache` when the areas are the committed ones, writes the data files into `out_dir`
  (`build/catalog`; the gate's `full_build` writes into a tmp `site/data`). `make build` copies
  `build/catalog/.` to `site/data/` and calls `write_files_list(site/data)`, which lists top-level entries
  only: a directory is listed by name, without size or fingerprint.
- Clones: `ci.yml` (the gate) checks out at depth 1; `pages.yml` and `verify.yml` at `fetch-depth: 0`.
- Validation cost: `Draft202012Validator(wells/1).is_valid` on one row is about 110 us: 18 s for 166,412 rows
  on the controller; over the charter's 20 s stop on its own.

## 2. The day read (charter design 3): not recorded; stop rule, inbox note 1 (revised after the Codex round, F1, F2)

wells/1 requires `read`, "the day the publisher's file the row comes from was read", on every row and in the
header's `inputs[]`, and the contract has no rule for a day not recorded. The outlines do not record it
(outline/3 `inputs.<name>` is `url`, `sha256`, `period_fields`), and design 3 forbids today's date. This is the
charter's stop case ("if the real data cannot be written as wells/1 says, stop and write the note"), for one
column. So:

- `tables.py` takes the day from the outline itself: `inputs.<name>.read` of the input each well point names
  (`input`), per row and per header input. Where an outline with well points does not record it, **no table
  is written** and the build prints a notice naming the sources; nothing else changes. A caller may pass
  `read_day(record id, input name)` in its place (tests; the evidence script).
- Note 1 asks the supervisor to rule: (A, proposed) outline/4 adds `inputs.<name>.read`, written by the
  extractor when it reads (E63's paths: `src/osd/outlines/**`, `outlines/**`, `schema/outline.schema.json`),
  and the outlines re-derived once; or (B) the committer day of the outline file's last change taken as the
  day read for files committed before outline/4 (a bound, not the fact: the read was that day or before;
  on 2 Dec 2026 2026-10-23 for eleven outline files, 2026-10-24 for two, 2026-10-28 for three). The evidence
  script measures the real table with B so every other number is known now.
- Until the ruling, the build line (commit 5) writes nothing on the real outlines; the lane's code, tests and
  measurements do not wait for it.

## 3. Design

### `src/osd/areas.py` (the point lookup and its cache only)

- `point_areas(index: dict[str, KindIndex], x, y) -> dict[str, list[str]]`: per kind, every area id whose part
  contains the point (`KindIndex.candidates` + `Part.contains`, the count's own test), sorted, unique; several
  where shapes overlap.
- `kind_digest(areas_dir, kind)`: like `area_set_digest`, over the files of one kind only, with a POINT_RULE
  string (change it when the rule changes).
- `place_points(points_by_key, areas_dir, cache_dir=None) -> ({key: {kind: [ids per point]}}, points looked
  up)`: `points_by_key` is {outline sha256: [(x, y), ...]}. Cache: one file per kind,
  `wells-<kind>-<kind_digest[:16]>.json` {outline sha256: [[ids], ...]}, in the count's cache dir (so CI's
  existing cache restores it); a changed licence file recounts the licence kind only, a changed outline that
  outline only; stale `wells-<kind>-*.json` of that kind are removed; written whole by rename. The returned
  count is what acceptance 4 tests (no seam: F6).

### `src/osd/tables.py` (new)

- `wells_rows(records, outlines, areas, read_day, cache_dir=None) -> (rows, sources)`: for each record with an
  outline (records without one give no row: acceptance 3), each Point feature of kind `wellbore` with
  `approximate: false`: `well` = `feature_id`, `name`, `publisher_id` verbatim, `lon`, `lat` as committed,
  `country`, `province`, `basin`, `licence_area` from `place_points`, `source` = record id, `licence` = the
  record's `licence.spdx`, else `licence.name` (the E57 rule), `read` = the day its input was read (section 2). Sorted by
  `well` (code point). Nothing merged or deduplicated across sources (design 6).
- `wells_header(rows, sources, areas, built)`: wells/1 `$defs/header`: `files[]` = one `csv-gzip`
  (`wells.csv.gz`, bytes, sha256), `rows`, `sources[]` {`source`, `publisher` (record id's first part),
  `publisher_name` (record), `row_is` (below), `inputs[]` (the outline's inputs that gave points: url,
  sha256 as the outline states it, `read`), `licence`, `rows`}, `licences{}` from the records (`name`, `url`
  or null, `statement` or null), `area_names` = every area of every kind at build (so an empty area answers
  0 in ask/1).
- `row_is`: what one row is, in the register's words: `ROW_IS` in tables.py for the nine sources (Sodir: "a
  wellbore of the register; each sidetrack its own row"; BCER: "a permitted well surface hole"; NLOG and
  SGUDDS: "a borehole of the register"; the rest: "a well of the register"); a source not in it gets
  "a well point of the register input '<input>'" and a test names every source with rows.
- `check_rows(rows)`: wells/1 has no keyword that relates two properties (its root uses only `type`,
  `required`, `properties`, `additionalProperties`, annotations): a row is valid iff its keys are exactly the
  properties and each value is valid against its property's subschema. So each column's **distinct** values
  are validated with jsonschema against the property subschema (2.3 s for the five high-cardinality columns),
  the key set per row is compared, and `well` is checked unique. The function refuses to run (falls back to
  whole-row validation) if the root ever gains another keyword: it raises (F4). A differential test: on the fixture and its
  mutations, `check_rows` and per-row jsonschema agree. Rows are validated before anything is written.
- `write_wells(out_dir, records, built, outlines_dir, areas_dir, read_day=None, cache_dir=None)`: reads each
  outline file itself (bytes for the cache key, then JSON: about 1 s for all; `build()`'s line stays one call),
  writes `out_dir/tables/wells.csv.gz` (the E57 CSV rules: header row in schema order, CRLF, lists
  space-joined, numbers as JSON; gzip with `mtime=0`, no file name, level 9: byte-identical runs) and
  `out_dir/tables/wells.json` (keys in schema order, indent 1, final newline); validates rows (`check_rows`)
  and the header (wells/1 `$defs/header`) before writing; removes an older pair first, so a refused or
  unknown-day build leaves none. No validation cache (F3: validation is 2.3 s; a cached "valid" could
  outlive a rule change).

### `src/osd/build.py` (last commit, after E63 slice 1 merges; announced first)

One call after `areas.write`: `tables.write_wells(out_dir, recs, built=catalog day, outlines_dir, areas_dir,
cache_dir=build/areas-cache when the committed areas)`. `write_files_list` also lists the files under
`tables/` as `tables/<name>\t<size>\t<fingerprint>` lines (design 4). The page and its worker are unchanged
(F5): the worker's pattern (`site/sw.js` `OURS`) takes only direct children of `data/`, so it never handles
`tables/*` (served from the network, no stale copy); its fingerprint lookup is by base name and no top-level
file is named `wells.json` or `wells.csv.gz`; `site/app.js` reads names only and asks for neither file.

## 4. Measurement plan (acceptance 5, not in the gate)

`evidence/e58/measure.md`: a real build (`uv run osd build` on a full clone) cold (empty
`build/areas-cache/wells-*`) and warm, the added seconds of `write_wells` timed inside (perf_counter around
the call) and as the whole build's difference; row count per source beside the outline point counts; wells in
NO:21156 (expect 114); file bytes (stop: over 8 MB); the E57 reference answerer
(`tests/fixtures/ask/reference.py`) over the real `tables/` for `wells_in_area` licence NO:21156, the answer
pasted (it reads only `wells`; tops and units are E59's, so only that question runs). Expected from E57's
evidence run: lookups ~9 s cold, validation 2.3 s, writing ~1 s: about 12 s cold, under 20 s; warm about 2 s.

## 5. Commits (one PR, squash; the last one only after E63 slice 1 merges)

1. Strategy, Codex review, dispositions. Test: none.
2. `areas.point_areas`, `kind_digest`, `place_points` + `tests/test_areas.py` (new functions only):
   edge (half-open), hole, two overlapping licences, outside every area, antimeridian part; the cache: second
   call 0 lookups; a changed licence file recounts licence only; a changed outline that outline only.
3. `src/osd/tables.py` + `tests/test_tables_wells.py` + `tests/fixtures/tables/**`: a small outline fixture
   (records, outlines, an area set) → committed golden `wells.csv` (and its gzip's bytes) and `wells.json`;
   validates; equals the E57 fixture table where they overlap (rows sharing a `well` id: same columns);
   byte-identical second run; a record without an outline gives no row; `check_rows` agrees with jsonschema on
   the fixture and every mutation; shallow/no git writes nothing.
4. Evidence: measurements and the answer (`docs/program/evidence/e58/`).
5. (after E63 slice 1) `build.py`: the call line and the `files.txt` lines; a `changes/` file (a person can
   download the wells table); a test that a build of a records subset with an injected read day writes the
   two files and that `write_files_list` names them; every other output byte-identical (F7: the areas
   fixture built at a fixed time with and without the call, every file but `tables/*` compared byte for byte).

## 6. Mutations (each must turn a test red; named in the PR)

M1 box test in place of the exact test (bbox only); M2 first match only (overlapping licences); M3 a record's
areas copied to its wells; M4 edge rule closed instead of half-open; M5 a row from a record without an
outline (box middle); M6 cache ignores the kind digest (changed licence file not recounted); M7 cache key not
the outline digest (changed outline not recounted); M8 rows not sorted; M9 gzip with a time stamp (second run
differs); M10 a day not recorded written anyway (today's date); M11 `check_rows` skips a column; M12 duplicate well id accepted.

## 7. Codex round (one), dispositions

Review `E58-wells-as-a-table-CODEX-REVIEW.md` (log beside it), verdict REWORK, 7 findings.

- **F1 (read day is not the contract's): taken.** Section 2 rewritten: the day comes from the outline
  (`inputs.<name>.read`); not recorded, no table; inbox note 1 asks for A (outline/4) or B (commit day).
- **F2 (no table in a shallow clone): taken** with F1: no git in the product; once the outlines record the day,
  every build writes the table, the gate's included; until then none does, and the note says so.
- **F3 (validation cache could go stale): taken** by dropping it.
- **F4 (column-wise validation): taken;** already so in the code: FormatChecker on every column, an exact
  allow-list of root keywords, else it raises; tests: an impossible date, missing and extra keys, a
  relating keyword, duplicate `well`, and agreement with whole-row validation on every mutation.
- **F5 (files.txt and the worker): taken in part.** `tables/<name>` lines; the worker never caches nested
  paths, so no stale copy and no change in `site/**` (not this lane's); stated in section 3.
- **F6 (strategy behind the tree; no seam): taken.** The helpers were written while the review ran; the
  count of points looked up is returned and tested, no injection seam.
- **F7 (byte-identical proof): taken** in commit 5, a with/without comparison of every other output.
