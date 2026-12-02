"""E60: Ask, the engine. The questions of ask/1 answered from the published tables wells/1, tops/1, units/1.

From Python: `osd.ask(question, tables=...)` (this module is callable, as `osd.get` is), or one helper per
question: `osd.ask.wells_in_area_reached_unit("NO:21156", "sodir", "69")`. Two lookups find the arguments
and return candidates, never an answer: `osd.ask.areas("PL 046")`, `osd.ask.units("Hugin")`.

`tables` is a directory or a URL root; the default is the published catalogue's `data/tables/`. The engine
reads the header documents (`wells.json`, `tops.json`, `units.json`) and the files they name, checks each
file's bytes against its header's sha256 before use, reads nothing else and writes nothing (OSD-D47). With a
URL root that is network, at the person's call, never at import (AGENTS.md). Tables read are kept for the
life of the process: the headers are read again at each call and a table is read anew only when its header
changed.

Headers, questions and answers are validated against the schemas themselves (`schema/{ask,wells,tops,units}
.schema.json`, through `jsonschema`, a dependency of `osd`); reading and answering are standard library.
`withhold` is the one seam a hosted service sets (licence values whose rows it may not serve); empty here.
"""
from __future__ import annotations

import csv
import gzip
import hashlib
import io
import json
import sys
import types
import urllib.error
import urllib.request
from collections.abc import Callable
from pathlib import Path
from urllib.parse import quote, unquote

from . import paths

DEFAULT_TABLES = "https://opensubsurfacedata.org/data/tables/"
SITE = "https://opensubsurfacedata.org/"
USER_AGENT = "osd-ask/1"   # a generic client name: nothing of the person or the project (AGENTS.md)
TIMEOUT = 60
TABLES = ("wells", "tops", "units")
NEEDS = {"wells_in_area": ("wells",), "wells_reached_unit": TABLES,
         "wells_in_area_reached_unit": TABLES, "units_met_by_well": TABLES}
WELL_COLS = ["well", "name", "publisher_id", "source", "licence", "read", "lon", "lat"]
AREA_KINDS = ("country", "province", "basin", "licence")

Opener = Callable[[str], bytes]


class AskError(Exception):
    """Base of the engine's refusals: the message is one sentence a person can act on."""


class QuestionError(AskError, ValueError):
    """The question is not one of ask/1."""


class TablesError(AskError):
    """The tables cannot be read as wells/1, tops/1 and units/1 say (a digest, a version, a column, a count)."""


# --- the contracts ---------------------------------------------------------------------------------------

_schemas: dict[str, dict] = {}
_validators: dict[str, object] = {}


def _schema_dir() -> Path:
    if (paths.SCHEMA_DIR / "ask.schema.json").is_file():   # a checkout's schema/, else the wheel's copies
        return paths.SCHEMA_DIR
    raise AskError("the ask/1 schemas are not installed (schema/ask.schema.json): install osd from the repository")


def schema(name: str) -> dict:
    if name not in _schemas:
        _schemas[name] = json.loads((_schema_dir() / f"{name}.schema.json").read_text(encoding="utf-8"))
    return _schemas[name]


def _validator(name: str, defn: str | None = None):
    key = f"{name}#{defn}"
    if key not in _validators:
        from jsonschema import Draft202012Validator, FormatChecker
        doc = schema(name)
        if defn is not None:
            doc = {k: v for k, v in doc.items() if k not in ("type", "required", "properties", "additionalProperties")}
            doc["$ref"] = f"#/$defs/{defn}"
        _validators[key] = Draft202012Validator(doc, format_checker=FormatChecker())
    return _validators[key]


def _problem(errors) -> str | None:
    errs = sorted(errors, key=lambda e: (list(map(str, e.absolute_path)), e.message))
    if not errs:
        return None
    e = errs[0]
    return f"{'/'.join(map(str, e.absolute_path)) or '(root)'}: {e.message}"


def order(name: str) -> list[str]:
    """The arguments of a question, in its address order (ask/1 `x-osd-address-order`)."""
    return schema("ask")["$defs"][name]["x-osd-address-order"]


