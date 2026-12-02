"""E60: Ask, the engine (charter docs/program/charters/E60-ask-the-engine-the-function-the-tool.md, strategy
E60-...-STRATEGY.md). `osd.ask` over the E57 fixture tables: the golden answers byte for byte from a directory
and from a URL root (injected opener, call list asserted), refusals, the digest and header checks, the lookups,
the cache, `import osd` free of the engine, and `osd ask`. The reference answerer is the second opinion."""

import copy
import hashlib
import importlib.util
import json
import shutil
import subprocess
import sys
from pathlib import Path

import pytest
from jsonschema import Draft202012Validator, FormatChecker

import osd
from osd import ask as A
from osd import cli

ROOT = Path(__file__).resolve().parents[1]
FIX = ROOT / "tests" / "fixtures" / "ask"
TABLES = FIX / "tables"
GOLDEN = FIX / "golden"
CALLS = json.loads((GOLDEN / "calls.json").read_text())
ASK_SCHEMA = json.loads((ROOT / "schema" / "ask.schema.json").read_text())
ANSWER = Draft202012Validator(ASK_SCHEMA, format_checker=FormatChecker())
URL = "https://tables.fixture.invalid/data/tables/"

_spec = importlib.util.spec_from_file_location("ask_reference", FIX / "reference.py")
R = importlib.util.module_from_spec(_spec)
_spec.loader.exec_module(R)


@pytest.fixture(autouse=True)
def _fresh_cache():
    A._cache.clear()
    A._snapshots.clear()
    yield
    A._cache.clear()
    A._snapshots.clear()


class Opener:
    """The injected opener: serves a directory under URL and records every address asked for."""

    def __init__(self, d: Path = TABLES):
        self.d, self.calls = d, []

    def __call__(self, url: str) -> bytes:
        self.calls.append(url)
        assert url.startswith(URL), url
        return (self.d / url[len(URL):]).read_bytes()


def _golden(name: str) -> str:
    return (GOLDEN / name).read_text(encoding="utf-8")


# --- acceptance 1 and 3: the golden answers, from a directory and from a URL root ------------------------

@pytest.mark.parametrize("call", CALLS, ids=lambda c: c["golden"])
def test_golden_answers_from_a_directory_and_a_url(call):
    q, w = call["question"], set(call["withhold"])
    got_dir = A.ask(q, str(TABLES), withhold=w)
    op = Opener()
    got_url = A.ask(q, URL, opener=op, withhold=w)
    assert A.canonical(got_dir) + "\n" == _golden(call["golden"])
    assert A.canonical(got_url) == A.canonical(got_dir)
    names = ("wells",) if q["ask"] == "wells_in_area" else ("wells", "tops", "units")
    assert op.calls == [URL + f for n in names for f in (f"{n}.json", f"{n}.csv")], "headers and their files only"
    assert not list(ANSWER.iter_errors(got_dir))
    ref = R.answer(q, R.load(lambda n: (TABLES / n).read_bytes(),
                             {n: json.loads((ROOT / "schema" / f"{n}.schema.json").read_text())
                              for n in ("wells", "tops", "units")}), frozenset(w))
    assert A.canonical(got_dir) == R.canonical(ref), "the reference answerer agrees"


def test_the_address_form_is_a_question_too():
    call = next(c for c in CALLS if c["golden"] == "09-units-met-by-well.json")
    addr = A.address(call["question"])
    assert A.parse_address(addr) == call["question"]
    assert A.canonical(A.ask(addr, str(TABLES))) + "\n" == _golden(call["golden"])
    assert A.ask("https://opensubsurfacedata.org/#" + addr, str(TABLES))["question"] == call["question"]


