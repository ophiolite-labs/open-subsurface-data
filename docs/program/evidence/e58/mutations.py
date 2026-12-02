"""E58 mutations: each patch to src/osd/{areas,tables}.py must turn a test red. Run from the repository root:
uv run python docs/program/evidence/e58/mutations.py   (restores every file; prints one line per mutation)."""
import subprocess
import sys
from pathlib import Path

TESTS = ["tests/test_tables_wells.py", "tests/test_areas.py", "-k", "point or tables or wells"]
M = [
    ("M1 box test in place of the exact test", "src/osd/areas.py",
     "if p.contains(x, y)})\n            for k, ix in index.items()}",
     "if p.bbox[0] <= x <= p.bbox[2] and p.bbox[1] <= y <= p.bbox[3]})\n            for k, ix in index.items()}"),
    ("M2 first match only", "src/osd/areas.py",
     "return {k: sorted({p.key for p in ix.candidates(x, y, x, y, set()) if p.contains(x, y)})",
     "return {k: sorted({p.key for p in ix.candidates(x, y, x, y, set()) if p.contains(x, y)})[:1]"),
    ("M3 a record's areas copied to its wells", "src/osd/tables.py",
     "row.update({col: at[kind][i] for kind, col in AREA_COLUMNS.items()})",
     "row.update({col: sorted({a for pt in at[kind] for a in pt}) for kind, col in AREA_COLUMNS.items()})"),
    ("M4 edge closed instead of half-open", "src/osd/areas.py",
     "if (y1 > y) != (y2 > y) and x < x1", "if ((y1 >= y) != (y2 >= y) or y in (y1, y2)) and x < x1"),
    ("M5 a record without an outline gives its box middle", "src/osd/tables.py",
     "        if not op.exists():\n            continue\n        raw = op.read_bytes()",
     "        if not op.exists():\n            b = records[rid]['region']['bbox']\n            raw = json.dumps({'inputs': {'box': {'url': 'https://x.invalid', 'sha256': '0' * 64, 'read': '2026-12-01'}}, 'features': [{'geometry': {'type': 'Point', 'coordinates': [(b[0] + b[2]) / 2, (b[1] + b[3]) / 2]}, 'properties': {'kind': 'wellbore', 'approximate': False, 'feature_id': rid + '#box', 'publisher_id': 'box', 'name': 'box', 'input': 'box'}}]}).encode()\n        else:\n            raw = op.read_bytes()"),
    ("M6 cache ignores the area files", "src/osd/areas.py",
     "        if file_kind(rel) == kind:\n            h.update", "        if False:\n            h.update"),
    ("M7 cache key not the outline's digest", "src/osd/tables.py",
     "key = hashlib.sha256(raw).hexdigest()", "key = rid"),
    ("M8 rows not sorted", "src/osd/tables.py",
     "for r in sorted(rows, key=lambda r: r[\"well\"])]", "for r in rows]"),
    ("M9 gzip with a time stamp", "src/osd/tables.py", "compresslevel=9, mtime=0)", "compresslevel=9)"),
    ("M10 a day not recorded written anyway", "src/osd/tables.py",
     "            if not days[rid, n] or n not in (doc.get(\"inputs\") or {}):",
     "            days[rid, n] = days[rid, n] or __import__('datetime').date.today().isoformat()\n            if n not in (doc.get(\"inputs\") or {}):"),
    ("M11 check_rows skips a column", "src/osd/tables.py",
     "    for col, sub in s[\"properties\"].items():", "    for col, sub in list(s[\"properties\"].items())[1:]:"),
    ("M12 duplicate well accepted", "src/osd/tables.py",
     "    if len(set(ids)) != len(ids):", "    if False:"),
    ("M13 a point lookup not cached", "src/osd/areas.py",
     "todo = [key for key in points if not (", "todo = [key for key in points if True or not ("),
]
failed = 0
for name, f, old, new in M:
    p = Path(f)
    src = p.read_text()
    assert src.count(old) == 1, (name, "patch does not apply")
    p.write_text(src.replace(old, new))
    try:
        r = subprocess.run(["uv", "run", "pytest", "-q", "-x", "-p", "no:cacheprovider", *TESTS],
                           capture_output=True, text=True, check=False)
    finally:
        p.write_text(src)
    killed = r.returncode != 0
    failed += not killed
    first = next((ln for ln in r.stdout.splitlines() if ln.startswith("FAILED")), "")
    print(f"{'killed' if killed else 'SURVIVED'}  {name}  {first[:110]}")
sys.exit(1 if failed else 0)
