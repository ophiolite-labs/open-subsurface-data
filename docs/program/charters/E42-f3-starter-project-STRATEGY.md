# E42 strategy: the F3 starter project (rev 2, 1 Dec 2026; review round 1 closed; STOPPED, see Status)

Kernel, cross-repo. Charter `E42-f3-starter-project.md` (with the amendments of 29 and 31 Oct) and
`E42-ophiolite-half.md`; E44 R-44.6 to R-44.8. Written at lane open by the lane's own agent.

```freshness
verified: 2026-12-01
repos:
  open-subsurface-data: f8bb66b
  arraybridge: cce46afcc
depends_on: E40, E41, E43, Ophiolite E129, Ophiolite E137, Ophiolite E139, Ophiolite E140
```

`arraybridge` is the Ophiolite monorepo (`/home/epic/src/ophiolite/ophiolite-integration`, read
with `git show origin/main:<path>` only; nothing there is changed). Ophiolite `origin/main` is
`cce46afccbd82257d94ae3d098c95ef1380eedea` (1 Dec 12:56 CET); the recipe commit is pinned when the
first committed run starts (S-pin below), and every later run uses the same commit.

**What a user can do after it merges.** Find F3 (Dutch North Sea) on the map, pick OpendTect,
ResInsight or Python, download the pack manifest, `osd get` it and open the survey's cube, wells,
logs and horizons in their own application, in metres, in time, with dGB Earth Sciences named and
CC BY-SA 3.0 stated; read what was decided per object and what was compared against dGB's own
survey.

## Status (rev 2, 1 Dec 2026): STOPPED before any committed run

Two stops fire and go to the supervisor (inbox `e42.md`, notes 1, 2 and 10): the recipe refuses on
the real catalogue and the record has no L3/L4 route for a deposit (F5–F7, kernel C0 outside this
claim); and **no full-grid F3 cube can be exported** (S4 fired by R1, row F16). The lane holds
until both are ruled; nothing below is executed past R1.

## Closing dispositions, review round 1 (Codex, 1 Dec; verdict REWORK; rows win over the text)

| # | Finding | Disposition |
|---|---|---|
| 1 | F1 miscounts the commands | Accepted: six Ophiolite `starter` verbs plus OSD's `put-derived` |
| 2 | The effective horizon limit is the project's `served_limits()['horizon_nodes']` (`ophiolite-sdk/ophiolite/starter.py:593-598`), not the platform default | Accepted: F4 and D5 now say "the chosen project's served limit"; R3 probes it first; S8 added |
| 3 | F8 is not a stop rule; acceptance 5 needs a working fetched-directory import | Accepted: S7 added; the layout fix is a prerequisite routed by the supervisor (note 4); R10 and its transcript travel in C3 |
| 4 | Acceptance 2 and 3 mutations have no owner | Accepted: R6m and R7m (live mutation runs, transcripts with exit status and sentence) in C3's evidence; the code under test is Ophiolite's (`starter python`, `starter resinsight`), so no OSD unit test is added for it |
| 5 | F14/D1 state verification and custody as fact | Refuted in part: they live on the `verification-results` branch by design (E40 decision 1), not on main; accepted to pin them: custody `ba6301cf….json` (document sha256 `32299cd2ad05cf34…`), verification `checked_at` 2026-12-01T10:04:05Z, branch at `e53b3ad`; a changed pin stops the run (S9) |
| 6 | F9–F11 are observations | Accepted: F9 is now measured on this host (R1, `docs/program/evidence/e42/rehearsal.md`); F11 re-measured at R0 |

## Re-verification on open (1 Dec 2026; OSD `f8bb66b`, Ophiolite `cce46afcc`)

The charter was verified 28 to 31 Oct. Rows here win over the text below and over the charter.

