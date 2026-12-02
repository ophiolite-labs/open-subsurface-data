"""E59: the tops and units tables (tops/1, units/1) the build writes from the committed readings under tops/<cc>/
(src/osd/tables.py write_tops). Fixture: a reading in Sodir's columns for the fixture record fixa/register, whose
outline (tests/fixtures/tables, E58) has the well points; golden files in tests/fixtures/tops/golden."""
import copy
import csv
import gzip
import hashlib
import io
import json
import shutil
from pathlib import Path

import pytest
from jsonschema import Draft202012Validator, FormatChecker

from osd import tables
from osd.records import load_records

FIX = Path(__file__).parent / "fixtures" / "tops"
WFIX = Path(__file__).parent / "fixtures" / "tables"
E57 = Path(__file__).parent / "fixtures" / "ask" / "tables"
GOLDEN = FIX / "golden"
BUILT = "2026-12-02"


def _write(out: Path, tops_dir: Path = FIX / "readings", wells_written: bool = True) -> dict | None:
    return tables.write_tops(out, load_records(WFIX / "records"), BUILT, tops_dir, WFIX / "outlines", wells_written)


@pytest.fixture(scope="module")
def built(tmp_path_factory) -> Path:
    out = tmp_path_factory.mktemp("tops")
    _write(out)
    return out / "tables"


def _csv(path: Path) -> list[dict]:
    return list(csv.DictReader(io.StringIO(gzip.decompress(path.read_bytes()).decode("utf-8"), newline="")))


def _typed(table: str, rows: list[dict]) -> list[dict]:
    """The CSV cells as the row schema's values (empty -> null where allowed, numbers as JSON)."""
    props = tables.schema(table)["properties"]
    out = []
    for r in rows:
        t = {}
        for k, v in r.items():
            ty = props[k].get("type")
            nullable = isinstance(ty, list) and "null" in ty
            t[k] = None if v == "" and nullable else json.loads(v) if ty and "number" in ty else v
        out.append(t)
    return out


# --- acceptance 1 -------------------------------------------------------------------------------------------------

def test_the_fixture_reading_builds_to_the_golden_tables_and_headers(built):
    for t in ("tops", "units"):
        gz = (built / f"{t}.csv.gz").read_bytes()
        assert gzip.decompress(gz) == (GOLDEN / f"{t}.csv").read_bytes()
        header = json.loads((built / f"{t}.json").read_text())
        assert header["files"] == [{"file": f"{t}.csv.gz", "format": "csv-gzip", "bytes": len(gz),
                                    "sha256": hashlib.sha256(gz).hexdigest()}]
        assert {**header, "files": None} == {**json.loads((GOLDEN / f"{t}.json").read_text()), "files": None}


@pytest.mark.parametrize("t", ["tops", "units"])
def test_every_row_and_the_header_validate_whole(built, t):
    s = tables.schema(t)
    v = Draft202012Validator(s, format_checker=FormatChecker())
    rows = _typed(t, _csv(built / f"{t}.csv.gz"))
    assert rows and all(v.is_valid(r) for r in rows)
    hv = Draft202012Validator({**s["$defs"]["header"], "$defs": s.get("$defs", {})}, format_checker=FormatChecker())
    assert not list(hv.iter_errors(json.loads((built / f"{t}.json").read_text())))


def test_the_headers_map_every_member_from_the_reading_the_record_and_the_rules(built):
    reading = json.loads((FIX / "readings" / "no" / "reading.json").read_text())
    tops_h, units_h = (json.loads((built / f"{t}.json").read_text()) for t in ("tops", "units"))
    (ts,), (us,) = tops_h["sources"], units_h["sources"]
    assert (ts["source"], ts["publisher"], ts["publisher_name"], ts["licence"], ts["rows"]) == (
        "fixa/register", "fixa", "Fixture A", "NLOD-2.0", 16)
    assert ts["inputs"] == [{"url": reading["inputs"]["wellbore"]["url"], "read": "2026-12-01",
                             "sha256": reading["inputs"]["wellbore"]["sha256"]}]
    assert us["inputs"] == [{"url": reading["inputs"]["overview"]["url"], "read": "2026-12-01",
                             "sha256": reading["inputs"]["overview"]["sha256"]}]
    assert us["hierarchy"] is True and us["rows"] == 7
    assert [w["words"].split(" (")[0] for w in ts["depth_words"]] == ["Top depth [m]", "Bottom depth [m]"]
    assert tops_h["licences"] == units_h["licences"] == {"NLOD-2.0": {
        "name": "Norwegian Licence for Open Government Data 2.0", "url": "https://data.norge.no/nlod/en/2.0",
        "statement": "Contains data under the NLOD distributed by Fixture A"}}
    assert tops_h["built"] == BUILT and tops_h["version"] == "tops/1" and units_h["version"] == "units/1"


