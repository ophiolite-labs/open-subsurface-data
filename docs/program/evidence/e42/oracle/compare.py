"""E42 design-5 oracle, the pure half: seeded positions, the frozen F3 inventory, and the comparison of two
snapshots (dGB's original survey against the survey the pack's import made, or against a second reader).

Standard library only, so the same module runs in OpendTect's Python (oracle.py), in a segyio/lasio venv
(second.py) and in OSD's tests (tests/test_starters.py). Nothing here reads a file of the archive.

A snapshot is a dict:
  {"format": FORMAT, "reader": str, "seeds": {"horizons", "cube", "logs"},
   "horizons": {name: {"nodes": int, "defined": int, "z": [[inl, crl, z or None], ...],
                       "steps": {str(inl): step}}},   # "steps" only from a survey the pack's import made
   "cube": None | {"inl": [a, b, s], "crl": [...], "z": [...], "traces": int, "samples": [[inl, crl, [v, ...]], ...]},
   "wells": {name: {"head": [x, y], "stations": int, "first": [dah, tvdss, x, y], "last": [...],
                    "logs": {log: unit}, "samples": [[log, dah, value or None], ...]}}}
`differences` is a list of sentences, each starting with its category; the pack publishes only at 0.

A horizon read back from an imported survey carries its reader's storage step per inline (`storage_steps`): OpendTect
keeps each inline's horizon Z in 16 bits, 65,534 steps of that inline's Z range, so a stored node may move by half a
step plus one float32 unit. Such a horizon's z is allowed exactly that step on its inline, never a round number, and
`allowances` says so in words with the largest difference seen (supervisor's answer 17, 1 Dec 2026). Everything else,
a horizon without steps included, keeps TOLERANCE.
"""
from __future__ import annotations

import math
import random

FORMAT = "osd.e42.oracle-snapshot/1"
HORIZON_POSITIONS, CUBE_TRACES, LOG_SAMPLES = 200, 100, 50       # charter design 5
SEEDS = {"horizons": 20261201, "cube": 20261202, "logs": 20261203}
STORAGE_STEPS = 65534   # OpendTect 7.0.10's horizon z storage: 65,534 steps of each inline's Z range
TOLERANCE = {"z": 1e-3, "xy": 1e-3, "depth": 1e-3, "value": 1e-6, "sample": 0.0}   # ms, m, m, relative, absolute

# R1 (docs/program/evidence/e42/rehearsal.md): dGB's survey as deposited, read through odbind on 1 Dec 2026.
FROZEN = {
    "horizons": {
        "Demo 7 --> shallow": (606690, 606690), "Demo 6 --> FS8": (619101, 619101),
        "Demo 5 --> FS7": (619101, 619101), "Demo 4 --> Truncation": (619101, 619101),
        "Demo 3  --> Top Foresets": (606048, 456943), "Demo 2 --> FS6": (409591, 303622),
        "Demo 1 --> MFS4": (619101, 619101), "Demo 0 --> FS4": (619101, 619101),
    },
    "wells": {"F02-1": 2, "F03-2": 2, "F03-4": 17, "F06-1": 2},     # track stations
    "logs": 11,                                                       # the same eleven in each well
    "cube": {"name": "1 Original Seismics", "traces": 600515, "inl": [100, 750, 1], "crl": [300, 1250, 1], "z": [0.0, 1848.0, 4.0]},
}


