"""E57: Ask, the contract (charter docs/program/charters/E57-ask-the-contract.md, strategy
E57-ask-the-contract-STRATEGY.md). The schemas wells/1, tops/1, units/1 and ask/1 against the fixture tables
in tests/fixtures/ask/, the golden answers against the reference answerer (tests/fixtures/ask/reference.py, a
test helper, not the product engine), the address round trip, the denominator sentence and the terms filter."""

import copy
import hashlib
import importlib.util
import json
from pathlib import Path

import pytest
from jsonschema import Draft202012Validator, FormatChecker

ROOT = Path(__file__).resolve().parents[1]
SCHEMA = ROOT / "schema"
FIX = ROOT / "tests" / "fixtures" / "ask"
TABLES_DIR = FIX / "tables"
GOLDEN = FIX / "golden"
NAMES = ("wells", "tops", "units")

_spec = importlib.util.spec_from_file_location("ask_reference", FIX / "reference.py")
R = importlib.util.module_from_spec(_spec)
_spec.loader.exec_module(R)

DOCS = {n: json.loads((SCHEMA / f"{n}.schema.json").read_text()) for n in (*NAMES, "ask")}


def _v(doc: dict, defn: str | None = None) -> Draft202012Validator:
    d = doc if defn is None else {**doc, "$ref": f"#/$defs/{defn}"}
    if defn is not None:
        d = {k: v for k, v in d.items() if k not in ("type", "required", "properties", "additionalProperties")}
    return Draft202012Validator(d, format_checker=FormatChecker())


ROW = {n: _v(DOCS[n]) for n in NAMES}
HEADER = {n: _v(DOCS[n], "header") for n in NAMES}
QUESTION = _v(DOCS["ask"], "question")
ANSWER = _v(DOCS["ask"])


def _open(name: str) -> bytes:
    if "/" in name or name.startswith("."):
        raise ValueError(name)
    return (TABLES_DIR / name).read_bytes()


def _tables():
    return R.load(_open, DOCS)


def check_tables(rows: dict[str, list[dict]]) -> list[str]:
    """The executable contract of the three tables: each row against its schema, then the schemas'
    `x-osd-references` (keys unique, references resolve). Returns problems, empty when the tables hold."""
    out = []
    for n in NAMES:
        for i, r in enumerate(rows[n]):
            out += [f"{n}[{i}]: {e.message}" for e in ROW[n].iter_errors(r)]
    keys = {}
    for n in NAMES:
        refs = DOCS[n]["x-osd-references"]
        if "key" in refs:
            k = [tuple(r.get(c) for c in refs["key"]) for r in rows[n]]
            keys[f"{n}/1"] = (refs["key"], set(k))
            if len(k) != len(set(k)):
                out.append(f"{n}: key {refs['key']} not unique")
    parent = {(r["publisher"], r["unit"]): r["parent"] for r in rows["units"] if "publisher" in r and "unit" in r}
    for (p, u) in parent:
        seen, at = set(), u
        while at is not None and (p, at) not in seen:
            seen.add((p, at))
            at = parent.get((p, at))
        if at is not None:
            out.append(f"units: {p} {u} is its own ancestor")
    for n in NAMES:
        for label, ref in DOCS[n]["x-osd-references"].items():
            if label == "key":
                continue
            _, known = keys[ref["table"]]
            for i, r in enumerate(rows[n]):
                v = tuple(r.get(c) for c in ref["columns"])
                if ref.get("nullable") and v[-1] is None:
                    continue
                if v not in known:
                    out.append(f"{n}[{i}]: {label} {v} not in {ref['table']}")
    return out


def _calls():
    return json.loads((GOLDEN / "calls.json").read_text())


# --- acceptance 1: the tables --------------------------------------------------------------------

def test_schemas_are_versioned_contracts():
    for n in (*NAMES, "ask"):
        Draft202012Validator.check_schema(DOCS[n])
        assert DOCS[n]["$id"] == f"https://open-subsurface-data.org/schema/{n}/1"


def test_fixture_tables_hold():
    t = _tables()
    for n in NAMES:
        errs = list(HEADER[n].iter_errors(t.headers[n]))
        assert not errs, [e.message for e in errs]
        assert t.headers[n]["rows"] == len(t.rows[n])
        for f in t.headers[n]["files"]:
            assert f["sha256"] == hashlib.sha256(_open(f["file"])).hexdigest() and f["bytes"] == len(_open(f["file"]))
        assert {r["licence"] for r in t.rows[n]} <= set(t.headers[n]["licences"])
        assert {r["source"] for r in t.rows[n]} == {s["source"] for s in t.headers[n]["sources"]}
    assert check_tables(t.rows) == []
    # the fixture has what the questions need: a member-only well, an intercalated unit, a well without tops,
    # two publishers with a same-named unit, a withheld licence on a well row and on a tops row alone
    tops = t.rows["tops"]
    assert {r["name"] for r in t.rows["units"]} >= {"HUGIN FM", "Hugin Formation", "HUGIN UPPER MBR"}
    assert any(sum(x["well"] == r["well"] and x["unit"] == r["unit"] for x in tops) > 1 for r in tops)
    assert {r["licence"] for r in t.rows["wells"]} == {r["licence"] for r in tops} == {"NLOD-2.0", "fixture-noncommercial"}


