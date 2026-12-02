"""Tables the Ask family answers from (E58: wells; contract schema/wells.schema.json, wells/1, E57).

wells: one row per well point of a committed outline (Point, kind wellbore, approximate false), the
publisher's own id and name verbatim, the point as committed, the areas that hold the point itself
(osd.areas.point_areas, every match per kind), the record's id as source, its licence, and the day the
outline's input was read, as the outline records it. Sorted by `well` (code point); nothing merged across sources. A record without an
outline gives no row. Written as <out>/tables/wells.csv.gz and <out>/tables/wells.json (the header),
validated before writing, byte-identical for the same inputs.
"""

from __future__ import annotations

import csv
import gzip
import hashlib
import io
import json
import math
import sys
from collections.abc import Callable
from pathlib import Path

from jsonschema import Draft202012Validator, FormatChecker

from . import areas, paths

TABLE = "wells"
VERSION = "wells/1"
AREA_COLUMNS = {"country": "country", "province": "province", "basin": "basin", "licence": "licence_area"}

# What one row is, per source, in the register's own terms (the header's sources[].row_is).
ROW_IS = {
    "sodir/factpages": "a wellbore of Sodir's register; each sidetrack its own row",
    "bcer/well-surface-holes-permitted": "a permitted well surface hole",
    "nlog/nlog": "a borehole of the register",
    "sgudds/register-geotermalnych-vrtov": "a borehole of the register",
    "wa-dnr/oil-gas-wells": "an oil and gas test well site in Washington State",
    "wa-dnr/geothermal-wells": "a known geothermal or heat flow well in Washington State",
    "on-mnr/petroleum-wells": "a well of Ontario's oil, gas and salt resources register",
}
ROW_IS_DEFAULT = "a well of the register"

ReadDay = Callable[[str, str], str | None]   # (record id, input name) -> the day that input was read, or None


def schema(table: str = TABLE) -> dict:
    return json.loads((paths.ROOT / "schema" / f"{table}.schema.json").read_text())


def outline_read_day(doc: dict, name: str) -> str | None:
    """The day the outline's input `name` was read, as the outline records it (`inputs.<name>.read`), else None.
    outline/3 has no such member: until the outline records it, the day is not known (inbox e58 note 1)."""
    return ((doc.get("inputs") or {}).get(name) or {}).get("read")


# --- rows ------------------------------------------------------------------------------------------

def well_points(doc: dict) -> list[dict]:
    return [f for f in doc.get("features", []) if f["geometry"]["type"] == "Point"
            and f["properties"].get("kind") == "wellbore" and f["properties"].get("approximate") is False]


def licence_of(rec: dict) -> str:
    lic = rec["licence"]
    return lic.get("spdx") or lic["name"]


def wells_rows(records: dict[str, dict], outlines_dir: Path, areas_dir: Path = paths.AREAS_DIR,
               cache_dir: Path | None = None, read_day: ReadDay | None = None
               ) -> tuple[list[dict], list[dict], int, list[str]]:
    """(rows sorted by well, sources in record-id order, points looked up, the sources whose read day is not
    known). A record without an outline, or with no well point in it, gives no row and no source. The day
    read is per input: the row's from the input its feature names (`input`)."""
    docs, points = {}, {}
    for rid in sorted(records):
        op = paths.outline_path(rid, outlines_dir)
        if not op.exists():
            continue
        raw = op.read_bytes()
        doc = json.loads(raw)
        wells = well_points(doc)
        if wells:
            key = hashlib.sha256(raw).hexdigest()
            docs[rid] = (doc, wells, key)
            points[key] = [(f["geometry"]["coordinates"][0], f["geometry"]["coordinates"][1]) for f in wells]
    unknown = []
    days: dict[tuple[str, str], str | None] = {}
    for rid, (doc, wells, _) in docs.items():
        for n in sorted({f["properties"].get("input") or "" for f in wells}):
            days[rid, n] = read_day(rid, n) if read_day else outline_read_day(doc, n)
            if not days[rid, n] or n not in (doc.get("inputs") or {}):
                unknown.append(rid)
                break
    if unknown:
        return [], [], 0, unknown
    placed, looked = areas.place_points(points, areas_dir, cache_dir)
    rows, sources = [], []
    for rid, (doc, wells, key) in docs.items():
        rec, lic, at = records[rid], licence_of(records[rid]), placed[key]
        for i, f in enumerate(wells):
            p, (x, y) = f["properties"], points[key][i]
            row = {"well": p["feature_id"], "name": p.get("name") or "", "publisher_id": p.get("publisher_id") or "",
                   "lon": x, "lat": y}
            row.update({col: at[kind][i] for kind, col in AREA_COLUMNS.items()})
            row.update({"source": rid, "licence": lic, "read": days[rid, p["input"]]})
            rows.append(row)
        named = sorted({f["properties"]["input"] for f in wells})
        sources.append({
            "source": rid, "publisher": rid.split("/")[0], "publisher_name": rec["publisher"]["name"],
            "row_is": ROW_IS.get(rid, ROW_IS_DEFAULT),
            "inputs": [{"url": doc["inputs"][n]["url"], "read": days[rid, n], "sha256": doc["inputs"][n]["sha256"]}
                       for n in named],
            "licence": lic, "rows": len(wells)})
    order = list(schema()["properties"])
    rows = [{k: r[k] for k in order} for r in sorted(rows, key=lambda r: r["well"])]
    return rows, sources, looked, []


