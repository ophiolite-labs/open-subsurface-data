"""E57: the reference answerer of ask/1, a test helper over the fixture tables (plain Python, standard library).

Not the product engine (E60). It reads tables only through `open_file(name) -> bytes`, so the location (a
directory or a URL root) is the caller's (OSD-D47); it writes nothing. E60's engine must give the same
canonical answers as this helper on the fixtures (tests/fixtures/ask/golden/).
"""
from __future__ import annotations

import csv
import gzip
import hashlib
import io
import json
from collections.abc import Callable
from urllib.parse import quote, unquote

TABLES = ("wells", "tops", "units")
ORDER = {"wells_in_area": ["area_kind", "area", "count_only"],
         "wells_reached_unit": ["publisher", "unit", "count_only"],
         "wells_in_area_reached_unit": ["area_kind", "area", "publisher", "unit", "count_only"],
         "units_met_by_well": ["well", "count_only"]}
WELL_COLS = ["well", "name", "publisher_id", "source", "licence", "read", "lon", "lat"]


# --- canonical forms -------------------------------------------------------------------------------

def canonical(doc) -> str:
    return json.dumps(doc, sort_keys=True, separators=(",", ":"), ensure_ascii=False)


def address(q: dict) -> str:
    def v(x):
        return ("true" if x else "false") if isinstance(x, bool) else quote(x, safe=":/")
    return "ask=" + q["ask"] + "".join(f"&{a}={v(q[a])}" for a in ORDER[q["ask"]])


def parse_address(s: str) -> dict:
    """The question an address names; ValueError unless every argument of the question is there once, in order."""
    head, *parts = s.split("&")
    k, name = head.split("=", 1)
    if k != "ask" or name not in ORDER:
        raise ValueError(f"not an ask/1 address: {s}")
    pairs = [p.split("=", 1) for p in parts]
    if [a for a, _ in pairs] != ORDER[name]:
        raise ValueError(f"arguments missing, repeated, unknown or out of order: {s}")
    q = {"ask": name}
    for a, x in pairs:
        if a == "count_only":
            if x not in ("true", "false"):
                raise ValueError(f"count_only is true or false: {s}")
            q[a] = x == "true"
        else:
            q[a] = unquote(x)
    return q


# --- reading the tables ----------------------------------------------------------------------------

def _cell(raw: str, spec: dict):
    types = spec.get("type")
    types = [types] if isinstance(types, str) else (types or [])
    if raw == "" and "null" in types:
        return None
    if "array" in types:
        return raw.split(" ") if raw else []
    if "number" in types:
        return json.loads(raw)
    return raw


def read_table(name: str, open_file: Callable[[str], bytes], row_schema: dict) -> tuple[dict, list[dict]]:
    """The header document and the rows of one table: the first csv or csv-gzip file the header lists, its
    sha256 checked before a row is read."""
    header = json.loads(open_file(f"{name}.json"))
    f = next(x for x in header["files"] if x["format"] in ("csv", "csv-gzip"))
    data = open_file(f["file"])
    if hashlib.sha256(data).hexdigest() != f["sha256"] or len(data) != f["bytes"]:
        raise ValueError(f"{f['file']}: bytes differ from its header")
    if f["format"] == "csv-gzip":
        data = gzip.decompress(data)
    props = row_schema["properties"]
    reader = csv.DictReader(io.StringIO(data.decode("utf-8"), newline=""))
    if reader.fieldnames != list(props):
        raise ValueError(f"{f['file']}: columns are not the row schema's, in its order")
    rows = [{k: _cell(v, props[k]) for k, v in r.items()} for r in reader]
    if len(rows) != header["rows"]:
        raise ValueError(f"{f['file']}: {len(rows)} rows, the header says {header['rows']}")
    return header, rows


def write_csv(rows: list[dict], cols: list[str]) -> str:
    out = io.StringIO(newline="")
    w = csv.DictWriter(out, fieldnames=cols, lineterminator="\r\n")
    w.writeheader()
    for r in rows:
        w.writerow({k: (" ".join(r[k]) if isinstance(r[k], list) else "" if r[k] is None else r[k]) for k in cols})
    return out.getvalue()


# --- answering -------------------------------------------------------------------------------------