def test_csv_mapping_round_trips():
    t = _tables()
    for n in NAMES:
        cols = list(DOCS[n]["properties"])
        assert R.write_csv(t.rows[n], cols).encode() == _open(t.headers[n]["files"][0]["file"])


def _mutated(table: str, i: int, change) -> dict[str, list[dict]]:
    rows = copy.deepcopy(_tables().rows)
    change(rows[table][i])
    return rows


@pytest.mark.parametrize("label, table, change", [
    ("M1 tops row whose well is not in wells", "tops", lambda r: r.update(well="fixa/register#wellbore/999")),
    ("M1b tops row whose unit is not in its publisher's units", "tops", lambda r: r.update(publisher="fixb")),
    ("M1c units parent not in the same publisher", "units", lambda r: r.update(parent="B1")),
    *[(f"M2 {t} row without {c}", t, lambda r, c=c: r.pop(c)) for t in NAMES for c in ("source", "licence", "read")],
    ("M2 tops row with an empty licence", "tops", lambda r: r.update(licence="")),
    ("M3 top measure outside the closed list", "tops", lambda r: r.update(top_measure="MD")),
    ("M3 bottom reference outside the closed list", "tops", lambda r: r.update(bottom_reference="RKB")),
    ("M4 licence area id not in areas/1 form", "wells", lambda r: r.update(licence_area=["PL 046"])),
    ("M4 basin id not in areas/1 form", "wells", lambda r: r.update(basin=["North Sea Graben"])),
    ("M4 country id not in areas/1 form", "wells", lambda r: r.update(country=["NOR"])),
    ("duplicate well id", "wells", lambda r: r.update(well="fixa/register#wellbore/2")),
    ("M11 a unit its own ancestor", "units", lambda r: r.update(parent="M1")),
])
def test_mutations_are_refused(label, table, change):
    i = 2 if table == "units" else 0
    assert check_tables(_mutated(table, i, change)), label


def test_header_names_no_local_path():
    t = _tables()
    for n in NAMES:
        h = copy.deepcopy(t.headers[n])
        h["files"][0]["file"] = "/home/someone/wells.csv"
        assert list(HEADER[n].iter_errors(h)), "a header must name its file relative to itself (OSD-D47)"
        h = copy.deepcopy(t.headers[n])
        h["files"][0]["format"] = "parquet"
        assert list(HEADER[n].iter_errors(h)), "every table has a CSV a reader without a dependency can read"


@pytest.mark.parametrize("label, edit", [
    ("M12 a file whose bytes are not the header's", lambda h, b: (h, b + b"x")),
    ("M12 a header whose row count is not the file's", lambda h, b: ({**h, "rows": h["rows"] + 1}, b)),
    ("M12 a file whose columns are out of the schema's order", lambda h, b: (h, b.replace(b"well,name", b"name,well", 1))),
])
def test_reader_refuses_a_table_that_is_not_its_header(label, edit):
    h0 = json.loads(_open("wells.json"))
    h, body = edit(h0, _open("wells.csv"))
    if body != _open("wells.csv") and "bytes" not in label:
        h["files"] = [{**h["files"][0], "bytes": len(body), "sha256": hashlib.sha256(body).hexdigest()}]
    files = {"wells.json": json.dumps(h).encode(), "wells.csv": body}
    with pytest.raises(ValueError):
        R.read_table("wells", lambda name: files[name], DOCS["wells"])


# --- acceptance 2: golden answers, canonical form, address round trip ----------------------------

@pytest.mark.parametrize("call", _calls(), ids=lambda c: c["golden"])
def test_golden_answers(call):
    q = call["question"]
    assert not list(QUESTION.iter_errors(q))
    assert R.parse_address(R.address(q)) == q
    got = R.canonical(R.answer(q, _tables(), frozenset(call["withhold"]))) + "\n"
    want = (GOLDEN / call["golden"]).read_text(encoding="utf-8")
    assert got == want
    doc = json.loads(want)
    assert not [e.message for e in ANSWER.iter_errors(doc)]
    assert doc["address"] == R.address(q) and doc["question"] == q