def questions() -> list[str]:
    return [r["$ref"].rsplit("/", 1)[1] for r in schema("ask")["$defs"]["question"]["oneOf"]]


# --- canonical and address forms (ask/1) ------------------------------------------------------------------

def canonical(doc) -> str:
    """JSON, keys sorted, separators ',' and ':', UTF-8 without ASCII escapes (ask/1)."""
    return json.dumps(doc, sort_keys=True, separators=(",", ":"), ensure_ascii=False)


def address(q: dict) -> str:
    def v(x):
        return ("true" if x else "false") if isinstance(x, bool) else quote(x, safe=":/")
    return "ask=" + q["ask"] + "".join(f"&{a}={v(q[a])}" for a in order(q["ask"]))


def link(q: dict) -> str:
    """The site address that shows the same result (E61 reads the fragment)."""
    return f"{SITE}#{address(q)}"


def parse_address(s: str) -> dict:
    """The question an address names. QuestionError unless every argument is there once, in order."""
    s = s.split("#", 1)[1] if "#" in s else s
    head, *parts = s.split("&")
    k, _, name = head.partition("=")
    if k != "ask" or name not in questions():
        raise QuestionError(f"Not an ask/1 address: '{s}' (it starts 'ask=' and one of {', '.join(questions())}).")
    pairs = [p.partition("=")[::2] for p in parts]
    if [a for a, _ in pairs] != order(name):
        raise QuestionError(f"Not an ask/1 address: {name} takes {', '.join(order(name))}, each once, in that "
                            f"order; got {', '.join(a for a, _ in pairs) or 'none'}.")
    q: dict = {"ask": name}
    for a, x in pairs:
        if a == "count_only":
            if x not in ("true", "false"):
                raise QuestionError(f"Not an ask/1 address: count_only is true or false, not '{x}'.")
            q[a] = x == "true"
        else:
            q[a] = unquote(x)
    return q


def check_question(q) -> dict:
    """The question itself when it is one of ask/1, else QuestionError naming what is wrong."""
    if isinstance(q, str):
        q = parse_address(q)
    if not isinstance(q, dict):
        raise QuestionError("Not an ask/1 question: a question is a JSON object with 'ask' and its arguments.")
    if q.get("ask") not in questions():
        raise QuestionError(f"Not an ask/1 question: 'ask' is one of {', '.join(questions())}, "
                            f"not {json.dumps(q.get('ask'))}.")
    if p := _problem(_validator("ask", q["ask"]).iter_errors(q)):
        raise QuestionError(f"Not an ask/1 question: {p}.")
    return q


# --- reading the tables ------------------------------------------------------------------------------------

def http_get(url: str) -> bytes:
    """The product's opener: one GET, a generic client name, a timeout. Network only at the person's call."""
    req = urllib.request.Request(url, headers={"User-Agent": USER_AGENT})
    with urllib.request.urlopen(req, timeout=TIMEOUT) as r:
        return r.read()


def _is_url(loc) -> bool:
    return isinstance(loc, str) and loc.startswith(("http://", "https://"))


def _reader(loc, opener: Opener | None) -> tuple[str, Callable[[str], bytes]]:
    """The location's key and a function name -> bytes that reads only inside it."""
    if _is_url(loc):
        root = loc if loc.endswith("/") else loc + "/"
        get = opener or http_get

        def read_url(name: str) -> bytes:
            try:
                return get(root + name)
            except (urllib.error.URLError, OSError) as e:
                raise TablesError(f"could not read {root + name}: {e}") from e
        return root, read_url
    d = Path(loc).expanduser().resolve()

    def read_dir(name: str) -> bytes:
        try:
            return (d / name).read_bytes()
        except OSError as e:
            raise TablesError(f"could not read {d / name}: {e.strerror or e}") from e
    return str(d), read_dir