def positions(seed: int, n: int, inl: list, crl: list) -> list[list[int]]:
    """n distinct (inline, crossline) bins on the grid, drawn by `seed`, sorted. The seed is part of the output."""
    il = range(inl[0], inl[1] + 1, inl[2] if len(inl) > 2 else 1)
    xl = range(crl[0], crl[1] + 1, crl[2] if len(crl) > 2 else 1)
    picks = random.Random(seed).sample(range(len(il) * len(xl)), min(n, len(il) * len(xl)))
    return sorted([il[k // len(xl)], xl[k % len(xl)]] for k in picks)


def depth_indices(seed: int, n: int, size: int) -> list[int]:
    """n distinct sample indices of a log of `size` samples, drawn by `seed` (object_seed mixes in the well and log names)."""
    return sorted(random.Random(seed).sample(range(size), min(n, size)))


def object_seed(seed: int, *names: str) -> int:
    """A stable seed per object (no hash randomisation): the run seed and the names' bytes."""
    return seed * 1_000_003 + sum((i + 1) * b for i, b in enumerate("/".join(names).encode()))


def storage_steps(grid) -> dict:
    """{str(inline): allowance} for a horizon grid [(inline, [z or None, ...]), ...] as the reader holds it: half of one
    of STORAGE_STEPS steps of the inline's Z range plus one float32 unit at its largest |z|; inlines with no value left out."""
    out = {}
    for inline, row in grid:
        zs = [z for z in row if z is not None]
        if zs:
            out[str(int(inline))] = (max(zs) - min(zs)) / STORAGE_STEPS / 2 + max(abs(z) for z in zs) * 2 ** -23
    return out


def _close(a, b, tol: float, relative: bool = False) -> bool:
    if a is None or b is None:
        return a is None and b is None
    if isinstance(a, float) and math.isnan(a) or isinstance(b, float) and math.isnan(b):
        return False
    scale = max(abs(a), abs(b), 1.0) if relative else 1.0
    return abs(a - b) <= tol * scale


def frozen(snap: dict) -> list[str]:
    """The original survey's inventory against R1: names, counts, nodes and non-null counts."""
    out = []
    hz = snap.get("horizons") or {}
    for name, (nodes, defined) in FROZEN["horizons"].items():
        h = hz.get(name)
        if h is None:
            out.append(f"frozen: horizon {name} missing")
        elif (h["nodes"], h["defined"]) != (nodes, defined):
            out.append(f"frozen: horizon {name} has {h['nodes']} nodes, {h['defined']} defined; R1 {nodes}, {defined}")
    out += [f"frozen: horizon {n} not in R1" for n in sorted(set(hz) - set(FROZEN["horizons"]))]
    wells = snap.get("wells") or {}
    for name, stations in FROZEN["wells"].items():
        w = wells.get(name)
        if w is None:
            out.append(f"frozen: well {name} missing")
            continue
        if w["stations"] != stations:
            out.append(f"frozen: well {name} has {w['stations']} stations; R1 {stations}")
        if len(w["logs"]) != FROZEN["logs"]:
            out.append(f"frozen: well {name} has {len(w['logs'])} logs; R1 {FROZEN['logs']}")
    c, fc = snap.get("cube"), FROZEN["cube"]
    if c is not None and (c["traces"], list(c["inl"]), list(c["crl"]), list(map(float, c["z"]))) != (fc["traces"], fc["inl"], fc["crl"], fc["z"]):
        out.append(f"frozen: cube {c['traces']} traces {c['inl']} {c['crl']} {c['z']}; R1 {fc['traces']} {fc['inl']} {fc['crl']} {fc['z']}")
    return out


def compare(ref: dict, got: dict, names: dict | None = None, tolerance: dict | None = None) -> dict:
    """Every difference of `got` from `ref`, one sentence each, and the counts compared. `names` maps a ref
    object name to the name the import gave it (absent: the same name)."""
    tol, names, diff = {**TOLERANCE, **(tolerance or {})}, names or {}, []
    counts = {"horizons": 0, "horizon_positions": 0, "cube_traces": 0, "cube_samples": 0, "wells": 0, "log_samples": 0}
    allowances = []
    if ref.get("seeds") != got.get("seeds"):
        diff.append(f"seeds: {got.get('seeds')} is not {ref.get('seeds')}")

    gh = got.get("horizons") or {}
    for name, h in (ref.get("horizons") or {}).items():
        g = gh.get(names.get(name, name))
        if g is None:
            diff.append(f"inventory: missing horizon {name}")
            continue
        counts["horizons"] += 1
        if (g["nodes"], g["defined"]) != (h["nodes"], h["defined"]):
            diff.append(f"horizon {name}: {g['nodes']} nodes, {g['defined']} defined; reference {h['nodes']}, {h['defined']}")
        at, steps, largest = {(i, x): z for i, x, z in g["z"]}, g.get("steps"), (0.0, 0.0)
        for i, x, z in h["z"]:
            counts["horizon_positions"] += 1
            allowed = tol["z"] if steps is None else steps.get(str(i), 0.0)
            if (i, x) not in at or not _close(z, at[(i, x)], allowed):
                diff.append(f"horizon {name}: z at {i}/{x} is {at.get((i, x))}, reference {z}")
            elif z is not None and abs(z - at[(i, x)]) > largest[0]:
                largest = (abs(z - at[(i, x)]), allowed)
        if steps is not None:
            allowances.append(
                f"horizon {name}: z allowed OpendTect's 16-bit horizon storage step of each inline ({STORAGE_STEPS:,} "
                f"steps of its Z range, halved, plus one float32 unit; {min(steps.values()):.5f} to "
                f"{max(steps.values()):.5f} ms); largest difference within it {largest[0]:.5f} ms, allowed "
                f"{largest[1]:.5f} ms there")
    extra = set(gh) - {names.get(n, n) for n in ref.get("horizons") or {}}
    diff += [f"inventory: extra horizon {n}" for n in sorted(extra)]

    rc, gc = ref.get("cube"), got.get("cube")
    if rc is not None and gc is None:
        diff.append("inventory: missing cube")
    elif rc is None and gc is not None:
        diff.append("inventory: extra cube")
    elif rc is not None:
        for k in ("inl", "crl", "z", "traces"):
            if rc[k] != gc[k]:
                diff.append(f"cube: {k} {gc[k]}, reference {rc[k]}")
        at = {(i, x): v for i, x, v in gc["samples"]}
        for i, x, v in rc["samples"]:
            counts["cube_traces"] += 1
            w = at.get((i, x))
            if w is None or len(w) != len(v):
                diff.append(f"cube: trace {i}/{x} has {None if w is None else len(w)} samples, reference {len(v)}")
                continue
            bad = [k for k, (a, b) in enumerate(zip(v, w)) if not _close(a, b, tol["sample"])]
            counts["cube_samples"] += len(v)
            if bad:
                diff.append(f"cube: trace {i}/{x} differs in {len(bad)} samples, first at index {bad[0]}")

    gw = got.get("wells") or {}
    for name, w in (ref.get("wells") or {}).items():
        g = gw.get(names.get(name, name))
        if g is None:
            diff.append(f"inventory: missing well {name}")
            continue
        counts["wells"] += 1
        if not all(_close(a, b, tol["xy"]) for a, b in zip(w["head"], g["head"])):
            diff.append(f"well {name}: head {g['head']}, reference {w['head']}")
        if g["stations"] != w["stations"]:
            diff.append(f"well {name}: {g['stations']} stations, reference {w['stations']}")
        for end in ("first", "last"):
            t = [tol["depth"], tol["depth"], tol["xy"], tol["xy"]]
            if not all(_close(a, b, e) for a, b, e in zip(w[end], g[end], t)):
                diff.append(f"well {name}: {end} station {g[end]}, reference {w[end]}")
        for log, unit in w["logs"].items():
            if log not in g["logs"]:
                diff.append(f"inventory: missing log {name}/{log}")
            elif g["logs"][log] != unit:
                diff.append(f"well {name}: log {log} unit {g['logs'][log]!r}, reference {unit!r}")
        diff += [f"inventory: extra log {name}/{log}" for log in sorted(set(g["logs"]) - set(w["logs"]))]
        at = {(log, round(d, 6)): v for log, d, v in g["samples"]}
        for log, d, v in w["samples"]:
            counts["log_samples"] += 1
            key = (log, round(d, 6))
            if key not in at or not _close(v, at[key], tol["value"], relative=True):
                diff.append(f"well {name}: log {log} at {d} m is {at.get(key)}, reference {v}")
    diff += [f"inventory: extra well {n}" for n in sorted(set(gw) - {names.get(n, n) for n in ref.get("wells") or {}})]
    return {"seeds": ref.get("seeds"), "counts": counts, "differences": diff, "allowances": allowances}
