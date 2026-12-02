"""Build the published catalogue from records, outlines and verification records.

Outputs (build/catalog/):
  records.json    every record, joined with its latest verification level, the date it was
                   established, `stale` when that date is over 30 days old (or absent) and
                   `blocked_since` while the origin refuses this runner (OSD-D9); `reasons`, by record
                   id, why the record is at its level in the verifier's words ("never verified" when
                   it never was), the very string `osd status` prints (osd.reasons, E27), kept beside
                   the records array so records_digest and the manifests that pin it are unchanged;
                   and `catalog`,
                   the snapshot identity (E09): source_commit, verification_commit, built_at and
                   records_digest, the sha256 of the records array as canonical JSON (keys sorted,
                   separators "," ":", UTF-8), which manifest/3 and fidelity/1 carry back
                   and, per record, `inside` (E63), only for a record whose committed outline has an `inside` member
                   (outline/4): {thing, total, by, counts {publisher value: features}, files?} (build.inside)
  outlines.geojson one FeatureCollection, every feature joined with record title, kinds,
                   licence and level so the map needs no second lookup
  stac/            the static STAC catalogue (src/osd/stac.py)
  collections.json {"collections": [...]}, the same STAC Collections in one file
  outlines.pmtiles the same features as vector tiles, z0-12, when tippecanoe is installed (E15);
                   wellbore points from CLUSTER_BELOW_ZOOM up only (E36)
  wells-z<z>.json  for z below CLUSTER_BELOW_ZOOM, the wellbore points counted on a grid (E36): what
                   the map clusters there, so the world view does not load every well
  mirror.json     {"copies": [...]}, the public index of what the mirror holds, regenerated from the
                   custody documents in <mirror_dir>/custody/ (E07, custody/1 and /2); STAC assets gain
                   the alternates
  starters.json   {"starters": [...]}, every published starter pack whole (E40): each pack document that
                   passes every rule of osd.starters with its evidence here, is not `unpublished`, plus
                   `record` (the record's title and level) and each artefact's `href` from its custody
                   document; the record in records.json lists the pack ids in `starters` (only records
                   with a pack carry the key). A refused or unchecked pack is printed, never published
  areas.json      the areas that hold at least one dataset, per kind (E46, area/1 #/$defs/index); with
                   any area file committed, every record carries `areas` {kind: [area_id]} (osd.areas);
                   a record in 1 to 25 licences also carries `blocks`, their block names (E51)
  areas-<kind>.json one kind of areas.json, {version, kind, sources, areas} (osd.areas.kind_index): the
                   shop reads the countries' at its first load and another kind's when it is chosen (E51 J13)
  areas-<kind>.geojson the geometry of those areas only (area/1 #/$defs/drawn); areas.pmtiles the same,
                   one layer per kind, z0-8, when tippecanoe is installed
  tables/         wells, tops and units: .csv.gz and .json each (wells/1, tops/1, units/1, osd.tables, E58, E59): not read by the page
  starters/       each published pack document and its fidelity record, byte for byte (the pack
                   manifest's two documents, osd manifest --starter)
"""

from __future__ import annotations

import hashlib
import json
import os
import re
import shutil
import subprocess
from collections import Counter
from datetime import UTC, datetime
from pathlib import Path

from . import __version__, areas, changes, mirror, paths, stac, starters, tables
from .reasons import reason
from .records import load_outline, load_records
from .verify import is_stale


def latest_verification(rid: str, vdir: Path = paths.VERIFICATION_DIR) -> dict | None:
    p = vdir / (rid.replace("/", "__") + ".json")
    return json.loads(p.read_text()) if p.exists() else None


COMMIT = re.compile(r"^[0-9a-f]{40}$")
FROM_ENVIRONMENT = "from-environment"


def inside(outline: dict) -> dict:
    """What a dataset is made of (E63), counted from its committed outline: the publisher's word for a
    feature (`thing`), the features of the inputs it names (`total`), the attribute counted by (`by`) and the features per
    publisher value (`counts`, keys sorted; a feature without a value is in `total` only), and `files`,
    the distinct addresses of the features' own files when any feature has one."""
    counted = set(outline["inside"]["inputs"])
    props = [p for f in outline.get("features") or [] if (p := f.get("properties") or {}).get("input") in counted]
    counts = Counter(p["group"] for p in props if p.get("group"))
    out = {"thing": outline["inside"]["thing"], "total": len(props), "by": outline["inside"]["by"],
           "counts": dict(sorted(counts.items()))}
    files = {p["file"] for p in props if p.get("file")}
    if files:
        out["files"] = len(files)
    return out


