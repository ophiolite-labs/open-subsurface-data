## E57 Ask, the contract: wells, formation tops and unit names as published tables; the questions and the answer — CHARTERED 2 Dec 2026 (Kernel; strategy at lane open; one Codex round)

Authority: family `ASK-family.md`; owner go of 2 Dec 2026 (inbox `owner-go-2026-12-02-find-and-ask.md`,
part B, step 1); OSD-D47; AGENTS.md (schemas are contracts).

**Outcome.** Before any table is built or any tool written, it is fixed and tested what the three
tables hold, what a question is and what an answer looks like, so that the build (E58), the
scheduled read (E59), the engine and tool (E60) and the page (E61) are written against one
contract, and a hosted, charged service later (OSD-D47) can be put in front of the same contract
without changing it.

**Context today (main `12a98d1`; the lane's strategy verifies and corrects).** The catalogue has no
per-well table: well points come from registers into outlines and tiles; areas (country, province,
basin, licence, blocks) are counted per dataset in `src/osd/areas.py` (areas/1), by own shape for
country and licence since H7. No formation tops are read. `src/osd/api.py` gives `osd.get`; there
is no MCP code and no table engine; `pyproject.toml` has no DuckDB or Parquet dependency. Sodir
publishes `strat_litho_wellbore` (41,587 rows on 2 Dec) under NLOD 2.0.

**The design the charter fixes.**

1. *Three tables, each a versioned contract in `schema/`* (JSON Schema describing one row and the
   table's header document: `wells/1`, `tops/1`, `units/1`):
   - wells: one row per well (the publisher's wellbore as the row; the strategy states what "well"
     means per publisher and keeps the publisher's identifier and name verbatim): id, name,
     publisher's identifier, dataset id, longitude, latitude, country, province, basin, licence
     (area ids as areas/1 writes them; several allowed), source, licence of the data, day read.
   - formation tops: well (the wells table's id), unit (the publisher's unit name and identifier),
     level (the publisher's rank word, e.g. group, formation, member), top, bottom, depth measure
     and reference as the publisher states them or "not stated", source, licence, day read.
   - unit names per publisher: identifier, name, level, parent where the publisher gives one,
     publisher, source, day read. No unit is equated across publishers.
2. *Depth is a publisher fact.* The lane reads what Sodir's own description of the table says about
   the depth measure and reference of the tops, quotes it with its address and date in the evidence,
   and the contract carries it per row as stated; where the publisher's words do not settle it the
   value is "not stated" and the answer says so. Nothing is inferred from the numbers.
3. *Questions.* A closed first list, each a named question with typed arguments, in the contract
   (`ask/1`): wells in an area (kind, id); wells that reached a unit (publisher, unit; "reached" =
   a top of that unit, or of a unit below it in the publisher's own hierarchy when the strategy can
   state that rule from the publisher's table, else exactly that unit, said in the answer); the
   two combined (the family's test case); units met by a well; counts of each. Free text is not a
   question of the contract: an assistant turns words into a named question.
4. *Answer.* Rows with per-row source, licence and day read; the denominator in words and numbers
   ("17 of 114 wells in PL 046; 9 of the 114 have no published tops": the lane fixes the exact
   sentence form); the question echoed in a canonical form that is also the address fragment the
   site will read (E61); the contract version; a list of the tables read with their day read.
   An answer never states absence as fact: "no published top" is not "did not reach".
5. *Hosted later (OSD-D47), consequences now.* Tables' location is an argument; every row carries
   licence so rows can be withheld by terms; the answer has a place for "rows left out by terms: n"
   that is 0 locally; nothing in the contract names a local path.
6. *The table file format, chosen on a measurement, not on taste.* The lane measures, outside the
   gate and with scripts kept in the evidence folder, candidate formats and engines on our real
   sizes (about 170,000 well points, 41,587 tops rows; and ten times that), at least: Parquet read
   by DuckDB, and plain CSV or JSON read by the standard library; reported: file bytes, cold answer
   time of the test case on the controller, installed size of the dependency, and whether a browser
   can read the same file without a server of ours (E61 needs that). The contract names the format;
   the choice and the numbers go to the inbox as a note with the default the lane continues on. No
   dependency is added to `pyproject.toml` in this epic.
7. *Fixtures as the proof.* Small fixture tables (a fixture licence, a dozen wells, two publishers'
   units) with golden answers for every question of design 3, and a reference answerer in the tests
   (plain Python over the fixtures, a test helper, not the product engine) so that the contract is
   executable; E60's engine must give the same golden answers.

**Acceptance.** Offline, in `make check`.

1. Each schema validates its fixture table and rejects: a tops row whose well is not in wells; a
   row without source, licence or day read; a depth with a measure outside the closed list plus
   "not stated"; an area id not in areas/1 form (one mutation each, named in the pull request).
2. The golden answers of all questions on the fixtures equal the reference answerer's output, byte
   for byte in canonical form; the canonical question round-trips through its address form.
3. The denominator sentence distinguishes wells without published tops from wells whose tops do
   not include the unit (fixture has both).
4. A fixture row with a licence marked as withheld by terms is left out and counted in "rows left
   out by terms" when the answerer is called with a terms filter; 0 without it.
5. Evidence, not in the gate: the measurement table of design 6; Sodir's own words on depth with
   address and date; the test case re-derived on the real data by a script in the evidence folder
   (the count stated, 17 of 114 or the lane's number with the difference explained).
6. Existing schemas and files untouched: every existing schema test passes unchanged.

**Out of scope.** Building the real tables (E58, E59); the product engine, MCP tool and Python
function (E60); the site (E61); any network command or workflow; any server.

**Stop rules.** If Sodir's terms or robots rules do not allow the read the evidence needs, stop the
real-data part, write it to the inbox and finish on fixtures. If "reached" cannot be stated from
the publisher's hierarchy, continue on "exactly that unit" and say so in the answer.

**Ownership and dependencies.** Kernel lane. Paths: `schema/wells.schema.json`,
`schema/tops.schema.json`, `schema/units.schema.json`, `schema/ask.schema.json` (all new),
`tests/test_ask_contract.py` (new), `tests/fixtures/ask/**` (new), `docs/program/charters/E57-*`
(strategy and Codex review), `docs/program/evidence/e57/**`. Depends on nothing. Downloaded
publisher files are untrusted: their own directory outside the repository, `python3 -I`, never
executed, never committed (only numbers and quoted words are).
