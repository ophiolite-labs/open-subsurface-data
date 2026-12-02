## Verdict: REWORK

The approach is sound, but it leaves the new published contracts and their semantic boundaries insufficiently specified/tested.

HEAD reviewed: `89852a4b6b8d4aeb5c78ba804addc81911136c48`.

F1. Factual error: the cited evidence path is wrong. Strategy [line 12](/home/epic/src/osd-e63/docs/program/charters/E63-dots-the-publishers-own-shapes-STRATEGY.md:12) says `evidence/e36/outlines.md`; the tracked file is [docs/program/evidence/e36/outlines.md:17](/home/epic/src/osd-e63/docs/program/evidence/e36/outlines.md:17).

F2. Section 1 otherwise checks out at HEAD: 29 Map/FeatureServer manifests, 9 `arcgis` inputs, 8 corresponding outlines; ArcGIS fetching/derivation is as described ([__init__.py:157](/home/epic/src/osd-e63/src/osd/outlines/__init__.py:157), [extractors.py:355](/home/epic/src/osd-e63/src/osd/outlines/extractors.py:355)); outline/3 admits `field` ([outline.schema.json:19](/home/epic/src/osd-e63/schema/outline.schema.json:19)); H7 uses outline geometry and only falls back to a box without one ([areas.py:429](/home/epic/src/osd-e63/src/osd/areas.py:429)).

F3. `outline/4` is called a contract but `group`, `file`, and collection `inside` have no stated invariants beyond loose additive members. Alternative: schema them: nonempty string `group`; absolute `https?` URI `file`; `inside.thing`, `inside.by`, and an explicit nonempty input-name set. Freeze outline/3 and validate all committed files under /3 and /4.

F4. `records.json.inside` becomes public catalogue API with no schema, merely a build docstring ([build.py:1](/home/epic/src/osd-e63/src/osd/build.py:1), [strategy:96](/home/epic/src/osd-e63/docs/program/charters/E63-dots-the-publishers-own-shapes-STRATEGY.md:96)). Alternative: introduce and validate a versioned catalogue-output schema/fragment defining `inside`; retain a fixture proving old catalogue output validates. This follows ENGINEERING’s schema-as-contract rule.

F5. `group`/`file`/`inside` overload vague names and allow mixed-input outlines to count unrelated features. Alternative: rule `inside: {thing, inputs: [fields], group: FIELDTYPE}`; derive records the selected input names in outline `inside`; build counts only features from those inputs. Refuse absent/mismatched group configuration. This keeps source-attribute selection in `rules.yaml` (OSD-D11), while the committed outline—not rules—remains the build input.

F6. The record/tool boundary needs an explicit assertion: the record holds URL/CRS publisher facts; rules hold attribute selectors; derived outline holds copied publisher values. Add a test that adding `group`, `file`, or `inside` to a record is schema-invalid/ignored, while changing rule selectors alone changes derived output.

F7. The proposed equality fixture can pass while `group` values are normalized, null/empty values are counted, non-HTTP `file` values survive, or `inside.by` names one attribute while values came from another. Add targeted negative assertions for each, plus an outline with two inputs proving only declared inputs contribute.

F8. “Raise `simplify_m` until under 2 MB” has no acceptance test or deterministic selection rule ([strategy:106](/home/epic/src/osd-e63/docs/program/charters/E63-dots-the-publishers-own-shapes-STRATEGY.md:106)). It can pass by prose alone. Specify a finite tolerance ladder and a test/recorded refusal at the bound; otherwise leave size policy out of this slice.

F9. H7 extension is appropriate and does not require `areas.py` changes, but ensure its new polygon fixture has box middle in P3 and geometry only in P1; the existing tests demonstrate the general rule ([tests/test_areas.py:198](/home/epic/src/osd-e63/tests/test_areas.py:198)).

F10. No implementation scope creep into E64 or E46 is proposed: no `site/**` or `areas.py` change. Screenshot and first-load measurements are evidence only; keep them that way.
