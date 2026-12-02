"""E57 evidence (outside the gate): file bytes and cold answer time of the family's test case per format and engine.

Run: <venv-with-duckdb>/bin/python -I measure.py <dir with wells/tops/units .csv and .ndjson from build_tables.py>
Writes x10 copies (ids suffixed ~k), Parquet (DuckDB, zstd), gzip copies; then times a fresh process per run
(import + read + answer), five runs each, the median reported. "Cold" = a new process; files are in the OS page cache.
"""
import gzip
import json
import shutil
import statistics
import subprocess
import sys
import time
from pathlib import Path

AREA, UNIT = "NO:21156", "HUGIN FM"

STDLIB = r'''
import csv, gzip, json, sys
d, fmt = sys.argv[1], sys.argv[2]
def rows(name):
    if fmt.startswith("csv"):
        op = gzip.open if fmt.endswith("gz") else open
        with op(f"{d}/{name}.{fmt.replace('gz', '.gz') if fmt.endswith('gz') else fmt}".replace("csv.gz", "csv.gz"), "rt", encoding="utf-8", newline="") as fh:
            for r in csv.DictReader(fh):
                yield r
    else:
        op = gzip.open if fmt.endswith("gz") else open
        with op(f"{d}/{name}.ndjson" + (".gz" if fmt.endswith("gz") else ""), "rt", encoding="utf-8") as fh:
            for line in fh:
                yield json.loads(line)
def has(v, x): return x in (v.split(" ") if isinstance(v, str) else v)
units = {r["unit"]: r for r in rows("units") if r["publisher"] == "sodir"}
target = next(k for k, u in units.items() if u["name"] == "%(unit)s")
def under(u):
    while u:
        if u == target: return True
        u = units[u]["parent"]
    return False
inn = {r["well"] for r in rows("wells") if has(r["licence_area"], "%(area)s")}
hit = {r["well"] for r in rows("tops") if r["well"] in inn and r["publisher"] == "sodir" and under(r["unit"])}
print(len(hit), len(inn))
''' % {"unit": UNIT, "area": AREA}

DUCK = r'''
import sys, duckdb
d, fmt = sys.argv[1], sys.argv[2]
ext = {"parquet": "parquet", "csv": "csv", "csvgz": "csv.gz"}[fmt]
rd = (lambda n: f"read_parquet('{d}/{n}.parquet')") if fmt == "parquet" else (lambda n: f"read_csv('{d}/{n}.{ext}', all_varchar=true, header=true, delim=',', quote='\"', escape='\"')")
la = "list_contains(licence_area, '%(area)s')" if fmt == "parquet" else "list_contains(string_split(licence_area, ' '), '%(area)s')"
q = f"""
with recursive u as (select unit from {rd('units')} where publisher='sodir' and name='%(unit)s'
  union select c.unit from {rd('units')} c join u on c.parent = u.unit where c.publisher='sodir'),
inn as (select well from {rd('wells')} where {la})
select (select count(distinct t.well) from {rd('tops')} t join inn using (well) where t.publisher='sodir' and t.unit in (select unit from u)),
       (select count(*) from inn)
"""
print(*duckdb.sql(q).fetchall()[0])
''' % {"unit": UNIT, "area": AREA}


def scale(src: Path, dst: Path, k: int) -> None:
    dst.mkdir(exist_ok=True)
    for name in ("wells", "tops", "units"):
        lines = (src / f"{name}.ndjson").read_text(encoding="utf-8").splitlines()
        with open(dst / f"{name}.ndjson", "w", encoding="utf-8") as fh:
            for i in range(k):
                for ln in lines:
                    r = json.loads(ln)
                    if name != "units" and i:
                        r["well"] += f"~{i}"
                    if name == "units" and i:
                        break
                    fh.write(json.dumps(r, ensure_ascii=False, separators=(",", ":")) + "\n")


def derive(d: Path) -> None:
    import csv
    import duckdb
    for name in ("wells", "tops", "units"):
        rows = [json.loads(x) for x in (d / f"{name}.ndjson").read_text(encoding="utf-8").splitlines()]
        with open(d / f"{name}.csv", "w", encoding="utf-8", newline="") as fh:
            w = csv.DictWriter(fh, fieldnames=list(rows[0]))
            w.writeheader()
            for r in rows:
                w.writerow({k: " ".join(v) if isinstance(v, list) else ("" if v is None else v) for k, v in r.items()})
        for ext in ("csv", "ndjson"):
            with open(d / f"{name}.{ext}", "rb") as a, gzip.open(d / f"{name}.{ext}.gz", "wb", compresslevel=9) as b:
                shutil.copyfileobj(a, b)
        duckdb.sql(f"copy (select * from read_json('{d}/{name}.ndjson', format='newline_delimited', sample_size=-1)) "
                   f"to '{d}/{name}.parquet' (format parquet, compression zstd)")


def timed(code: str, d: Path, fmt: str, n: int = 5) -> tuple[float, str]:
    ts, out = [], ""
    for _ in range(n):
        t = time.perf_counter()
        out = subprocess.run([sys.executable, "-I", "-c", code, str(d), fmt], capture_output=True, text=True).stdout.strip() or 'FAILED'
        ts.append(time.perf_counter() - t)
    return statistics.median(ts), out


def main(base: str) -> None:
    b = Path(base)
    x10 = b.parent / (b.name + "-x10")
    scale(b, x10, 10)
    res = []
    for d in (b, x10):
        derive(d)
        size = {ext: sum((d / f"{n}.{ext}").stat().st_size for n in ("wells", "tops", "units"))
                for ext in ("csv", "csv.gz", "ndjson", "ndjson.gz", "parquet")}
        for label, code, fmt, ext in (("CSV, Python csv", STDLIB, "csv", "csv"), ("CSV gzip, Python csv", STDLIB, "csvgz", "csv.gz"),
                                      ("NDJSON, Python json", STDLIB, "ndjson", "ndjson"), ("NDJSON gzip, Python json", STDLIB, "ndjsongz", "ndjson.gz"),
                                      ("CSV, DuckDB", DUCK, "csv", "csv"), ("CSV gzip, DuckDB", DUCK, "csvgz", "csv.gz"),
                                      ("Parquet, DuckDB", DUCK, "parquet", "parquet")):
            t, out = timed(code, d, fmt)
            res.append({"scale": d.name, "format/engine": label, "bytes": size[ext], "median_s": round(t, 3), "answer": out})
            print(json.dumps(res[-1]), flush=True)
    t, _ = timed("import duckdb", b, "x")
    print(json.dumps({"import duckdb alone, median_s": round(t, 3)}))
    t, _ = timed("pass", b, "x")
    print(json.dumps({"python -I startup alone, median_s": round(t, 3)}))


if __name__ == "__main__":
    main(sys.argv[1])
