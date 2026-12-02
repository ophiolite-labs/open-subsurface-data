# E60 strategy: one engine, called as a Python function and as an MCP tool

Charter `E60-ask-the-engine-the-function-the-tool.md`; contract `schema/ask.schema.json` (ask/1) with wells/1,
tops/1 and units/1; fixtures `tests/fixtures/ask/` (18 golden answers, `calls.json`, `reference.py`); E49 for
`osd.get`. Written 2 Dec 2026 on main `b9fb4cc`.

## 1. The charter's Context checked against main (verified)

- **True.** Every build writes `data/tables/{wells,tops,units}.{csv.gz,json}` (E58, E59). The live site serves
  them (`https://opensubsurfacedata.org/data/tables/wells.json`: 200). Rows today: wells 168,156 (11 sources,
  with E63's batch 1), tops 41,587, units 183.
- **True.** There is no engine. `import osd` exports `get` and the `api` types (`src/osd/__init__.py`), and
  `osd.get` is the callable module (E49). There is no MCP code and no MCP dependency (`pyproject.toml`).
- **True.** `tests/fixtures/ask/reference.py` answers all 18 goldens. It reads through `open_file(name) ->
  bytes`, parses every row of every table into dicts, and answers `withhold` (the hosted seam, OSD-D47) by
  answering twice. It took 2.9–3.0 s per process over the real tables on this host (E59 evidence), at the
  charter's 3 s stop.
- **Packaging.** The wheel holds `src/osd` only. `schema/` is not installed (`paths.SCHEMA_DIR` is the
  checkout's), so the engine cannot read `ask.schema.json` at run time in an installed copy. Section 3 handles
  this.
- **Golden fixtures.** The fixtures' tables are plain `csv` (`tops.json` `files[0].format == "csv"`); the
  published ones are `csv-gzip`. The engine reads both, as the header says.

## 2. Slices (one squash merge each)

1. **The engine, `osd.ask`, `osd ask`, the lookups and the network sentence.** The PR title names the
   sentence. It carries `src/osd/ask.py`, the lazy export, the `ask` subcommand, `tests/test_ask.py`, the lookup
   goldens, the AGENTS.md / CLAUDE.md sentence, the README "Ask" section, evidence (the test case by `osd.ask`
   and `osd ask`, timings) and the `changes/` file.
2. **The MCP server.** `src/osd/mcp.py`, the `mcp` subcommand, `tests/test_mcp.py`, evidence (a real client's
   session pasted). The sentence already names `osd mcp`; slice 1 states that it arrives in slice 2.

## 3. Design

### `src/osd/ask.py`: the engine (standard library only)

- **`ask(question, tables=DEFAULT_TABLES, *, opener=None, withhold=frozenset()) -> Answer`.** `question` is a
  dict (ask/1 `question`) or an address string (`ask=...&...`). `tables` is a directory (`str` or `Path`) or a
  URL root (`http(s)://`, default `https://opensubsurfacedata.org/data/tables/`). `opener(url) -> bytes` is
  injected in tests. In the product it is `urllib` with a generic client name (`osd-ask/1`, no person or
  project) and a timeout; nothing is fetched at import.
- **Reading.** For each table it reads `<table>.json`, checks `version` is the table's `/1` (otherwise it
  refuses, naming the file and the version), picks the first `csv` or `csv-gzip` file, checks `bytes` and
  `sha256` before use (otherwise `TablesError` names the file and both digests), checks the CSV header row is
  the schema's columns in order, and checks the row count. Nothing else is read and nothing is written.
- **The contracts at run time (Codex F1, F2).** The engine validates with the four schemas themselves
  (`ask`, `wells`, `tops`, `units`), through `jsonschema`, which is already a dependency of `osd`
  (`pyproject.toml` `dependencies`); it is imported at the first call, never at `import osd`. Reading, answering
  and the opener are standard library (charter design 1; inbox note 1). The schemas come from
  `paths.SCHEMA_DIR` in a checkout. So that a wheel installed from git (README, "From Python") has them too,
  `pyproject.toml` gains one wheel line, `force-include` `schema/{ask,wells,tops,units}.schema.json` to
  `osd/schema/`, and `ask.py` reads the packaged copy when there is no checkout (inbox note 2: this uses the
  claim's pyproject line, since no extra is added). Validation is never skipped: with no schema found, the
  engine refuses with one sentence.
  - **Headers:** every header is validated against its table's `$defs/header` before any of it is used
    (version, files, sources, licences, area_names, hierarchy, dates). A header of another version is refused
    by name.
  - **In:** the question (a dict, or parsed from an address) is validated against ask/1 `$defs/question`. A
    question that is not ask/1 raises `QuestionError`, whose sentence names the first problem by its path
    (unknown `ask`, a missing, extra or ill-typed argument, an address out of order).
  - **Out:** every answer is validated whole against ask/1 before it is returned (measured: the cost is stated
    in the evidence). An answer that fails validation is a bug, raised, never returned.
- **Cache (Codex F7).** One policy for both forms. A location's validated snapshot (headers and rows) is kept
  for the life of the process (charter design 7). The three header documents are read again at every call
  (small) and compared byte for byte: when they are the same, the files are not read again; when one differs,
  that table is read anew. For a URL root that is three small requests per call. Tested both ways on the call
  list.
- **Only the tables a question needs (Codex F6).** `wells_in_area` reads `wells` only (its answer's `tables`
  names only wells); the other three questions read all three.
- **Speed (charter design 9).** Rows are kept as tuples from `csv.reader`, not dicts. A well row becomes a
  dict only when it is answered. The area columns are split and indexed lazily per (kind, area) on the first
  question that names an area. Tops are grouped by well once. Measured, the target is under 3 s cold for the
  test case from a local directory and under 0.5 s for a second question. If it is over, the stop rule applies
  and a note is written; there is no Parquet and no new dependency.
- **The answer.** The same function of the tables as ask/1 states, written afresh for speed (rows as tuples,
  lazy indexes); the reference answerer stays the tests' second opinion. The canonical answer is byte-equal to
  all 18 goldens, including the three `withhold` goldens.
- **The hosted seam (charter design 8).** `withhold` is that seam: empty locally, so `left_out_by_terms` is 0.
  A hosted service sets it. It is tested by goldens 14–16.
- **`Answer`.** A `dict` subclass holding exactly the ask/1 answer, so that `json.dumps` and `canonical()`
  work. It adds:
  - `.sentence`; `str(answer)` is the sentence plus one line per row (well name, id, source, licence, read);
  - `.rows`, the rows as plain lists of dicts; `.table()`, a pandas DataFrame when pandas is importable,
    otherwise an `ImportError` sentence;
  - `.link`, the site link `https://opensubsurfacedata.org/#` + the address (E61 reads the fragment; the page already keeps its state in the fragment as URL parameters, `#o=...`, in `site/app.js`).
- **`canonical(doc) -> str`** (ask/1: keys sorted, `,` `:`, no ASCII escapes) and **`address(question)`**.

### The lookups (charter design 3): candidates, never an answer

- **`areas(words, tables=…, kind=None) -> list[dict]`.** Areas of `wells.json` `area_names` matched by words:
  the words split on spaces, matched case-folded against the area's name and id, with space, `-` and `_`
  ignored inside a word. So "PL 046", "pl046" and "NO:21156" find `NO:21156`, "PL 046". Each candidate is
  {kind, area, name}, sorted by (exact name first, kind, name). It never chooses.
- **`units(words, tables=…, publisher=None) -> list[dict]`.** Units whose `name` contains every word
  (case-folded), each {publisher, publisher_name, unit, name, level}, labelled by publisher, sorted. "Hugin"
  gives Sodir's HUGIN FM and any other publisher's Hugin.
- **No candidate** is an empty list. The CLI and the MCP tool say "No area matches 'x'." / "No unit matches
  'x'."
- **Goldens.** `tests/fixtures/ask/golden/lookups.json` (an addition): "PL 9046" gives `ZZ:9046`; "hugin"
  gives fixa F1 and fixb B1, both labelled; "nothing" gives `[]`.

### `osd.ask` (charter design 4)

`src/osd/__init__.py` gains a lazy attribute (module `__getattr__`) so that `osd.ask` imports `osd.ask` on first
use. `import osd` stays free of the engine (subprocess test, as E49's). `osd.ask` is the module, made callable
like `osd.get` (E49's way): `osd.ask(question, tables=...)`. It has one helper per question:

- `osd.ask.wells_in_area(area, kind="licence", count_only=False, tables=...)`
- `osd.ask.wells_reached_unit(publisher, unit, ...)`
- `osd.ask.wells_in_area_reached_unit(area, publisher, unit, kind="licence", ...)`
- `osd.ask.units_met_by_well(well, ...)`

plus `osd.ask.areas(...)` and `osd.ask.units(...)`.

### `osd ask` (charter design 6)

`osd ask <question> [--area-kind K] [--area A] [--publisher P] [--unit U] [--well W] [--count-only]
[--tables LOC] [--json]`. Also `osd ask --address 'ask=...'`, `osd ask areas <words>` and `osd ask units
<words>`. It prints the sentence, the depth words and the rows (name, id, source, licence, read), or the
canonical answer with `--json`. Exit codes: 0 answered; 1 refused by ask/1 (unknown area, unit or well, with
the sentence); 2 for a question that is not ask/1, or tables that cannot be read.

### `src/osd/mcp.py` (charter design 5), slice 2: the protocol in the standard library

**Decision on the measurement:**
- The MCP Python SDK (`mcp` 2.3.0, 2 Dec) installs 33 MB in 30 packages (pydantic, starlette, uvicorn,
  httpx2, opentelemetry-api, ...) and is 28,027 lines.
- As an extra it would need `uv.lock` changes, plus a dev-group or CI change so that the gate can test the
  server. `ci.yml` and the Makefile are not this lane's.
- The stdio protocol the tool needs is newline-delimited JSON-RPC 2.0 with `initialize`,
  `notifications/initialized`, `ping`, `tools/list` and `tools/call`. That is about 150 lines we own, tested
  in the gate with no install.

So **stdlib, no extra**. The real-client check (acceptance 8) uses the SDK's own `ClientSession` over stdio,
installed in a throwaway virtual environment outside the repository. That is the proof that a real client
connects.

- **Protocol (Codex F4).** The server implements MCP revision **2025-11-25**, the newest handshake revision
  (spec `modelcontextprotocol.io/specification/2025-11-25`, basic lifecycle and tools). The transport is stdio:
  one JSON-RPC 2.0 message per line, UTF-8, no embedded newlines, nothing but messages on stdout, logs on
  stderr.
  - **Lifecycle.** `initialize` answers `{protocolVersion, capabilities: {tools: {listChanged: false}},
    serverInfo: {name: "osd", version}, instructions}`. `protocolVersion` is the client's when it is one of
    2024-11-05, 2025-03-26, 2025-06-18 or 2025-11-25; otherwise it is 2025-11-25, and the client decides.
    `notifications/initialized` and every other notification (no `id`) get no response. `ping` answers `{}`
    at any time. `tools/list` and `tools/call` before `initialize` get error -32002 ("not initialized").
    The modern stateless envelope (2026-07-28, `server/discover`) is not offered: it gets -32601, and a client
    falls back to the handshake. This is checked with the SDK's client in the evidence.
  - **Errors.** A line that is not JSON gets -32700 with `id: null`. A message that is not a request object
    (not an object, `jsonrpc` not "2.0", `method` not a string, `id` neither string nor integer, or a batch
    array) gets -32600. An unknown method gets -32601. An unknown tool name, or `params` that is not an
    object, gets -32602. Arguments that do not make an ask/1 question, an unknown area, unit or well, and
    tables that cannot be read are a tool result with `isError: true` and the sentence (2025-11-25: input
    validation errors are tool execution errors). The response `id` is the request's own. Nothing crashes
    the loop; EOF on stdin ends it with exit 0.
- **One place for the revision (answer 3).** `mcp.py` holds `REVISION = "2025-11-25"` and `OLDER = (2024-11-05,
  2025-03-26, 2025-06-18)`. Nothing else names a revision. Negotiation follows the specification's lifecycle: a
  client that asks for a revision the server supports gets that revision back; any other gets `REVISION`.
  Under a revision older than 2025-06-18, which has no `structuredContent`, the ask/1 answer goes as a second
  text item (its canonical JSON). Tested for each of the four.
- **What the server does not implement, by choice (answer 3).** No resources, no prompts and no completions
  (the capabilities name only `tools`). No sampling, roots or elicitation are asked of the client. No
  `logging` capability: logs go to stderr. No progress or cancellation (`notifications/cancelled` is read and
  ignored, since one call is short). No `notifications/tools/list_changed` (`listChanged: false`, the six tools
  are fixed), no pagination of `tools/list` (no `nextCursor`), no tasks, no batches (-32600), no HTTP
  transport, and no 2026-07-28 stateless envelope. A later epic that needs one adds it.
- **Tools (Codex F5).** There are six, each with an `inputSchema` with `additionalProperties: false`:
  - `wells_in_area`: {area_kind (enum, required), area (string, required), count_only (boolean, default
    false)}.
  - `wells_reached_unit`: {publisher, unit (required), count_only}.
  - `wells_in_area_reached_unit`: {area_kind, area, publisher, unit (required), count_only}.
  - `units_met_by_well`: {well (required), count_only}.
  - `find_area`: {words (required), kind (optional enum)}.
  - `find_unit`: {words (required), publisher (optional)}.

  The argument patterns and enums are ask/1's own `$defs/args`, copied into the input schemas at start (a
  test checks they are equal). A call's arguments become `{"ask": <tool>, **args, "count_only": args.get(...,
  false)}`, and that question goes through the engine's ask/1 validation, so a translated question is
  always ask/1 or refused. The descriptions say:
  - what "reached" means, and that "no published top" is not "did not reach";
  - that each row carries its source, licence and day read;
  - to find the area and unit with the two lookups first, never guessing an id;
  - to present the denominator sentence as given.
- **A result (Codex F3).** `structuredContent` is the ask/1 answer exactly (it validates against ask/1). The
  `content` is one text item: the sentence, the depth words, and the line "Link: https://opensubsurfacedata.org/#"
  + the address. With `count_only` false it also carries the rows in a compact form (name, well id, source,
  licence, read), at most 200 rows, and then a line that says how many more are in `structuredContent`.
  `outputSchema` is not declared (ask/1 is long); the description names `schema/ask.schema.json`. A lookup's
  result is `{"candidates": [...]}` in `structuredContent`, with one line per candidate in the text, or "No
  area matches 'x'."
- **Process.** `osd mcp [--tables LOC]`, started by the person's MCP client. The cache as above. Requests are
  answered one at a time, in order.

### Network sentence (charter design 7), AGENTS.md and CLAUDE.md

"`osd.ask(...)`, `osd ask` and `osd mcp`, which, given a URL root (the default, the published
`data/tables/`), read only the three tables' header documents and the files those name, at the person's call,
never at import (E60)."

## 4. Tests

**`tests/test_ask.py`** (slice 1):
- every golden answer is byte-equal through `ask.ask`, from a directory and from a URL root with an injected
  opener. The opener's call list is exactly the 3 headers plus the files they name, in that order (acceptance
  1, 3);
- every engine answer validates whole against ask/1 (the engine validates it too), and the canonical form matches the reference answerer's
  on the goldens;
- questions that are not ask/1: an unknown `ask`, a missing argument, an extra argument, `count_only` given
  as `"yes"`, an `area_kind` outside the enum, a bad `well` id, and addresses out of order. Each raises with
  its sentence (acceptance 1);
- tampered table bytes raise, naming the file and both digests (the mutation removing the check is killed); a
  header of another version, wrong columns and a wrong row count also raise (acceptance 2);
- the lookups' goldens (acceptance 4);
- `import osd` loads neither `osd.ask` nor `osd.mcp`, opens no socket, and every existing subcommand's
  `--help` works (acceptance 5);
- `osd ask`: the sentence and the rows for the test-case question; `--json` equals the golden; exit codes
  (acceptance 7);
- the embedded column lists and question rules equal the schemas; the answer's `link`; `str(answer)`;
  `.table()` with pandas present (dev has it) and the sentence without it (pandas hidden);
- the cache, for a directory and for a URL root: a second question reads the three headers and no table file
  (call list); a changed header makes that table read anew;
- a malformed header (a missing `sources`, a bad `read` date, a `files` entry without `sha256`) is refused
  before use (Codex F2).

**`tests/test_mcp.py`** (slice 2): a scripted client over pipes (`subprocess.Popen([python, -m, osd.cli, mcp,
--tables, fixture])`):
- `initialize`: the result's fields; the version echoed for each known revision, and 2025-11-25 for an unknown
  one; a notification gets no line back; `ping` answers;
- `tools/call` before `initialize` gives -32002;
- `tools/list`: six tools, each with a description and an input schema; the input schemas' args equal ask/1's;
- `tools/call` test case: `structuredContent` equals golden 06 canonically and validates against ask/1; the
  text carries the sentence and the link `https://opensubsurfacedata.org/#` + golden 06's address;
- `count_only` omitted means false; an extra argument, a wrong type, and an unknown area give `isError` true
  with the sentence; an unknown tool gives -32602;
- `find_area` "PL 9046" and `find_unit` "hugin" equal the lookup goldens;
- error codes: a malformed JSON line gives -32700 with `id` null; a non-object, a wrong `jsonrpc` and a
  batch array give -32600; an unknown method gives -32601. Each time the server lives on and answers the next
  request with its own `id`; EOF ends it with exit 0 (acceptance 6);
- outside the gate, in the evidence: the SDK's `ClientSession` (pinned `mcp==2.3.0`, throwaway virtual
  environment) connects, lists the tools and calls the test case (Codex F4).

