"""E58 wells as a table (charter E58-wells-as-a-table.md, strategy -STRATEGY.md): osd.tables over the fixture in
tests/fixtures/tables/ (records fixa/register, fixb/register, fixc/nooutline; their outlines; an area set
with two overlapping licences, a licence with a hole and an empty kind). The golden table holds every row of
the E57 fixture table (tests/fixtures/ask/tables/wells.csv) and three more wells."""

import copy
import gzip
import importlib.util
import json
import shutil
from pathlib import Path

import pytest
from jsonschema import Draft202012Validator, FormatChecker

from osd import areas, paths, tables
from osd.records import load_records

FIX = Path(__file__).parent / "fixtures" / "tables"
GOLDEN = FIX / "golden"
ASK = Path(__file__).parent / "fixtures" / "ask"
READ = "2026-12-01"


def _write(out: Path, cache: Path | None = None, read_day=None, records=None) -> dict | None:
    return tables.write_wells(out, records or load_records(FIX / "records"), "2026-12-02", FIX / "outlines",
                              FIX / "areas", read_day=read_day, cache_dir=cache)


@pytest.fixture(scope="module")
def built(tmp_path_factory) -> Path:
    out = tmp_path_factory.mktemp("tables")
    _write(out)
    return out / "tables"


def _reference():
    spec = importlib.util.spec_from_file_location("ask_reference", ASK / "reference.py")
    mod = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(mod)
    return mod


def _rows(tdir: Path) -> dict[str, dict]:
    _, rows = _reference().read_table("wells", lambda f: (tdir / f).read_bytes(), tables.schema())
    return {r["well"]: r for r in rows}


# --- acceptance 1: the golden table, the E57 fixture where they overlap, the same bytes twice -------------

def test_the_fixture_builds_to_the_golden_csv_and_header(built):
    assert gzip.decompress((built / "wells.csv.gz").read_bytes()) == (GOLDEN / "wells.csv").read_bytes()
    header, golden = json.loads((built / "wells.json").read_text()), json.loads((GOLDEN / "wells.json").read_text())
    gz = (built / "wells.csv.gz").read_bytes()
    # the gzip bytes are this zlib's: the header names them exactly, the golden names the CSV inside
    assert header["files"] == [{"file": "wells.csv.gz", "format": "csv-gzip", "bytes": len(gz),
                                "sha256": __import__("hashlib").sha256(gz).hexdigest()}]
    assert {**header, "files": None} == {**golden, "files": None}


def test_the_header_validates_and_names_every_area_with_its_name(built):
    s = tables.schema()
    header = json.loads((built / "wells.json").read_text())
    assert not list(Draft202012Validator({**s["$defs"]["header"], "$defs": s["$defs"]},
                                         format_checker=FormatChecker()).iter_errors(header))
    assert header["area_names"] == {"country": {"ZZ": "Fixture land"}, "province": {},
                                    "basin": {"usgs-9999": "Fixture basin"},
                                    "licence": {"ZZ:9046": "PL 9046", "ZZ:9047": "PL 9047", "ZZ:9048": "PL 9048"}}
    assert [(x["source"], x["rows"], x["licence"], [i["url"] for i in x["inputs"]]) for x in header["sources"]] == [
        ("fixa/register", 13, "NLOD-2.0", ["https://fixture.invalid/fixa/register"]),   # not the surveys input
        ("fixb/register", 2, "fixture-noncommercial", ["https://fixture.invalid/fixb/register"])]
    assert header["licences"]["fixture-noncommercial"] == {"name": "fixture-noncommercial", "url": None,
                                                           "statement": "Fixture B, non-commercial"}


def test_every_row_validates_whole_and_rows_are_sorted_by_well(built):
    s = tables.schema()
    v = Draft202012Validator(s, format_checker=FormatChecker())
    rows = list(_rows(built).values())
    assert all(v.is_valid(r) for r in rows)
    assert [r["well"] for r in rows] == sorted(r["well"] for r in rows)


def test_rows_equal_the_e57_fixture_table_where_they_overlap(built):
    ref = _reference()
    _, e57 = ref.read_table("wells", lambda f: (ASK / "tables" / f).read_bytes(), tables.schema())
    ours = _rows(built)
    assert len(e57) == 12 and {r["well"] for r in e57} <= set(ours)
    for r in e57:
        assert ours[r["well"]] == r


def test_a_second_build_gives_the_same_bytes(tmp_path, built):
    gz = (built / "wells.csv.gz").read_bytes()
    assert gz[3] == 0 and gz[4:8] == b"\0\0\0\0"   # gzip header: no file name, no time (RFC 1952 FLG, MTIME)
    _write(tmp_path)
    for f in ("wells.csv.gz", "wells.json"):
        assert (tmp_path / "tables" / f).read_bytes() == (built / f).read_bytes()


# --- acceptance 2: each well by its own point ----------------------------------------------------------