def records_digest(records: list[dict]) -> str:
    canonical = json.dumps(records, sort_keys=True, separators=(",", ":"), ensure_ascii=False)
    return hashlib.sha256(canonical.encode()).hexdigest()


def git_head(root: Path = paths.ROOT) -> str | None:
    """HEAD of the checkout the records come from; None outside git."""
    try:
        r = subprocess.run(["git", "-C", str(root), "rev-parse", "HEAD"], capture_output=True, text=True, check=False)
    except OSError:
        return None
    return r.stdout.strip() if r.returncode == 0 and COMMIT.match(r.stdout.strip()) else None


def verification_commit_from_env() -> str | None:
    """The verification-results commit the workflow extracted into build/verification, as it says in
    OSD_VERIFICATION_COMMIT; None when it says nothing (a local build)."""
    v = os.environ.get("OSD_VERIFICATION_COMMIT", "").strip()
    if v and not COMMIT.match(v):
        raise ValueError(f"OSD_VERIFICATION_COMMIT={v!r} is not a 40-character commit id")
    return v or None


def build(out_dir: Path = paths.CATALOG_DIR, vdir: Path = paths.VERIFICATION_DIR,
          now: datetime | None = None, mirror_dir: Path = mirror.MIRROR_DIR,
          records_dir: Path = paths.RECORDS_DIR, source_commit: str | None = FROM_ENVIRONMENT,
          verification_commit: str | None = FROM_ENVIRONMENT, starters_dir: Path = starters.STARTERS_DIR,
          areas_dir: Path | None = None, outlines_dir: Path = paths.OUTLINES_DIR,
          tops_dir: Path | None = None) -> dict:
    out_dir.mkdir(parents=True, exist_ok=True)
    if areas_dir is None:   # E46: the committed areas go with the committed records; another record set has none
        areas_dir = paths.AREAS_DIR if Path(records_dir) == paths.RECORDS_DIR else out_dir / "no-areas"
    if tops_dir is None:    # E59: the same for the committed stratigraphy readings
        tops_dir = paths.ROOT / "tops" if Path(records_dir) == paths.RECORDS_DIR else out_dir / "no-tops"
    recs = load_records(records_dir)
    records_out = []
    reasons = {}
    features = []
    for rid, rec in recs.items():
        v = latest_verification(rid, vdir)
        level = v["level"] if v else "L0"
        checked = v["checked_at"] if v else None
        blocked = (v or {}).get("origin", {}).get("blocked_since")
        joined = dict(rec, level=level, checked_at=checked, stale=is_stale(checked, now), blocked_since=blocked)
        reasons[rid] = reason(v, rec)
        records_out.append(joined)
        op = paths.outline_path(rid, outlines_dir)
        if op.exists():
            outline = load_outline(op)
            if outline.get("inside"):
                joined["inside"] = inside(outline)
            for f in outline["features"]:
                # E18: a feature's dates are its STAC Item's, not map attributes (tippecanoe 2.49
                # wrote other features' values into three tiles with them: evidence/e18/registers.md)
                props = {k: v for k, v in f["properties"].items() if not k.startswith("osd:period_")}
                props.update({
                    "title": rec["title"], "publisher": rec["publisher"]["name"],
                    "kinds": rec["kinds"], "licence": rec["licence"]["name"],
                    "redistribution": rec["licence"]["redistribution"], "level": level,
                })
                fid = {"id": props["feature_id"]} if "feature_id" in props else {}
                features.append({"type": "Feature", **fid, "properties": props, "geometry": f["geometry"]})
    packs = published_starters(starters_dir, recs, records_out, vdir, mirror_dir / "custody")
    for r in records_out:
        ids = sorted(p["id"] for p in packs if p["record_id"] == r["id"])
        if ids:
            r["starters"] = ids
    held = areas.write(out_dir, records_out, recs, outlines_dir, areas_dir,   # E46: before the digest
                       cache_dir=paths.BUILD_DIR / "areas-cache" if areas_dir == paths.AREAS_DIR else None)
    catalog = {
        "source_commit": git_head() if source_commit == FROM_ENVIRONMENT else source_commit,
        "verification_commit": (verification_commit_from_env() if verification_commit == FROM_ENVIRONMENT
                                else verification_commit),
        "built_at": (now or datetime.now(UTC)).strftime("%Y-%m-%dT%H:%M:%SZ"),
        "records_digest": records_digest(records_out),
    }
    wells = tables.write_wells(out_dir, recs, catalog["built_at"][:10], outlines_dir, areas_dir, cache_dir=paths.BUILD_DIR / "areas-cache" if areas_dir == paths.AREAS_DIR else None)   # E58: tables/wells.*, when every well outline records its day read
    tables.write_tops(out_dir, recs, catalog["built_at"][:10], tops_dir, outlines_dir, wells_written=wells is not None)   # E59: tables/tops.*, units.* from the committed readings
    (out_dir / "records.json").write_text(json.dumps(
        {"tool_version": __version__, "count": len(records_out), "catalog": catalog, "records": records_out,
         "reasons": reasons},
        separators=(",", ":")) + "\n")   # compact (OSD-D41): the page's first load reads it whole
    (out_dir / "outlines.geojson").write_text(json.dumps(
        {"type": "FeatureCollection", "features": features}) + "\n")
    write_starters(out_dir, starters_dir, packs)
    index = mirror.public_index(mirror_dir / "custody")
    (out_dir / "mirror.json").write_text(json.dumps({"copies": index}, indent=2) + "\n")
    collections = stac.write_catalog(out_dir, records_out, vdir, mirror_index=index)
    (out_dir / "collections.json").write_text(json.dumps({"collections": collections}, indent=2) + "\n")
    write_well_grids(out_dir, features)
    changes.write(out_dir)   # E54: changes.json from changes/, build.json the commit and its date (site/foot.js)
    print_sizes(out_dir)
    if out_dir == paths.CATALOG_DIR:   # test builds into tmp dirs skip tiling
        from concurrent.futures import ThreadPoolExecutor

        with ThreadPoolExecutor(1) as pool:   # E46: the area tiles beside the longer outline run, not after it
            area_tiles = pool.submit(areas.write_tiles, out_dir)
            write_tiles(out_dir)
            area_tiles.result()
    return {"records": len(records_out), "features": len(features), "collections": len(collections),
            "starters": len(packs), "areas": held}