def test_a_second_build_gives_the_same_bytes(tmp_path, built):
    _write(tmp_path)
    for name in ("tops.csv.gz", "tops.json", "units.csv.gz", "units.json"):
        assert (tmp_path / "tables" / name).read_bytes() == (built / name).read_bytes()


def test_rows_agree_with_the_e57_fixture_where_they_overlap(built):
    ours = _csv(built / "tops.csv.gz")
    theirs = list(csv.DictReader((E57 / "tops.csv").open(newline="")))
    key = lambda r: (r["well"], r["unit"], r["top"])
    mine = {key(r): r for r in ours}
    shared = [r for r in theirs if key(r) in mine]
    assert len(shared) == 16                                 # every fixa top of E57's fixture
    for r in shared:
        assert {k: v for k, v in mine[key(r)].items() if k not in ("licence", "read")} == \
               {k: v for k, v in r.items() if k not in ("licence", "read")}
    units = {(r["publisher"], r["unit"]): r for r in _csv(built / "units.csv.gz")}
    for r in csv.DictReader((E57 / "units.csv").open(newline="")):
        if r["publisher"] == "fixa":
            assert {k: v for k, v in units[r["publisher"], r["unit"]].items() if k != "read"} == \
                   {k: v for k, v in r.items() if k != "read"}


# --- acceptance 3 -------------------------------------------------------------------------------------------------

def test_two_tops_of_one_unit_in_one_wellbore_are_two_rows(built):
    rows = [r for r in _csv(built / "tops.csv.gz") if r["well"] == "fixa/register#wellbore/2" and r["unit"] == "F1"]
    assert [(r["top"], r["bottom"]) for r in rows] == [("3483", "3500"), ("3520", "3540")]


def test_a_top_whose_wellbore_has_no_well_point_is_counted_and_not_written(tmp_path, capsys):
    got = _write(tmp_path)
    assert got["unmatched"] == [("fixa/register", "99", 1)] and got["tops"] == 16
    assert "notice: tables/tops: 1 rows of 1 wellbores have no well point" in capsys.readouterr().err
    assert not [r for r in _csv(tmp_path / "tables" / "tops.csv.gz") if r["top"] == "3000.5"]


def test_a_depth_keeps_the_publishers_number_and_an_empty_bottom_is_null(built):
    rows = {(r["well"], r["top"]): r for r in _csv(built / "tops.csv.gz")}
    assert rows["fixa/register#wellbore/12", "3560"]["bottom"] == ""
    assert rows["fixa/register#wellbore/1", "90"]["top_measure"] == "measured depth"
    assert rows["fixa/register#wellbore/1", "90"]["bottom_measure"] == "not stated"
    assert rows["fixa/register#wellbore/1", "90"]["bottom_reference"] == "not stated"


def test_read_is_the_day_of_the_reading_never_the_build_day(tmp_path):
    tables.write_tops(tmp_path, load_records(WFIX / "records"), "2027-01-31", FIX / "readings", WFIX / "outlines")
    for t in ("tops", "units"):
        assert {r["read"] for r in _csv(tmp_path / "tables" / f"{t}.csv.gz")} == {"2026-12-01"}


# --- what is not written -------------------------------------------------------------------------------------------

def test_no_wells_table_writes_units_only_and_says_so(tmp_path, capsys):
    (tmp_path / "tables").mkdir()
    (tmp_path / "tables" / "tops.json").write_text("{}")
    got = _write(tmp_path, wells_written=False)
    assert got["tops"] == 0 and sorted(p.name for p in (tmp_path / "tables").iterdir()) == ["units.csv.gz", "units.json"]
    assert "notice: tables/tops not written: no wells table" in capsys.readouterr().err


def test_no_reading_writes_nothing_and_removes_an_older_set(tmp_path):
    (tmp_path / "tables").mkdir()
    for n in ("tops.csv.gz", "tops.json", "units.csv.gz", "units.json"):
        (tmp_path / "tables" / n).write_text("old")
    assert _write(tmp_path, tops_dir=tmp_path / "none") is None
    assert not list((tmp_path / "tables").iterdir())


def _reading(tmp_path: Path, overview=None, wellbore=None) -> Path:
    d = tmp_path / "readings"
    shutil.copytree(FIX / "readings", d)
    for name, f in (("overview", overview), ("wellbore", wellbore)):
        if f:
            p = d / "no" / f"{name}.csv"
            p.write_text(f(p.read_text()))
    return d