| # | Finding | Class | What changed in this strategy |
|---|---|---|---|
| F1 | The recipe exists and is merged (E129 complete 30 Oct, HANDOFF.md:677 and :728). It is six Ophiolite commands plus OSD's derived upload: `ophiolite starter export` → `build --export` → `opendtect`, `python`, `resinsight` → OSD `osd mirror put-derived` → `ophiolite starter finalise` (`ophiolite-sdk/docs/starter-packs.md`, `ophiolite-sdk/ophiolite/cli.py:795 starter`) | 2 | Evidence 1; run plan R2–R9 |
| F2 | The definition is `ophiolite.starter-definition/1` **JSON**; `osd validate` reads every `starters/*.json` as a pack (`src/osd/starters.py:67 pack_files`) | 2 | Design D2: the definition is committed as YAML at the claimed `starters/terranubis__f3-demo-2020__f3.yaml`, converted at run time |
| F3 | Capability statement, measured by Ophiolite: no headless route creates an OpendTect 7.0.10 survey or well (odbind opens existing surveys only; `od_process_segyio`, `od_DBMan --create`, `od_WellMan` do not; starter-packs.md "The survey must exist"); rips 2026.9.0.2 imports no SEG-Y (`cube: false`, HANDOFF.md:730) | 0 | Charter design 4 and 6 hold as written: two GUI steps (survey, well paths) |
| F4 | **The horizon limit was raised.** Ophiolite E139 (D96): `horizon_nodes` default 1,000,000, bounds 100,000–4,000,000 (`ophiolite-platform/services/project_gateway/limits.py:56`). The limit that binds is the chosen project's served `horizon_nodes` (`ophiolite-sdk/ophiolite/starter.py:593-598`). F3's eight horizons have 409,591–619,101 nodes (R1). The charter's "failed rows until Ophiolite raises the limit" (design 1 amendment, R-44.6, R-44.7) no longer describes the code; starter-packs.md is self-contradictory (1,000,000 in "Build", 100,000 in "What this version does not do") | 3 | Inbox note 3 before any change; design D5 plans converted horizon rows **if** the ruling agrees and the project serves at least 619,101 |
| F5 | **Export refuses on the real catalogue.** `starter_archive.evidence` (`ophiolite-sdk/ophiolite/starter_archive.py:163-168`) requires the archive's `outline_input` to be a record `inputs[]` entry by name and url. `records/terranubis/f3-demo-2020.yaml` has no `inputs`; record/6 `inputs.format` (`schema/record.schema.json`) has no value for an OpendTect archive. Ophiolite qualified with a stand-in catalogue (`conformance/roundtrip/live_packs.py:325 stand_in`) | 4 | Stop: inbox note 1. Nothing is committed from a recipe run until ruled |
| F6 | **L3 has no route for a deposit.** `outlines.check` (`src/osd/outlines/__init__.py:264`) passes only with record `inputs`, a `rules.yaml` `min_features` entry and the input's bytes stored by `osd verify --outlines` (`stored_inputs`, :91). None exists for a deposited archive; outline/3 has no `derivation` member, contrary to charter design 2 | 4 | Same note 1; C0 proposed outside this claim |
| F7 | **L4 has no route for a deposit.** `_rejections` (`src/osd/verify.py:797`) wants every fidelity input in the verification's `files`; F3's verification (branch `verification-results`, 1 Dec) has no `files`, only a `deposit` check | 4 | Same note 1; C0 |
| F8 | `osd get` writes a pack's artefacts at `<dest>/<collection>/<path>` (`src/osd/get.py:54 target`, keys = pack paths, `src/osd/manifest.py:288 from_starter`); the OpendTect import reads `PACK/files/<path>` (`ophiolite-opendtect/src/ophiolite_opendtect/starter_import.py:194`) and refuses links. Acceptance 5 ("the import runs from the fetched directory") fails on layout | 3 | Inbox note 4; R10 records the transcript either way |
| F9 | E138 live run on F3 (1 Nov, `E138-s1-f3-live-journey-COMMIT-STRATEGY.md` VR): 15 cubes, 13 refused by the exporter (7 sampling, 3 undefined samples, 2 components, 1 exporter stop); 8 of 12 single-component full-grid cubes hold NaN; E140 s3 since writes 8-bit cubes as SEG-Y format 8 with NaN as code −128 | 3 | Design D4: which cube is "the F3 cube" is frozen by rehearsal R1; stop rule S4 |
| F10 | E138: 8 F3 logs whose unit text holds a space are written with `_` and "disagree on both legs" | 3 | D6: the decision log names the mapping; stop rule S3 if a comparison counts it |
| F11 | Host: OpendTect 7.0.10 at `~/OpendTect/7.0.0` (relinfo `ver.base_lux64.txt` 7.0.10), its Python 3.10.11 at `~/OpendTect/Python`, odbind at `bin/python/odbind`; ResInsight **2026.09.0** at `~/.local/opt/resinsight-2026.09.0/`, rips 2026.9.0.2 in Python 3.12 venvs; no 2026.09.1. Amended acceptance 2 ("2026.09.0 or later") holds | 1 | Evidence 4 |
| F12 | E43 site (`site/app.js:699-748`, `site/starters.html:77-107`) reads `targets[].{application, version, import, artefacts[].{path,bytes,sha256,href}, oracle.{values,differences,compared}}`, `decisions`, `licence`, `fidelity`; shows only packs `osd build` published | 0 | Nothing to do; acceptance 6 of E43 checked by the supervisor |
| F13 | Claim gap: the fidelity document lives at `starters/fidelity/<file>` (`starters/README.md`), not under `starters/terranubis__f3-demo-2020__f3.*` | 2 | Inbox note 5 |
| F14 | Record note says "the deposit into the mirror is not yet made"; custody `ba6301cf….json` (held, copied 1 Dec) and the 1 Dec verification (L2) say otherwise | 2 | C2 updates `notes` |
| F16 | **R1 (measured on this host, `docs/program/evidence/e42/rehearsal.md`):** every full-grid single-component F3 cube holds undefined samples; `1 Original Seismics` has 600,515 of 619,101 traces (inlines 701–750 partly absent) and 2 undefined samples inside traced bins (inlines 155 and 179, 524 ms). The exporter refuses any trace with a non-finite or ≥1e29 sample (`ophiolite-opendtect/src/ophiolite_opendtect/export.py:271`); the cube is 2-byte, so E140's 8-bit form does not apply; starter export takes no window (E211 s3's `window_checked`, export.py:208, is not reachable from `starter_archive`). Clean cubes: two attribute sub-volumes and two one-inline velocity models. Wells: 2, 2, 17, 2 stations; 11 logs each; units `m/s x kg/m3` in two logs per well | 4 | S4 fired: note 10 |
| F15 | `starter build` and `starter opendtect` are online: they land every derived file in an Ophiolite project (`cli.py:2868`, configuration + access key). No project for OSD recipe runs is named anywhere | 3 | Inbox note 6 |

