"""E61 slice 1 evidence: the engine's canonical answers to eight questions over site/data/tables, for real.mjs.
uv run python docs/program/evidence/e61/realq.py > /tmp/realq.json   (24 MB: write it outside the repository)"""
import json
from osd import ask as A
T = "site/data/tables"
s = A.load(T)
w, tw = sorted(s.wells()), sorted(s.tops_by_well())
qs = ["ask=wells_in_area_reached_unit&area_kind=licence&area=NO:21156&publisher=sodir&unit=69&count_only=false",
      "ask=wells_in_area&area_kind=licence&area=NO:21156&count_only=false",
      "ask=wells_in_area&area_kind=country&area=NO&count_only=false",
      "ask=wells_reached_unit&publisher=sodir&unit=69&count_only=false",
      "ask=wells_in_area&area_kind=country&area=US&count_only=false",
      A.address({"ask": "units_met_by_well", "well": tw[100], "count_only": False}),
      A.address({"ask": "units_met_by_well", "well": w[5], "count_only": False}),
      "ask=wells_in_area_reached_unit&area_kind=basin&area=usgs-4025&publisher=sodir&unit=69&count_only=true"]
print(json.dumps([[q, A.canonical(A.ask(q, T))] for q in qs]))