@pytest.mark.parametrize("label,overview,wellbore,problem", [
    ("a top of a unit not in units", lambda t: t.replace("F3,SLEIPNER FM,FORMATION,G1\n", ""), None,
     "unit fixa F3 is not in units"),
    ("a parent not in units", lambda t: t.replace("G2,VIKING GP,GROUP,\n", ""), None, "parent G2 is not a unit"),
    ("a unit its own parent", lambda t: t.replace("G1,VESTLAND GP,GROUP,\n", "G1,VESTLAND GP,GROUP,G1\n"), None,
     "parents form a cycle"),
    ("a ring of parents", lambda t: t.replace("G1,VESTLAND GP,GROUP,\n", "G1,VESTLAND GP,GROUP,M1\n"), None,
     "parents form a cycle"),
    ("a unit twice", lambda t: t + "G1,VESTLAND GP,GROUP,\n", None, "publisher, unit: 1 ids not unique"),
])
def test_a_reference_or_key_that_does_not_hold_writes_nothing(tmp_path, label, overview, wellbore, problem):
    (tmp_path / "tables").mkdir()
    (tmp_path / "tables" / "units.json").write_text("old")
    with pytest.raises(ValueError, match=problem):
        _write(tmp_path, tops_dir=_reading(tmp_path, overview, wellbore))
    assert not list((tmp_path / "tables").iterdir())


def _broken(rows):
    """One-change mutations of tops rows, each invalid under tops/1."""
    out = []
    for k, v in (("top", "90"), ("length_unit", "metres"), ("top_measure", "MD"), ("read", "2026-02-30"),
                 ("well", "no-hash"), ("unit", ""), ("bottom", float("nan"))):
        r = copy.deepcopy(rows)
        r[0][k] = v
        out.append(r)
    r = copy.deepcopy(rows)
    del r[1]["level"]
    out.append(r)
    return out


def test_check_rows_agrees_with_validating_every_tops_row_whole(built):
    s = tables.schema("tops")
    v = Draft202012Validator(s, format_checker=FormatChecker())
    rows = _typed("tops", _csv(built / "tops.csv.gz"))
    assert tables.check_rows(rows, s, tables.TOPS_KEY) == []
    for bad in _broken(rows):
        whole = any(not v.is_valid(r) for r in bad) or any(
            isinstance(r.get(c), float) and r[c] != r[c] for r in bad for c in ("top", "bottom"))
        assert whole and tables.check_rows(bad, s, tables.TOPS_KEY), bad[0]


# --- the build (charter design 7, acceptance 6) --------------------------------------------------------------------

def _fixture_build(out: Path, tmp: Path, tops_dir: Path = FIX / "readings") -> None:
    from datetime import UTC, datetime

    from osd.build import build
    (tmp / "noverif").mkdir(exist_ok=True)
    build(out, tmp / "noverif", now=datetime(2026, 12, 2, 9, tzinfo=UTC), mirror_dir=tmp / "nomirror",
          records_dir=WFIX / "records", source_commit=None, verification_commit=None, starters_dir=tmp / "nostarters",
          areas_dir=WFIX / "areas", outlines_dir=WFIX / "outlines", tops_dir=tops_dir)


def _tree(d: Path) -> dict[str, bytes]:
    return {p.relative_to(d).as_posix(): p.read_bytes() for p in sorted(d.rglob("*")) if p.is_file()}


def test_osd_build_writes_the_four_files_and_leaves_every_other_output_byte_identical(tmp_path, monkeypatch, built):
    _fixture_build(tmp_path / "with", tmp_path)
    monkeypatch.setattr(tables, "write_tops", lambda *a, **k: None)
    _fixture_build(tmp_path / "without", tmp_path)
    with_, without = _tree(tmp_path / "with"), _tree(tmp_path / "without")
    four = {"tables/tops.csv.gz", "tables/tops.json", "tables/units.csv.gz", "tables/units.json"}
    assert set(with_) - set(without) == four
    assert {k: v for k, v in with_.items() if k not in four} == without
    for k in four:
        assert with_[k] == (built / k.split("/")[1]).read_bytes()


def test_a_build_of_another_record_set_reads_no_committed_reading(tmp_path):
    from datetime import UTC, datetime

    from osd.build import build
    (tmp_path / "noverif").mkdir()
    build(tmp_path / "out", tmp_path / "noverif", now=datetime(2026, 12, 2, 9, tzinfo=UTC),
          mirror_dir=tmp_path / "nomirror", records_dir=WFIX / "records", source_commit=None,
          verification_commit=None, starters_dir=tmp_path / "nostarters", areas_dir=WFIX / "areas",
          outlines_dir=WFIX / "outlines")
    assert not list((tmp_path / "out" / "tables").glob("tops*")) and not list((tmp_path / "out" / "tables").glob("units*"))


def test_files_txt_names_the_four_files_with_size_and_fingerprint(tmp_path):
    from osd.build import write_files_list
    _fixture_build(tmp_path / "data", tmp_path)
    lines = write_files_list(tmp_path / "data").read_text().splitlines()
    for name in ("tops.csv.gz", "tops.json", "units.csv.gz", "units.json"):
        b = (tmp_path / "data" / "tables" / name).read_bytes()
        assert f"tables/{name}\t{len(b)}\t{hashlib.sha256(b).hexdigest()[:16]}" in lines
