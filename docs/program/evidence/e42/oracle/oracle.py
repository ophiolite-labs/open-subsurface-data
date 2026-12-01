"""E42 design-5 oracle, the odbind half: a snapshot of one OpendTect survey (compare.py says what a snapshot holds).

Runs in OpendTect 7.0.10's own Python, from outside the survey's folder, with `python -I`:

  oracle.py BASEDIR SURVEY OUT.json [--cube NAME] [--positions REF.json] [--names NAMES.json]

Without --positions the snapshot is the reference (dGB's survey as deposited): bins and log depths are drawn from
the seeds in compare.SEEDS on each object's own ranges. With --positions the same bins, traces and log depths are
read from this survey (the one the pack's import made), under the names NAMES.json maps them to (its "logs"
member maps a reference log name to the pack's, the same in every well; the snapshot keeps the reference's names). Logs are read as
the export reads them: odbind resampled on compare's 0.5 m step by linear interpolation (`upscale=False`). A well's
head is its track's first station. The script reads the survey; it writes nothing into it.
"""
import json
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
sys.path.insert(0, "/home/epic/OpendTect/7.0.0/bin/python")

import compare
import numpy as np
from odbind.horizon3d import Horizon3D
from odbind.seismic3d import Seismic3D
from odbind.survey import Survey
from odbind.well import Well

LOG_STEP = 0.5
V = lambda x: x() if callable(x) else x


def _num(v):
    v = float(v)
    return None if not np.isfinite(v) or abs(v) >= 1e29 else v


def horizons(s, ref, names):
    out = {}
    for name in (ref["horizons"] if ref else Horizon3D.names(s)):
        h = Horizon3D(s, names.get(name, name))
        r = V(h.ranges)
        z = V(h.get_z)
        z = np.asarray(z[0] if isinstance(z, (list, tuple)) else z, dtype=float)
        pos = [p[:2] for p in ref["horizons"][name]["z"]] if ref else \
            compare.positions(compare.object_seed(compare.SEEDS["horizons"], name), compare.HORIZON_POSITIONS, list(r.inlrg), list(r.crlrg))
        il0, ils, xl0, xls = r.inlrg[0], r.inlrg[2], r.crlrg[0], r.crlrg[2]
        rows = []
        for i, x in pos:
            a, b = (i - il0) // ils, (x - xl0) // xls
            inside = 0 <= a < z.shape[0] and 0 <= b < z.shape[1] and (i - il0) % ils == 0 and (x - xl0) % xls == 0
            rows.append([i, x, _num(z[a, b]) if inside else None])
        defined = np.isfinite(z) & (np.abs(z) < 1e29)
        out[names.get(name, name) if ref else name] = {"nodes": int(z.size), "defined": int(defined.sum()), "z": rows}
        if ref:  # the survey the pack's import made: this reader's storage step per inline (compare.storage_steps)
            grid = [(il0 + a * ils, [float(v) if ok else None for v, ok in zip(z[a], defined[a])]) for a in range(z.shape[0])]
            out[names.get(name, name)]["steps"] = compare.storage_steps(grid)
    return out


def cube(s, name, ref):
    if name is None:
        return None
    Seismic3D.use_xarray = False
    v = Seismic3D(s, name)
    r = V(v.ranges)
    pos = [p[:2] for p in ref["cube"]["samples"]] if ref else \
        compare.positions(compare.SEEDS["cube"], compare.CUBE_TRACES, list(r.inlrg), list(r.crlrg))
    samples = []
    for i, x in pos:
        data, _ = v.getdata([i, i, 1], [x, x, 1], list(r.zrg))
        a = np.asarray(data[0] if isinstance(data, list) else data, dtype=float).reshape(-1)
        samples.append([i, x, [_num(t) for t in a]])
    return {"inl": list(r.inlrg), "crl": list(r.crlrg), "z": [float(t) for t in r.zrg], "traces": int(V(v.trace_count)),
            "samples": samples}


def wells(s, ref, names):
    out, logs = {}, (names.get("logs") or {}) if ref else {}
    for name in (ref["wells"] if ref else Well.names(s)):
        w = Well(s, names.get(name, name))
        t = V(w.track)
        back = {v: k for k, v in logs.items()}
        info = {back.get(i["name"], i["name"]): i.get("uom") or "" for i in V(w.log_info)}
        data, _ = w.logs([], LOG_STEP, False)
        dah = np.asarray(data["dah"], dtype=float)
        rows = []
        if ref:
            want = {}
            for log, d, _ in ref["wells"][name]["samples"]:
                want.setdefault(log, []).append(d)
            for log, ds in want.items():
                vals = np.asarray(data.get(logs.get(log, log), []), dtype=float)
                for d in ds:
                    k = np.where(np.abs(dah - d) <= 1e-6)[0]
                    rows.append([log, d, _num(vals[k[0]]) if k.size and vals.size else None])
        else:
            for log in sorted(info):
                vals = np.asarray(data[log], dtype=float)
                ok = [k for k in range(vals.size) if _num(vals[k]) is not None]
                for k in compare.depth_indices(compare.object_seed(compare.SEEDS["logs"], name, log), compare.LOG_SAMPLES, len(ok)):
                    rows.append([log, round(float(dah[ok[k]]), 6), _num(vals[ok[k]])])
        st = lambda k, t=t: [float(t["dah"][k]), float(t["tvdss"][k]), float(t["x"][k]), float(t["y"][k])]
        out[names.get(name, name) if ref else name] = {
            "head": [float(t["x"][0]), float(t["y"][0])], "stations": len(t["dah"]), "first": st(0), "last": st(-1),
            "logs": info, "samples": rows}
    return out


def main(argv):
    basedir, survey, out = argv[:3]
    opt = dict(zip(argv[3::2], argv[4::2]))
    ref = json.loads(Path(opt["--positions"]).read_text()) if "--positions" in opt else None
    names = json.loads(Path(opt["--names"]).read_text()) if "--names" in opt else {}
    s = Survey(survey, basedir)
    cname = opt.get("--cube") or (None if not ref or ref.get("cube") is None else names.get("cube", ref.get("cube_name")))
    snap = {"format": compare.FORMAT, "reader": "odbind (OpendTect 7.0.10)", "seeds": dict(compare.SEEDS),
            "survey": survey, "cube_name": cname,
            "horizons": horizons(s, ref, names), "cube": cube(s, cname, ref), "wells": wells(s, ref, names)}
    Path(out).write_text(json.dumps(snap))
    if ref is None:
        print(json.dumps({"frozen": compare.frozen(snap)}))
    else:
        result = compare.compare(ref, snap, names)
        print(json.dumps({"counts": result["counts"], "differences": len(result["differences"]), "allowances": result["allowances"],
                          "first": result["differences"][:20]}))


if __name__ == "__main__":
    main(sys.argv[1:])
