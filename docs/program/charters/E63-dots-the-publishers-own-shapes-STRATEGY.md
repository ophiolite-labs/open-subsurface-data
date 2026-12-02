# E63 strategy: a dataset served as a map layer is drawn by the publisher's own shapes

Lane osd-e63, branch `e63-fields-as-shapes`, verified against main `89852a4` on 2 Dec 2026.
Charter: `E63-dots-the-publishers-own-shapes.md`. Codex round: `E63-dots-the-publishers-own-shapes-CODEX-REVIEW.md`
(dispositions at the end of this file).

## 1. What exists (verified)

- **Map-layer records.** 29 records have an ArcGIS `MapServer`/`FeatureServer` `origin.manifest_url`.
  9 carry an outline input `format: arcgis` (E29, record/5; `rules.yaml:121-157`); 8 of those have a
  committed outline (5 from E29, `bcer`, `ut-dogm`, `nd-dmr` from E36 #52); `va-energy/gas-oil-wells` has
  none (publisher TLS certificate expired, `docs/program/evidence/e36/outlines.md:17`). 20 carry the layer only as the
  verifier's listing address. Why (inbox `e63.md` note 1): E29's scope was the 13 ArcGIS records in
  `verifier/samples.yaml` at main `7d86017` (23 Oct 18:37); 4 of them were refused for size (>50,000
  features), and 16 records were added after that commit (23 Oct 20:23 to 24 Oct 06:30) by the catalogue
  lanes; nothing adds an outline input when a record is added, and no check names a layer record without
  one. The charter's "one record uses arcgis" is 9; "28 still dots, 1 with an outline" is 21 and 8.
- **Derivation.** `osd verify <id> --outlines` → `outlines.fetch_inputs` (`__init__.py:184`, the verifier's
  Opener, robots obeyed; for `arcgis`: `?f=json`, the count, pages in object id order with `outFields` from
  `arcgis_out_fields`, `extractors.py:244`) → `derive` (`__init__.py:219`: one extractor per input,
  polygons simplified by `simplify_m` and rounded, feature properties `record_id kind name approximate
  source [publisher_id uwi osd:period_*] feature_id input [simplified_m rings_dropped]`) → `write_outline`.
  `register_arcgis` (`extractors.py:355`) reads Esri polygons with holes (`esri_geometry`) and takes the
  object id as the feature key. A feature property carries only name, uwi, kind and dates: there is no
  place for a publisher attribute such as a field type or a file address.
- **Outline contract.** `schema/outline.schema.json` is outline/3; `kind` already admits `field`; neither
  the feature nor the collection forbids extra members (no `additionalProperties: false`), so additions are
  additive. outline/1 and /2 are frozen under `tests/fixtures/outlines/schema/` and tested
  (`tests/test_outlines.py:532,694-706`).
- **Catalogue.** `build.py:99-137` joins each record with its level and reads its committed outline into
  `outlines.geojson` (every feature property but `osd:period_*` goes to the map layer and the tiles).
  `records.json` says nothing about a record's shapes. No schema under `schema/` describes the records
  array of `records.json` (`area.schema.json:307` describes only `records[].areas`; manifest/fidelity pin
  `catalog.records_digest`).
- **Areas (H7).** `areas.record_shapes` (`areas.py:429`): an outline's features are the positions, polygons
  are intersected edge by edge (`areas.py:410-419`); without an outline the box middle names a country,
  province and basin, never a licence (`COUNT_RULE = "e46-count-3"`). A committed polygon outline is
  therefore enough for "a licence only where a field lies": `areas.py` is not touched.
- **The slice-1 layer** (3 study requests on 2 Dec, `evidence/e63/slice1.md`): `UKCS_petroleum_production_
  data_by_field_(ED50)/FeatureServer/0`, polygons, `OBJECTID`, `maxRecordCount` 2000, pagination true,
  wkid 4230; fields `FIELDNAME` ("Field name"), `HOST_FAC`, `URL` ("url"), `FIELDTYPE` ("Field type").
  40 features, `FIELDTYPE` GAS 33, OIL 7; 40 `URL` values, 39 distinct (MURDOCH and MURDOCH K share
  `MURDOCHK_P451_…zip`). So "one file each" is false: 40 fields, 39 files. `services-eu1.arcgis.com/robots.txt`
  answers 403 ("Invalid URL"): the verifier treats a 4xx robots answer as allow-all (`verify.py:402`).
  Terms: NSTA User Agreement June 2023, non-commercial (OSD-D38, the owner's ruling covers display on this
  non-commercial site; the record keeps `redistribution: restricted`).

## 2. The rule for the fields layer

Record (publisher facts only; schema record/7 unchanged):

```yaml
inputs:
  - name: fields
    url: "https://services-eu1.arcgis.com/OZMfUznmLTnWccBc/arcgis/rest/services/UKCS_petroleum_production_data_by_field_(ED50)/FeatureServer/0"
    format: arcgis
    crs: "EPSG:4230"
```

`rules.yaml` (tool configuration, OSD-D11):

```yaml
nsta/production-data-by-field:
  min_features: 40      # 2 Dec 2026: 40 field polygons, as the layer counted
  inside: {thing: fields}
  inputs:
    fields: {extractor: register-arcgis, kind: field, name: FIELDNAME, group: FIELDTYPE, file: URL}
```

Two new input-rule keys, read by `_ident`/`_features` for every extractor that goes through them
(`register-wfs`, `register-arcgis`) and asked for by `arcgis_out_fields`:
- `group: <attribute>`: the feature carries `group`, the publisher's value verbatim (string; absent when
  the value is null or empty).