def test_wells_on_an_edge_in_a_hole_in_two_licences_and_outside_every_licence(built):
    rows = _rows(built)
    la = {w.split("#")[1]: r["licence_area"] for w, r in rows.items()}
    assert la["wellbore/6"] == ["ZZ:9046", "ZZ:9047"]   # two overlapping licences: both
    assert la["wellbore/7"] == ["ZZ:9047"]
    assert la["wellbore/8"] == []                        # outside every licence, still in its country
    assert la["wellbore/20"] == []                       # in ZZ:9048's hole
    assert la["wellbore/21"] == ["ZZ:9046"]              # on the south edge: half-open, inside
    assert la["wellbore/22"] == []                       # on the north edge: outside
    assert {r["country"][0] for r in rows.values()} == {"ZZ"} and all(r["province"] == [] for r in rows.values())


def test_a_wells_areas_are_its_own_not_its_records(built):
    # One record, wells in different licences: the record's areas (all three) are not copied to its wells.
    got = {tuple(r["licence_area"]) for r in _rows(built).values() if r["source"] == "fixa/register"}
    assert got == {("ZZ:9046",), ("ZZ:9046", "ZZ:9047"), ("ZZ:9047",), ()}


# --- acceptance 3: a record without an outline, placeholders and other shapes ------------------------

def test_a_record_without_an_outline_gives_no_row_and_placeholders_and_surveys_give_none(built):
    rows = _rows(built)
    # fixc/nooutline's box middle (2.15, 58.4) lies in ZZ:9046: no row comes from it
    assert not [r for r in rows.values() if r["source"] == "fixc/nooutline"]
    assert "placeholder" not in {r["name"] for r in rows.values()}
    assert not [w for w in rows if "#survey/" in w]
    assert len(rows) == 15


def test_no_well_point_anywhere_writes_no_table(tmp_path):
    recs = {"fixc/nooutline": load_records(FIX / "records")["fixc/nooutline"]}
    assert _write(tmp_path, records=recs) is None
    assert not (tmp_path / "tables" / "wells.json").exists()


# --- acceptance 4: the cache -----------------------------------------------------------------------

def test_a_second_build_looks_up_no_point_and_a_changed_outline_only_its_own(tmp_path):
    cache = tmp_path / "cache"
    first = _write(tmp_path / "a", cache)
    assert first["looked"] == 15 * len(areas.KINDS)
    second = _write(tmp_path / "b", cache)
    assert second["looked"] == 0
    assert (tmp_path / "a" / "tables" / "wells.csv.gz").read_bytes() == (tmp_path / "b" / "tables" / "wells.csv.gz").read_bytes()
    outlines = tmp_path / "outlines"
    shutil.copytree(FIX / "outlines", outlines)
    doc = json.loads((outlines / "fixb__register.geojson").read_text())
    doc["features"][0]["geometry"]["coordinates"] = [2.3, 58.6]
    (outlines / "fixb__register.geojson").write_text(json.dumps(doc))
    third = tables.write_wells(tmp_path / "c", load_records(FIX / "records"), "2026-12-02", outlines, FIX / "areas",
                               cache_dir=cache)
    assert third["looked"] == 2 * len(areas.KINDS)
    assert _rows(tmp_path / "c" / "tables")["fixb/register#1"]["licence_area"] == ["ZZ:9047"]


# --- validation: check_rows is whole-row validation, column by column --------------------------------

def _broken(rows):
    yield "lon out of range", lambda r: r[0].__setitem__("lon", 181)
    yield "lat a string", lambda r: r[1].__setitem__("lat", "58.4")
    yield "a key missing", lambda r: r[2].pop("read")
    yield "a key added", lambda r: r[3].__setitem__("depth", 1)
    yield "a bad date", lambda r: r[4].__setitem__("read", "2026-13-01")
    yield "a bad area id", lambda r: r[5].__setitem__("licence_area", ["PL 046"])
    yield "a repeated area", lambda r: r[6].__setitem__("country", ["ZZ", "ZZ"])
    yield "an empty publisher id", lambda r: r[7].__setitem__("publisher_id", "")
    yield "a bad well id", lambda r: r[8].__setitem__("well", "Fixa#1")
    yield "an empty licence", lambda r: r[9].__setitem__("licence", "")
    yield "the last row's name null", lambda r: r[-1].__setitem__("name", None)


def test_check_rows_agrees_with_validating_every_row_whole(built):
    s = tables.schema()
    whole = Draft202012Validator(s, format_checker=FormatChecker())
    rows = list(_rows(built).values())
    assert tables.check_rows(rows) == [] and all(whole.is_valid(r) for r in rows)
    for what, break_ in _broken(rows):
        bad = copy.deepcopy(rows)
        break_(bad)
        assert not all(whole.is_valid(r) for r in bad), what   # the mutation breaks the table
        assert tables.check_rows(bad), what                     # and check_rows says so