class Table:
    """One table as read: its header, its columns and its rows as lists of strings (converted when answered)."""

    def __init__(self, name: str, header_bytes: bytes, header: dict, rows: list[list[str]]):
        self.name, self.header_bytes, self.header, self.rows = name, header_bytes, header, rows
        self.props = schema(name)["properties"]
        self.cols = list(self.props)
        self.at = {c: i for i, c in enumerate(self.cols)}
        self.kinds = {c: _kinds(spec) for c, spec in self.props.items()}

    def cell(self, row: list[str], col: str):
        raw, kinds = row[self.at[col]], self.kinds[col]
        if raw == "" and "null" in kinds:
            return None
        if "array" in kinds:
            return raw.split(" ") if raw else []
        if "number" in kinds:
            return json.loads(raw)
        return raw

    def as_dict(self, row: list[str], cols=None) -> dict:
        return {c: self.cell(row, c) for c in (cols or self.cols)}


def _kinds(spec: dict) -> tuple[str, ...]:
    t = spec.get("type")
    return (t,) if isinstance(t, str) else tuple(t or ())


def _read_table(name: str, read: Callable[[str], bytes], header_bytes: bytes) -> Table:
    hname = f"{name}.json"
    try:
        header = json.loads(header_bytes)
    except ValueError as e:
        raise TablesError(f"{hname}: not JSON ({e})") from e
    want = f"{name}/1"
    if not isinstance(header, dict) or header.get("version") != want:
        got = header.get("version") if isinstance(header, dict) else None
        raise TablesError(f"{hname}: version {json.dumps(got)}; this engine reads {want}")
    if p := _problem(_validator(name, "header").iter_errors(header)):
        raise TablesError(f"{hname}: not a {want} header: {p}")
    f = next(x for x in header["files"] if x["format"] in ("csv", "csv-gzip"))
    data = read(f["file"])
    digest = hashlib.sha256(data).hexdigest()
    if digest != f["sha256"] or len(data) != f["bytes"]:
        raise TablesError(f"{f['file']}: its bytes are not the ones {hname} names: sha256 {digest} "
                          f"({len(data)} bytes), the header says {f['sha256']} ({f['bytes']} bytes)")
    if f["format"] == "csv-gzip":
        data = gzip.decompress(data)
    rd = csv.reader(io.StringIO(data.decode("utf-8"), newline=""), strict=True)
    cols = list(schema(name)["properties"])
    if next(rd, None) != cols:
        raise TablesError(f"{f['file']}: the columns are not {want}'s, in its order")
    rows = list(rd)
    if len(rows) != header["rows"]:
        raise TablesError(f"{f['file']}: {len(rows)} rows, {hname} says {header['rows']}")
    if any(len(r) != len(cols) for r in rows):
        raise TablesError(f"{f['file']}: a row without {len(cols)} cells")
    return Table(name, header_bytes, header, rows)


_cache: dict[str, dict[str, Table]] = {}
_snapshots: dict[tuple, Snapshot] = {}


def load(tables=DEFAULT_TABLES, names=TABLES, opener: Opener | None = None) -> Snapshot:
    """The named tables at a location, read or taken from this process's cache (headers re-read, compared)."""
    key, read = _reader(tables, opener)
    held = _cache.setdefault(key, {})
    got = {}
    for n in names:
        hb = read(f"{n}.json")
        t = held.get(n)
        if t is None or t.header_bytes != hb:
            t = held[n] = _read_table(n, read, hb)
        got[n] = t
    skey = (key, *(id(got[n]) for n in names))
    if skey not in _snapshots:
        for k in [k for k in _snapshots if k[0] == key]:
            del _snapshots[k]
        _snapshots[skey] = Snapshot(got)
    return _snapshots[skey]


# --- answering ------------------------------------------------------------------------------------------