NOT_ASK = [
    ({"ask": "wells_near_point", "count_only": False}, "'ask' is one of"),
    ({"ask": "wells_in_area", "area_kind": "licence", "count_only": False}, "'area' is a required property"),
    ({"ask": "wells_in_area", "area_kind": "licence", "area": "ZZ:9046", "count_only": False, "unit": "F1"},
     "Additional properties are not allowed"),
    ({"ask": "wells_in_area", "area_kind": "licence", "area": "ZZ:9046", "count_only": "yes"},
     "count_only: 'yes' is not of type 'boolean'"),
    ({"ask": "wells_in_area", "area_kind": "block", "area": "ZZ:9046", "count_only": False}, "area_kind:"),
    ({"ask": "units_met_by_well", "well": "no id", "count_only": False}, "well: 'no id' does not match"),
    (["wells_in_area"], "a question is a JSON object"),
    ("ask=wells_in_area&area=ZZ:9046&area_kind=licence&count_only=false", "each once, in that order"),
    ("ask=wells_in_area&area_kind=licence&area=ZZ:9046&count_only=maybe", "count_only is true or false"),
    ("question=wells_in_area", "Not an ask/1 address"),
]


@pytest.mark.parametrize(("q", "words"), NOT_ASK, ids=range(len(NOT_ASK)))
def test_a_question_that_is_not_ask1_is_refused_naming_what_is_wrong(q, words):
    with pytest.raises(A.QuestionError) as e:
        A.ask(q, str(TABLES))
    assert words in str(e.value) and str(e.value).startswith("Not an ask/1")


# --- acceptance 2: the bytes, the version, the header ----------------------------------------------------

def _copy(tmp_path: Path) -> Path:
    d = tmp_path / "tables"
    shutil.copytree(TABLES, d)
    return d


def _rewrite(d: Path, name: str, data: bytes, header_too: bool = True) -> None:
    """Replace a table file; with header_too, the header names the new bytes (so a later check is reached)."""
    (d / f"{name}.csv").write_bytes(data)
    if header_too:
        h = json.loads((d / f"{name}.json").read_text())
        h["files"][0].update(bytes=len(data), sha256=hashlib.sha256(data).hexdigest())
        (d / f"{name}.json").write_text(json.dumps(h))


def test_a_file_whose_bytes_differ_from_its_header_is_refused_with_both_digests(tmp_path):
    d = _copy(tmp_path)
    data = (d / "tops.csv").read_bytes().replace(b"3530", b"3531", 1)
    _rewrite(d, "tops", data, header_too=False)
    want = json.loads((d / "tops.json").read_text())["files"][0]["sha256"]
    with pytest.raises(A.TablesError) as e:
        A.ask(CALLS[5]["question"], str(d))
    msg = str(e.value)
    assert msg.startswith("tops.csv:") and hashlib.sha256(data).hexdigest() in msg and want in msg


def _header(d: Path, name: str, change) -> None:
    h = json.loads((d / f"{name}.json").read_text())
    change(h)
    (d / f"{name}.json").write_text(json.dumps(h))


@pytest.mark.parametrize(("name", "change", "words"), [
    ("units", lambda h: h.update(version="units/2"), 'units.json: version "units/2"; this engine reads units/1'),
    ("tops", lambda h: h.pop("sources"), "tops.json: not a tops/1 header: (root): 'sources' is a required"),
    ("wells", lambda h: h["sources"][0]["inputs"][0].update(read="2 Dec"), "wells.json: not a wells/1 header"),
    ("units", lambda h: h["files"][0].pop("sha256"), "units.json: not a units/1 header: files/0"),
    ("wells", lambda h: h["files"][0].update(file="../wells.csv"), "wells.json: not a wells/1 header: files/0/file"),
], ids=["version", "sources", "read", "sha256", "file"])
def test_a_header_of_another_version_or_malformed_is_refused_before_use(tmp_path, name, change, words):
    d = _copy(tmp_path)
    _header(d, name, change)
    with pytest.raises(A.TablesError) as e:
        A.ask(CALLS[5]["question"], str(d))
    assert words in str(e.value)


