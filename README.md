# Open Subsurface Data

A verified catalogue of open subsurface datasets (wells, seismic, horizons, production),
shown on one map, retrievable with one manifest, and readable by [Ophiolite](https://ophiolite.dev)
and by any tool that reads GeoJSON or STAC.

[opensubsurfacedata.org](https://opensubsurfacedata.org) opens on a map and a list: move the map and
the list is the datasets in view; search, filter, open a row to read when, why at this level and how
it is obtained; select the datasets you want and get the data as a Python file or a file list. Every
dataset's level and last check are on [the status page](https://opensubsurfacedata.org/status.html).

![The front page: the list of datasets in view beside the map](docs/program/evidence/e53/front-desktop.png)

## What "verified" means

Every record carries a level produced by `osd verify`, never typed by hand:

| Level | Meaning | Who establishes it |
|---|---|---|
| L0 | Listed: a record exists with publisher, origin and licence as stated | a contributor, by pull request |
| L1 | Reachable: the origin page answers | the verifier, on the network |
| L2 | Checksummed: files hashed, licence text captured | the verifier (E02) |
| L3 | Outlined: wellbores and survey outlines derived from the data itself | the outline extractor (E03) |
| L4 | Converted: read into a canonical type with a fidelity record | the Ophiolite readers (E09) |

A level never skips a rung. A placeholder outline drawn by hand keeps a record at L1.

## Layout

```
records/<publisher>/<dataset>.yaml   facts about the dataset as published (schema/record.schema.json)
outlines/<publisher>__<dataset>.geojson  outlines in WGS84 (schema/outline.schema.json)
schema/                              the three contracts: record, verification, outline
src/osd/                             tools: validate, verify, build, status
site/                                the front page: map and list (static, MapLibre, no server)
build/                               generated: catalog/ (published) and verification/ (per record)
docs/                                ARCHITECTURE.md, ENGINEERING.md, program/ (queue and charters)
```

## Run it

```
uv sync
make check        # lint, tests, validate, build: the one CI check, offline
make verify       # network: reach every origin and write build/verification/
make site         # http://localhost:8765
```

## From Python

```
pip install "osd[readers] @ git+https://github.com/ophiolite-labs/open-subsurface-data"
```

```python
import osd

norne = osd.get("opm/norne")   # the files the catalogue lists, mirror first, each checked by sha256
print(norne)                   # what arrived, from where, and what is left to do
```

With the extra `osd[readers]` (lasio, segyio, pandas) a dataset opens its common kinds:
`well_logs()` (LAS, a table per well), `segy()` (SEG-Y headers) and `tables()` (CSV). Without it
`import osd` and every command work; a reader says what to install.

`osd.get` reads the published catalogue, downloads to `./osd-data/<publisher>/<dataset>/` and
writes `ATTRIBUTION.md` there; a file already present with the right digest is not fetched again.
A dataset behind a sign-in returns no files and a `todo` line naming where to sign in; a file whose
bytes do not match the recorded sha256 raises. `python -m osd.script opm/norne nlog/nlog -o get.py`
writes the same kind of file for several datasets from a built catalogue.

## Ask

Questions about wells, answered from the tables the catalogue publishes (`data/tables/wells`, `tops`,
`units`), on your own machine. The questions and the answer are fixed by `schema/ask.schema.json`
(ask/1): wells in an area, wells that reached a unit, both together, and the units a well met. Each
row names its source, licence and day read, and the sentence says what the count is out of. A well
with no published top is never counted as "did not reach". A country or province area is its land
outline, so offshore wells are found by licence or basin, not by country.

From Python:

```python
import osd

osd.ask.areas("PL 046")          # candidates: [{'kind': 'licence', 'area': 'NO:21156', 'name': 'PL 046'}, ...]
osd.ask.units("Hugin")           # candidates, per publisher: [{'publisher': 'sodir', 'unit': '69', ...}]
a = osd.ask.wells_in_area_reached_unit("NO:21156", "sodir", "69")
print(a)                         # "... 17 of 114 ...", the rows, the link that shows it on the site
a.rows                           # plain dicts; a.table() is a pandas DataFrame when pandas is there
```

From the command line:

```
osd ask areas PL 046
osd ask units Hugin
osd ask wells_in_area_reached_unit --area NO:21156 --publisher sodir --unit 69
osd ask wells_in_area_reached_unit --area NO:21156 --publisher sodir --unit 69 --json   # the ask/1 answer
```

From an assistant: `osd mcp` is an MCP server over standard input and output (protocol revision
2025-11-25), started by the MCP client on your own machine. It offers six tools: the four questions,
`find_area` and `find_unit`. A result's `structuredContent` is the ask/1 answer, and its text ends with
the site link. In a client's configuration:

```json
{"mcpServers": {"osd": {"command": "uv", "args": ["run", "--directory", "/path/to/open-subsurface-data", "osd", "mcp"]}}}
```

The server offers tools only, with no resources or prompts, and needs no account or server of ours.

`tables=` (or `--tables`) is a directory or a URL root. The default is the published
`https://opensubsurfacedata.org/data/tables/`. The engine reads the three header documents and the
files they name, checks each file's sha256, and keeps them for the life of the process. It reads
nothing else and writes nothing.

## Contribute a dataset

Copy `records/_template.yaml` to `records/<publisher>/<dataset>.yaml`, fill in what the
publisher states, open a pull request. CI validates the record and verifies the origin.
See `CONTRIBUTING.md`.

## Licences

Code: Apache-2.0 (`LICENSE`). Records and outlines: CC0 1.0 (`records/LICENSE`), facts about
public datasets. The datasets themselves keep their publishers' licences, named in each record.
Licence outlines (`areas/licence/`) are not CC0: each keeps its publisher's licence and credit line, as
`areas/SOURCES.md` states (OSD-D37). The United Kingdom's (`gb.geojson`, NSTA) are for non-commercial use
only, under the NSTA User Agreement (June 2023), and not for reuse in commercial products (OSD-D38).
