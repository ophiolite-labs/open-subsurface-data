"""E57 evidence: the family's test case re-derived on the real data, outside the gate.

"All wells in licence PL 046 that reached the Hugin Formation."

Reads, never executes, three inputs given as arguments:
  1. outlines/sodir__factpages.geojson (the committed register points: kind wellbore, publisher_id = wlbNpdidWellbore)
  2. areas/licence/no.geojson (the committed licence shapes; PL 046 = NO:21156)
  3. Sodir's strat_litho_wellbore CSV, downloaded by hand (untrusted; read only as text)
  4. Sodir's strat_litho_overview CSV (the publisher's unit hierarchy: lsuNpdidLithoStratParent)

Run with: python3 -I testcase.py <outline> <no.geojson> <strat_litho_wellbore.csv> <strat_litho_overview.csv> [area_id] [unit]
Standard library only. Point in shape by even-odd over all rings (the H7 rule: the well's own point).
"""
import csv
import json
import sys
from collections import defaultdict


def inside(x, y, rings):
    c = False
    for ring in rings:
        n = len(ring)
        for i in range(n - 1):
            (ax, ay), (bx, by) = ring[i][:2], ring[i + 1][:2]
            if (ay > y) != (by > y) and x < ax + (y - ay) * (bx - ax) / (by - ay):
                c = not c
    return c


def rings_of(g):
    polys = [g["coordinates"]] if g["type"] == "Polygon" else g["coordinates"]
    return [r for p in polys for r in p]


def main(outline, licences, tops_csv, overview_csv, area_id="NO:21156", unit="HUGIN FM"):
    shape = next(f for f in json.load(open(licences))["features"] if f["properties"]["area_id"] == area_id)
    rings = rings_of(shape["geometry"])
    pts = [f for f in json.load(open(outline))["features"]
           if f["geometry"]["type"] == "Point" and f["properties"].get("kind") == "wellbore"]
    inn = {f["properties"]["publisher_id"]: f["properties"]["name"] for f in pts
           if inside(*f["geometry"]["coordinates"][:2], rings)}

    rows = list(csv.DictReader(open(tops_csv, encoding="utf-8-sig")))
    units = {r["lsuNpdidLithoStrat"]: r for r in csv.DictReader(open(overview_csv, encoding="utf-8-sig"))}
    target = [k for k, u in units.items() if u["lsuName"] == unit]
    assert len(target) == 1, target
    target = target[0]

    def under(uid):   # the unit itself or any unit whose parent chain reaches the target
        seen = set()
        while uid and uid not in seen:
            if uid == target:
                return True
            seen.add(uid)
            uid = units.get(uid, {}).get("lsuNpdidLithoStratParent", "")
        return False

    by_well = defaultdict(list)
    for r in rows:
        by_well[r["wlbNpdidWellbore"]].append(r)
    with_tops = {w for w in inn if w in by_well}
    exact = {w for w in with_tops if any(r["lsuNpdidLithoStrat"] == target for r in by_well[w])}
    reached = {w for w in with_tops if any(under(r["lsuNpdidLithoStrat"]) for r in by_well[w])}
    name_only = {w for w in with_tops if any(r["lsuName"] == unit for r in by_well[w])}
    children = sorted(u["lsuName"] for k, u in units.items() if k != target and under(k))
    out = {
        "area": area_id, "unit": unit, "unit_id": target, "unit_level": units[target]["lsuLevel"],
        "units_below_in_hierarchy": children,
        "register_wellbores": len(pts), "wellbores_in_area": len(inn),
        "wellbores_in_area_with_published_tops": len(with_tops),
        "wellbores_in_area_without_published_tops": len(inn) - len(with_tops),
        "reached_exact_unit": len(exact), "reached_unit_or_below": len(reached), "reached_by_name_match": len(name_only),
        "reached_names": sorted(inn[w] for w in reached),
        "tops_rows": len(rows), "tops_wellbores": len(by_well),
        "tops_wellbores_not_in_register_points": len(set(by_well) - {f["properties"]["publisher_id"] for f in pts}),
        "unit_names_in_tops": len({r["lsuName"] for r in rows}), "units_in_overview": len(units),
        "rows_without_top": sum(1 for r in rows if not r["lsuTopDepth"].strip()),
        "rows_without_bottom": sum(1 for r in rows if not r["lsuBottomDepth"].strip()),
        "levels": sorted({r["lsuLevel"] for r in rows}),
        "dup_well_unit_rows": sum(1 for w, rs in by_well.items() for k in {r["lsuNpdidLithoStrat"] for r in rs}
                                  if sum(r["lsuNpdidLithoStrat"] == k for r in rs) > 1),
        "datesync": sorted({r["datesyncNPD"] for r in rows}),
    }
    print(json.dumps(out, indent=1, ensure_ascii=False))


if __name__ == "__main__":
    main(*sys.argv[1:])