def test_columns_and_row_count_are_the_headers(tmp_path):
    d = _copy(tmp_path)
    data = (d / "units.csv").read_bytes()
    _rewrite(d, "units", data.replace(b"publisher,unit,", b"unit,publisher,", 1))
    with pytest.raises(A.TablesError, match="units.csv: the columns are not units/1's"):
        A.ask(CALLS[5]["question"], str(d))
    _rewrite(d, "units", data)
    _header(d, "units", lambda h: h.update(rows=h["rows"] + 1))
    with pytest.raises(A.TablesError, match="units.csv: 9 rows, units.json says 10"):
        A.ask(CALLS[5]["question"], str(d))


def test_tables_that_are_not_there_are_a_sentence(tmp_path):
    with pytest.raises(A.TablesError, match="could not read .*wells.json"):
        A.ask(CALLS[0]["question"], str(tmp_path))


# --- the answer is ask/1, checked by the engine itself -----------------------------------------------------

def test_check_answer_refuses_an_answer_that_is_not_ask1():
    a = A.ask(CALLS[0]["question"], str(TABLES))
    with pytest.raises(AssertionError, match="not ask/1"):
        A.check_answer({**a, "link": "x"})
    rows = [copy.deepcopy(r) for _ in range(200) for r in a["rows"]]   # beyond WHOLE rows: a new shape is checked
    assert len(rows) > A.WHOLE
    A.check_answer({**a, "rows": rows})
    bad = [*rows[:-1], {**rows[-1], "lon": "east"}]
    with pytest.raises(AssertionError, match=f"rows/{len(rows) - 1}: "):
        A.check_answer({**a, "rows": bad})


# --- the cache: one policy for a directory and a URL root (Codex F7) ----------------------------------------

def test_a_second_question_reads_the_headers_again_and_no_file():
    op = Opener()
    A.ask(CALLS[5]["question"], URL, opener=op)
    op.calls.clear()
    A.ask(CALLS[3]["question"], URL, opener=op)
    assert op.calls == [URL + "wells.json", URL + "tops.json", URL + "units.json"]


def test_a_changed_header_makes_its_table_read_anew(tmp_path):
    d = _copy(tmp_path)
    q = CALLS[5]["question"]
    A.ask(q, str(d))
    data = (d / "tops.csv").read_bytes().replace(b",3530,3600,", b",3531,3600,", 1)
    _rewrite(d, "tops", data, header_too=False)
    A.ask(q, str(d))                                     # header unchanged: the file is not read again
    _header(d, "tops", lambda h: h.update(built="2026-12-03"))
    with pytest.raises(A.TablesError, match="tops.csv: its bytes are not"):
        A.ask(q, str(d))
    op = Opener(d)
    A._cache.clear()
    _header(d, "tops", lambda h: h.update(built="2026-12-02"))
    _rewrite(d, "tops", (TABLES / "tops.csv").read_bytes(), header_too=False)
    A.ask(q, URL, opener=op)
    _rewrite(d, "tops", data)                            # the header names new bytes: read anew from the URL
    op.calls.clear()
    got = A.ask(q, URL, opener=op)
    assert op.calls == [URL + "wells.json", URL + "tops.json", URL + "tops.csv", URL + "units.json"]
    assert any(t["top"] == 3531 for r in got["rows"] for t in r["tops"])


# --- acceptance 4: the lookups ------------------------------------------------------------------------------

LOOKUPS = json.loads((GOLDEN / "lookups.json").read_text())


@pytest.mark.parametrize("case", LOOKUPS["areas"], ids=lambda c: f"{c['words']}-{c['kind']}")
def test_area_lookup(case):
    assert A.areas(case["words"], str(TABLES), kind=case["kind"]) == case["candidates"]


@pytest.mark.parametrize("case", LOOKUPS["units"], ids=lambda c: f"{c['words']}-{c['publisher']}")
def test_unit_lookup(case):
    assert A.units(case["words"], str(TABLES), publisher=case["publisher"]) == case["candidates"]