def published_starters(starters_dir: Path, recs: dict[str, dict], records_out: list[dict], vdir: Path,
                       custody_dir: Path) -> list[dict]:
    """The packs the site shows (E40): valid with every rule checked here, not unpublished; the rest on stderr."""
    import sys

    ev = starters.Evidence(recs, vdir, custody_dir)
    joined = {r["id"]: r for r in records_out}
    out = []
    for p, doc, r in starters.check_dir(starters_dir, ev):
        why = r.problems or [f"unchecked here: {u}" for u in r.unchecked]
        if why:
            for line in why:
                print(f"starters: {p.name} not published: {line}", file=sys.stderr)
            continue
        if doc.get("unpublished") is True:
            print(f"starters: {p.name} not published: it says unpublished", file=sys.stderr)
            continue
        held = ev.custody[0]
        pack = json.loads(json.dumps(doc))
        for t in pack["targets"]:
            for a in t["artefacts"]:
                a["href"] = held[a["key"]]["href"]
        rec = joined[doc["record_id"]]
        out.append({**pack, "record": {"title": rec["title"], "level": rec["level"]}})
    return out


def write_starters(out_dir: Path, starters_dir: Path, packs: list[dict]) -> None:
    """starters.json, and the published pack documents and fidelity records copied byte for byte."""
    docs = out_dir / "starters"
    if docs.exists():
        shutil.rmtree(docs)
    for pack in packs:
        for rel in (starters.file_name(pack["id"]), pack["fidelity"]):
            (docs / rel).parent.mkdir(parents=True, exist_ok=True)
            shutil.copyfile(starters_dir / rel, docs / rel)
    (out_dir / "starters.json").write_text(json.dumps({"starters": packs}, indent=2, ensure_ascii=False) + "\n")


def _sha16(p: Path) -> str:
    h = hashlib.sha256()
    with p.open("rb") as f:
        for block in iter(lambda: f.read(1 << 20), b""):
            h.update(block)
    return h.hexdigest()[:16]


