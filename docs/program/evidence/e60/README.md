# E60 evidence: Ask, the engine, the Python function, the MCP tool

Slice 1, 2 Dec 2026, on the controller (ophiolite-epic-01), branch `e60-ask-engine` from main `b9fb4cc`.

## The test case over the live published tables (acceptance 8)

`https://opensubsurfacedata.org/data/tables/`, built 2 Dec. Client name `osd-ask/1`. Read: `wells.json`,
`wells.csv.gz`, `tops.json`, `tops.csv.gz`, `units.json`, `units.csv.gz`, and nothing else.

- **By `osd.ask`** (`osd-ask-python-live.txt`): 17 of 114. With Sodir tops that do not include it: 6. With no
  Sodir tops, so not known: 91. These are the planner's counts by hand.
- **By `osd ask`** (`osd-ask-live.txt`): the same sentence, the 17 rows with source, licence and day read,
  and the link
  `https://opensubsurfacedata.org/#ask=wells_in_area_reached_unit&area_kind=licence&area=NO:21156&publisher=sodir&unit=69&count_only=false`.
  The lookups: "PL 046" gives PL 046, PL 046 E and PL 046 F; "Hugin" gives Sodir's HUGIN FM (69).
- **By an MCP client:** slice 2.

## Timings (`timing.txt`; `uv run python docs/program/evidence/e60/timing.py build/catalog/tables <url>`)

| from | cold (fresh process: import, read, answer) | a second question |
|---|---|---|
| local directory (`build/catalog/tables`) | median 1.09 s, worst 1.11 s (5 runs) | 0.09 s |
| the live URL | 2.06 s (2 runs) | 0.18 s (the three headers read again) |

The charter's limits are 3 s cold and 0.5 s warm, local. The reference answerer took 2.9–3.0 s for the
same question. A whole-country answer (US, 85,707 rows) takes 1.6 s, its validation included.

## Mutations (`mutations.txt`; `uv run python docs/program/evidence/e60/mutations.py`)

12 of 12 are killed. M11, M12 and M15 are the server's (slice 2).

## An installed wheel answers (supervisor answer 2)

Steps:
1. Build the wheel: `uv build --wheel -o <tmp>/wheel`. It carries `osd/schema/{ask,manifest,tops,units,wells}.schema.json`.
2. Install it into a throwaway Python 3.12 virtual environment outside the repository.
3. In that environment, run
   `python -I -c "import osd; print(osd.paths.SCHEMA_DIR); print(osd.ask.wells_in_area_reached_unit('ZZ:9046','fixa','F1', tables='<repo>/tests/fixtures/ask/tables').sentence); from osd import manifest; manifest._validator()"`.

The output:

    .../wv/lib/python3.12/site-packages/osd/schema
    Wells in licence PL 9046 (ZZ:9046) with a published top of HUGIN FM or of a unit below it in Fixture A's hierarchy: 6 of 10. With published tops from Fixture A that do not include it: 1. With no published tops from Fixture A, so not known: 3.
    manifest schema True

Before this change, an installed wheel had no `schema/`, so `osd.get`'s manifest check could not find
`manifest.schema.json`. The same `force-include` line and the `paths.SCHEMA_DIR` fallback close that too.
This is not a gate test: building a wheel fetches hatchling.

## A finding for the planner (not this lane's)

`osd.ask.wells_in_area("NO", kind="country")` answers 0. Sodir's wells are offshore, and the country
outlines in `areas/country.geojson` are land, so no offshore well has a country (H7: only its own point).
Licence and basin carry them. Asking by country for an offshore register says 0 and not "unknown". E61 or the
areas owner may want to say so on the page.
