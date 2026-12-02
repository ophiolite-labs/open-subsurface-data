# E59 evidence: Sodir's tops, the first reading, the test case over the published tables

Taken 2 Dec 2026 on the controller (ophiolite-epic-01), branch `e59-norways-tops` on main `f6f441a`, outside the
gate.

## 1. The first real reading (`uv run osd tops read no`)

Three requests, client `areas-reader/1` (generic), one at a time:
- `https://factpages.sodir.no/robots.txt`: HTTP 404, so no rules (recorded in `tops/no/reading.json` `robots`);
- the two tables at E57's addresses.

Terms: NLOD 2.0 (`records/sodir/factpages.yaml`; `evidence/e51/terms.md`). The bodies were parsed as text in the
reader's process (CSV, strict) and never written to disk or executed; only the kept columns are committed.

A trial read with the same code but without the robots record came first and was replaced (strategy F3). That
makes six requests in all today.

| | strat_litho_wellbore | strat_litho_overview |
|---|---:|---:|
| bytes served | 3,347,281 | 518,176 |
| sha256 (same as E57's read this morning) | `383f16ee…81dbbc` | `87236502…b2b6` |
| rows | 41,587 | 183 |
| committed file | `tops/no/wellbore.csv`, 1,933,264 bytes | `tops/no/overview.csv`, 4,993 bytes |

- **Wellbores with tops:** 2,062. **Units:** 183. **Day read:** 2026-12-02.
- **Committed reading:** 1,939,671 bytes with `reading.json` (stop: 6 MB).
- **Depths:** every one is an integer in the served text, and none is empty.

## 2. The published tables (`uv run osd build`)

| file | bytes (stop: 4 MB gzipped) | rows |
|---|---:|---:|
| `tables/tops.csv.gz` | 379,404 | 41,587 |
| `tables/tops.json` | 1,700 | |
| `tables/units.csv.gz` | 1,881 | 183 |
| `tables/units.json` | 1,191 | |

- **Tops rows whose wellbore has no well point in `outlines/sodir__factpages.geojson`:** 0 (E57: 0). The
  9,830 Sodir well points carry every one of the 2,062 wellbores, so no row is left out.
- **Time added to a build** (`tables.write_tops`, `perf_counter` around the call in a fresh process, three runs):
  1.04 s, 1.00 s and 1.05 s. There is no cache, so cold and warm are the same (stop: 10 s cold).
- **Whole builds on this host:** 87.6 s with the areas cache cold (667,352 point lookups, E58's) and 39.0 s
  warm.

## 3. The test case over the published files

`uv run python -I docs/program/evidence/e59/answer.py build/catalog/tables`: the E57 reference answerer
(`tests/fixtures/ask/reference.py`) reads only `wells.json`, `tops.json` and `units.json`, and the files they
name, with sha256 checked.

```
ask=wells_in_area_reached_unit&area_kind=licence&area=NO:21156&publisher=sodir&unit=69&count_only=false
counts: in_scope 114, matched 17, with_publisher_tops 6, without_publisher_tops 91, left_out_by_terms 0
```

> Wells in licence PL 046 (NO:21156) with a published top of HUGIN FM or of a unit below it in Norwegian Offshore
> Directorate (Sodir)'s hierarchy: 17 of 114. With published tops from Norwegian Offshore Directorate (Sodir)
> that do not include it: 6. With no published tops from Norwegian Offshore Directorate (Sodir), so not known: 91.

The 17 wells are E57's 17, with no difference: 15/9-1, 15/9-2, 15/9-3, 15/9-4, 15/9-5, 15/9-6, 15/9-7, 15/9-8,
15/9-11, 15/9-12, 15/9-13, 15/9-18, 15/9-19 A, 15/9-19 B, 15/9-19 SR, 15/9-19 SR2 and 15/9-21 S.

Depth, as the answer states it: "Top depths from Norwegian Offshore Directorate (Sodir): measure measured depth,
reference kelly bushing, unit m. Bottom depths from Norwegian Offshore Directorate (Sodir): measure not stated,
reference not stated, unit m."

## 4. Mutations

`uv run python docs/program/evidence/e59/mutations.py`: 13 mutations, all killed. They are M1 to M11 of the
strategy, plus a parent cycle accepted and a non-finite depth accepted.

The last one found a real gap: `check_rows` checked only `lon` and `lat` for NaN. It now checks every number
column. The workflow's two (strategy M12, M13) belong to PR 2.

## 5. The gate

`make check`: 76.2 s wall time on this host. It had one failure, `test_crossing_strings_keep_their_own_features`,
the known red with this host's tippecanoe 2.49.0; everything else passed (922 + 182 tests).
