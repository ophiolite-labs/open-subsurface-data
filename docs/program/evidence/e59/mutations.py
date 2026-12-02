"""E59 mutations: each patch to src/osd/{tops,tables}.py must turn a test red. Run from the repository root:
uv run python docs/program/evidence/e59/mutations.py   (restores every file; prints one line per mutation).
The workflow's mutations (strategy M12, M13) are PR 2's."""
import subprocess
import sys
from pathlib import Path

TESTS = ["tests/test_tops.py", "tests/test_tables_tops.py"]
M = [
    ("M1 empty-body guard removed", "src/osd/tops.py",
     '    if not body.strip():\n        raise ReadRefused(f"{name}: the answer is empty")',
     '    if False:\n        raise ReadRefused(f"{name}: the answer is empty")'),
    ("M2 column guard removed", "src/osd/tops.py",
     '    if missing := [c for c in spec["columns"] if c not in have]:',
     '    if missing := []:'),
    ("M3 shrink guard removed", "src/osd/tops.py",
     "            if before.get(name) and before[name] - len(rows) > SHRINK * before[name]:",
     "            if False:"),
    ("M4 non-number depth guard removed", "src/osd/tops.py",
     "                number(row[c])\n", "                pass\n"),
    ("M5 a refusal writes anyway", "src/osd/tops.py",
     '    except ReadRefused as e:\n        return {**summary, "status": "refused", "finding": str(e)}',
     ('    except ReadRefused as e:\n        d.mkdir(parents=True, exist_ok=True)\n        (d / "wellbore.csv").write_text("")\n'
     '        return {**summary, "status": "refused", "finding": str(e)}')),
    ("M6 an unchanged read rewrites the reading with today's day", "src/osd/tops.py",
     '        return {**summary, "status": "unchanged"}', "        pass"),
    ("M7 duplicate tops collapsed", "src/osd/tables.py",
     '        base = {"source": src, "publisher": pub,',
     ('        tops = list({(x["well"], x["unit"]): x for x in tops}.values())\n'
     '        base = {"source": src, "publisher": pub,')),
    ("M8 a row without a well point written", "src/osd/tables.py",
     "            if w is None:\n", "            if w is None and False:\n"),
    ("M9 read taken from the build day", "src/osd/tables.py",
     'lic, day = licence_of(rec), rd["read"]', "lic, day = licence_of(rec), __import__('datetime').date.today().isoformat()"),
    ("M10 bottom words copied from the top words", "src/osd/tables.py",
     '"bottom": tops_mod.number(x[t["bottom"]]), **depth, **common})',
     ('"bottom": tops_mod.number(x[t["bottom"]]), **depth, "bottom_measure": depth["top_measure"], '
     '"bottom_reference": depth["top_reference"], **common})')),
    ("M11 the units key not checked unique", "src/osd/tables.py",
     'UNITS_KEY = ("publisher", "unit")', "UNITS_KEY = ()"),
    ("M12 a parent cycle accepted", "src/osd/tables.py",
     '                problems.append(f"units {pub} {u}: its parents form a cycle through {cur}")', "                pass"),
    ("M13 a non-finite depth accepted", "src/osd/tables.py",
     '    numbers = [c for c, sub in s["properties"].items() if "number" in (sub.get("type") or [])]',
     '    numbers = ["lon", "lat"]'),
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