def write_files_list(site_data: Path) -> Path:
    """site/data/files.txt: one line per entry of site_data, sorted; for a file, its name, size and the
    first 16 hex of its sha256, tab-separated (a directory: the name alone). The page reads the names
    (the optional files it may ask for); the browser cache (site/sw.js) reads the fingerprint, so a
    publish that leaves a file unchanged leaves the cached copy valid (E50, ruling 17d: Pages gives
    every file the publish's time, which the cache can no longer go by)."""
    lines = []
    for p in sorted(site_data.iterdir(), key=lambda p: p.name):
        if p.name == "files.txt":
            continue
        if p.is_file():
            h = hashlib.sha256()
            with p.open("rb") as f:
                for block in iter(lambda: f.read(1 << 20), b""):
                    h.update(block)
            lines.append(f"{p.name}\t{p.stat().st_size}\t{h.hexdigest()[:16]}")
        else:
            lines.append(p.name)
            if p.name == "tables":   # E58: the tables' files by their path, fingerprinted (not stac/, a whole tree)
                lines += [f"tables/{q.name}\t{q.stat().st_size}\t{_sha16(q)}" for q in sorted(p.iterdir()) if q.is_file()]
    target = site_data / "files.txt"
    target.write_text("".join(line + "\n" for line in lines))
    return target


def print_sizes(out_dir: Path) -> None:
    """Items and bytes per Collection that has Items, then the totals (E32), on stderr."""
    import sys

    total_items = total_bytes = 0
    for d in sorted(p for p in (out_dir / "stac").iterdir() if p.is_dir()):
        size = items = 0
        for parent, _, names in os.walk(d):
            size += sum(os.stat(os.path.join(parent, n)).st_size for n in names)
            items += len(names) if os.path.basename(parent) == "items" else 0
        total_items, total_bytes = total_items + items, total_bytes + size
        if items:
            print(f"stac: {d.name} {items} Items, {size / 1e6:.1f} MB", file=sys.stderr)
    print(f"stac: {total_items} Items, {(total_bytes + (out_dir / 'stac' / 'catalog.json').stat().st_size) / 1e6:.1f} MB"
          f" in stac/; collections.json {(out_dir / 'collections.json').stat().st_size / 1e6:.1f} MB,"
          f" records.json {(out_dir / 'records.json').stat().st_size / 1e6:.1f} MB", file=sys.stderr)


# Wells below CLUSTER_BELOW_ZOOM (E36). The page draws clusters there from these grids, not from tiles:
# per zoom z, the world is grid_cells(z) cells a side in Web Mercator (64 px at 512 px tiles, the
# page's old cluster radius), and each row is one record's wells in one cell:
#   [cx, cy, record index, exact count, approximate count, mean lon, mean lat]
# The record, period and approximate filters stay on the page: it sums the rows it keeps per cell.
# site/app.js CLUSTER_BELOW_ZOOM is the same number (tests/test_build.py).
CLUSTER_BELOW_ZOOM = 7


def grid_cells(z: int) -> int:
    return 2 ** (z + 3)


def is_well(f: dict) -> bool:
    return f["properties"].get("kind") == "wellbore" and f["geometry"]["type"] == "Point"


def grid_cell(lon: float, lat: float, n: int) -> tuple[int, int]:
    import math

    lat = max(-85.05112878, min(85.05112878, lat))
    x = (lon + 180) / 360
    y = (1 - math.log(math.tan(math.radians(lat)) + 1 / math.cos(math.radians(lat))) / math.pi) / 2
    return min(n - 1, max(0, int(x * n))), min(n - 1, max(0, int(y * n)))


def well_grid(features: list[dict], z: int) -> dict:
    n = grid_cells(z)
    records: dict[str, int] = {}
    cells: dict[tuple, list] = {}
    for f in features:
        if not is_well(f):
            continue
        lon, lat = f["geometry"]["coordinates"][:2]
        ri = records.setdefault(f["properties"]["record_id"], len(records))
        c = cells.setdefault((*grid_cell(lon, lat, n), ri), [0, 0, 0.0, 0.0])
        c[1 if f["properties"].get("approximate") else 0] += 1
        c[2] += lon
        c[3] += lat
    rows = [[cx, cy, ri, e, a, round(lon / (e + a), 4), round(lat / (e + a), 4)]
            for (cx, cy, ri), (e, a, lon, lat) in sorted(cells.items())]
    return {"zoom": z, "cells": n, "records": list(records), "rows": rows}


