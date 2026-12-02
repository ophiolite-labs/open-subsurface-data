"""E60 timing (charter design 9; strategy section 5): the test case cold (fresh process: import, read, answer)
and a second question warm, five runs each, from a local directory. Optionally a URL root (network: the three
headers and three files the published catalogue serves). Exits 1 over 3 s cold or 0.5 s warm.
uv run python docs/program/evidence/e60/timing.py build/catalog/tables [https://opensubsurfacedata.org/data/tables/]"""
import json
import statistics
import subprocess
import sys

RUN = """
import json, time
t0 = time.perf_counter()
import osd
a = osd.ask.wells_in_area_reached_unit("NO:21156", "sodir", "69", tables=LOC)
t1 = time.perf_counter()
b = osd.ask.wells_reached_unit("sodir", "69", tables=LOC)
t2 = time.perf_counter()
c = osd.ask.units_met_by_well(a.rows[0]["well"], tables=LOC)
t3 = time.perf_counter()
print(json.dumps({"cold": t1 - t0, "warm": t2 - t1, "warm2": t3 - t2, "sentence": a.sentence,
                  "counts": a["counts"]}))
"""


def runs(loc: str, n: int) -> list[dict]:
    out = []
    for _ in range(n):
        r = subprocess.run([sys.executable, "-c", RUN.replace("LOC", repr(loc))], capture_output=True, text=True,
                           check=True)
        out.append(json.loads(r.stdout))
    return out


bad = False
for i, loc in enumerate(sys.argv[1:]):
    rs = runs(loc, 5 if i == 0 else 2)
    cold, warm = [r["cold"] for r in rs], [max(r["warm"], r["warm2"]) for r in rs]
    print(f"{loc}: {rs[0]['sentence']}")
    print(f"  counts {rs[0]['counts']}")
    print(f"  cold  median {statistics.median(cold):.2f} s, worst {max(cold):.2f} s  ({len(rs)} fresh processes)")
    print(f"  warm  median {statistics.median(warm):.3f} s, worst {max(warm):.3f} s  (a second and third question)")
    if i == 0 and (max(cold) > 3 or max(warm) > 0.5):
        bad = True
        print("  OVER the charter's limits (3 s cold, 0.5 s warm)")
sys.exit(1 if bad else 0)