- `file: <attribute>`: the feature carries `file`, the publisher's address of that feature's own file,
  verbatim, only when it is an `http(s)` URL (anything else is left out, not repaired).

One new record-rule key: `inside: {thing: <word>, inputs: [<input>, …]}` (`inputs` optional, default
every input with a rule), the publisher's word for what a feature is and the inputs counted. With it,
`derive` writes the collection member `"inside": {"thing": "fields", "by": "FIELDTYPE", "inputs":
["fields"]}`, `by` being the `group` attribute of the counted inputs (refused when they name different
`group` attributes or none, or name an input the derivation did not use; Codex F5). The outline is the
contract the build reads (OSD-D12): the build never opens `rules.yaml`. A record input cannot carry
`group`, `file` or `inside` (record/7 refuses unknown input members; tested, Codex F6).

## 3. "Inside" in the catalogue

`records.json`, per record, only when its committed outline has an `inside` member:

```json
"inside": {"thing": "fields", "total": 40, "by": "FIELDTYPE", "counts": {"GAS": 33, "OIL": 7}, "files": 39}
```

`total` = the outline's features from the inputs `inside` names; `counts` = features per `group` value, keys sorted, features without a
value not in `counts` (so `total` minus the sum says how many have none); `files` = distinct `file`
addresses, present only when at least one feature has one. Nothing about files beyond that: the count
is of the layer's own URL attribute, which is the record's listing (`manifest_url` is this layer). E64
writes the words ("40 fields, 33 gas, 7 oil, 39 files").

**Contracts.** `inside` is a build-output field of `records.json`, whose records array no schema
describes: documented in `build.py`'s docstring and pinned by `tests/test_build.py`; no `record` or
`area` schema changes. The outline file gains `group`, `file` (feature) and `inside` (collection):
**outline/4**, additive; outline/3 frozen as `tests/fixtures/outlines/schema/outline-3.schema.json`, every
committed outline and the frozen outline-2 fixtures still validate; the pull request title names it.
Existing outlines are byte-identical (no rule of theirs names `group`, `file` or `inside`). The digest
`catalog.records_digest` changes only for a build whose records carry `inside`, as it does for any level.

## 4. Size bound for a committed outline

From the files committed (`outlines/`: 372 B to 1.5 kB for single surveys, 0.1 to 2.1 MB for registers
under 5,000 features, 3.7 to 17.5 MB for Sodir, NLOG and registers above 20,000) and OSD-D16: a map
layer drawn by this epic commits at most **2 MB**; above it the existing `simplify_m` is raised per record
(named in `rules.yaml`, recorded as `simplified_m`) until under, else the record stays a dot with the
size written in the survey. There is no tolerance ladder (Codex F8): a layer drawn at the default
50 m that is over 2 MB stays a dot in slice 2, unless its own pull request names a `simplify_m` for it with
the bytes before and after. Registers of wells above 20,000 features keep OSD-D16's 25 MB, and above
50,000 E29's refusal (they stay dots, reason "over 50,000 features"). Slice 1 is expected far below
(40 polygons at 50 m and 5 decimals); the number is stated in the pull request.

## 5. Commits (slice 1, one pull request), each with its test

1. Docs: this strategy, the Codex review and dispositions, the charter's Context corrected (Context only).
2. outline/4: `schema/outline.schema.json` gains `group`, `file`, `$defs.collection.inside`; outline/3
   frozen. Test: the four committed polygon/point families and the outline-2 fixtures validate under
   outline/4; the frozen /3 validates every committed file; the `$id` ends `/outline/4`.
3. Extractor: `group`, `file` in `_ident`/`_features`, `arcgis_out_fields`; `inside` in `derive`.
   Fixture `tests/fixtures/outlines/arcgis-fields/` (layer in EPSG:4230, two pages of `maxRecordCount` 2:
   ALPHA "GAS" with a hole, BRAVO "GAS" and BRAVO K "Oil" sharing one file, CHARLIE with an empty type and
   a `URL` that is not an address) derives to the committed `tests/fixtures/outlines/arcgis-fields.geojson`
   byte for byte; values verbatim ("Oil" stays "Oil"), empty or null values and non-http addresses left out
   (unit test of `_attrs`); a page query asks for `FIELDTYPE` and `URL`; two inputs of which `inside`
   names one; `inside` refused without one `group` or with an input not used; a rule without
   `group`/`file`/`inside` derives without them; record/7 refuses the three keys on an input.