def write_well_grids(out_dir: Path, features: list[dict]) -> None:
    import sys

    for old in out_dir.glob("wells-z*.json"):
        old.unlink()
    size = 0
    for z in range(CLUSTER_BELOW_ZOOM):
        p = out_dir / f"wells-z{z}.json"
        p.write_text(json.dumps(well_grid(features, z), separators=(",", ":")) + "\n")
        size += p.stat().st_size
    print(f"wells: wells-z0..z{CLUSTER_BELOW_ZOOM - 1}.json {sum(map(is_well, features))} wellbore points,"
          f" {size / 1e3:.0f} kB", file=sys.stderr)


# Tiling (E15). One source layer, "outlines", every GeoJSON property kept. Points are kept at every
# zoom they are in (-r1); wellbore points start at CLUSTER_BELOW_ZOOM (E36, the filter below), the
# page clusters them under it from the grids. One run z0-12, lines and polygons unsimplified at every
# zoom (E36: E15's two runs, simplified below z8 and joined, took 25 s more of the gate's build for
# 75 kB less in all). Pinned in CI: Ubuntu tippecanoe 2.79.0-1 (E32: before 2.55.0 the
# string pool wrote one string for another whose hash shared its low 32 bits, tests/fixtures/tiles/).
TIPPECANOE_PIN = "2.79.0"
TILE_ZOOMS = ["-Z0", "-z12", "--no-line-simplification"]
TILE_WELLS_FROM = {"*": ["any", ["!=", "kind", "wellbore"], ["!=", "$type", "Point"],
                         [">=", "$zoom", CLUSTER_BELOW_ZOOM]]}
TILE_COMMON = ["-q", "-f", "-l", "outlines", "-r1", "--no-feature-limit", "--drop-densest-as-needed",
               "--no-tiny-polygon-reduction", "-j", json.dumps(TILE_WELLS_FROM)]


def write_tiles(out_dir: Path, cache_dir: Path = paths.BUILD_DIR / "tiles") -> Path | None:
    """out_dir/outlines.pmtiles from out_dir/outlines.geojson, or None with a notice when
    tippecanoe is absent (the page then reads the GeoJSON whole). Cached by input and tool version,
    so a second build of the same outlines (the site test's) costs a copy."""
    import hashlib
    import shutil
    import subprocess
    import sys
    import tempfile

    src, dst = out_dir / "outlines.geojson", out_dir / "outlines.pmtiles"
    dst.unlink(missing_ok=True)
    if not shutil.which("tippecanoe"):
        print("notice: tippecanoe not found, outlines.pmtiles not written; the map reads outlines.geojson "
              f"whole (install tippecanoe {TIPPECANOE_PIN}, see .github/workflows/ci.yml)", file=sys.stderr)
        return None
    version = subprocess.run(["tippecanoe", "--version"], capture_output=True, text=True, check=False).stderr.strip()
    key = hashlib.sha256(src.read_bytes())
    key.update(json.dumps([version, TILE_ZOOMS, TILE_COMMON]).encode())
    cached = cache_dir / f"outlines-{key.hexdigest()[:16]}.pmtiles"
    if not cached.exists():
        cache_dir.mkdir(parents=True, exist_ok=True)
        with tempfile.TemporaryDirectory() as tmp:
            tiles = Path(tmp) / "outlines.pmtiles"
            r = subprocess.run(["tippecanoe", *TILE_COMMON, *TILE_ZOOMS, "-o", str(tiles), str(src)],
                               capture_output=True, text=True, check=False)
            if r.returncode:
                raise RuntimeError(f"tippecanoe failed: {r.stderr}")
            for old in cache_dir.glob("outlines-*.pmtiles"):
                old.unlink()
            shutil.move(tiles, cached)
    shutil.copyfile(cached, dst)
    note = "" if TIPPECANOE_PIN in version else f" (CI pins {TIPPECANOE_PIN})"
    print(f"tiles: {dst.name} {dst.stat().st_size / 1e6:.1f} MB, z0-12, {version}{note}", file=sys.stderr)
    return dst