def test_check_rows_refuses_a_duplicate_well_and_a_schema_that_relates_columns(built):
    rows = list(_rows(built).values())
    assert tables.check_rows([*rows, dict(rows[0])])
    s = tables.schema()
    with pytest.raises(ValueError, match="column-wise"):
        tables.check_rows(rows, {**s, "dependentRequired": {"lon": ["lat"]}})


def test_a_row_that_does_not_validate_writes_nothing(tmp_path, monkeypatch):
    _write(tmp_path)
    real = tables.wells_rows

    def broken(*a, **k):
        rows, sources, looked, unknown = real(*a, **k)
        rows[0]["lon"] = 999
        return rows, sources, looked, unknown
    monkeypatch.setattr(tables, "wells_rows", broken)
    with pytest.raises(ValueError, match="do not validate"):
        _write(tmp_path)
    assert not list((tmp_path / "tables").iterdir())   # the older pair is removed, nothing new written


# --- the day read: the outline's own record of it; not recorded, no table ------------------------------

def test_each_row_and_input_carries_the_day_its_own_input_was_read(built):
    assert {r["read"] for r in _rows(built).values()} == {READ}
    header = json.loads((built / "wells.json").read_text())
    assert [i["read"] for x in header["sources"] for i in x["inputs"]] == [READ, READ]   # not the surveys' 2026-11-30


def test_a_day_not_recorded_writes_no_table_and_removes_an_older_one(tmp_path, capsys):
    _write(tmp_path)
    outlines = tmp_path / "outlines"
    shutil.copytree(FIX / "outlines", outlines)
    doc = json.loads((outlines / "fixb__register.geojson").read_text())
    del doc["inputs"]["wells"]["read"]
    (outlines / "fixb__register.geojson").write_text(json.dumps(doc))
    assert tables.write_wells(tmp_path, load_records(FIX / "records"), "2026-12-02", outlines, FIX / "areas") is None
    assert not list((tmp_path / "tables").iterdir())
    assert "1 sources (fixb/register)" in capsys.readouterr().err
    # a day given by the caller in its place is used, per input
    got = tables.write_wells(tmp_path, load_records(FIX / "records"), "2026-12-02", outlines, FIX / "areas",
                             read_day=lambda rid, name: "2026-10-23" if name == "wells" else None)
    assert got is None   # fixa's input has its own day only in the outline, which read_day replaces
    got = tables.write_wells(tmp_path, load_records(FIX / "records"), "2026-12-02", outlines, FIX / "areas",
                             read_day=lambda rid, name: "2026-10-23")
    assert got["rows"] == 15 and {r["read"] for r in _rows(tmp_path / "tables").values()} == {"2026-10-23"}


def test_row_is_names_real_sources_only():
    assert set(tables.ROW_IS) <= set(load_records(paths.RECORDS_DIR))


# --- in osd build (the call line): the two files, files.txt, every other output unchanged ---------------

def _fixture_build(out: Path, tmp: Path) -> None:
    from datetime import UTC, datetime

    from osd.build import build
    (tmp / "noverif").mkdir(exist_ok=True)
    build(out, tmp / "noverif", now=datetime(2026, 12, 2, 9, tzinfo=UTC), mirror_dir=tmp / "nomirror",
          records_dir=FIX / "records", source_commit=None, verification_commit=None, starters_dir=tmp / "nostarters",
          areas_dir=FIX / "areas", outlines_dir=FIX / "outlines")


def _tree(d: Path) -> dict[str, bytes]:
    return {p.relative_to(d).as_posix(): p.read_bytes() for p in sorted(d.rglob("*")) if p.is_file()}


def test_osd_build_writes_the_table_and_leaves_every_other_output_byte_identical(tmp_path, monkeypatch, built):
    _fixture_build(tmp_path / "with", tmp_path)
    monkeypatch.setattr(tables, "write_wells", lambda *a, **k: None)
    _fixture_build(tmp_path / "without", tmp_path)
    with_, without = _tree(tmp_path / "with"), _tree(tmp_path / "without")
    assert set(with_) - set(without) == {"tables/wells.csv.gz", "tables/wells.json"}
    assert {k: v for k, v in with_.items() if not k.startswith("tables/")} == without
    assert with_["tables/wells.csv.gz"] == (built / "wells.csv.gz").read_bytes()   # built 2026-12-02, as the golden
    assert with_["tables/wells.json"] == (built / "wells.json").read_bytes()


def test_files_txt_names_the_table_files_with_size_and_fingerprint(tmp_path):
    import hashlib

    from osd.build import write_files_list
    _fixture_build(tmp_path / "data", tmp_path)
    lines = write_files_list(tmp_path / "data").read_text().splitlines()
    for name in ("wells.csv.gz", "wells.json"):
        b = (tmp_path / "data" / "tables" / name).read_bytes()
        assert f"tables/{name}\t{len(b)}\t{hashlib.sha256(b).hexdigest()[:16]}" in lines
    assert "tables" in lines and not [ln for ln in lines if ln.startswith("stac/")]