# --- validation ------------------------------------------------------------------------------------

ROOT_KEYWORDS = {"$schema", "$id", "title", "description", "type", "required", "properties",
                 "additionalProperties", "$defs", "x-osd-references"}


def _key(v):
    """A value's identity for "seen before": its type with it (1, 1.0 and True stay apart)."""
    if isinstance(v, list):
        return list, tuple(_key(x) for x in v)
    if isinstance(v, dict):
        return dict, json.dumps(v, sort_keys=True)
    return type(v), v


def check_rows(rows: list[dict], row_schema: dict | None = None, key: tuple[str, ...] = ("well",)) -> list[str]:
    """Problems of the rows against the row schema, the same as validating every row whole, in a fraction of
    the time: the root relates no two properties (only type, required, properties, additionalProperties: no
    other keyword is accepted here), so a row is valid when its keys are the properties and each value is
    valid against its own property, and each distinct value of a column is checked once. Then the table's key
    (wells: `well`; units: publisher and unit; tops: none) unique."""
    s = row_schema or schema()
    if set(s) - ROOT_KEYWORDS or s.get("type") != "object" or s.get("additionalProperties") is not False \
            or set(s.get("required", [])) != set(s["properties"]):
        raise ValueError("the row schema is no longer column-wise: validate rows whole")
    keys = set(s["properties"])
    problems = [f"row {i}: keys {sorted(set(r) ^ keys)}" for i, r in enumerate(rows) if set(r) != keys]
    for col, sub in s["properties"].items():
        v = Draft202012Validator(sub, format_checker=FormatChecker())
        seen: set = set()
        for i, r in enumerate(rows):
            if col not in r:
                continue
            val = r[col]
            h = _key(val)
            if h in seen:
                continue
            seen.add(h)
            for e in v.iter_errors(val):
                problems.append(f"row {i} {col}: {e.message}")
    numbers = [c for c, sub in s["properties"].items() if "number" in (sub.get("type") or [])]
    problems += [f"row {i} {c}: not a finite number" for i, r in enumerate(rows) for c in numbers
                 if isinstance(r.get(c), float) and not math.isfinite(r[c])]   # JSON has no NaN or Infinity
    if key:
        ids = [tuple(r.get(k) for k in key) for r in rows]
        if len(set(ids)) != len(ids):
            problems.append(f"{', '.join(key)}: {len(ids) - len(set(ids))} ids not unique")
    return problems


# --- writing ---------------------------------------------------------------------------------------

def csv_bytes(rows: list[dict], cols: list[str]) -> bytes:
    """The contract's CSV: header row in schema order, CRLF, lists joined by one space, numbers as JSON number
    literals (a finite float's repr is its JSON literal; check_rows has refused any other)."""
    out = io.StringIO(newline="")
    w = csv.writer(out, lineterminator="\r\n")
    w.writerow(cols)
    for r in rows:
        w.writerow([" ".join(v) if isinstance(v, list) else "" if v is None
                    else repr(v) if type(v) in (int, float) else v
                    for v in (r[c] for c in cols)])
    return out.getvalue().encode("utf-8")


def gzip_bytes(data: bytes) -> bytes:
    """gzip with no time and no name, so the same rows give the same bytes."""
    buf = io.BytesIO()
    with gzip.GzipFile(filename="", mode="wb", fileobj=buf, compresslevel=9, mtime=0) as g:
        g.write(data)
    return buf.getvalue()


