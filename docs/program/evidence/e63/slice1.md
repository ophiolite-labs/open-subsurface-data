# E63 slice 1: `nsta/production-data-by-field` drawn by its 40 field shapes

Lane osd-e63, 2 Dec 2026, branch `e63-fields-as-shapes` on main `89852a4`. Local runs on the controller.

## The publisher's layer, terms and robots (before any read)

- Layer: `services-eu1.arcgis.com/OZMfUznmLTnWccBc/arcgis/rest/services/UKCS_petroleum_production_data_by_field_(ED50)/FeatureServer/0`,
  `esriGeometryPolygon`, `objectIdField` OBJECTID, `maxRecordCount` 2000, `supportsPagination` true, wkid 4230
  (ED50). Fields: `FIELDNAME` ("Field name"), `HOST_FAC` ("Host facility"), `URL` ("url"), `FIELDTYPE` ("Field type").
- Robots: `https://services-eu1.arcgis.com/robots.txt` answers HTTP 403 ("Invalid URL"); the verifier reads a
  4xx robots answer as no rules (RFC 9309 2.3.1.3, `verify.py` `_Robots`).
- Terms: NSTA User Agreement, June 2023 (the record's `licence.url`): copy, publish, adapt, "exploit the
  Information non-commercially". OSD-D38 (the owner, 26 Nov): NSTA geometry may be read and drawn on this
  non-commercial site with the regulator's statement and credit; not handed to commercial use. The record
  keeps `redistribution: restricted` and the outline carries the record's licence (OSD-D13).
- Study reads (outside the repository, User-Agent `open-subsurface-data-verifier`, no names): robots.txt, the
  layer description, one attribute query without geometry. Then the maintainer's run below (4 requests to
  the layer: description, count, one page; and the record's own L1/L2 reads). Study files deleted.

## The run

`uv run osd verify --outlines nsta/production-data-by-field` (22 s):

    L3  nsta/production-data-by-field  (origin ok HTTP 206 …; files-checksummed: pass (whole layer checked
    (40 features, esri-json) …; edit date 2026-01-27T16:27:51+00:00 unchanged during paging);
    licence-text-captured: pass …; outline-present: pass (40 features);
    outline-derived: pass (40 features derived from 1 inputs, every input sha256 equal to the stored bytes
    (min_features 40)))

Input sha256 (of its SHA256SUMS) `3a7e9fb5…74cf59f`: layer `15340002…`, count `514aa02b…`, page-000000 `c1c5d4f8…`.

## The numbers (acceptance 3)

| | |
|---|---|
| features | 40 polygons (no multipolygons), 0 rings dropped at 50 m, 0 unplaced |
| by `FIELDTYPE` | GAS 33, OIL 7 (the charter's numbers) |
| files | 39 distinct `URL` addresses for 40 fields: MURDOCH and MURDOCH K share `MURDOCHK_P451_CONOCO_PHILLIPS_CoP_DATA.zip` |
| `records.json` `inside` | `{"thing":"fields","total":40,"by":"FIELDTYPE","counts":{"GAS":33,"OIL":7},"files":39}` |
| level, local verify | L3 ("Outline from the data") |
| committed file | `outlines/nsta__production-data-by-field.geojson`, 56461 bytes, sha256 `33ad757b…` (bound 2 MB); its input names `"read":"2026-12-02"` (answer 5) |
| other outlines | byte-identical: `git diff main -- outlines/` shows the one new file only |

Licences and blocks the record names (local build; before: no licence, no block since H7, basin `usgs-4028` by
its box middle):

- licence (13): GB:P12, GB:P16, GB:P2498, GB:P2607, GB:P2616, GB:P2617, GB:P2668, GB:P2669, GB:P2670,
  GB:P2676, GB:P295, GB:P39, GB:P8. Fewer than 40: these fields ceased production since 2018 and many of their
  licences are no longer in NSTA's current licence layer (`areas/licence/gb.geojson`).
- blocks (45): 16/8a, 20/5a, 20/5e, 21/1a, 22/30a, 29/2a, 29/2c, 29/3a, 29/3b, 29/3c, 29/7a, 29/8a, 30/16a,
  30/16b, 30/16c, 30/16t, 42/28a, 44/13a, 44/16c, 44/17b, 44/18a, 44/19b, 44/21d, 44/22, 44/23a, 44/23b,
  44/27, 47/3a, 47/3b, 48/10, 48/13a, 48/14a, 48/15c, 48/19a, 48/20a, 49/6c, 49/11c, 49/12d, 49/17b, 49/18a,
  49/19a, 49/21a, 49/23a, 49/27a, 49/27b.
- country GB; province none; basin `usgs-4025`, `usgs-4036` (from the shapes, no longer the box middle).
- Not P2650 (the box middle's licence of finding 3): correct.

## Sizes (acceptance 5; tippecanoe 2.49.0 on this host, CI pins 2.79.0)

| | before (main's data) | after |
|---|---|---|
| `outlines.pmtiles` | 115,131,539 | 115,315,890 (+184,351) |
| `records.json` (no verification records, as CI) | 526,176 | 527,020 (+844: `inputs`, `inside`, 13 licences, 45 blocks) |
| first load of `/` from the site (front.test.mjs budget, 1,010,000) | 1,004,758, ok | 1,012,030, **over by 2,030** |

The first view (zoom 3.3 over the North Sea) now loads the 40 field polygons in its outline tiles: +6.4 kB of
tiles, +0.8 kB of `records.json`. Without the `file` address in the map layer it is 1,010,704, still over.
Stop rule of the charter: numbers written (inbox `e63.md` note 3), continuing on its default.

## Gate

`make check` locally: 175 passed, 1 failed, `test_crossing_strings_keep_their_own_features` (the known tile
test on this host's tippecanoe 2.49.0); `make test-rest` 792 passed. Gate wall time on this loaded host 2 min 6 s.

## Mutations (each run by hand, red, reverted)

Targeted tests: `tests/test_outlines.py`, `tests/test_build.py`, `tests/test_areas.py` (-k field, attributes,
inside, record_input, group); unmutated 17 passed.

| # | Mutation | Red |
|---|---|---|
| M1 | `group` read from the `name` attribute | 4 (fixture outline, name/type/file, `_attrs`, no-rule) |
| M2 | the last feature of the last page dropped | 6 (fixture outline, …) |
| M3 | the build counts by `kind`, not `group` | 2 (build `inside`, inputs counted) |
| M4 | `inside` written for every outline | 2 + 2 errors |
| M5 | `file` left out | 3 |
| M6 | `files` counts features, not distinct addresses | 2 |
| M7 | the page query omits `group`/`file` | 3 (incl. the outFields test) |
| M8 | `areas.count`: a licence from the box middle again | 1 (H7 extended) |
| M9 | the build counts every input, not `inside.inputs` | 1 |
| M10 | a non-http `file` kept | 3 |

## Screenshot

`slice1-southern-north-sea.png`: local build, `#sel=nsta/production-data-by-field&map=6.20/54.0000/2.0000`,
1400×900: the fields drawn (highlighted with the opened row), the licences they lie in named, no dot.
