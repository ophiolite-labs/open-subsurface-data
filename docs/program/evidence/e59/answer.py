"""E59 evidence (outside the gate): the E57 reference answerer over the real published tables, for the family's
test case (the wells in PL 046, NO:21156, that reached HUGIN FM in Sodir's hierarchy).

Run from the repository root after `uv run osd build`:
    uv run python -I docs/program/evidence/e59/answer.py build/catalog/tables
Reads only the three tables' headers and the files they name (sha256 checked by the answerer), nothing else.
"""
import importlib.util
import json
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[4]
spec = importlib.util.spec_from_file_location("ask_reference", ROOT / "tests" / "fixtures" / "ask" / "reference.py")
ref = importlib.util.module_from_spec(spec)
spec.loader.exec_module(ref)


def main(tables_dir: str) -> None:
    d = Path(tables_dir)
    schemas = {t: json.loads((ROOT / "schema" / f"{t}.schema.json").read_text()) for t in ref.TABLES}
    t = ref.load(lambda name: (d / name).read_bytes(), schemas)
    units = [u for u in t.rows["units"] if u["publisher"] == "sodir" and u["name"] == "HUGIN FM"]
    (hugin,) = units
    q = {"ask": "wells_in_area_reached_unit", "area_kind": "licence", "area": "NO:21156", "publisher": "sodir",
         "unit": hugin["unit"], "count_only": False}
    a = ref.answer(q, t)
    print(json.dumps({"address": a["address"], "counts": a["counts"], "depth": a["depth"],
                      "sentence": a.get("sentence"), "wells": sorted(r["name"] for r in a["rows"])},
                     indent=1, ensure_ascii=False))


if __name__ == "__main__":
    main(*sys.argv[1:])