def test_a_lookup_never_answers_and_reads_only_what_it_needs():
    op = Opener()
    assert A.areas("PL 9046", URL, opener=op) == LOOKUPS["areas"][0]["candidates"]
    assert op.calls == [URL + "wells.json", URL + "wells.csv"]
    with pytest.raises(A.QuestionError, match="kind is one of"):
        A.areas("PL", str(TABLES), kind="block")


# --- the Python function (charter design 4) ---------------------------------------------------------------

def test_osd_ask_is_callable_with_one_helper_per_question():
    call = next(c for c in CALLS if c["golden"] == "06-test-case.json")
    a = osd.ask(call["question"], tables=str(TABLES))
    b = osd.ask.wells_in_area_reached_unit("ZZ:9046", "fixa", "F1", tables=str(TABLES))
    assert A.canonical(a) == A.canonical(b) == _golden("06-test-case.json").rstrip("\n")
    assert osd.ask.wells_in_area("ZZ:9046", tables=str(TABLES)) == json.loads(_golden("01-wells-in-area.json"))
    assert osd.ask.wells_reached_unit("fixa", "F1", True, tables=str(TABLES)) == json.loads(
        _golden("18-reached-unit-count.json"))
    assert osd.ask.units_met_by_well("fixa/register#wellbore/2", tables=str(TABLES)) == json.loads(
        _golden("09-units-met-by-well.json"))
    assert json.loads(json.dumps(a)) == a, "the answer is the ask/1 document, nothing added"


def test_the_answer_prints_its_sentence_rows_and_link(monkeypatch):
    a = osd.ask.wells_in_area_reached_unit("ZZ:9046", "fixa", "F1", tables=str(TABLES))
    text = str(a).splitlines()
    assert text[0] == a.sentence and "6 of 10" in a.sentence
    assert text[2].split("\t") == ["  9/1-1", "fixa/register#wellbore/1", "fixa/register", "NLOD-2.0",
                                   "read 2026-12-01"]
    assert text[-1] == "Link: " + a.link
    assert a.link == "https://opensubsurfacedata.org/#" + a["address"]
    assert isinstance(a.rows, list) and all(isinstance(r, dict) for r in a.rows)
    assert list(a.table()["well"]) == [r["well"] for r in a.rows]
    monkeypatch.setitem(sys.modules, "pandas", None)
    with pytest.raises(ImportError, match="needs pandas .* answer.rows"):
        a.table()


# --- acceptance 5: `import osd` stays free of the engine ---------------------------------------------------

def test_import_osd_imports_neither_the_engine_nor_the_tool():
    code = ("import socket, sys\n"
            "def no(*a, **k): raise SystemExit('network at import')\n"
            "socket.socket.connect = no; socket.create_connection = no\n"
            "import osd, osd.cli\n"
            "bad = [m for m in ('osd.ask', 'osd.mcp', 'mcp') if m in sys.modules]\n"
            "sys.exit(f'loaded {bad}' if bad else 0)\n")
    r = subprocess.run([sys.executable, "-c", code], check=False, capture_output=True, text=True)
    assert r.returncode == 0, r.stderr + r.stdout


def test_every_command_still_answers_help(capsys):
    ap_subs = [a for a in cli.__dict__ if a.startswith("cmd_")]
    assert "cmd_ask" in ap_subs
    for sub in ("validate", "build", "verify", "status", "manifest", "get", "areas", "tops", "ask", "changes"):
        with pytest.raises(SystemExit) as e:
            cli.main([sub, "--help"])
        assert e.value.code == 0, sub
    capsys.readouterr()


# --- acceptance 7: `osd ask` ----------------------------------------------------------------------------

def _osd_ask(args, capsys, opener=None):
    """`osd ask ...` in process; with an opener (set by the test as A.http_get) the tables are the URL root."""
    code = cli.main(["ask", *args, "--tables", URL if opener else str(TABLES)])
    out = capsys.readouterr()
    return code, out.out, out.err