def area_names(areas_dir: Path) -> dict[str, dict[str, str]]:
    aset = areas.AreaSet.load(areas_dir)
    return {k: {f["properties"]["area_id"]: f["properties"].get("name") or f["properties"]["area_id"]
                for _, f in sorted(aset.features(k), key=lambda t: t[1]["properties"]["area_id"])}
            for k in areas.KINDS}


def wells_header(rows: list[dict], sources: list[dict], records: dict[str, dict], areas_dir: Path, built: str,
                 gz: bytes) -> dict:
    licences = {}
    for s in sources:
        lic = records[s["source"]]["licence"]
        licences.setdefault(s["licence"], {"name": lic["name"], "url": lic.get("url"), "statement": lic.get("statement")})
    return {"version": VERSION, "built": built, "rows": len(rows),
            "files": [{"file": f"{TABLE}.csv.gz", "format": "csv-gzip", "bytes": len(gz),
                       "sha256": hashlib.sha256(gz).hexdigest()}],
            "sources": sources, "licences": dict(sorted(licences.items())), "area_names": area_names(areas_dir)}


def write_wells(out_dir: Path, records: dict[str, dict], built: str, outlines_dir: Path = paths.OUTLINES_DIR,
                areas_dir: Path = paths.AREAS_DIR, read_day: ReadDay | None = None,
                cache_dir: Path | None = None) -> dict | None:
    """out_dir/tables/wells.csv.gz and wells.json, or nothing (and any older pair removed) when no record has a
    well point or when the day an input with well points was read is not known (a notice names the sources:
    never today's date, never a guess). read_day: (record id, input name) -> day, in place of the outline's
    own `inputs.<name>.read`. Returns {rows, bytes, looked} or None. Raises when a row or the header does
    not validate: nothing is written."""
    tdir = out_dir / "tables"
    targets = [tdir / f"{TABLE}.csv.gz", tdir / f"{TABLE}.json"]
    for t in targets:
        t.unlink(missing_ok=True)
    rows, sources, looked, unknown = wells_rows(records, outlines_dir, areas_dir, cache_dir, read_day)
    if unknown:
        print(f"notice: tables/wells not written: the outline does not record the day its input was read for "
              f"{len(unknown)} sources ({', '.join(unknown[:3])}{', ...' if len(unknown) > 3 else ''})", file=sys.stderr)
        return None
    if not rows:
        return None
    s = schema()
    if problems := check_rows(rows, s):
        raise ValueError("wells rows do not validate: " + "; ".join(problems[:5]))
    gz = gzip_bytes(csv_bytes(rows, list(s["properties"])))
    header = wells_header(rows, sources, records, areas_dir, built, gz)
    hv = Draft202012Validator({**s["$defs"]["header"], "$defs": s["$defs"]}, format_checker=FormatChecker())
    if errors := [e.message for e in hv.iter_errors(header)]:
        raise ValueError("wells header does not validate: " + "; ".join(errors[:5]))
    tdir.mkdir(parents=True, exist_ok=True)
    targets[0].write_bytes(gz)
    targets[1].write_text(json.dumps(header, indent=1, ensure_ascii=False) + "\n")
    print(f"tables: wells {len(rows)} rows from {len(sources)} sources, {len(gz) / 1e6:.1f} MB, "
          f"{looked} points looked up", file=sys.stderr)
    return {"rows": len(rows), "bytes": len(gz), "looked": looked}


# --- tops and units (E59; contracts schema/tops.schema.json tops/1, schema/units.schema.json units/1) ----------
# From the committed readings under tops/<cc>/ (osd.tops, `osd tops read`), offline. A tops row's `well` is the
# outline feature whose publisher_id is the publisher's own wellbore identifier; a row whose wellbore has no well
# point is not written (tops/1 points `well` at wells/1 and its header has no member for it): it is counted.

TOPS_KEY: tuple[str, ...] = ()
UNITS_KEY = ("publisher", "unit")


def _natural(s: str) -> tuple:
    return (0, int(s), "") if s.isdigit() else (1, 0, s)


def _num_key(v) -> tuple:
    return (1, 0) if v is None else (0, v)


def readings(tops_dir: Path) -> list[tuple[Path, dict]]:
    return [(p.parent, json.loads(p.read_text())) for p in sorted(tops_dir.glob("*/reading.json"))]