class Tables:
    def __init__(self, headers: dict[str, dict], rows: dict[str, list[dict]]):
        self.headers, self.rows = headers, rows

    def withheld(self, withhold: frozenset[str]) -> Tables:
        return Tables(self.headers, {t: [r for r in rs if r["licence"] not in withhold] for t, rs in self.rows.items()})


def load(open_file: Callable[[str], bytes], schemas: dict[str, dict]) -> Tables:
    hs, rs = {}, {}
    for t in TABLES:
        hs[t], rs[t] = read_table(t, open_file, schemas[t])
    return Tables(hs, rs)


def _publishers(t: Tables) -> dict[str, dict]:
    out = {}
    for s in t.headers["units"]["sources"]:
        out.setdefault(s["publisher"], {"name": s["publisher_name"], "hierarchy": s["hierarchy"]})
    return out


def _area_col(kind: str) -> str:
    return "licence_area" if kind == "licence" else kind


def _top(r: dict) -> dict:
    return {k: v for k, v in r.items() if k != "well"}


def _top_key(r: dict):
    return (r["top"] is None, r["top"] if r["top"] is not None else 0, r["publisher"], r["unit"])


def _depth(tops: list[dict], pubs: dict) -> str | None:
    if not tops:
        return None
    out = []
    for p in sorted({r["publisher"] for r in tops}):
        name = pubs.get(p, {}).get("name", p)
        for end in ("top", "bottom"):
            said = {(r[f"{end}_measure"], r[f"{end}_reference"], r["length_unit"]) for r in tops if r["publisher"] == p}
            word = end.capitalize()
            if len(said) == 1:
                m, ref, u = said.pop()
                out.append(f"{word} depths from {name}: measure {m}, reference {ref}, unit {u}.")
            else:
                out.append(f"{word} depths from {name}: stated per row.")
    return " ".join(out)


def _rule_words(pub: dict) -> str:
    return (f" or of a unit below it in {pub['name']}'s hierarchy" if pub["hierarchy"]
            else f" (exactly this unit: {pub['name']} gives no hierarchy)")


def _core(q: dict, t: Tables) -> dict:
    """The answer without terms bookkeeping: refused, rule, counts (no left_out), sentence, depth, rows (full)."""
    pubs = _publishers(t)
    wells = {r["well"]: r for r in t.rows["wells"]}
    units = {(r["publisher"], r["unit"]): r for r in t.rows["units"]}
    names = t.headers["wells"]["area_names"]
    tops_by_well: dict[str, list[dict]] = {}
    for r in t.rows["tops"]:
        tops_by_well.setdefault(r["well"], []).append(r)
    ask = q["ask"]
    out = {"refused": None, "rule": None, "depth": None,
           "counts": {"in_scope": None, "matched": None, "with_publisher_tops": None, "without_publisher_tops": None}}

    def refuse(what: str, value: str) -> dict:
        out.update(refused=f"unknown {what}", sentence=f"Not in the tables: {what} {value}.", rows=[])
        return out

    if "area" in q and q["area"] not in names.get(q["area_kind"], {}):
        return refuse("area", f"{q['area_kind']} {q['area']}")
    if "unit" in q and (q["publisher"], q["unit"]) not in units:
        return refuse("unit", f"{q['publisher']} {q['unit']}")
    if ask == "units_met_by_well" and q["well"] not in wells:
        return refuse("well", q["well"])

    def well_row(w: str, tops: list[dict]) -> dict:
        r = wells[w]
        return {**{k: r[k] for k in WELL_COLS}, "tops": [_top(x) for x in sorted(tops, key=_top_key)]}

    if ask == "units_met_by_well":
        w = wells[q["well"]]
        tops = sorted(tops_by_well.get(q["well"], []), key=_top_key)
        label = f"{w['name'] or w['publisher_id']} ({w['well']})"
        if tops:
            ps = ", ".join(pubs.get(p, {}).get("name", p) for p in sorted({r["publisher"] for r in tops}))
            out["sentence"] = f"Published tops of {label}: {len(tops)}, from {ps}."
        else:
            out["sentence"] = f"Published tops of {label}: none, so which units it met is not known."
        out["counts"].update(in_scope=1, matched=len(tops))
        out["depth"] = _depth(tops, pubs)
        out["rows"] = [_top(r) for r in tops]
        return out

    in_area = None
    if "area" in q:
        col = _area_col(q["area_kind"])
        in_area = sorted(w for w, r in wells.items() if q["area"] in r[col])
        area_label = f"{q['area_kind']} {names[q['area_kind']][q['area']]} ({q['area']})"
    if ask == "wells_in_area":
        out["counts"].update(in_scope=len(in_area), matched=len(in_area))
        out["sentence"] = f"Wells in {area_label}: {len(in_area)}."
        out["rows"] = [well_row(w, []) for w in in_area]
        return out

    pub, target = pubs[q["publisher"]], q["unit"]

    def reaches(unit: str) -> bool:
        if not pub["hierarchy"]:
            return unit == target
        seen = set()
        while unit is not None and unit not in seen:
            if unit == target:
                return True
            seen.add(unit)
            unit = units.get((q["publisher"], unit), {}).get("parent")
        return False

    out["rule"] = "unit or below" if pub["hierarchy"] else "exactly the unit"
    scope = in_area if in_area is not None else sorted(wells)
    with_p = [w for w in scope if any(r["publisher"] == q["publisher"] for r in tops_by_well.get(w, []))]
    hits = {w: [r for r in tops_by_well[w] if r["publisher"] == q["publisher"] and reaches(r["unit"])] for w in with_p}
    hits = {w: h for w, h in hits.items() if h}
    unit_name = units[(q["publisher"], target)]["name"]
    words = _rule_words(pub)
    if ask == "wells_reached_unit":
        out["counts"].update(in_scope=len(with_p), matched=len(hits), with_publisher_tops=len(with_p))
        out["sentence"] = (f"Wells with a published top of {unit_name}{words}: {len(hits)} of the {len(with_p)} "
                           f"wells with published tops from {pub['name']}.")
    else:
        x, y = len(with_p) - len(hits), len(scope) - len(with_p)
        out["counts"].update(in_scope=len(scope), matched=len(hits), with_publisher_tops=x, without_publisher_tops=y)
        out["sentence"] = (f"Wells in {area_label} with a published top of {unit_name}{words}: {len(hits)} of {len(scope)}. "
                           f"With published tops from {pub['name']} that do not include it: {x}. "
                           f"With no published tops from {pub['name']}, so not known: {y}.")
    out["rows"] = [well_row(w, hits[w]) for w in sorted(hits)]
    out["depth"] = _depth([r for h in hits.values() for r in h], pubs)
    return out


