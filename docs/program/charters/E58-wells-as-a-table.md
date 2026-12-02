## E58 Ask: wells as a table at every build, with the areas each well lies in — CHARTERED 2 Dec 2026 (Kernel; strategy at lane open; one Codex round)

Authority: family `ASK-family.md` (step 2 of the owner's accepted order); contract `schema/wells.schema.json`
(wells/1, E57, PR #150) and its fixtures; the H7 rule; OSD-D47.

**Outcome.** Every build of the catalogue writes the wells table of wells/1: one row per well point
the committed outlines hold (166,412 on 2 Dec, from nine register datasets), each with the country,
province, basin and licence area its own point lies in, its source, data licence and day read, as
gzipped CSV with its header document, published with the site's data. The family's test case can
then be half answered from a published file: the wells in PL 046 (114 by the planner's and E57's
count).

**Context today (main `77c1855`; the strategy verifies).** wells/1 fixes the row, the header
(`files[]` with sha256, row count, column order) and the CSV rules. `src/osd/areas.py` places
records in areas per dataset and has the exact point-in-part test and a cell index
(`Part.contains`, `KindIndex`); it has no per-point lookup function. `src/osd/build.py` writes
`records.json`, outlines and tiles; lane E63 holds its "Inside" lines while open.

**The design the charter fixes.**

1. *One function, in a new module* `src/osd/tables.py`: from the committed outlines, the records
   and the area set, the rows of wells/1, deterministic (sorted by id; byte-identical on a second
   run), validated against wells/1 before writing. The well's id is the outline `feature_id` as
   the contract says; name and publisher identifier verbatim.
2. *Areas by the well's own point only*, exactly (the same half-open rule as the count), through a
   point lookup added to `src/osd/areas.py` that reuses the existing index; several areas of one
   kind allowed where shapes overlap. Results per point are cached by the area-set digest and the
   outline file's digest, as the per-record count is, so a build with nothing changed looks nothing
   up again.
3. *Source, licence, day read per row* from the record (its licence as the catalogue states it) and
   the outline's derivation (the day its input was read); where a day is not recorded the contract's
   rule for that is followed, never today's date.
4. *Written at every build* to `data/tables/wells.csv.gz` with `data/tables/wells.json`, fingerprinted
   in `data/files.txt` like the other data files; not part of the page's first load (no request for
   it from `index.html`). The one call line in `src/osd/build.py` lands as the lane's last commit,
   after E63 slice 1 has merged and released that file (announced in the inbox first).
5. *The gate stays under two minutes:* the full table is built by the real build, not by the unit
   tests; tests use the E57 fixtures and a small outline fixture. The lane measures the real
   build's added time cold and warm and states it; cold over 20 s is a stop.
6. *Honest about what a row is:* the header's `sources[].row_is` says per source what the publisher's
   row is (wellbore, sidetrack, borehole); nothing is merged or deduplicated across sources.

**Acceptance.** Offline, in `make check`, unless marked.

1. The small fixture builds to a committed golden `wells.csv` and header that validate against
   wells/1 and equal the E57 fixture table where they overlap; a second run is byte-identical.
2. A fixture well on a licence edge, one in a hole, one in two overlapping licences and one outside
   every area get the areas the exact rule gives (mutations: box test in place of the exact test;
   first match only; a record's areas copied to its wells: each fails a test).
3. A record without an outline contributes no rows (no row from a box middle).
4. The cache: a second build looks up no point (call count 0); a changed area file or outline
   recounts only what depends on it.
5. Not in the gate, in the pull request: the real build's row count per source beside the outline
   feature counts; wells in NO:21156 (expected 114, or the difference explained); file bytes; cold
   and warm added build seconds; the E57 reference answerer run over the real table for
   `wells_in_area` licence NO:21156 with the answer pasted.
6. `data/files.txt` names the two files; the first-load budget test is unchanged.
7. Every existing build output is byte-identical (the table is an addition).

**Out of scope.** Formation tops and unit names (E59); the engine, function and tool (E60); the
page (E61); any change to wells/1 (if the real data cannot be written as wells/1 says, stop and
write the note: a contract change is the supervisor's to rule).

**Stop rules.** Cold added build time over 20 s; a real row that does not validate; the file over
8 MB gzipped.

**Ownership and dependencies.** Kernel lane. Paths: `src/osd/tables.py` (new), `src/osd/areas.py`
(the point lookup and its cache only), `src/osd/build.py` (the one call line and the `files.txt`
entry, only after E63 slice 1 has merged), `tests/test_tables_wells.py` (new),
`tests/fixtures/tables/**` (new), `tests/test_areas.py` (the lookup's tests; E63 extends the H7
tests in the same file: one function each, rebase on the other's merge),
`docs/program/charters/E58-*`, `docs/program/evidence/e58/**`, `changes/**` (a new file when the
table is published). Depends on E57 (merged).
