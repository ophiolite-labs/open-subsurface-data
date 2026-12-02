"""E58 acceptance 5, not in the gate: the wells table from the real outlines, timed cold and warm, its counts, and
the E57 reference answerer's wells_in_area for licence NO:21156 over it.

uv run python docs/program/evidence/e58/real_table.py <out dir outside the repository>

The outlines do not record the day their inputs were read (inbox e58 note 1), so the day used here is option B
of that note: the committer day of the outline file's last change (needs the full history). Nothing is fetched.
"""
import importlib.util
import json
import shutil
import subprocess
import sys
import time
from collections import Counter
from pathlib import Path

from osd import paths, tables
from osd.records import load_records

out = Path(sys.argv[1])
shutil.rmtree(out, ignore_errors=True)
cache = out / "cache"


def commit_day(rid: str, name: str) -> str:
    f = paths.outline_path(rid).relative_to(paths.ROOT)
    return subprocess.run(["git", "log", "-1", "--format=%cs", "--", str(f)], cwd=paths.ROOT, check=True,
                          capture_output=True, text=True).stdout.strip()


assert subprocess.run(["git", "rev-parse", "--is-shallow-repository"], cwd=paths.ROOT, capture_output=True,
                      text=True, check=True).stdout.strip() == "false"
recs = load_records()
t = time.perf_counter()
cold = tables.write_wells(out / "cold", recs, "2026-12-02", read_day=commit_day, cache_dir=cache)
cold_s = time.perf_counter() - t
t = time.perf_counter()
warm = tables.write_wells(out / "warm", recs, "2026-12-02", read_day=commit_day, cache_dir=cache)
warm_s = time.perf_counter() - t
tdir = out / "warm" / "tables"
same = all((out / "cold" / "tables" / f).read_bytes() == (tdir / f).read_bytes() for f in ("wells.csv.gz", "wells.json"))

points = Counter()
for p in sorted(paths.OUTLINES_DIR.glob("*.geojson")):
    for f in tables.well_points(json.loads(p.read_text())):
        points[f["properties"]["record_id"]] += 1

spec = importlib.util.spec_from_file_location("ref", paths.ROOT / "tests/fixtures/ask/reference.py")
ref = importlib.util.module_from_spec(spec)
spec.loader.exec_module(ref)
header, rows = ref.read_table("wells", lambda f: (tdir / f).read_bytes(), tables.schema())
empty = {"sources": [], "rows": 0}
tabs = ref.Tables({"wells": header, "tops": empty, "units": empty}, {"wells": rows, "tops": [], "units": []})
q = {"ask": "wells_in_area", "area_kind": "licence", "area": "NO:21156", "count_only": True}
ans = ref.answer(q, tabs)

print(f"cold: {cold_s:.1f} s, {cold['looked']} point lookups; warm: {warm_s:.1f} s, {warm['looked']} lookups; "
      f"the two runs byte-identical: {same}")
print(f"rows {cold['rows']}, wells.csv.gz {cold['bytes']} bytes, wells.json {(tdir / 'wells.json').stat().st_size} bytes")
print("| source | outline well points | rows | read (option B) | row_is |")
print("|---|---:|---:|---|---|")
for s in header["sources"]:
    print(f"| {s['source']} | {points[s['source']]} | {s['rows']} | {s['inputs'][0]['read']} | {s['row_is']} |")
print(f"wells with licence_area NO:21156: {sum('NO:21156' in r['licence_area'] for r in rows)}")
print("reference answer, " + ref.address(q) + ":")
print(json.dumps(ans, indent=1, ensure_ascii=False))