class Snapshot:
    """The tables of one location and the indexes the questions use (built on first need)."""

    def __init__(self, tables: dict[str, Table], rows: dict[str, list[list[str]]] | None = None):
        self.t = tables
        self.rows = rows or {n: t.rows for n, t in tables.items()}
        self._ix: dict = {}

    def withheld(self, withhold: frozenset[str]) -> Snapshot:
        out = {}
        for n, t in self.t.items():
            i = t.at["licence"]
            out[n] = [r for r in self.rows[n] if r[i] not in withhold]
        return Snapshot(self.t, out)

    def _memo(self, key, build):
        if key not in self._ix:
            self._ix[key] = build()
        return self._ix[key]

    def wells(self) -> dict[str, list[str]]:
        return self._memo("wells", lambda: {r[0]: r for r in self.rows["wells"]})   # `well` is column 0 (wells/1)

    def in_area(self, kind: str, area: str) -> list[str]:
        def build():
            col = self.t["wells"].at["licence_area" if kind == "licence" else kind]
            ix: dict[str, list[str]] = {}
            for r in self.rows["wells"]:
                if r[col]:
                    for a in r[col].split(" "):
                        ix.setdefault(a, []).append(r[0])
            return {a: sorted(ws) for a, ws in ix.items()}
        return self._memo(("area", kind), build).get(area, [])

    def tops_by_well(self) -> dict[str, list[list[str]]]:
        def build():
            out: dict[str, list[list[str]]] = {}
            for r in self.rows["tops"]:
                out.setdefault(r[0], []).append(r)
            return out
        return self._memo("tops", build)

    def units(self) -> dict[tuple[str, str], list[str]]:
        return self._memo("units", lambda: {(r[0], r[1]): r for r in self.rows["units"]})

    def publishers(self) -> dict[str, dict]:
        def build():
            out = {}
            for s in self.t["units"].header["sources"]:
                out.setdefault(s["publisher"], {"name": s["publisher_name"], "hierarchy": s["hierarchy"]})
            return out
        return self._memo("pubs", build)

    def area_names(self) -> dict[str, dict[str, str]]:
        return self.t["wells"].header["area_names"]


def _top(t: Table, r: list[str]) -> dict:
    d = t.as_dict(r)
    del d["well"]
    return d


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