**Mutations, named in each pull request:**

| | mutation |
|---|---|
| M1 | sha256 check removed |
| M2 | version check removed |
| M3 | count_only ignored |
| M4 | the hierarchy ignored ("exactly the unit" always) |
| M5 | `withhold` ignored |
| M6 | no-tops wells counted as not reached |
| M7 | the opener asked for a file not named by a header |
| M8 | the cache keyed by location only (a changed header not re-read) |
| M9 | the lookups choose the first candidate |
| M10 | `import osd` imports the engine eagerly |
| M11 | the server crashes on a malformed line |
| M12 | the server answers an unknown version with that version |
| M13 | header validation removed |
| M14 | answer validation removed (an answer with an extra key returned) |
| M15 | a notification answered |

## 5. Evidence (acceptance 8, not in the gate), `docs/program/evidence/e60/`

- The test case over the **live** published tables (`https://opensubsurfacedata.org/data/tables/`, generic
  client name, three headers and three files, about 4 MB), by `osd.ask`, by `osd ask`, and in slice 2 by the
  SDK's client connected to `osd mcp` (the session pasted). Expected 17 of 114.
- Cold and warm seconds, from a local directory (`build/catalog/tables`) and from the URL, by a script in the
  evidence (`timing.py`, run in a fresh process five times; the median and the worst stated). It exits
  non-zero over 3 s cold or 0.5 s warm, so the stop rule is checked by a command anyone can run. It is not a
  gate test, because a shared host's timing is not a contract (Codex F6). The cost of validating answers is
  stated in the same run.