## The system, outside in

```text
[deposit F3_Demo_2023.zip, mirror + /mnt/.../osd-deposits]  (E41, held)
      | R1 extract (new dir, untrusted)       | custody + verification (branch verification-results)
      v                                        v
[ophiolite starter export] --odbind--> SEG-Y, horizons CSV, well tracks, LAS, outline.geojson
      v
[ophiolite starter build --export] --> Ophiolite project (F15)    starter.json, fidelity, files/
      v
[GUI: survey + 4 well paths] -> [starter opendtect] [starter python] [starter resinsight]
      v                                        (oracles into starter.json)
[design-5 oracle: dGB survey vs imported, odbind + segyio/lasio]   docs/program/evidence/e42  [C1]
      v
[osd mirror put-derived (supervisor)] -> [starter finalise] -> starters/*.json committed     [C3]
      v
[outline -> L3, fidelity -> L4 (needs C0)] -> [osd build -> site]   [C2, C4]
```

What to notice: everything above the line `put-derived` happens on the VPS and produces files; only
the four documents, the outline, the record's two fields, tests and evidence enter git.

## Design decisions (proposed)

- **D1 One input, everything else derived** (charter design 1). The archive is the pack's only
  input, `held: {as: deposited, key: mirror/terranubis/f3-demo-2020/ba6301cf…/F3_Demo_2023.zip}`.
  Exported files are `derived[]` with `from` the archive digest and are shared artefacts of all
  three targets (rule (g): one digest, one path).