def _core(q: dict, s: Snapshot) -> dict:
    """The answer before terms bookkeeping: refused, rule, counts (no left_out), sentence, depth, rows (full)."""
    ask = q["ask"]
    W = s.t["wells"]
    wells = s.wells()
    names = s.area_names()
    out = {"refused": None, "rule": None, "depth": None,
           "counts": {"in_scope": None, "matched": None, "with_publisher_tops": None, "without_publisher_tops": None}}

    def refuse(what: str, value: str) -> dict:
        out.update(refused=f"unknown {what}", sentence=f"Not in the tables: {what} {value}.", rows=[])
        return out

    if "area" in q and q["area"] not in names.get(q["area_kind"], {}):
        return refuse("area", f"{q['area_kind']} {q['area']}")
    if "unit" in q and (q["publisher"], q["unit"]) not in s.units():
        return refuse("unit", f"{q['publisher']} {q['unit']}")
    if ask == "units_met_by_well" and q["well"] not in wells:
        return refuse("well", q["well"])

    def well_row(w: str, tops: list[dict]) -> dict:
        return {**W.as_dict(wells[w], WELL_COLS), "tops": sorted(tops, key=_top_key)}

    if ask == "units_met_by_well":
        T, pubs = s.t["tops"], s.publishers()
        w = W.as_dict(wells[q["well"]])
        tops = sorted((_top(T, r) for r in s.tops_by_well().get(q["well"], [])), key=_top_key)
        label = f"{w['name'] or w['publisher_id']} ({w['well']})"
        if tops:
            ps = ", ".join(pubs.get(p, {}).get("name", p) for p in sorted({r["publisher"] for r in tops}))
            out["sentence"] = f"Published tops of {label}: {len(tops)}, from {ps}."
        else:
            out["sentence"] = f"Published tops of {label}: none, so which units it met is not known."
        out["counts"].update(in_scope=1, matched=len(tops))
        out["depth"] = _depth(tops, pubs)
        out["rows"] = tops
        return out

    in_area = None
    if "area" in q:
        in_area = s.in_area(q["area_kind"], q["area"])
        area_label = f"{q['area_kind']} {names[q['area_kind']][q['area']]} ({q['area']})"
    if ask == "wells_in_area":
        out["counts"].update(in_scope=len(in_area), matched=len(in_area))
        out["sentence"] = f"Wells in {area_label}: {len(in_area)}."
        out["rows"] = [well_row(w, []) for w in in_area]
        return out

    T, units, pubs = s.t["tops"], s.units(), s.publishers()
    pub, target, p_ = pubs[q["publisher"]], q["unit"], q["publisher"]
    up = s.t["units"].at["parent"]

    def reaches(unit: str) -> bool:
        if not pub["hierarchy"]:
            return unit == target
        seen = set()
        while unit and unit not in seen:
            if unit == target:
                return True
            seen.add(unit)
            r = units.get((p_, unit))
            unit = r[up] if r else None
        return False

    tbw, ip, iu = s.tops_by_well(), T.at["publisher"], T.at["unit"]
    out["rule"] = "unit or below" if pub["hierarchy"] else "exactly the unit"
    scope = in_area if in_area is not None else sorted(wells)
    with_p = [w for w in scope if any(r[ip] == p_ for r in tbw.get(w, ()))]
    memo: dict[str, bool] = {}

    def reached(unit: str) -> bool:
        if unit not in memo:
            memo[unit] = reaches(unit)
        return memo[unit]

    hits = {}
    for w in with_p:
        h = [r for r in tbw[w] if r[ip] == p_ and reached(r[iu])]
        if h:
            hits[w] = [_top(T, r) for r in h]
    unit_name = units[(p_, target)][s.t["units"].at["name"]]
    words = _rule_words(pub)
    if ask == "wells_reached_unit":
        out["counts"].update(in_scope=len(with_p), matched=len(hits), with_publisher_tops=len(with_p))
        out["sentence"] = (f"Wells with a published top of {unit_name}{words}: {len(hits)} of the {len(with_p)} "
                           f"wells with published tops from {pub['name']}.")
    else:
        x, y = len(with_p) - len(hits), len(scope) - len(with_p)
        out["counts"].update(in_scope=len(scope), matched=len(hits), with_publisher_tops=x, without_publisher_tops=y)
        out["sentence"] = (f"Wells in {area_label} with a published top of {unit_name}{words}: {len(hits)} of "
                           f"{len(scope)}. With published tops from {pub['name']} that do not include it: {x}. "
                           f"With no published tops from {pub['name']}, so not known: {y}.")
    out["rows"] = [well_row(w, hits[w]) for w in sorted(hits)]
    out["depth"] = _depth([r for h in hits.values() for r in h], pubs)
    return out


def _left_out(ask: str, full: list[dict], got: list[dict]) -> int:
    """Top-level rows listed without the filter and not with it, plus tops inside a well row that stays."""
    if ask == "units_met_by_well":
        return len({canonical(r) for r in full} - {canonical(r) for r in got})
    kept = {r["well"]: r for r in got}
    n = 0
    for r in full:
        if r["well"] not in kept:
            n += 1
        else:
            n += len({canonical(t) for t in r["tops"]} - {canonical(t) for t in kept[r["well"]]["tops"]})
    return n


def answer(q: dict, s: Snapshot, withhold: frozenset[str] = frozenset()) -> dict:
    """The ask/1 answer to a checked question over a snapshot (`withhold`: the hosted seam, OSD-D47)."""
    full = _core(q, s)
    if withhold and not full["refused"]:
        got = _core(q, s.withheld(frozenset(withhold)))
    else:
        got = full
    if got["refused"] and not full["refused"]:   # the filter removes what the question names
        got = {**got, "refused": "withheld by terms", "sentence": "Withheld by terms: what the question names.",
               "rule": None, "depth": None, "counts": dict.fromkeys(got["counts"])}
        left = _left_out(q["ask"], full["rows"], [])
    else:
        left = _left_out(q["ask"], full["rows"], got["rows"]) if got is not full else 0
    sentence = got["sentence"] + (f" Rows left out by terms: {left}." if left else "")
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
        "tables": [{"table": s.t[t].header["version"], "built": s.t[t].header["built"],
                    "sources": [{"source": src, "read": rd} for src, rd in sorted(
                        {(x["source"], i["read"]) for x in s.t[t].header["sources"] for i in x["inputs"]})]}
                   for t in NEEDS[q["ask"]]],
    }