- The SDK measurement, reproducible (Codex F8): `uv venv --python 3.12 <tmp>; uv pip install mcp==2.3.0`,
  `du -sh site-packages`, the package count and the line count, in `evidence/e60/sdk.md` with the date and
  platform; then the server's own line count.
- The gate's wall time.

## 6. Codex round (one), dispositions

Codex (one round, `E60-CODEX-REVIEW.md`, log beside it), verdict "not ready". All eight are taken. The
changes are in sections 3 to 5.

| | finding | disposition |
|---|---|---|
| F1 | answer validation skipped in a wheel | Taken. The schemas are packaged with one `force-include` line (inbox note 2), validation is never skipped, and with no schema the engine refuses. |
| F2 | headers not validated before use | Taken. Each header is validated against its `$defs/header`, with malformed-header tests and mutation M13. |
| F3 | `structuredContent` with `link` is not ask/1 | Taken. `structuredContent` is the ask/1 answer exactly, and the link goes in the text. |
| F4 | stdlib MCP underspecified | Taken. Revision 2025-11-25 pinned, the lifecycle and the error codes stated and tested, and the SDK client checked in the evidence. Stdlib stays, on the measurement (33 MB, 30 packages, and CI or dev-group changes outside the claim). |
| F5 | tool inputs unspecified | Taken. Six input schemas enumerated, `count_only` defaults to false, the args equal ask/1's, and every call goes through ask/1 validation. |
| F6 | speed not protected | Taken in part. Only the tables a question needs are read, and `timing.py` is a runnable check that fails over the limits. Not a gate test (shared host). |
| F7 | cache freshness inconsistent | Taken. One policy for both forms: headers read at every call, files re-read only when a header changed. Tested on both call lists. |
| F8 | SDK measurement not reproducible | Taken. `evidence/e60/sdk.md` records the commands, version, date and platform. |

