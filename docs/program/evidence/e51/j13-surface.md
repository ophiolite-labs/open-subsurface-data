# E51 J13: Licences on /shop.html, and the licences out of the first load

## First load, bytes

The build of 26 Nov (main 08ea48d, the real catalogue with Norway's and the United States' licences)
writes these index files:

| File | Bytes | First load before | First load after |
|---|---:|:-:|:-:|
| `areas.json` (area/1 index, unchanged) | 181,038 | read | not read |
| `areas-country.json` | 17,413 | — | read |
| `areas-province.json` | 30,311 | — | read when Provinces is chosen |
| `areas-basin.json` | 31,836 | — | read when Basins is chosen |
| `areas-licence.json` | 101,554 | — | read when Licences is chosen |

- **Before:** 991,831 bytes from the site at the first view with Countries on. This is E48's
  measurement (journey test "budget", `docs/program/evidence/e48/README.md`), with `areas.json` at
  181,052 bytes of it.
- **After, computed** (in #113): 991,831 − 181,052 + 17,413 = 828,192 bytes.
- **Measured, 29 Nov** (journey test "budget", controller, one browser, the same local build of the real
  catalogue for both pages; "before" is the page and test of `63bda42^`, "after" the page and test of main):

  | View | Before | After | Saved |
  |---|---:|---:|---:|
  | First load, first view, Countries | 995,204 B in 22 requests | **834,109 B** in 22 requests | 161,095 B |
  | First load over the North Sea (`map=5.00/57.0000/3.0000`) | 991,464 B in 27 | 830,369 B in 27 | 161,095 B |
  | Switching to Provinces, first view | 69,436 B in 6 | 99,747 B in 7 | −30,311 B (`areas-province.json`, read now) |
  | Switching to Basins, first view | 69,436 B in 6 | 101,272 B in 7 | −31,836 B (`areas-basin.json`) |

  The first load is now 166 KB under the 1 MB line, which leaves room for the United Kingdom's licences: they
  go into `areas-licence.json`, which is read only when Licences is chosen. Libraries (1,147,072 B from unpkg)
  and fonts are reported apart, as in E36. The before figure here is 3,373 B above E48's 991,831 because
  `records.json` was rebuilt since. Speed test "first load" passes: `areas-country.json` is requested before
  the tile headers come back.
- **Laptop:** no automated browser on the owner's MacBook (owner rule, 29 Nov). A real-laptop number, if
  wanted, is asked through the lane's inbox as one manual visit.

The budget test asserts that the first load asks for `areas-country.json` and `areas.pmtiles`, and that
it asks for neither `areas.json` nor `areas-licence.json`.

## What the page shows

The switch gets a fourth part, Licences, when `areas-licence.json` is in `files.txt`. A click on a licence
filters the list to its datasets. While Licences are drawn, each row names its blocks ("blocks 7/9, 7/12",
at most four and then "+N"). The attribution reads "Licences: Sodir, as of <date>; BOEM, as of <date>."
followed by the credit lines.

## Mutations (29 Nov, local; the code restored after each)

| Mutation | Fails |
|---|---|
| The page also fetches `areas.json` at the first load | `J8 switches …` ("only the chosen kind's files … + /data/areas.json"), `J13` ("no licence file at the first load"), `budget` ("no licence index at the first load (J13)"; 1,015,173 B) |
| The licence attribution without "as of" | `J13` ("the regulator, the date as of, the credit") |
| The build writes no `areas-<kind>.json` | `tests/test_areas_read.py::test_each_kind_has_its_own_index_file_equal_to_areas_json` (FileNotFoundError, `areas-country.json`) |

## Screenshots (29 Nov, local build of the real catalogue, live basemap)

The shots were made with `node shots.mjs` (scratch, Playwright through `tests/site/harness.mjs`). On the laptop
shots the attribution is opened, and it covers the kind switch at the bottom left.

| File | What it shows |
|---|---|
| `j13-licences-north-sea.png` | `#o=licence&n=1`, North Sea at zoom 5.5: Norway's licences that hold a dataset, their names; "39 datasets in this view"; "Licences: Sodir, as of 2026-11-25." and the NLOD credit |
| `j13-licence-clicked-pl046.png` | PL 046 clicked: "4 datasets in PL 046", the chip, the row "· blocks 15/8, …" (Sleipner 4D) |
| `j13-phone-licence-clicked.png` | The same at 390 × 844 |
