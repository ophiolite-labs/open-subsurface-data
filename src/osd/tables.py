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
}
ROW_IS_DEFAULT = "a well of the register"

ReadDay = Callable[[str, str], str | None]   # (record id, input name) -> the day that input was read, or None


def schema() -> dict:
    return json.loads((paths.ROOT / "schema" / "wells.schema.json").read_text())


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


def check_rows(rows: list[dict], row_schema: dict | None = None) -> list[str]:
    """Problems of the rows against the row schema, the same as validating every row whole, in a fraction of
    the time: the root relates no two properties (only type, required, properties, additionalProperties: no
    other keyword is accepted here), so a row is valid when its keys are the properties and each value is
    valid against its own property, and each distinct value of a column is checked once. Then `well`, the
    table's key, unique."""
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
    problems += [f"row {i} {c}: not a finite number" for i, r in enumerate(rows) for c in ("lon", "lat")
                 if isinstance(r.get(c), float) and not math.isfinite(r[c])]   # JSON has no NaN or Infinity
    ids = [r.get("well") for r in rows]
    if len(set(ids)) != len(ids):
        problems.append(f"well: {len(ids) - len(set(ids))} ids not unique")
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