- **D2 The definition is YAML in git, JSON on disk.** `starters/terranubis__f3-demo-2020__f3.yaml`
  is the source; the run converts it with `json.dumps(yaml.safe_load(...), indent=2)` into the work
  folder and records both sha256 in the evidence. A JSON under `starters/` would be checked as a pack.
- **D3 Targets** `["opendtect", "python", "resinsight"]` (archive packs allow this order,
  HANDOFF.md:730). Contents: one `seismic-3d`, `horizons` (eight, or what the ruling on F4 allows),
  `wellbore-paths` and `wellbore-logs` for F02-1, F03-2, F03-4, F06-1. Not in the pack, each named
  in the fidelity reason (R-44.6, counts from `unzip -l` by extension): 2D lines, the fault, faults
  sticks, picksets, random lines, wavelets, well ties, attribute sets, neural nets, bodies, models.
  2D lines and faults have Ophiolite routes now (E137) but are outside E42's charter (faults are
  "Out of scope"); adding lines is an E44 question, not this lane's.
- **D4 Which cube.** The rehearsal R1 lists the 15 cubes with their sampling, component count and
  NaN count; the pack takes the full-survey cube the publisher names as the original seismic when it
  exports (8-bit form if it is stored so), as a `chosen` decision with that note. If no full-grid
  cube exports, stop (S4).