def test_every_question_has_a_golden_answer():
    asks = {c["question"]["ask"] for c in _calls()}
    assert asks == set(R.ORDER) == {d["properties"]["ask"]["const"] for k, d in DOCS["ask"]["$defs"].items()
                                     if isinstance(d, dict) and "x-osd-address-order" in d}
    for name, args in R.ORDER.items():
        assert DOCS["ask"]["$defs"][name]["x-osd-address-order"] == args
        assert {c["question"]["count_only"] for c in _calls() if c["question"]["ask"] == name} == {False, True}


def test_address_encodes_what_a_fragment_cannot_hold():
    q = {"ask": "units_met_by_well", "well": "fixa/register#wellbore/2 A&b=c", "count_only": False}
    a = R.address(q)
    assert "#" not in a and " " not in a and a.count("&") == 2
    assert R.parse_address(a) == q
    assert a == "ask=units_met_by_well&well=fixa/register%23wellbore/2%20A%26b%3Dc&count_only=false"


@pytest.mark.parametrize("bad", [
    "ask=wells_in_area&area=ZZ:9046&area_kind=licence&count_only=false",                       # out of order
    "ask=wells_in_area&area_kind=licence&area=ZZ:9046",                                          # missing
    "ask=wells_in_area&area_kind=licence&area=ZZ:9046&area=ZZ:9047&count_only=false",            # duplicate
    "ask=wells_in_area&area_kind=licence&area=ZZ:9046&count_only=false&colour=red",              # unknown
    "ask=wells_everywhere&count_only=false",                                                     # unknown question
    "ask=wells_in_area&area_kind=licence&area=ZZ:9046&count_only=yes",                           # not a boolean
])
def test_address_refuses_what_is_not_a_question(bad):
    with pytest.raises((ValueError, KeyError)):
        R.parse_address(bad)


def test_canonical_form_is_fixed():
    doc = json.loads((GOLDEN / "06-test-case.json").read_text(encoding="utf-8"))
    raw = (GOLDEN / "06-test-case.json").read_bytes()
    assert raw == (json.dumps(doc, sort_keys=True, separators=(",", ":"), ensure_ascii=False) + "\n").encode()


# --- the test case on the fixture, by hand (not by the answerer) ---------------------------------

def test_the_test_case_counts_by_hand():
    a = json.loads((GOLDEN / "06-test-case.json").read_text(encoding="utf-8"))
    assert a["counts"] == {"in_scope": 10, "matched": 6, "with_publisher_tops": 1, "without_publisher_tops": 3,
                           "left_out_by_terms": 0}
    assert [r["name"] for r in a["rows"]] == ["9/1-1", "9/1-7", "9/1-8 A", "9/1-2", "9/1-3", "9/1-6"]   # by well id, code point order: /1, /10, /12, /2
    assert a["rule"] == "unit or below"
    w2 = next(r for r in a["rows"] if r["name"] == "9/1-2")
    assert [t["top"] for t in w2["tops"]] == [3483, 3520]          # both tops of the intercalated unit
    w3 = next(r for r in a["rows"] if r["name"] == "9/1-3")
    assert [t["unit_name"] for t in w3["tops"]] == ["HUGIN UPPER MBR"]   # reached through the member (M5)
    assert all(r["source"] == "fixa/register" for r in a["rows"])          # the fixb same-name unit is not equated (M9)
    assert a["depth"].startswith("Top depths from Fixture A: measure measured depth, reference kelly bushing, unit m.")
    assert "Bottom depths from Fixture A: measure not stated, reference not stated" in a["depth"]
    for r in a["rows"]:
        assert {"source", "licence", "read"} <= set(r) and all({"source", "licence", "read"} <= set(t) for t in r["tops"])
    assert {t["table"] for t in a["tables"]} == {"wells/1", "tops/1", "units/1"}


def test_no_hierarchy_means_exactly_the_unit_and_says_so():
    a = json.loads((GOLDEN / "05-wells-reached-unit-no-hierarchy.json").read_text(encoding="utf-8"))
    assert a["rule"] == "exactly the unit" and "(exactly this unit: Fixture B gives no hierarchy)" in a["sentence"]


# --- acceptance 3: no published top is not "did not reach" ---------------------------------------

def test_denominator_sentence_tells_no_tops_from_tops_without_it():
    a = json.loads((GOLDEN / "06-test-case.json").read_text(encoding="utf-8"))
    assert a["sentence"] == (
        "Wells in licence PL 9046 (ZZ:9046) with a published top of HUGIN FM or of a unit below it in Fixture A's "
        "hierarchy: 6 of 10. With published tops from Fixture A that do not include it: 1. "
        "With no published tops from Fixture A, so not known: 3.")
    none = json.loads((GOLDEN / "10-units-met-by-well-none.json").read_text(encoding="utf-8"))
    assert none["sentence"].endswith("none, so which units it met is not known.")