## 7. The supervisor's answers (`inbox/e60-answers.md`, 2 Dec)

1. Validation through `jsonschema`, which is no new dependency: as section 3.
2. The wheel line is lent. The wheel carries `ask`, `wells`, `tops`, `units` and `manifest` schemas, and
   `paths.SCHEMA_DIR` falls back to them, which is one more file (`paths.py`, one line). That closes `osd.get`'s
   gap with `manifest.schema.json` too. An installed wheel answering a fixture question is run in the
   evidence (`evidence/e60/README.md`), since building a wheel needs hatchling from the network, so it is not
   in the gate.
3. Stdlib MCP. The revision is named in one place, the negotiation is tested, the real SDK session is pasted,
   and the list of what is not implemented is in section 3.

Measured in slice 1 (`evidence/e60/timing.txt`): the test case cold from a local directory takes 1.09 s
(median of 5, worst 1.11 s), and a second question 0.09 s. From the live URL it takes 2.06 s cold. A
whole-country answer (US, 85,707 rows) is 1.6 s with answer validation. Validation runs the schema on the
first 500 rows, and a later row runs it only when its shape is new (`check_answer`). Validating all 85,707
rows through the schema took about 6 s.

Measured in slice 2 (`evidence/e60/`): the server is 238 lines of standard library. The SDK's own client
(2.3.0) connects over stdio, negotiates 2025-11-25, lists the six tools and gets 17 of 114 from the live
tables (`mcp-sdk-client-live.txt`, with the wire session pasted). The mutations are 16 of 16 killed. Answer 4
(the country sentence) is in inbox note 4: the engine is unchanged, and the `wells_in_area` tool description
says that a country is its land outline.