class Answer(dict):
    """The ask/1 answer, exactly (a dict: `json.dumps(answer)` is the answer). Printing it gives the sentence
    and the rows; `.rows` the rows as plain lists of dicts; `.table()` a pandas DataFrame when pandas is there;
    `.link` the site address that shows the same result."""

    @property
    def sentence(self) -> str:
        return self["sentence"]

    @property
    def rows(self) -> list[dict]:
        return self["rows"]

    @property
    def link(self) -> str:
        return link(self["question"])

    def canonical(self) -> str:
        return canonical(self)

    def table(self):
        try:
            import pandas as pd
        except ImportError:
            raise ImportError("Answer.table() needs pandas (pip install pandas); "
                              "answer.rows gives the same rows as plain lists") from None
        return pd.DataFrame([{k: v for k, v in r.items() if k != "tops"} for r in self.rows])

    def lines(self, limit: int | None = None) -> list[str]:
        out = [self["sentence"]]
        if self["depth"]:
            out.append(self["depth"])
        rows = self.rows if limit is None else self.rows[:limit]
        for r in rows:
            if "tops" in r:
                out.append(f"  {r['name'] or r['publisher_id']}\t{r['well']}\t{r['source']}\t{r['licence']}\tread {r['read']}")
            else:
                depth = "" if r["top"] is None else f"{r['top']}" + ("" if r["bottom"] is None else f"-{r['bottom']}")
                out.append(f"  {r['unit_name']} ({r['level']}, {r['publisher']} {r['unit']})\t{depth} "
                           f"{r['length_unit']}\t{r['source']}\t{r['licence']}\tread {r['read']}")
        if limit is not None and len(self.rows) > limit:
            out.append(f"  ... and {len(self.rows) - limit} more rows")
        out.append(f"Link: {self.link}")
        return out

    def __str__(self) -> str:
        return "\n".join(self.lines())


def ask(question, tables=DEFAULT_TABLES, *, opener: Opener | None = None,
        withhold: frozenset[str] | set[str] = frozenset()) -> Answer:
    """Answer one ask/1 question (a dict or an address string) from the tables at `tables`."""
    q = check_question(question)
    s = load(tables, NEEDS[q["ask"]], opener)
    a = answer(q, s, frozenset(withhold))
    check_answer(a)
    return Answer(a)


WHOLE = 500   # rows validated by the schema itself; beyond them a row of an already validated shape is not re-run


def _shape(v):
    if isinstance(v, dict):
        return tuple((k, _shape(x)) for k, x in v.items())
    if isinstance(v, list):
        return ("list", frozenset(_shape(x) for x in v))
    return "number" if isinstance(v, (int, float)) and not isinstance(v, bool) else type(v).__name__


def check_answer(a: dict) -> None:
    """The answer against ask/1, never skipped. The answer with its first WHOLE rows goes through the schema;
    each later row whose shape (keys and value types, nested tops included) was not among them goes through
    the row schema too. A row of a seen shape differs only in cell values read from a header-checked table.
    A failure is a bug in the engine: raised, never returned."""
    head = {**a, "rows": a["rows"][:WHOLE]}
    if p := _problem(_validator("ask").iter_errors(head)):
        raise AssertionError(f"the engine's answer is not ask/1: {p}")
    seen = {_shape(r) for r in head["rows"]}
    for i, r in enumerate(a["rows"][WHOLE:], WHOLE):
        sh = _shape(r)
        if sh not in seen:
            v = _validator("ask", "well_row" if "tops" in r else "top_row")
            if p := _problem(v.iter_errors(r)):
                raise AssertionError(f"the engine's answer is not ask/1: rows/{i}: {p}")
            seen.add(sh)


# --- one helper per question ----------------------------------------------------------------------------

