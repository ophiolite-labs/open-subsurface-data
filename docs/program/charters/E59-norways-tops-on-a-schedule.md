## E59 Ask: Norway's formation tops and unit names, read on a schedule and published as tables — CHARTERED 2 Dec 2026 (Kernel + Records; strategy at lane open; one Codex round)

Authority: family `ASK-family.md` (step 3 of the owner's accepted order); contracts
`schema/tops.schema.json` (tops/1) and `schema/units.schema.json` (units/1) and their fixtures (E57,
PR #150); E57's evidence on Sodir's words (`docs/program/evidence/e57/README.md`); E51 as the
precedent for a scheduled read that ends in a pull request; the H7 rule; OSD-D47.

**Outcome.** Every week a workflow reads Sodir's two public stratigraphy tables; when they changed,
a pull request carries the new reading. Every build then publishes `data/tables/tops.csv.gz` and
`data/tables/units.csv.gz` with their header documents, beside the wells table. The family's test
case can then be answered whole from published files: the wells in PL 046 that reached the Hugin
Formation (17 of 114 by the planner's and E57's count).

**Context today (main `925c0c9`; the strategy verifies).** The build writes `data/tables/wells.*`
(E58: 166,838 rows, `src/osd/tables.py` `write_wells`, the well id is the outline `feature_id`).
tops/1 and units/1 fix the rows, headers and CSV rules; E57 read Sodir's `strat_litho_wellbore`
(41,587 rows, 2,062 wellbores) and `strat_litho_overview` (183 units) once by hand and wrote down
the addresses, the publisher's words on depth and what the contract carries for them. Nothing in
the repository reads those tables; no file of tops is committed. `osd areas read` and the `areas`
workflow (E51) are the existing pattern: a named reader, a committed result, a branch and a comment
on a standing issue, the supervisor opens the pull request, never a push to main.

**The design the charter fixes.**

1. *The reading is committed, the tables are built.* `osd tops read no` fetches the two tables and
   writes them under `tops/no/` as plain sorted CSV in the publisher's own columns (text a person
   can diff), with one small derivation document: address, bytes and sha256 of what was read, the
   day read, the row counts, the terms as recorded. The build turns the committed reading into
   tops/1 and units/1 rows; it reads no network. A row's `read` is the day in that document, never
   the build day.
2. *Joined to our wells by the publisher's own wellbore identifier,* the one the Sodir outline
   carries per well point; a tops row whose wellbore has no well point is not dropped silently: it
   is not written (tops/1 points `well` at wells/1 and its header has no member for it); it is
   counted in the build's notice line and in the reading's derivation document and listed in the
   evidence (E57 found 0) (corrected 2 Dec on the lane's note 1).
3. *Publisher facts only.* Depths with the measure and reference Sodir's words state (top: measured
   depth, kelly bushing, m; bottom: m, measure and reference not stated), as E57 recorded; unit
   identifiers, names and rank words verbatim; the hierarchy from the overview table; several tops
   of one unit in one well kept as several rows.
4. *A guard on the reading,* as the outline rules have: the reader refuses a result that is empty,
   lacks a column, or has shrunk by more than a stated share against the committed reading, and
   says which; a refusal leaves the committed files as they were and comments on the standing issue.
5. *The schedule.* A new workflow `tops`, weekly by timer and on demand, runs the reader; when a
   file changed it pushes the branch `tops-read` and comments the before and after counts on a
   standing issue, so that the supervisor opens the pull request; never main. A generic client name;
   the terms and robots checked first and recorded (E57 found NLOD 2.0 and no robots file).
6. *The network sentence.* AGENTS.md and CLAUDE.md gain `osd tops read <cc>`, which reads the named
   regulator's public stratigraphy tables into `tops/` (run by the `tops` workflow or a maintainer),
   announced in the pull request title. Tests inject the fetcher.
7. *Written at every build* by `src/osd/tables.py` to `data/tables/tops.csv.gz`, `tops.json`,
   `units.csv.gz`, `units.json`, named in `data/files.txt`; not part of the page's first load;
   every other build output byte-identical.
8. *One country, shaped for more.* The reader is chosen by country code; nothing Sodir-specific
   outside its reader and its rules. E62 adds countries; this epic adds none.

**Acceptance.** Offline, in `make check`, unless marked.

1. A fixture reading builds to committed golden tops and units files that validate against tops/1
   and units/1 and agree with the E57 fixtures where they overlap; a second run is byte-identical.
2. The reader on an injected fetcher writes the fixture reading; an empty body, a missing column
   and a shrunken table are each refused with their sentence and leave the files untouched
   (mutations: each guard removed fails a test).
3. A wellbore with two tops of one unit gives two rows; a tops row without a well point is counted
   as design 2 says.
4. The workflow file is tested as E51's is: it never pushes main, and it comments on a refusal.
5. Not in the gate, in the pull request: the first real reading (rows, wellbores, units, bytes,
   day); the E57 reference answerer over the real published tables for the test case, with the
   answer pasted (expected 17 of 114, or the difference explained row by row); the files' bytes;
   the build's added seconds cold and warm; the gate's wall time.
6. `data/files.txt` names the four files; the first-load budget test is unchanged.
7. A `changes/` file when the tables are published.

**Out of scope.** The engine, the Python function and the MCP tool (E60); the page (E61); other
countries (E62); any change to tops/1 or units/1 (if the real data cannot be written as they say,
stop and write the note); equating units across publishers.

**Stop rules.** The terms or robots forbid the read; the committed reading over 6 MB or a
published file over 4 MB gzipped; cold added build time over 10 s; a real row that does not
validate.

**Ownership and dependencies.** Kernel lane (the E58 lane continues). Paths: `src/osd/tops.py`
(new: the readers and guards), `src/osd/tables.py` (the tops and units writers), `src/osd/cli.py`
(the `tops` subcommand only), `src/osd/build.py` (one call line and the `files.txt` entries; E63
holds its "Inside" field in the same file: one function each, rebase on the other's merge),
`tops/**` (new), `.github/workflows/tops.yml` (new), `AGENTS.md` and `CLAUDE.md` (the one network
sentence), `tests/test_tops.py`, `tests/test_tables_tops.py` (new), `tests/fixtures/tops/**` (new),
`docs/program/charters/E59-*`, `docs/program/evidence/e59/**`, `changes/**` (a new file). Depends
on E57 and E58 (merged).

**Evidence to inspect.** The first reading's derivation document; the test case's answer; the
guard's refusals.