4. Build: `inside` in `records.json`. Tests in `tests/test_build.py`: the fixture record gets
   `{thing, total 4, by, counts {GAS 2, Oil 1}, files 2}`; a record whose outline has no `inside` gets no
   key; only the inputs `inside` names are counted; in the real build exactly the records whose committed
   outline has an `inside` member carry it.
5. H7 extended (`tests/test_areas.py`): two field polygons, one inside licence P1, one around licence P2,
   while the box middle lies in P3: names P1 and P2, not P3; without the outline, no licence (Codex F9).
6. Slice 1 data: the record's `inputs`, the rule, `outlines/nsta__production-data-by-field.geojson`
   from `osd verify nsta/production-data-by-field --outlines` (maintainer's run, 4 requests);
   `changes/2026-12-0x-uk-fields-as-shapes.yaml`; `evidence/e63/slice1.md`: 40 features, GAS/OIL counts,
   39 files, the licences and blocks the record now names (from a local build), its level in a local
   verify, the file's bytes, outline tiles before and after, the first-load budget test green, the
   screenshot of the southern North Sea, and every other outline's sha256 unchanged.

Slice 2 (separate pull requests): the survey table `evidence/e63/survey.md` (id, layer, features, geometry,
terms and robots, verdict draw / simplify / leave with reason), then one pull request per publisher batch
with the same numbers per record.

## 6. Mutations (run by hand, each named red in the pull request)

| # | Mutation | Caught by |
|---|---|---|
| M1 | `group` read from the `name` attribute | fixture outline equality (commit 3) |
| M2 | the extractor drops the last feature of a page | fixture outline equality; build `total` |
| M3 | the build counts by `kind` instead of `group` | build `counts` test |
| M4 | the build writes `inside` for every outline | "no `inside` without the member" test |
| M5 | `file` left out of the feature | fixture outline equality; build `files` |
| M6 | `files` counts features, not distinct addresses | build `files` == 2 (three with an address) |
| M7 | `arcgis_out_fields` omits `group`/`file` | page query test |
| M8 | `areas`: a licence from the box middle again | H7 extended test (commit 5) |
| M9 | the build counts features of every input, not `inside.inputs` | build "only the inputs it names" |
| M10 | `_attrs` keeps a non-http `file` or an empty `group` | `_attrs` unit test; fixture equality |

## 7. What this lane does not do

`site/**` (E64 draws "Inside" and the click card); `src/osd/areas.py`; fields as an area kind; layers not
served as a map layer; anything whose terms forbid the read or the display (left a dot, reason in the
survey).

## 8. Codex round (2 Dec, `E63-…-CODEX-REVIEW.md`): REWORK; dispositions

| F | Disposition |
|---|---|
| F1 | Accepted: the path is written in full. |
| F2 | Noted: section 1 confirmed at `89852a4`. |
| F3 | Accepted: outline/4 states `group` non-empty, `file` an `http(s)` URI, `inside` {thing, by, inputs} required and closed; outline/3 frozen; every committed file validates under /3 (those without `inside`) and /4. |
| F4 | Declined, within the charter: design 3 bumps a schema only "if a schema under `schema/` describes that output"; none describes the records array of `records.json`. Adding a catalogue schema is a kernel addition beyond this charter; `inside` is pinned by `tests/test_build.py` and the docstring. Inbox note 2 names it for the planner. |
| F5 | Accepted: `inside.inputs` in the rule and in the outline; the build counts only those inputs' features; mismatched or absent `group`, or an unused input, refused. |
| F6 | Accepted: record/7 refuses `group`, `file`, `inside` on an input (test); rule selectors change the derived output (fixture). |
| F7 | Accepted: verbatim values ("Oil"), empty and null values, non-http addresses, two inputs, each asserted. |
| F8 | Accepted: no ladder; over 2 MB at the default stays a dot unless its own pull request names a tolerance with the bytes. |
| F9 | Accepted as written in commit 5. |
| F10 | Noted. |

None changes the charter's design; the lane continued on its default.

## 9. Supervisor's answer 5 (2 Dec 13:15): `inputs.<name>.read` in outline/4

`fetch_inputs` writes `read` (the UTC day of the fetch, injectable `now`) into each `inputs.json` entry;
`derive` copies it into the collection's `inputs.<name>.read` when the entry's url and sha256 are the
bytes derived from (otherwise no `read`). outline/4 states it optional (`format: date`); outline/3
refuses it (closed input entries). Existing outlines stay byte-identical; slice 1b re-derives the nine
register outlines so that each records it.