def _ident(r: dict) -> str:
    return canonical(r)


def _left_out(ask: str, full: list[dict], got: list[dict]) -> int:
    """Top-level rows listed without the filter and not with it, plus tops inside a well row that stays."""
    if ask == "units_met_by_well":
        return len({_ident(r) for r in full} - {_ident(r) for r in got})
    kept = {r["well"]: r for r in got}
    n = 0
    for r in full:
        if r["well"] not in kept:
            n += 1
        else:
            n += len({_ident(t) for t in r["tops"]} - {_ident(t) for t in kept[r["well"]]["tops"]})
    return n


def answer(q: dict, tables: Tables, withhold: frozenset[str] = frozenset()) -> dict:
    full = _core(q, tables)
    got = _core(q, tables.withheld(withhold)) if withhold and not full["refused"] else full
    if got["refused"] and not full["refused"]:   # the filter removes what the question names
        got = {**got, "refused": "withheld by terms", "sentence": "Withheld by terms: what the question names.",
               "rule": None, "depth": None, "counts": dict.fromkeys(got["counts"])}
        left = _left_out(q["ask"], full["rows"], [])
    else:
        left = _left_out(q["ask"], full["rows"], got["rows"])
    sentence = got["sentence"] + (f" Rows left out by terms: {left}." if left else "")
    used = ["wells", "tops", "units"] if q["ask"] != "wells_in_area" else ["wells"]
    return {
        "version": "ask/1",
        "question": q,
        "address": address(q),
        "refused": got["refused"],
        "rule": got["rule"],
        "counts": {**got["counts"], "left_out_by_terms": left},
        "sentence": sentence,
        "depth": got["depth"],
        "rows": [] if q["count_only"] or got["refused"] else got["rows"],
        "tables": [{"table": tables.headers[t]["version"], "built": tables.headers[t]["built"],
                    "sources": [{"source": s, "read": r} for s, r in sorted({(s["source"], i["read"])
                                                                            for s in tables.headers[t]["sources"] for i in s["inputs"]})]}
                   for t in used],
    }