def test_osd_ask_prints_the_sentence_and_the_rows(capsys):
    code, out, _ = _osd_ask(["wells_in_area_reached_unit", "--area", "ZZ:9046", "--publisher", "fixa",
                             "--unit", "F1"], capsys)
    lines = out.splitlines()
    assert code == 0 and lines[0].startswith("Wells in licence PL 9046 (ZZ:9046)") and "6 of 10" in lines[0]
    assert sum(ln.startswith("  ") for ln in lines) == 6 and lines[-1].startswith("Link: https://")


def test_osd_ask_json_is_the_golden_file(capsys):
    code, out, _ = _osd_ask(["wells_in_area_reached_unit", "--area", "ZZ:9046", "--publisher", "fixa",
                             "--unit", "F1", "--json"], capsys)
    assert code == 0 and out == _golden("06-test-case.json")
    code, out, _ = _osd_ask(["--address", A.address(CALLS[11]["question"]), "--json"], capsys)
    assert code == 0 and out == _golden(CALLS[11]["golden"])


def test_osd_ask_exit_codes(capsys):
    code, out, _ = _osd_ask(["wells_in_area", "--area", "ZZ:1", "--count-only"], capsys)
    assert code == 1 and out.startswith("Not in the tables: area licence ZZ:1.")
    code, _, err = _osd_ask(["wells_in_area", "--area", "ZZ:9046", "--unit", "F1"], capsys)
    assert code == 2 and "wells_in_area does not take --unit" in err
    code, _, err = _osd_ask(["wells_in_area"], capsys)
    assert code == 2 and "'area' is a required property" in err
    code, _, err = _osd_ask([], capsys)
    assert code == 2 and "Name a question" in err


def test_osd_ask_lookups(capsys):
    code, out, _ = _osd_ask(["units", "hugin"], capsys)
    assert code == 0 and out.splitlines() == ["fixa\tF1\tHUGIN FM\tFORMATION\tFixture A",
                                              "fixa\tM1\tHUGIN UPPER MBR\tMEMBER\tFixture A",
                                              "fixb\tB1\tHugin Formation\tFORMATION\tFixture B"]
    code, out, _ = _osd_ask(["areas", "PL", "9046", "--json"], capsys)
    assert code == 0 and json.loads(out) == LOOKUPS["areas"][0]["candidates"]
    code, out, _ = _osd_ask(["areas", "nothing"], capsys)
    assert code == 0 and out == "No area matches 'nothing'.\n"


def test_osd_ask_from_a_url_root_uses_only_the_opener(capsys, monkeypatch):
    op = Opener()
    monkeypatch.setattr(A, "http_get", op)
    code, out, _ = _osd_ask(["wells_in_area", "--area", "ZZ:9046", "--json"], capsys, opener=op)
    assert code == 0 and out == _golden("01-wells-in-area.json")
    assert op.calls == [URL + "wells.json", URL + "wells.csv"]


# --- the contract the engine reads is the repository's --------------------------------------------------------

def test_the_engine_reads_the_schemas_of_the_repository():
    assert A.schema("ask") == ASK_SCHEMA
    assert A.questions() == ["wells_in_area", "wells_reached_unit", "wells_in_area_reached_unit", "units_met_by_well"]
    assert A.order("wells_in_area_reached_unit") == R.ORDER["wells_in_area_reached_unit"]
    assert A.WELL_COLS == R.WELL_COLS


def test_ask_never_returns_an_answer_that_is_not_ask1(monkeypatch):
    real = A.answer
    monkeypatch.setattr(A, "answer", lambda q, s, w=frozenset(): {**real(q, s, w), "refused": "maybe"})
    with pytest.raises(AssertionError, match="refused"):
        A.ask(CALLS[0]["question"], str(TABLES))