- **D5 Horizons.** With the ruling on F4: either converted rows (E139's default) or `failed` rows
  with the node-limit reason (the charter as written). The archive row is `partial` with the
  untranslated classes when Ophiolite writes an archive row; if it writes one row per derived file,
  the untranslated classes go into the reason of the cube's row and the note says so (inbox note 3).
- **D6 Decisions.** CRS EPSG:23031 (`data`, the survey's own), checked against the well heads; time
  domain, ms; metres; publisher log names kept; units as odbind gives them, with the space→`_`
  mapping (F10) a `chosen` `units` line per affected well; log step chosen 0.5 m (the wells' own
  step per E138 §1) with its note; md reference KB (`data`, E129 (f) Q6).
- **D7 Two oracles, two homes.** `starter.json`'s oracles are Ophiolite's (pack file vs what the
  application holds after import). The charter's design-5 oracle (dGB's original survey vs the
  imported survey through odbind, then segyio and lasio as a second reader) is this lane's: a script
  in `docs/program/evidence/e42/oracle/` run in OpendTect's Python, its pure comparison module tested
  offline from `tests/test_starters.py`. Its output (`oracle-f3.json`: seeds, counts, differences)
  is evidence, not written into `starter.json` (R-T1: no hand edits).
- **D8 dGB named.** The pack `title` names dGB Earth Sciences, so both ATTRIBUTION.md files (the
  pack's own, `starter.py:343 attribution`, and the one `osd get` writes from the manifest entry
  title, `get.py:188`) name it; the custody attribution lines alone do not (they carry the record
  title).
- **D9 The pack publishes at the level it earns** (R-44.7). It does not wait for C0; the record's
  L3/L4 arrive when C0 merges and `osd verify` runs.

## Commits (this lane: C1–C4; C0 is slice 0, its own pull request)

Five commits including C0; the recipe runs between C1 and C3 produce no commits.

### C0 (slice 0, own pull request; claim extended 1 Dec) A held deposit counts as a stored input (L3) and a verification file (L4)

PR title (supervisor's answer 1): `record/7: an input may be a deposited archive (opendtect-archive);
a held deposit counts as a stored input for L3 and L4`. Branch `e42-record-7-deposited-archive`.

Why: F3's only bytes are a maintainer's deposit (E41). L3 needs the outline's input to be a stored
input of the record; L4 needs every fidelity input to be a file of the latest verification. Today
both look only at bytes the verifier fetched itself (`stored_inputs` reads `build/inputs/`;
`_rejections` reads the top-level `files`). The deposit is already evidence: the verifier rebuilds
the `deposit` check every run from the held custody/2 documents (`verify.deposit_check`, from
`mirror.deposits_of`). C0 lets the two rules read that same evidence, and nothing else.

```text
custody/2 deposit (mirror index)  --deposits_of-->  verify_record
        |                                              |-- deposit check (L2, as today)
        |-- (sha256, path) --> stored_inputs[url] ---->|-- outline-derived (L3)   [new route]
        `-- deposit check files ---------------------->`-- canonical-conversion (L4) [new route]
```

Rules, each the smallest that closes the route:

1. **record/7** (`schema/record.schema.json`): `inputs[].format` gains `opendtect-archive`, "an
   OpendTect survey archive the publisher serves as one download; url is the publisher's page
   for it; the bytes reach the catalogue as a maintainer's deposit (E41)". `$id` → `/record/7`;
   record/6 frozen as `tests/fixtures/schema/record-6.schema.json`. Nothing else changes.
2. **Stored input** (`outlines.stored_inputs(rid, inputs_dir, rec=None, deposits=())`): for each
   record input of format `opendtect-archive`, when the latest deposit event (the files the
   `deposit` check lists, `verify.deposit_check`) holds exactly one `.zip` file, the input counts as
   stored with digest `sha256("<that file's sha256>  <its path>\n")`
   — the value `input_sha256` gives that file fetched as one part, which is what Ophiolite writes
   (`starter_archive.outline_sums`). The sha256 and path come from the custody document the
   verifier already holds, never from the record. No deposit, or none or several `.zip` files in
   the latest event: not stored (the check then skips or fails as today). Fetched inputs unchanged.
3. **No fetch for a deposit-only rule** (`verify.verify_all`): `--outlines`/`--outline-inputs`
   derive only for records whose rule has `inputs`; F3's rule has only `min_features`, so the
   workflow does not refuse it every run with "no rule for any input". The rules invariant
   (`tests/test_outlines.py::test_rules_name_records_with_inputs`) admits a rule without `inputs`
   only for a record whose inputs are all `opendtect-archive`.
4. **Verification files** (`verify._rejections`, `apply_fidelity`, `carried_conversion`): the files
   of the latest verification, for L4 only, are its `files` plus the `files` of its passing
   `deposit` check (one helper, `verify.conversion_files`; nothing is written into `files`, so a
   starter's `held.as: verified` input is still checked against `files` alone). The
   L4 detail's "n of m" counts them; a network run keeps a passed conversion while the deposit's
   sha256 set is unchanged, and skips it ("the record's hashed files changed") when it changes.
5. **rules.yaml**: `terranubis/f3-demo-2020: {min_features: 5}` (one survey and four wells; the
   first reviewed run sets the count, rules.yaml's own rule).
6. **The record** (`records/terranubis/f3-demo-2020.yaml`, `inputs` only): one input
   `survey-archive`, `https://terranubis.com/datainfo/F3-Demo-2023` (the page the deposit was taken
   from, custody `publisher_page_url`), `opendtect-archive`. No level, checksum or verified word.

Review round (Codex, 1 Dec, REWORK; dispositions win over the text above, which is already amended):

| # | Finding | Disposition |
|---|---|---|
| 1 | "Exactly one held deposit document" cannot work: custody is one document per file and a deposit event holds several (the fixture has three) | Accepted: the binding is the one `.zip` file of the latest deposit event; none or several → not stored; tested on the three-file fixture |
| 2 | A `min_features`-only rule still derives, and the rules invariant demands `inputs` | Accepted: rule 3 and the invariant amended; a recording opener proves no fetch |
| 3 | Deposit files must not become `verification.files` (a starter's `held.as: verified` reads them) | Accepted: one L4-only helper, used in `_rejections`, the coverage text and both sides of `carried_conversion`; a test that a deposit does not satisfy `as: verified` |

Validation Record (C0, 1 Dec, this host): `make check` 97 s; 783 + 165 passed, one failure,
`tests/test_build.py::test_crossing_strings_keep_their_own_features` (tippecanoe 2.49.0 here, CI
pins 2.79.0; known, red on main on this host). Ten mutations, ten killed (enum value removed; `== 1`
→ `>= 1`; format test removed; two spaces → one in the digest line; deposit files dropped from
`conversion_files`; the deposit check's `pass` not required; derive predicate back to `rid in
rules`; carry compared to `files` alone; `stored_inputs` without the deposit; `min_features` 4).
`tests/test_stac.py` and `tests/test_outlines.py` change one `$id` assertion each (record/6 → 7).

Not changed: what L2 means; `deposit_check`; `outlines.check` (it already compares the stored
digest); the fetched-input path; any other format value.

Tests (`tests/test_schema.py`, `tests/test_outlines.py`, `tests/test_verify.py`), each with the
mutation it catches:
- record/6 fixtures and every stored record without `opendtect-archive` validate under the frozen
  record/6 and record/7; `opendtect-archive` is refused by record/6; `OpendTect-archive` by record/7.
- stored: the three-file fixture deposit (zip, README, LAS) → `{url: sha256(line)}` (literal);
  the outline's digest one hex digit off → `outline-derived` fail "differ"; no deposit → skip; a
  second `.zip` in the event → not stored; an input of format `segy` with a deposit → not stored.
- verify_all with a min_features-only rule calls no opener for that record (a recording opener).
- L4: a fidelity naming the deposit's sha256 and a verification whose `deposit` check passes →
  pass "1 of 1"; the same with the deposit check `fail` → "is not a file of the latest
  verification"; carried conversion kept with the same deposit, skip with another sha256.
- A deposit does not satisfy a starter input `held.as: verified` (`starters` check unchanged).
- Live, offline: the F3 verification of 1 Dec (pinned, a test fixture copy) plus a fidelity
  fixture → L4 accepted; plus an outline fixture with the right digest → L3 check passes.

### C1 Pack definition and the design-5 oracle

`E42: the F3 pack definition and the oracle against dGB's survey`
- Why: freezes what the recipe is asked to do and the code that judges it before any run.
- Stage: `starters/terranubis__f3-demo-2020__f3.yaml`; `docs/program/evidence/e42/oracle/oracle.py`
  (odbind reader, runs in OpendTect's Python), `docs/program/evidence/e42/oracle/compare.py` (pure);
  `tests/test_starters.py` (F3 oracle tests, appended).
- Tests (offline, explicit literals, well-formed mutations): one station shifted 0.01 m, one log
  sample +1, one horizon z +4 ms in a copy → exactly 3 differences, one per category; a horizon
  deleted → `inventory: missing <name>`; a seed change changes the sampled positions (seeds are
  part of the output); identical inputs → 0 with the counts frozen.
- Limit: the frozen counts (traces, stations, logs, horizon nodes) are filled from R1 before commit.

Validation Record (C1, 1 Dec, this host; cube held, so the definition has no `seismic-3d`):
- The definition, converted to JSON, is accepted by Ophiolite's own check
  (`ophiolite.starter_archive.definition`), run offline from a `git archive` of `cce46afcc` in a venv
  under the data folder. The build-time checks (evidence, custody, survey agreement) run at R2.
- `oracle.py` was run on dGB's survey as deposited, with OpendTect 7.0.10's Python and
  `--cube "1 Original Seismics"`:
  - `frozen: []`, so the survey agrees with R1.
  - A second run with `--positions` against the first gave 0 differences over 8 horizons (1,600
    positions), 100 traces (46,300 samples), 4 wells and 2,200 log samples. The oracle is
    deterministic.
  - Survey files unchanged (253 of 253). The snapshots stay in the work folder; no survey value is
    committed.
- The tests run offline in `tests/test_starters.py`: `oracle` and `definition_draft`, 7 tests.
  8 mutations of `compare.py`, 8 killed.
- Deferred to R5: the second reader (segyio, lasio) is written when the pack's file layout exists,
  so that it reads the pack's own files rather than an assumed layout.

### C2 The outline and the record's two fields

`E42: F3's outline from its survey (cube corners and four well heads)`
- Stage: `outlines/terranubis__f3-demo-2020.geojson` (Ophiolite's `outline.geojson`, the placeholder
  goes), `records/terranubis/f3-demo-2020.yaml` (`notes`: deposited 1 Dec; `known_issues` unchanged
  unless R1 finds one).
- Tests: `tests/test_outlines.py` is not claimed; the existing schema test covers the file. With
  C0, the L3 test lives in C4.
- Depends on note 1 (the outline names an `inputs` entry the record must have).

### C3 The pack documents

`E42: the F3 starter pack, built and compared (OpendTect, ResInsight, Python)`
- Stage: `starters/terranubis__f3-demo-2020__f3.json`, `starters/fidelity/terranubis__f3-demo-2020__f3.json`
  (note 5), `docs/program/evidence/e42/{oracle-f3.json, transcripts/*.txt, opendtect.png, resinsight.png, python.png}`.
- Only after: Ophiolite oracles 0 differences, design-5 oracle 0, put-derived done, finalise done,
  `osd validate` exit 0 with `--vdir` and `--custody` from `verification-results`.

### C4 Tests and the change file

`E42: F3 reaches L3 and L4 on the fixture build; the decision log names a missing well`
- Stage: `tests/test_starters.py` (appended), `changes/<date>-f3-starter-project.yaml`.
- Tests: acceptance 4, two separate assertions (L3 then L4 through `--fidelity-from`; the fidelity
  input mutated to `failed` keeps L3 **and**, separately, the validator refuses the pack); acceptance
  6 (one well's `depth-reference` deleted → `decision depth-reference for F03-4 (wellbore-paths) is
  missing`, the other three keep theirs). The L3/L4 assertions need C0; without it they are not
  written (no skip that passes).

## Run plan (no commits; transcripts into `docs/program/evidence/e42/transcripts/`)

All under `/mnt/HC_Volume_107082112/worktrees/osd-e42-data/` (the volume's root is root-owned, so
the brief's `/mnt/HC_Volume_107082112/osd-e42/` could not be made; `work/` for the extraction and
outputs, `env/` for venvs, `src/` for a `git archive` of the pinned Ophiolite commit; scripts in the
lane scratch, never beside the data). R6m: a copy of the pack with one SEG-Y trace corrupted, and
one with a well head shifted 1 m, each through `starter python` (refusal sentence, exit status).
R7m: the shifted-head copy through `starter resinsight`. One heavy job at
a time; OpendTect and ResInsight never together.

| Run | What | Needs |
|---|---|---|
| R0 | venvs: OSD (`uv sync`), Ophiolite SDK `[starter,pack]` from the pinned tree, connector into a venv over OpendTect's Python (`odbind.pth`, `libgssapi_krb5.so.2` link, HANDOFF.md:698), Connectors `[resinsight]` with rips 2026.9.0.2 | pin S-pin |
| R1 | Extract (`unzip` into `work/extract-<stamp>/`, 0700, member checks), rehearsal: odbind inventory (cubes with sampling, components, NaN; horizons with nodes; wells with stations and logs), counts only; frozen values for C1 | nothing |
| R2 | `starter export` | note 1 (record input) |
| R3 | `starter build --export` | note 6 (project) |
| R4 | OpendTect GUI under Xvfb: Create New Survey on the pack's sampling; import four well paths from `files/wells/<well>-positions.csv` (starter-packs.md "Logs"); screenshots | note 7 |
| R5 | `starter opendtect`, then design-5 oracle on dGB's survey vs this one | R4 |
| R6 | `starter python` | R3 |
| R7 | `starter resinsight` (launcher-owned ResInsight 2026.09.0) | R3, R5 finished |
| R8 | Inbox: exact `osd mirror put-derived terranubis/f3-demo-2020/f3 <dir>` with file list, sha256, bytes | R5–R7 at 0 |
| R9 | `starter finalise --custody` with the derived custody documents from `verification-results` | supervisor's answer |
| R10 | `osd manifest --starter` + `osd get` from the real mirror; import of R5 from that directory (F8) | C3 on a build |

## Stop rules (charter's, plus)

- S1 Charter: an oracle difference the decision log cannot explain → pack `unpublished`, finding to
  the Ophiolite half; outline corners unreadable through odbind → segyio headers.
- S2 A record, starter/1 or fidelity/1 change is needed (F5–F7 already): note, no schema edit.
- S3 An Ophiolite comparison counts F10's unit mapping as a difference → finding, pack unpublished.
- S4 No full-grid cube exports → stop with the exporter's sentences.
- S5 The GUI steps cannot be scripted under Xvfb within a working day → one hand session asked in
  the inbox (VPS over VNC, never the owner's MacBook).
- S7 No agreed layout for running an import from the `osd get` directory (F8) → C3 is not opened.
- S8 The chosen project's served `horizon_nodes` is below a selected horizon's node count (R1:
  409,591–619,101) → note before building.
- S9 The custody document or verification pinned in disposition 5 changed → stop, note.
- S6 Disk below 20 GB free on the HC volume or memory below 2 GB available during a run → stop the
  run, clean up, note.

## Validation Plan

- `make check` before every push (one tile test red on tippecanoe 2.49.0: known).
- `uv run osd validate starters/terranubis__f3-demo-2020__f3.json --vdir <vr>/ --custody <vr>/custody`
  exit 0 with no `unchecked here` line, `<vr>` a checkout of `verification-results`.
- Real external clients: OpendTect 7.0.10 Linux (odbind), ResInsight 2026.09.0 + rips 2026.9.0.2,
  segyio and lasio at the versions `ophiolite[pack]` resolves at the pin (recorded in `starter.recipe.tools`).
- Screenshots: OpendTect survey with cube, wells and a horizon; ResInsight wells and logs; the
  notebook's inline. Site screenshot is E43's acceptance 6 (supervisor).

## Left (owners)

- C0 kernel change (supervisor: lane or claim). - F8 layout (OSD manifest or Ophiolite import:
  supervisor routes). - starter-packs.md 100,000 vs 1,000,000 (Ophiolite). - 2D lines and the fault
  in a later F3 pack (E44).

## Review

Round 1 (Codex, 1 Dec, REWORK): closed, dispositions tabled at the top. Log in the lane scratch.

## Worktree state

Branch `e42-f3-starter-project` from `main` `f8bb66b`: rev 1 committed (fcbd428), rev 2 and
`docs/program/evidence/e42/rehearsal.md` committed after it. The extraction stays at
`/mnt/HC_Volume_107082112/worktrees/osd-e42-data/work/` (7.6 GB) while the lane holds; removed if the
ruling ends or postpones the lane.