def well_ids(source: str, outlines_dir: Path) -> dict[str, str]:
    """{publisher_id: feature_id} of the source's well points (the wells table's own ids), empty without outline."""
    op = paths.outline_path(source, outlines_dir)
    if not op.exists():
        return {}
    return {f["properties"]["publisher_id"]: f["properties"]["feature_id"]
            for f in well_points(json.loads(op.read_bytes())) if f["properties"].get("publisher_id")}


def tops_rows(records: dict[str, dict], tops_dir: Path, outlines_dir: Path) -> dict:
    """{tops, units: rows sorted; tops_sources, units_sources: header sources; unmatched: [(source, wellbore id,
    rows)]}, from every committed reading."""
    from . import tops as tops_mod

    out = {"tops": [], "units": [], "tops_sources": [], "units_sources": [], "unmatched": []}
    for d, rd in readings(tops_dir):
        r = tops_mod.READERS[rd["reader"]]
        src, pub = rd["source"], rd["publisher"]
        rec = records[src]
        lic, day = licence_of(rec), rd["read"]
        common = {"source": src, "licence": lic, "read": day}
        u = r["units"]
        units = [{"publisher": pub, "unit": x[u["unit"]], "name": x[u["name"]], "level": x[u["level"]],
                  "parent": x[u["parent"]] or None, **common} for x in tops_mod.read_rows(d, u["input"])]
        t, wells, depth = r["tops"], well_ids(src, outlines_dir), r["depth"]
        tops, missing = [], {}
        for x in tops_mod.read_rows(d, t["input"]):
            w = wells.get(x[t["wellbore"]])
            if w is None:
                missing[x[t["wellbore"]]] = missing.get(x[t["wellbore"]], 0) + 1
                continue
            tops.append({"well": w, "publisher": pub, "unit": x[t["unit"]], "unit_name": x[t["unit_name"]],
                         "level": x[t["level"]], "top": tops_mod.number(x[t["top"]]),
                         "bottom": tops_mod.number(x[t["bottom"]]), **depth, **common})
        out["unmatched"] += [(src, k, n) for k, n in sorted(missing.items(), key=lambda kv: _natural(kv[0]))]
        base = {"source": src, "publisher": pub, "publisher_name": rec["publisher"]["name"], "licence": lic}

        def inputs(name, rd=rd, day=day):
            i = rd["inputs"][name]
            return [{"url": i["url"], "read": day, "sha256": i["sha256"]}]
        out["tops_sources"].append({**base, "row_is": r["row_is"]["tops"], "inputs": inputs(t["input"]),
                                    "rows": len(tops), "depth_words": r["depth_words"]})
        out["units_sources"].append({**base, "row_is": r["row_is"]["units"], "inputs": inputs(u["input"]),
                                     "rows": len(units), "hierarchy": u["parent"] in rd["inputs"][u["input"]]["columns"]})
        out["tops"] += tops
        out["units"] += units
    for name, ordered in (("tops", lambda x: (x["well"], _num_key(x["top"]), _natural(x["unit"]), _num_key(x["bottom"]),
                                              x["unit_name"], x["level"], x["source"])),
                          ("units", lambda x: (x["publisher"], _natural(x["unit"])))):
        order = list(schema(name)["properties"])
        out[name] = [{k: x[k] for k in order} for x in sorted(out[name], key=ordered)]
    return out


def references(tops: list[dict], units: list[dict], wells: set[str] | None = None) -> list[str]:
    """tops/1 and units/1 x-osd-references: every top's unit in units, every parent in units and no unit its own
    ancestor, every top's well among the wells (when given)."""
    have = {(x["publisher"], x["unit"]) for x in units}
    problems = [f"units {x['publisher']} {x['unit']}: parent {x['parent']} is not a unit" for x in units
                if x["parent"] is not None and (x["publisher"], x["parent"]) not in have]
    parent = {(x["publisher"], x["unit"]): x["parent"] for x in units}
    for (pub, u) in sorted(parent):   # a parent cycle (a unit its own ancestor) would make "unit or below" endless
        seen, cur = {u}, parent[pub, u]
        while cur is not None and (pub, cur) in parent:
            if cur in seen:
                problems.append(f"units {pub} {u}: its parents form a cycle through {cur}")
                break
            seen.add(cur)
            cur = parent[pub, cur]
    problems += [f"tops {x['well']}: unit {x['publisher']} {x['unit']} is not in units"
                 for x in tops if (x["publisher"], x["unit"]) not in have]
    if wells is not None:
        problems += [f"tops: well {x['well']} is not in wells" for x in tops if x["well"] not in wells]
    return problems