def wells_in_area(area: str, kind: str = "licence", count_only: bool = False, *, tables=DEFAULT_TABLES,
                  opener: Opener | None = None) -> Answer:
    """Wells whose own point lies in the area (`kind`: country, province, basin or licence)."""
    return ask({"ask": "wells_in_area", "area_kind": kind, "area": area, "count_only": count_only},
               tables, opener=opener)


def wells_reached_unit(publisher: str, unit: str, count_only: bool = False, *, tables=DEFAULT_TABLES,
                       opener: Opener | None = None) -> Answer:
    """Wells with a published top of the unit (or of a unit below it, where the publisher gives a hierarchy)."""
    return ask({"ask": "wells_reached_unit", "publisher": publisher, "unit": unit, "count_only": count_only},
               tables, opener=opener)


def wells_in_area_reached_unit(area: str, publisher: str, unit: str, kind: str = "licence",
                               count_only: bool = False, *, tables=DEFAULT_TABLES,
                               opener: Opener | None = None) -> Answer:
    """Wells in the area with a published top of the unit; the answer counts the wells with no published top."""
    return ask({"ask": "wells_in_area_reached_unit", "area_kind": kind, "area": area, "publisher": publisher,
                "unit": unit, "count_only": count_only}, tables, opener=opener)


def units_met_by_well(well: str, count_only: bool = False, *, tables=DEFAULT_TABLES,
                      opener: Opener | None = None) -> Answer:
    """The published tops of one well (its id in the wells table, e.g. 'sodir/factpages#wellbore/1234')."""
    return ask({"ask": "units_met_by_well", "well": well, "count_only": count_only}, tables, opener=opener)


# --- the lookups: candidates, never an answer -----------------------------------------------------------

def _norm(x: str) -> str:
    return "".join(c for c in x.casefold() if c not in " -_")


def areas(words: str, tables=DEFAULT_TABLES, kind: str | None = None, *, opener: Opener | None = None) -> list[dict]:
    """Areas whose name holds the words, or whose id is them (case, spaces, '-' and '_' ignored): {kind, area,
    name} each, an exact match first. "PL 046" finds PL 046, PL 046 B, ...; several are returned as several,
    none is chosen."""
    if kind is not None and kind not in AREA_KINDS:
        raise QuestionError(f"kind is one of {', '.join(AREA_KINDS)}, not '{kind}'.")
    whole = _norm(words)
    if not whole:
        return []
    names = load(tables, ("wells",), opener).area_names()
    out = []
    for k in AREA_KINDS:
        if kind not in (None, k):
            continue
        for a, n in names.get(k, {}).items():
            na, nn = _norm(a), _norm(n)
            if whole in nn or whole == na:
                out.append((whole not in (na, nn), AREA_KINDS.index(k), n, a, {"kind": k, "area": a, "name": n}))
    return [c[-1] for c in sorted(out, key=lambda c: c[:-1])]


def units(words: str, tables=DEFAULT_TABLES, publisher: str | None = None, *,
          opener: Opener | None = None) -> list[dict]:
    """Units whose name holds every word (case ignored), each labelled by its publisher: {publisher,
    publisher_name, unit, name, level}, an exact name first. Names are the publishers' own, never merged."""
    ws = [w.casefold() for w in words.split()]
    if not ws:
        return []
    s = load(tables, TABLES, opener)
    U, pubs = s.t["units"], s.publishers()
    out = []
    for r in s.rows["units"]:
        d = U.as_dict(r)
        if publisher not in (None, d["publisher"]):
            continue
        n = d["name"].casefold()
        if all(w in n for w in ws):
            c = {"publisher": d["publisher"], "publisher_name": pubs.get(d["publisher"], {}).get("name", d["publisher"]),
                 "unit": d["unit"], "name": d["name"], "level": d["level"]}
            out.append((n != " ".join(ws), d["publisher"], d["name"], d["unit"], c))
    return [c[-1] for c in sorted(out, key=lambda c: c[:-1])]


class _CallableModule(types.ModuleType):
    """`osd.ask(question, tables=...)` from Python: the module stays a module, calling it is `ask.ask`."""

    def __call__(self, *args, **kwargs):
        return ask(*args, **kwargs)


sys.modules[__name__].__class__ = _CallableModule