def test_mutation_no_tops_counted_as_without_it_is_caught(monkeypatch):
    real = R._core

    def merged(q, t):   # M6: wells with no tops of the publisher folded into "do not include it"
        out = real(q, t)
        c = out["counts"]
        if c.get("without_publisher_tops"):
            c["with_publisher_tops"] += c["without_publisher_tops"]
            c["without_publisher_tops"] = 0
        return out
    monkeypatch.setattr(R, "_core", merged)
    call = next(c for c in _calls() if c["golden"] == "06-test-case.json")
    got = R.canonical(R.answer(call["question"], _tables(), frozenset())) + "\n"
    assert got != (GOLDEN / call["golden"]).read_text(encoding="utf-8")


# --- acceptance 4: rows left out by terms ---------------------------------------------------------

def test_terms_filter_leaves_out_and_counts():
    call = next(c for c in _calls() if c["golden"] == "14-test-case-terms.json")
    t = _tables()
    with_filter = R.answer(call["question"], t, frozenset(call["withhold"]))
    without = R.answer(call["question"], t)
    assert without["counts"]["left_out_by_terms"] == 0
    assert with_filter["counts"]["left_out_by_terms"] == 2   # well 10 gone; well 6 keeps one of its two tops
    assert {r["well"] for r in without["rows"]} - {r["well"] for r in with_filter["rows"]} == {"fixa/register#wellbore/10"}
    assert all(r["licence"] != "fixture-noncommercial" and all(x["licence"] != "fixture-noncommercial" for x in r["tops"])
               for r in with_filter["rows"])
    assert with_filter["sentence"].endswith("Rows left out by terms: 2.")
    w6 = next(r for r in with_filter["rows"] if r["well"] == "fixa/register#wellbore/6")
    assert [x["top"] for x in w6["tops"]] == [3700]
    w = next(c for c in _calls() if c["golden"] == "15-wells-in-area-terms.json")
    assert R.answer(w["question"], t, frozenset(w["withhold"]))["counts"]["left_out_by_terms"] == 2


def test_answer_never_echoes_the_location():
    for c in _calls():
        assert str(TABLES_DIR) not in (GOLDEN / c["golden"]).read_text(encoding="utf-8")


# --- every golden answer's counts, by hand from the fixture (not by the answerer) ------------------

BY_HAND = {   # in_scope, matched, with_publisher_tops, without_publisher_tops, left_out_by_terms, refused
    "01-wells-in-area.json": (10, 10, None, None, 0, None),
    "02-wells-in-area-count.json": (10, 10, None, None, 0, None),
    "03-wells-in-empty-area.json": (0, 0, None, None, 0, None),
    "04-wells-reached-unit.json": (9, 7, 9, None, 0, None),
    "05-wells-reached-unit-no-hierarchy.json": (1, 1, 1, None, 0, None),
    "06-test-case.json": (10, 6, 1, 3, 0, None),
    "07-test-case-count.json": (10, 6, 1, 3, 0, None),
    "08-group-reached-through-its-units.json": (10, 6, 1, 3, 0, None),
    "09-units-met-by-well.json": (1, 3, None, None, 0, None),
    "10-units-met-by-well-none.json": (1, 0, None, None, 0, None),
    "11-units-met-depth-not-stated.json": (1, 2, None, None, 0, None),
    "12-units-met-count.json": (1, 3, None, None, 0, None),
    "13-refused-unknown-unit.json": (None, None, None, None, 0, "unknown unit"),
    "14-test-case-terms.json": (8, 5, 1, 2, 2, None),          # well 10 (its one top withheld) and well 6's second top
    "15-wells-in-area-terms.json": (8, 8, None, None, 2, None),  # the two fixb wells
    "16-withheld-by-terms.json": (None, None, None, None, 1, "withheld by terms"),
    "17-refused-unknown-area.json": (None, None, None, None, 0, "unknown area"),
    "18-reached-unit-count.json": (9, 7, 9, None, 0, None),
}


def test_every_golden_count_by_hand():
    assert set(BY_HAND) == {c["golden"] for c in _calls()}
    for name, want in BY_HAND.items():
        a = json.loads((GOLDEN / name).read_text(encoding="utf-8"))
        c = a["counts"]
        assert (c["in_scope"], c["matched"], c["with_publisher_tops"], c["without_publisher_tops"],
                c["left_out_by_terms"], a["refused"]) == want, name
        if a["question"]["count_only"] or a["refused"]:
            assert a["rows"] == []
        elif c["matched"] is not None:
            assert len(a["rows"]) == c["matched"], name
