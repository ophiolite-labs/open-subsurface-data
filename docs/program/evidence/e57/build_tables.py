"""E57 evidence (outside the gate): the three tables at real size, in the contract's row shape, for the format measurement.

Not the product build (that is E58/E59). Reads the committed outlines/*.geojson and areas/**, and Sodir's two
stratigraphy CSVs downloaded by hand (read as text only). Writes <out>/wells.csv, tops.csv, units.csv (RFC 4180,
UTF-8, list columns space-joined) and <out>/*.ndjson (one JSON row per line, lists as arrays).

Run from the repository root: uv run python -I docs/program/evidence/e57/build_tables.py <strat_litho_wellbore.csv> <strat_litho_overview.csv> <out>
"""
import csv
import json
import sys
from pathlib import Path

from osd import areas, paths

READ = "2026-12-02"
WELL_COLS = ["well", "name", "publisher_id", "source", "lon", "lat", "country", "province", "basin", "licence_area",
             "licence", "read"]


def main(tops_csv: str, overview_csv: str, out: str) -> None:
    out_dir = Path(out)
    aset = areas.AreaSet.load()
    index = {k: areas.KindIndex([f for _, f in aset.features(k)]) for k in ("country", "province", "basin", "licence")}
    licence_of = {}
    for rp in sorted(paths.RECORDS_DIR.rglob("*.yaml")):
        import yaml
        rec = yaml.safe_load(rp.read_text())
        lic = rec.get("licence") or {}
        licence_of[rec["id"]] = lic.get("spdx") or lic.get("name")
    wells = []
    for p in sorted(paths.ROOT.joinpath("outlines").glob("*.geojson")):
        for f in json.loads(p.read_text())["features"]:
            pr, g = f["properties"], f["geometry"]
            if g["type"] != "Point" or pr.get("kind") != "wellbore":
                continue
            x, y = g["coordinates"][:2]
            row = {"well": pr["feature_id"], "name": pr.get("name") or "", "publisher_id": pr.get("publisher_id") or "",
                   "source": pr["record_id"], "lon": x, "lat": y}
            for k, ix in index.items():
                hit = sorted({pt.key for pt in ix.candidates(x, y, x, y, set()) if pt.contains(x, y)})
                row["licence_area" if k == "licence" else k] = hit
            row["licence"] = licence_of[pr["record_id"]]
            row["read"] = READ
            wells.append(row)
    units = []
    for r in csv.DictReader(open(overview_csv, encoding="utf-8-sig")):
        units.append({"publisher": "sodir", "unit": r["lsuNpdidLithoStrat"], "name": r["lsuName"], "level": r["lsuLevel"],
                      "parent": r["lsuNpdidLithoStratParent"] or None, "source": "sodir/factpages", "licence": "NLOD-2.0",
                      "read": READ})
    tops = []
    for r in csv.DictReader(open(tops_csv, encoding="utf-8-sig")):
        tops.append({"well": "sodir/factpages#wellbore/" + r["wlbNpdidWellbore"], "publisher": "sodir",
                     "unit": r["lsuNpdidLithoStrat"], "unit_name": r["lsuName"], "level": r["lsuLevel"],
                     "top": float(r["lsuTopDepth"]), "bottom": float(r["lsuBottomDepth"]), "length_unit": "m",
                     "top_measure": "measured depth", "top_reference": "kelly bushing",
                     "bottom_measure": "not stated", "bottom_reference": "not stated",
                     "source": "sodir/factpages", "licence": "NLOD-2.0", "read": READ})
    for name, rows in (("wells", wells), ("tops", tops), ("units", units)):
        with open(out_dir / f"{name}.ndjson", "w", encoding="utf-8") as fh:
            for r in rows:
                fh.write(json.dumps(r, ensure_ascii=False, separators=(",", ":")) + "\n")
        with open(out_dir / f"{name}.csv", "w", encoding="utf-8", newline="") as fh:
            w = csv.DictWriter(fh, fieldnames=list(rows[0]))
            w.writeheader()
            for r in rows:
                w.writerow({k: " ".join(v) if isinstance(v, list) else ("" if v is None else v) for k, v in r.items()})
        print(name, len(rows))


if __name__ == "__main__":
    main(*sys.argv[1:])