def _table_header(table: str, rows: list[dict], sources: list[dict], records: dict[str, dict], built: str,
                  gz: bytes) -> dict:
    licences = {}
    for s in sources:
        lic = records[s["source"]]["licence"]
        licences.setdefault(s["licence"], {"name": lic["name"], "url": lic.get("url"), "statement": lic.get("statement")})
    return {"version": f"{table}/1", "built": built, "rows": len(rows),
            "files": [{"file": f"{table}.csv.gz", "format": "csv-gzip", "bytes": len(gz),
                       "sha256": hashlib.sha256(gz).hexdigest()}],
            "sources": sources, "licences": dict(sorted(licences.items()))}


def _encode(table: str, rows: list[dict], sources: list[dict], records: dict[str, dict], built: str,
            key: tuple[str, ...]) -> tuple[bytes, dict]:
    s = schema(table)
    if problems := check_rows(rows, s, key):
        raise ValueError(f"{table} rows do not validate: " + "; ".join(problems[:5]))
    gz = gzip_bytes(csv_bytes(rows, list(s["properties"])))
    header = _table_header(table, rows, sources, records, built, gz)
    hv = Draft202012Validator({**s["$defs"]["header"], "$defs": s.get("$defs", {})}, format_checker=FormatChecker())
    if errors := [e.message for e in hv.iter_errors(header)]:
        raise ValueError(f"{table} header does not validate: " + "; ".join(errors[:5]))
    return gz, header


def write_tops(out_dir: Path, records: dict[str, dict], built: str, tops_dir: Path = paths.ROOT / "tops",
               outlines_dir: Path = paths.OUTLINES_DIR, wells_written: bool = True) -> dict | None:
    """out_dir/tables/{tops,units}.csv.gz and .json from the committed readings, or nothing (any older set removed
    first) when there is no reading. No tops when the wells table was not written (a top points at a published
    well): units only, and a notice. Rows whose wellbore has no well point are counted in a notice, not
    written. Raises when a row, a reference or a header does not validate: nothing is written."""
    tdir = out_dir / "tables"
    for t in ("tops", "units"):
        for suffix in (".csv.gz", ".json"):
            (tdir / f"{t}{suffix}").unlink(missing_ok=True)
    if not readings(tops_dir):
        return None
    got = tops_rows(records, tops_dir, outlines_dir)
    wells: set[str] = set()
    for src in {s["source"] for s in got["tops_sources"]}:
        wells |= set(well_ids(src, outlines_dir).values())
    if problems := references(got["tops"], got["units"], wells):
        raise ValueError("tops and units references do not hold: " + "; ".join(problems[:5]))
    tables = [("units", got["units"], got["units_sources"], UNITS_KEY)]
    if wells_written:
        tables.append(("tops", got["tops"], got["tops_sources"], TOPS_KEY))
    else:
        print("notice: tables/tops not written: no wells table to point at (tables/units written)", file=sys.stderr)
    encoded = [(name, *_encode(name, rows, sources, records, built, key)) for name, rows, sources, key in tables]
    tdir.mkdir(parents=True, exist_ok=True)
    for name, gz, header in encoded:
        (tdir / f"{name}.csv.gz").write_bytes(gz)
        (tdir / f"{name}.json").write_text(json.dumps(header, indent=1, ensure_ascii=False) + "\n")
    if got["unmatched"]:
        n = sum(k for _, _, k in got["unmatched"])
        print(f"notice: tables/tops: {n} rows of {len(got['unmatched'])} wellbores have no well point in their "
              f"source's outline, not written (tops/1 points `well` at wells/1): "
              f"{', '.join(f'{s} {w}' for s, w, _ in got['unmatched'][:3])}"
              f"{', ...' if len(got['unmatched']) > 3 else ''}", file=sys.stderr)
    print(f"tables: tops {len(got['tops']) if wells_written else 0} rows, units {len(got['units'])} rows, "
          f"{sum(len(gz) for _, gz, _ in encoded) / 1e6:.2f} MB", file=sys.stderr)
    return {"tops": len(got["tops"]) if wells_written else 0, "units": len(got["units"]),
            "unmatched": got["unmatched"], "bytes": {name: len(gz) for name, gz, _ in encoded}}
