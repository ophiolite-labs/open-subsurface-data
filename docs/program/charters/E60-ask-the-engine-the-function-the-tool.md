## E60 Ask: one engine, called as a Python function and as an MCP tool on the person's own machine — CHARTERED 2 Dec 2026 (Kernel; strategy at lane open; one Codex round)

Authority: family `ASK-family.md` (step 4 of the owner's accepted order); contract
`schema/ask.schema.json` (ask/1) with wells/1, tops/1, units/1 and their fixtures and golden
answers (E57, PR #150); the published tables (E58 #166, E59 #170); OSD-D47 (hosted and charged
later: the tables' location is an argument, rows carry their licence); OSD-D32 (not on PyPI); E49
as the precedent for a Python call that retrieves on the person's intent.

**Outcome.** A person with Python, or an assistant with an MCP client, asks one of the questions
of ask/1 and gets the answer of ask/1: the rows, each with source, licence and day read, the
denominator sentence, the tables read, and the link that shows the same result on the site (E61
reads it). "All wells in licence PL 046 that reached the Hugin Formation" returns 17 of 114 from
the published tables, on the person's own machine, with no server of ours.

**Context today (main `3c20abd`; the strategy verifies).** Every build publishes
`data/tables/{wells,tops,units}.csv.gz` with header documents (`files[]` with sha256, row counts,
sources, and in `wells.json` every area's name); live on 2 Dec: wells 166,838 rows and more with
E63's batches, tops 41,587, units 183. ask/1 fixes four questions (`wells_in_area`,
`wells_reached_unit`, `wells_in_area_reached_unit`, `units_met_by_well`), the canonical and address
forms and the answer. `tests/fixtures/ask/reference.py` is a reference answerer, a test helper
only; the product has no engine, `import osd` exports `get` (E49) and no `ask`; there is no MCP
code and no MCP dependency. E57 measured gzipped CSV read by the standard library as the format.

**The design the charter fixes.**

1. *One engine* in a new module `src/osd/ask.py`: `ask(question, tables=…) -> answer`, the question
   and the answer exactly as ask/1 says, validated both ways. `tables` is a directory or a URL
   root; the default is the published catalogue's `data/tables/`. It reads the three header
   documents and the files they name, checks each file against the header's sha256 before use,
   reads nothing else and writes nothing. No new dependency for the engine (validation uses the
   `jsonschema` the package already depends on, imported at the first call; corrected 2 Dec, note 1).
2. *The same answers as the contract's.* For every golden answer of the E57 fixtures the engine's
   canonical answer is byte-equal; the reference answerer stays the tests' second opinion, not the
   product.
3. *Finding the arguments is part of the tool, not of ask/1.* Two lookups that return candidates,
   never an answer: areas by words ("PL 046" → kind, id, name, from `wells.json`), and units by
   words per publisher ("Hugin" → publisher, unit, name, level, from the units table). Names
   verbatim; several candidates returned as several; none is chosen for the person.
4. *The Python function:* `osd.ask(...)` beside `osd.get`, imported on first use so that
   `import osd` stays free of it; one helper per question so a person need not write the JSON; the
   answer object prints the denominator sentence and gives the rows as plain lists (a table when
   `pandas` is there, never required).
5. *The MCP tool:* a server over standard input and output that a person starts on their own
   machine (`osd mcp`), exposing the four questions and the two lookups, each described in words an
   assistant can act on (what "reached" means, that no published top is not "did not reach", that
   the rows carry their licence). A result is the ask/1 answer and the site link. Whether it uses
   the MCP SDK as an optional extra (`osd[mcp]`, never a dependency of the catalogue tools) or
   speaks the protocol with the standard library is chosen in the strategy on a measurement
   (installed size, lines we own, a real client connecting); the default is the extra. (Measured 2 Dec, lane note 3: the SDK is 33 MB in 30 packages; chosen:
   the standard library, the revision named in one place, a real SDK client session in the evidence.)
6. *The command line:* `osd ask <question> --<arg> …` prints the answer; `--json` the canonical
   form.
7. *Network,* stated once: with a URL root (the default), `osd.ask`, `osd ask` and `osd mcp` read
   only the three header documents and the table files they name, at the person's call, never at
   import; AGENTS.md and CLAUDE.md gain that sentence, announced in the pull request title. Tests
   inject the opener. Tables already read are kept for the life of the process only.
8. *Hosted later, consequences now (OSD-D47):* nothing in the engine names a local path or assumes
   it runs beside the person's files; the answer's "rows left out by terms" is computed by a rule
   that is empty locally and has one tested seam where a hosted service would set it.
9. *Speed:* the test case over the real tables answers in under 3 s cold on the controller from a
   local directory, and a second question in the same process in under 0.5 s; measured and stated.

**Acceptance.** Offline, in `make check`, unless marked.

1. Every golden answer of the E57 fixtures equals the engine's, byte for byte; a question that is
   not ask/1 is refused with the sentence naming what is wrong.
2. A table file whose bytes do not match its header's sha256 is refused, naming the file and both
   digests (mutation: the check removed fails a test); a header of another version is refused.
3. Location as a directory and as a URL root (injected opener) give byte-equal answers; the opener
   is asked only for the header documents and the files they name (asserted on the call list).
4. The lookups: "PL 046" gives the fixture licence among its candidates; a unit word that two
   publishers use gives both, labelled; no candidate, an empty list and its sentence.
5. `import osd` imports neither the engine nor any MCP library (subprocess test, as E49's);
   every existing command works without the extra installed.
6. The MCP server, driven in the test by a scripted client over pipes: lists its tools; the test
   case's call returns the golden answer and the link in ask/1's address form; a malformed call
   returns an error result, not a crash.
7. `osd ask` prints the denominator sentence and the rows for a fixture question; `--json` equals
   the golden file.
8. Not in the gate, in the pull request: the test case over the live published tables (expected 17
   of 114, or the difference explained), by `osd.ask`, by `osd ask`, and by one real MCP client
   connected to `osd mcp` (the session pasted); cold and warm seconds; the extra's installed size.
9. A `changes/` file; the README gains a section "Ask" with the three ways to call.

**Out of scope.** The page that shows a result from the link (E61); more countries (E62); a hosted
server, accounts or payment (OSD-D47, owner decisions); free-text questions; any change to ask/1,
wells/1, tops/1 or units/1 (if a question cannot be answered as the contract says, stop and write
the note); counting one well once when two registers hold it (a contract question, with the
planner); publishing to PyPI or to an MCP registry (owner).

**Stop rules.** `import osd` cannot stay free of the engine's or the tool's libraries; the test
case over 3 s cold; a golden answer the engine cannot equal without changing the contract.

**Ownership and dependencies.** Kernel lane (the E59 lane continues). Paths: `src/osd/ask.py`
(new), `src/osd/mcp.py` (new), `src/osd/__init__.py` (the lazy export only), `src/osd/cli.py` (the
`ask` and `mcp` subcommands only), `pyproject.toml` and `uv.lock` (the optional extra only),
`tests/test_ask.py`, `tests/test_mcp.py` (new), `tests/fixtures/ask/**` (additions only: lookup
goldens), `AGENTS.md` and `CLAUDE.md` (the one network sentence), `README.md` (the "Ask" section),
`docs/program/charters/E60-*`, `docs/program/evidence/e60/**`, `changes/**` (a new file). Depends
on E57, E58, E59 (merged).

**Evidence to inspect.** The pasted MCP session; the three answers of the test case; the timings.
