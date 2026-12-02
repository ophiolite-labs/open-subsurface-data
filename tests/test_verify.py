import copy
import gzip
import hashlib
import io
import json
import re
import subprocess
import urllib.error
from datetime import UTC, datetime, timedelta
from pathlib import Path

import pytest
from jsonschema import Draft202012Validator, ValidationError

from osd import paths
from osd.build import build
from osd.cli import main as cli_main
from osd.cli import status_lines
from osd.records import load_record, load_records
from osd.verifier.listings import ListingError, names_a_file, read_listing, stated_checksum
from osd.verify import (
    BROWSER_USER_AGENT,
    USER_AGENT,
    ByteBudget,
    Fetched,
    FetchError,
    Pacer,
    check_files,
    http_browser_probe,
    http_fetch,
    http_open,
    is_stale,
    level_from_checks,
    load_samples,
    paced,
    paced_probe,
    verify_all,
    verify_record,
)

NOW = datetime(2026, 10, 23, 12, 0, tzinfo=UTC)
REC = load_record(paths.RECORDS_DIR / "terranubis" / "f3-demo-2020.yaml")
BASE = "https://fixture.test/"
CHALLENGE = b"<html><head><title>Just a moment...</title></head><body>cf-chl</body></html>"


def fetch_ok(url):
    return Fetched(200, url, "text/html", 12)


def fetch_dead(url):
    return Fetched(404, url, "", 12)


class Counting:
    """A fake fetcher answering from a list, one answer per call; the last answer repeats."""

    def __init__(self, *answers):
        self.answers, self.calls = list(answers), 0

    def __call__(self, url):
        a = self.answers[min(self.calls, len(self.answers) - 1)]
        self.calls += 1
        return a if isinstance(a, Fetched) else a(url)


def timeout(url):
    return Fetched(0, url, "", 20000, error="timeout")


def dir_opener(root, calls=None):
    """Serve https://fixture.test/<path> from a local directory, in small chunks."""

    def open_(url):
        if calls is not None:
            calls.append(url)
        p = root / url[len(BASE):].split("?")[0] if url.startswith(BASE) else None
        if p is None or not p.is_file():
            raise FetchError(url, 404)
        data = p.read_bytes()
        return iter([data[i:i + 7] for i in range(0, len(data), 7)])

    return open_


def l2_fixture(tmp_path, files=None, licence="Licence text, version one."):
    files = files or {"a.sgy": b"alpha" * 100, "b.las": b"bravo" * 33, "c.csv": b"x,y\n1,2\n"}
    for name, data in files.items():
        (tmp_path / "data" / name).parent.mkdir(parents=True, exist_ok=True)
        (tmp_path / "data" / name).write_bytes(data)
    (tmp_path / "data" / "README.txt").write_text("not in the sample")
    listing = [{"path": f"data/{n}", "href": f"data/{n}"} for n in [*files, "README.txt"]]
    (tmp_path / "index.json").write_text(json.dumps({"files": listing}))
    (tmp_path / "licence.html").write_text(
        f"<html><head><script>var t={datetime.now().timestamp()}</script></head><body><p>{licence}</p></body></html>")
    rec = copy.deepcopy(REC)
    rec["origin"]["manifest_url"] = BASE + "index.json"
    rec["licence"]["url"] = BASE + "licence.html"
    return rec


SAMPLE = ["*.sgy", "*.las", "*.csv"]


def outcome(v, name):
    return next(c for c in v["checks"] if c["name"] == name)


# --- L1: reachability classes ------------------------------------------------------------

@pytest.mark.parametrize("answer,level,origin_outcome,needle", [
    (Fetched(200, "https://terranubis.com/x", "text/html", 5), "L1", "pass", "HTTP 200"),
    (Fetched(403, "https://terranubis.com/x", "text/html", 5, body=CHALLENGE), "L0", "skip",
     "blocked from this runner"),
    (Fetched(404, "https://terranubis.com/x", "", 5), "L0", "fail", "HTTP 404"),
    (Fetched(0, "https://terranubis.com/x", "", 20000, error="timeout"), "L0", "fail", "timeout"),
], ids=["ok", "blocked", "dead", "timeout"])
def test_classification_four_fetchers(answer, level, origin_outcome, needle):
    v = verify_record(REC, Counting(answer), None, now=NOW)
    c = outcome(v, "origin-reachable")
    assert (v["level"], c["outcome"]) == (level, origin_outcome)
    assert needle in c["detail"]


def test_timeout_is_retried_once():
    f = Counting(timeout)
    v = verify_record(REC, f, None, now=NOW)
    assert f.calls == 2
    assert v["origin"]["reachability"] == "dead"


def test_timeout_then_ok_is_L1():
    v = verify_record(REC, Counting(timeout, fetch_ok), None, now=NOW)
    assert v["level"] == "L1"


def test_dns_failure_is_dead_without_retry():
    f = Counting(Fetched(0, REC["origin"]["url"], "", 3, error="dns"))
    v = verify_record(REC, f, None, now=NOW)
    assert (f.calls, v["level"], v["origin"]["reachability"]) == (1, "L0", "dead")


@pytest.mark.parametrize("status", [200, 503])
def test_challenge_body_is_blocked_at_any_status(status):
    v = verify_record(REC, Counting(Fetched(status, REC["origin"]["url"], "text/html", 5, body=CHALLENGE)),
                      None, now=NOW)
    assert (v["origin"]["reachability"], v["level"]) == ("blocked", "L0")


def test_blocked_since_keeps_the_first_date():
    blocked = Counting(Fetched(403, REC["origin"]["url"], "text/html", 5))
    first = verify_record(REC, blocked, None, now=NOW - timedelta(days=9))
    second = verify_record(REC, blocked, None, now=NOW, previous=first)
    assert second["origin"]["blocked_since"] == first["checked_at"]
    assert "blocked since 2026-10-14" in outcome(second, "origin-reachable")["detail"]
    healed = verify_record(REC, fetch_ok, None, now=NOW, previous=second)
    again = verify_record(REC, blocked, None, now=NOW + timedelta(days=1), previous=healed)
    assert again["origin"]["blocked_since"] == again["checked_at"]


@pytest.mark.parametrize("status", [401, 410, 500])
def test_every_other_status_is_dead(status):
    v = verify_record(REC, Counting(Fetched(status, REC["origin"]["url"], "", 5)), None, now=NOW)
    assert (v["origin"]["reachability"], v["level"]) == ("dead", "L0")


def test_moved_host_passes_with_hint():
    v = verify_record(REC, Counting(Fetched(200, "https://elsewhere.example/x", "text/html", 5)), None, now=NOW)
    c = outcome(v, "origin-reachable")
    assert (v["origin"]["reachability"], c["outcome"]) == ("moved", "pass")
    assert "elsewhere.example" in c["detail"] and "known_issues" in c["detail"]


def test_reachable_origin_with_placeholder_outline_is_L1():
    outline = json.loads(paths.outline_path(REC["id"]).read_text())
    v = verify_record(REC, fetch_ok, outline, now=NOW)
    assert v["level"] == "L1"
    names = {c["name"]: c["outcome"] for c in v["checks"]}
    assert names["origin-reachable"] == "pass"
    assert names["outline-derived"] == "fail"  # approximate: true


def test_dead_origin_is_L0():
    v = verify_record(REC, fetch_dead, None, now=NOW)
    assert v["level"] == "L0"


# --- L2: files and licence ---------------------------------------------------------------

def test_l2_checksums_match_sha256sum(tmp_path):
    rec = l2_fixture(tmp_path)
    v = verify_record(rec, fetch_ok, None, now=NOW, opener=dir_opener(tmp_path), sample=SAMPLE)
    assert len(v["files"]) == 3
    for f in v["files"]:
        local = tmp_path / f["path"]
        expected = subprocess.run(["sha256sum", str(local)], capture_output=True, text=True,
                                  check=True).stdout.split()[0]
        assert f["sha256"] == expected
        assert f["bytes"] == local.stat().st_size
    assert outcome(v, "files-checksummed")["outcome"] == "pass"
    assert outcome(v, "licence-text-captured")["outcome"] == "pass"
    assert v["level"] == "L2"


def test_only_allow_listed_files_are_hashed(tmp_path):
    rec = l2_fixture(tmp_path)
    v = verify_record(rec, fetch_ok, None, now=NOW, opener=dir_opener(tmp_path), sample=["*.las"])
    assert [f["path"] for f in v["files"]] == ["data/b.las"]


def test_no_sample_stays_L1(tmp_path):
    rec = l2_fixture(tmp_path)
    v = verify_record(rec, fetch_ok, None, now=NOW, opener=dir_opener(tmp_path), sample=None)
    c = outcome(v, "files-checksummed")
    assert (c["outcome"], v["level"]) == ("skip", "L1")
    assert "samples.yaml" in c["detail"]


def test_sample_cut_at_byte_budget(tmp_path):
    rec = l2_fixture(tmp_path)
    budget = ByteBudget(600)  # a.sgy is 500 bytes, b.las 165: the second cannot fit
    v = verify_record(rec, fetch_ok, None, now=NOW, opener=dir_opener(tmp_path), sample=SAMPLE,
                      budget=budget)
    assert [f["path"] for f in v["files"]] == ["data/a.sgy"]
    assert "sample cut" in outcome(v, "files-checksummed")["detail"]
    assert budget.used <= 600


def test_robots_disallow_skips_l2(tmp_path):
    rec = l2_fixture(tmp_path)
    (tmp_path / "robots.txt").write_text("User-agent: *\nDisallow: /index.json\n")
    calls = []
    v = verify_record(rec, fetch_ok, None, now=NOW, opener=dir_opener(tmp_path, calls), sample=SAMPLE)
    c = outcome(v, "files-checksummed")
    assert c["outcome"] == "skip" and "robots.txt" in c["detail"]
    assert BASE + "index.json" not in calls


def test_empty_selection_fails(tmp_path):
    v = verify_record(l2_fixture(tmp_path), fetch_ok, None, now=NOW, opener=dir_opener(tmp_path), sample=["*.zip"])
    assert (outcome(v, "files-checksummed")["outcome"], v["level"]) == ("fail", "L1")
    assert "files" not in v


def test_failed_file_fetch_prevents_L2(tmp_path):
    rec = l2_fixture(tmp_path)
    (tmp_path / "data" / "b.las").unlink()
    v = verify_record(rec, fetch_ok, None, now=NOW, opener=dir_opener(tmp_path), sample=SAMPLE)
    c = outcome(v, "files-checksummed")
    assert (c["outcome"], v["level"]) == ("fail", "L1")
    assert "data/b.las" in c["detail"]


def test_failed_or_absent_licence_prevents_L2(tmp_path):
    rec = l2_fixture(tmp_path)
    (tmp_path / "licence.html").unlink()
    v = verify_record(rec, fetch_ok, None, now=NOW, opener=dir_opener(tmp_path), sample=SAMPLE)
    assert (outcome(v, "licence-text-captured")["outcome"], v["level"]) == ("fail", "L1")
    del rec["licence"]["url"]
    v = verify_record(rec, fetch_ok, None, now=NOW, opener=dir_opener(tmp_path), sample=SAMPLE)
    assert (outcome(v, "licence-text-captured")["outcome"], v["level"]) == ("skip", "L1")
    (tmp_path / "licence.html").write_bytes(CHALLENGE)
    rec["licence"]["url"] = BASE + "licence.html"
    v = verify_record(rec, fetch_ok, None, now=NOW, opener=dir_opener(tmp_path), sample=SAMPLE)
    assert (outcome(v, "licence-text-captured")["outcome"], v["level"]) == ("fail", "L1")


def test_licence_text_change_is_a_finding(tmp_path):
    rec = l2_fixture(tmp_path, licence="Licence text, version one.")
    first = verify_record(rec, fetch_ok, None, now=NOW - timedelta(days=3), opener=dir_opener(tmp_path), sample=SAMPLE)
    assert outcome(first, "licence-text-captured")["detail"].startswith("26 characters captured")
    assert first["licence_text"] == "Licence text, version one."
    l2_fixture(tmp_path, licence="Licence text, version one.")  # new script timestamp, same text
    same = verify_record(rec, fetch_ok, None, now=NOW, opener=dir_opener(tmp_path), sample=SAMPLE, previous=first)
    assert "changed" not in outcome(same, "licence-text-captured")["detail"]  # script churn ignored
    l2_fixture(tmp_path, licence="Licence text, version two.")
    second = verify_record(rec, fetch_ok, None, now=NOW, opener=dir_opener(tmp_path), sample=SAMPLE, previous=first)
    c = outcome(second, "licence-text-captured")
    assert c["outcome"] == "pass"
    assert c["detail"] == "licence text changed since 2026-10-20"
    assert second["licence_text_sha256"] != first["licence_text_sha256"]


def test_verify_all_compares_with_the_previous_run(tmp_path, monkeypatch):
    rec = l2_fixture(tmp_path)
    monkeypatch.setattr("osd.verify.load_records", lambda: {rec["id"]: rec})
    monkeypatch.setattr("osd.verify.load_samples", lambda: {rec["id"]: SAMPLE})
    out = tmp_path / "verification"
    verify_all(fetch=fetch_ok, opener=dir_opener(tmp_path), out_dir=out)
    l2_fixture(tmp_path, licence="Rewritten terms.")
    (v,) = verify_all(fetch=fetch_ok, opener=dir_opener(tmp_path), out_dir=out)
    assert outcome(v, "licence-text-captured")["detail"].startswith("licence text changed since")


# --- rate and identity -------------------------------------------------------------------

def test_pacer_waits_two_seconds_per_host():
    t, slept = [100.0], []
    p = Pacer(clock=lambda: t[0], sleep=lambda s: (slept.append(s), t.__setitem__(0, t[0] + s)))
    p.wait("https://a.example/1")
    p.done("https://a.example/1")
    t[0] += 0.5
    p.wait("https://b.example/1")  # another host: no pause
    p.done("https://b.example/1")
    p.wait("https://a.example/2")
    assert slept == [pytest.approx(1.5)]


def test_user_agent_names_the_repository():
    assert "github.com/ophiolite-labs/open-subsurface-data" in USER_AGENT


# --- schema, build, status ---------------------------------------------------------------

def schema(name):
    return Draft202012Validator(json.loads((paths.SCHEMA_DIR / name).read_text()))


def test_verification_record_matches_schema(tmp_path):
    v = verify_record(l2_fixture(tmp_path), fetch_ok, None, now=NOW, opener=dir_opener(tmp_path), sample=SAMPLE)
    assert v["level"] == "L2"
    schema("verification.schema.json").validate(v)
    for f in (timeout, Fetched(403, "https://x", "", 1, body=CHALLENGE)):
        schema("verification.schema.json").validate(verify_record(REC, Counting(f), None, now=NOW))
    cut = verify_record(l2_fixture(tmp_path), fetch_ok, None, now=NOW, opener=dir_opener(tmp_path),
                        sample=SAMPLE, budget=ByteBudget(600))
    schema("verification.schema.json").validate(cut)


def test_v1_verification_record_still_validates():
    v1 = {"record_id": "equinor/volve", "checked_at": "2026-10-23T12:00:00+00:00", "tool_version": "0.1.0",
          "level": "L1", "checks": [{"name": "origin-reachable", "level": "L1", "outcome": "pass",
                                     "detail": "HTTP 200"}],
          "origin": {"http_status": 200, "final_url": "https://x", "content_type": "text/html", "elapsed_ms": 3}}
    schema("verification.schema.json").validate(v1)


def test_samples_name_records_with_a_listing():
    recs = load_records()
    samples = load_samples()
    assert len(samples) >= 3
    for rid, globs in samples.items():
        assert recs[rid]["origin"].get("manifest_url"), rid
        if isinstance(globs, str):   # E23: a sentence saying why nothing is sampled
            assert globs.strip(), rid
        else:
            assert globs and all(isinstance(g, str) and g for g in globs), rid


def test_record_schema_has_no_tool_policy():
    assert "verification" not in schema("record.schema.json").schema["properties"]  # OSD-D11


def test_stale_after_30_days():
    assert not is_stale("2026-09-24T12:00:00+00:00", NOW)
    assert is_stale("2026-09-22T12:00:00+00:00", NOW)
    assert is_stale(None, NOW)


def test_records_json_levels_equal_status_levels(tmp_path, records_subset):
    vdir = tmp_path / "verification"
    vdir.mkdir()
    levels = {"equinor/volve": "L1", "sodir/factpages": "L2", "seg/open-data-wiki": "L0"}
    for rid, lv in levels.items():
        origin = {"reachability": "blocked", "blocked_since": "2026-10-20T00:00:00+00:00"} if lv == "L0" else {}
        (vdir / (rid.replace("/", "__") + ".json")).write_text(json.dumps(
            {"record_id": rid, "checked_at": "2026-08-01T00:00:00+00:00", "tool_version": "t",
             "level": lv, "checks": [], "origin": origin}))
    out = tmp_path / "catalog"
    recs_dir = records_subset([*levels, "terranubis/f3-demo-2020"])
    build(out, vdir, now=NOW, records_dir=recs_dir)
    published = {r["id"]: (r["level"], r["stale"], (r["blocked_since"] or "")[:10])
                 for r in json.loads((out / "records.json").read_text())["records"]}
    printed = {}
    for line in status_lines(vdir, now=NOW, records_dir=recs_dir)[1:]:
        lv, rid, *_ = line.split()
        m = re.search(r"blocked since (\S+)", line)
        printed[rid] = (lv, "stale" in line, m.group(1) if m else "")
    assert published == printed
    assert published["sodir/factpages"] == ("L2", True, "")
    assert published["seg/open-data-wiki"] == ("L0", True, "2026-10-20")
    assert published["terranubis/f3-demo-2020"] == ("L0", True, "")


def test_level_ladder_has_no_gaps():
    # L2 passing cannot lift the level over a failed L1
    checks = [{"name": "a", "level": "L1", "outcome": "fail"},
              {"name": "b", "level": "L2", "outcome": "pass"}]
    assert level_from_checks(checks) == "L0"
    checks[0]["outcome"] = "pass"
    assert level_from_checks(checks) == "L2"
    # a skipped check at a level stops the ladder there
    checks.append({"name": "c", "level": "L3", "outcome": "skip"})
    assert level_from_checks(checks) == "L2"


def test_fetch_error_message_names_the_status():
    assert "HTTP 403" in str(FetchError("https://x", 403))


def test_verify_all_never_writes_an_invalid_record(tmp_path, monkeypatch):
    monkeypatch.setattr("osd.verify.load_records", lambda: {REC["id"]: REC})
    monkeypatch.setattr("osd.verify.verify_record", lambda *a, **k: {"record_id": REC["id"], "level": "L9"})
    with pytest.raises(ValidationError):
        verify_all(fetch=fetch_ok, out_dir=tmp_path)
    assert list(tmp_path.iterdir()) == []



# --- E23: listing readers by shape ---------------------------------------------------------------

LISTINGS = paths.ROOT / "tests" / "fixtures" / "listings"


def listing(name, base):
    return read_listing((LISTINGS / name).read_bytes(), base)


def rows(lst):
    return [(e.name, e.url, e.size) for e in lst.entries]


AR = "https://datos.gob.ar/api/3/action/package_show?id=datos-de-fractura-de-pozos-adjunto-iv"
AR_ASSETS = [
    ("Datos de fractura de pozos de hidrocarburos (Adjunto IV) - Actualización diaria",
     ("http://datos.energia.gob.ar/dataset/71fa2e84-0316-4a1b-af68-7f35e41f58d7/resource/2280ad92-6ed3-403e-a095-"
      "50139863ab0d/download/datos-de-fractura-de-pozos-de-hidrocarburos-adjunto-iv-actualizacin-diaria.csv"), None),
    ("Infografía Hidrocarburos No Convencionales",
     "http://www.energia.gob.ar/contenidos/archivos/Reorganizacion/planeamiento/infografias/lamina_dneype_C_01.pdf",
     None)]
BCER = "https://geoweb-ags.bc-er.ca/arcgis/rest/services/PASR/PASR_WELL_SURFACE_STATE_PT/MapServer/0?f=json"
SGC = ("https://services1.arcgis.com/Og2nrTKe5bptW02d/arcgis/rest/services/"
       "Banco_de_Informaci%C3%B3n_Petrolera_Pozos/FeatureServer/0")
UT = "https://services.arcgis.com/ZzrwjTRez6FJiOq4/arcgis/rest/services/viewAGRC_WellData_Surf/FeatureServer/0"
EXPORT = "/query?where=1%3D1&outFields=*&f=geojson&resultRecordCount=2000"
EXPORT_NAME = "query export (geojson, at most 2000 features)"


@pytest.mark.parametrize("name,base,shape,assets,listed,excluded", [
    ("ckan-ar-energia-fractura.json", AR, "ckan", AR_ASSETS, None,
     ["https://datos.gob.ar/dataset/energia-datos-fractura-pozos-hidrocarburos-adjunto-iv"]),
    ("ckan-wa-demirs.json", "https://catalogue.data.wa.gov.au/api/3/action/package_show?id=x", "ckan",
     [("Other spatial formats", "https://dasc.dmirs.wa.gov.au/home?productAlias=WAPetroleumWells", None)], None,
     ["https://public-services.slip.wa.gov.au/public/services/SLIP_Public_Services/Industry_and_Mining_WFS/MapServer/WFSServer",
      "https://public-services.slip.wa.gov.au/public/services/SLIP_Public_Services/Industry_and_Mining/MapServer/WMSServer",
      "https://public-services.slip.wa.gov.au/public/rest/services/SLIP_Public_Services/Industry_and_Mining/MapServer/13"]),
    ("socrata-anh.json", "https://www.datos.gov.co/api/views/fdvb-hsrf.json", "socrata",
     [("rows.csv", "https://www.datos.gov.co/api/views/fdvb-hsrf/rows.csv?accessType=DOWNLOAD", None)], "2026-06-02",
     ["https://www.datos.gov.co/api/views/fdvb-hsrf.json"]),
    ("datagovtw-cpc.json", "https://data.gov.tw/api/v2/rest/dataset/62919", "data.gov.tw",
     [("探採研究所台灣陸域鑽井位置.csv", "https://www3.cpc.com.tw/opendata_f00/探採研究所台灣陸域鑽井位置.csv", None)], None,
     ["https://data.gov.tw/license"]),
    ("arcgis-mapserver-bcer.json", BCER, "arcgis-layer",
     [(EXPORT_NAME, BCER.split("?")[0] + EXPORT, None)], None, [BCER]),
    ("arcgis-featureserver-sgc.html", SGC, "arcgis-layer", [(EXPORT_NAME, SGC + EXPORT, None)], "2022-10-20",
     ["http://resources.arcgis.com/en/help/arcgis-rest-api/"]),
    ("arcgis-featureserver-ut.html", UT, "arcgis-layer", [(EXPORT_NAME, UT + EXPORT, None)], "2026-10-23",
     ["http://resources.arcgis.com/en/help/arcgis-rest-api/"]),
    ("zenodo-record.json", "https://zenodo.org/api/records/14534965", "zenodo",
     [("Kietavainen_etal_VOC_data.xlsx",
       "https://zenodo.org/api/records/14534965/files/Kietavainen_etal_VOC_data.xlsx/content", 27237),
      ("Kietavainen_etal_VOC_supplementary_table_1.xlsx",
       "https://zenodo.org/api/records/14534965/files/Kietavainen_etal_VOC_supplementary_table_1.xlsx/content", 24059)],
     None, ["https://zenodo.org/records/14534965"]),
    ("figshare-article.json", "https://api.figshare.com/v2/articles/1000001", "figshare",
     [("well_logs.las", "https://ndownloader.figshare.com/files/2000001", 51234),
      ("survey.sgy", "https://ndownloader.figshare.com/files/2000002", 7340032)], None,
     ["https://example.org/landing", "https://figshare.com/articles/dataset/example/1000001"]),
    ("dataverse-geus.json", "https://dataverse.geus.dk/api/datasets/:persistentId/?persistentId=doi:10.22008/FK2/44TKZR",
     "dataverse", [("Havnsø_2020_publ_Petrel.zip", "https://dataverse.geus.dk/api/access/datafile/51691", 133117652)],
     None, ["https://doi.org/10.22008/FK2/44TKZR"]),
    ("github-release-cli.json", "https://api.github.com/repos/cli/cli/releases/latest", "github-release", None, None,
     ["https://api.github.com/repos/cli/cli/zipball/v2.103.0", "https://api.github.com/repos/cli/cli/tarball/v2.103.0",
      "https://github.com/cli/cli/releases/tag/v2.103.0"]),
    ("ak-dggs.html", "https://dggs.alaska.gov/webpubs/dggs/gmc/well_data/", "directory-index", None, None,
     ["https://dggs.alaska.gov/webpubs/dggs/gmc/"]),
], ids=lambda x: x if isinstance(x, str) and x.endswith((".json", ".html")) else "")
def test_reader_selects_assets_only(name, base, shape, assets, listed, excluded):
    lst = listing(name, base)
    assert lst.shape == shape
    if assets is not None:
        assert rows(lst) == assets
    assert lst.listed_at == listed
    urls = {e.url for e in lst.entries}
    assert not urls & set(excluded)


def test_reader_release_and_index_counts():
    gh = listing("github-release-cli.json", "https://api.github.com/repos/cli/cli/releases/latest")
    assert len(gh.entries) == 22
    assert (gh.entries[0].name, gh.entries[0].size, gh.entries[0].checksum) == (
        "gh_2.103.0_checksums.txt", 1971,
        {"algorithm": "sha256", "digest": "075bb954e2b113d0d2ac788d318b516280cb87103e601e788c34f3557acb15df"})
    ak = listing("ak-dggs.html", "https://dggs.alaska.gov/webpubs/dggs/gmc/well_data/")
    assert len(ak.entries) == 105 and all(e.name.endswith(".zip") for e in ak.entries)
    assert ("BadamiUnitB1-11A[5002922829].zip",
            "https://dggs.alaska.gov/webpubs/dggs/gmc/well_data/BadamiUnitB1-11A%5B5002922829%5D.zip", None) in rows(ak)


def test_reader_html_encodes_hrefs_a_request_cannot_carry():
    """E65: OpenEI GDR links its files with spaces in the href; the entry keeps the name as written and
    its URL is percent-encoded, so the hasher can request it (urllib refuses a space)."""
    gdr = listing("gdr-submission-1144.html", "https://gdr.openei.org/submissions/1144")
    assert gdr.shape == "html"
    files = [(e.name, e.url) for e in gdr.entries if "/files/1144/" in e.url]
    assert files == [("/files/1144/FORGE_3D_gravity (1).zip",
                      "https://gdr.openei.org/files/1144/FORGE_3D_gravity%20(1).zip"),
                     ("/files/1144/README (1).txt",
                      "https://gdr.openei.org/files/1144/README%20(1).txt")]
    assert all(" " not in e.url for e in gdr.entries)
    ak = listing("ak-dggs.html", "https://dggs.alaska.gov/webpubs/dggs/gmc/well_data/")
    assert ak.entries[0].url.startswith("https://dggs.alaska.gov/") and "%25" not in "".join(e.url for e in ak.entries)


@pytest.mark.parametrize("name,base,shape", [
    ("ckan-gsq.json", "https://www.data.qld.gov.au/api/3/action/package_show?id=ds000005", "ckan"),
    ("danegovpl-cbdg.json", "https://api.dane.gov.pl/1.4/datasets/677/resources", "json:api"),
    ("datacite-egg.json", "https://api.datacite.org/dois/10.4121/uuid:916c86cd-3558-4672-829a-105c62985ab2", "datacite"),
    ("jamstec-cruises.json", "https://www.jamstec.go.jp/obsmcs_db/e/survey/db/list_cruise.json", "json"),
])
def test_reader_names_no_files(name, base, shape):
    lst = listing(name, base)
    assert (lst.shape, lst.entries) == (shape, [])


def test_reader_is_chosen_by_shape_not_host():
    for name, base in [("ckan-ar-energia-fractura.json", AR), ("socrata-anh.json", "https://www.datos.gov.co/x"),
                       ("arcgis-featureserver-ut.html", UT), ("zenodo-record.json", "https://zenodo.org/api/x")]:
        mine, other = listing(name, base), listing(name, "https://another.test/listing")
        assert mine.shape == other.shape != "json"
    assert rows(listing("ckan-ar-energia-fractura.json", "https://another.test/l")) == AR_ASSETS


@pytest.mark.parametrize("body,needle", [
    (b'{"help": "x", "success": false, "error": {"message": "Not found", "__type": "Not Found Error"}}', "Not found"),
    (b'{"error": {"code": 400, "message": "Invalid URL", "details": []}}', "Invalid URL"),
])
def test_error_bodies_are_not_listings(body, needle):
    with pytest.raises(ListingError, match=f"error response: {needle}"):
        read_listing(body, BASE)


def test_unrecognised_listing_names_content_type_and_first_bytes():
    with pytest.raises(ListingError) as e:
        read_listing(b"\x89PNG\r\n\x1a\n\x00\x00\x00\rIHDR", BASE, "image/png")
    assert str(e.value).startswith("listing format not recognised (content type image/png, first bytes '\\x89PNG")
    assert read_listing(b"a.csv\n# note\nb.csv\n", BASE, "text/plain").shape == "text"  # text lines still read


# --- E23: publisher checksums -------------------------------------------------------------------

class MapOpener:
    """Serve URLs from a dict (bytes, in 7-byte chunks); every URL asked for is recorded."""

    def __init__(self, files, content_type=""):
        self.files, self.calls, self.content_type = files, [], content_type

    def __call__(self, url):
        self.calls.append(url)
        if url not in self.files:
            raise FetchError(url, 404)
        data = self.files[url]
        return iter([data[i:i + 7] for i in range(0, len(data), 7)])


DATA = b"well,x,y\nA-1,1,2\n" * 40
LICENCE = b"<html><body><p>Free to use with attribution.</p></body></html>"


def ckan(resources):
    return json.dumps({"success": True, "result": {"resources": resources}}).encode()


def checked(hash_value, data=DATA, sample=("*.csv",)):
    rec = copy.deepcopy(REC)
    rec["origin"]["manifest_url"] = BASE + "package"
    rec["licence"]["url"] = BASE + "licence.html"
    files = {BASE + "package": ckan([{"name": "wells.csv", "url": BASE + "wells.csv", "format": "CSV",
                                      "hash": hash_value}]),
             BASE + "wells.csv": data, BASE + "licence.html": LICENCE}
    v = verify_record(rec, fetch_ok, None, now=NOW, opener=MapOpener(files), sample=list(sample))
    schema("verification.schema.json").validate(v)
    return v


MD5 = hashlib.md5(DATA).hexdigest()
SHA256 = hashlib.sha256(DATA).hexdigest()


@pytest.mark.parametrize("stated,outcome_,level,expect", [
    (f"md5:{MD5}", "pass", "L2", {"publisher_checksum": {"algorithm": "md5", "digest": MD5}, "compared": True}),
    ("md5:" + "0" * 32, "fail", "L1", {"publisher_checksum": {"algorithm": "md5", "digest": "0" * 32}, "compared": True}),
    ("", "pass", "L2", {}),
    ("md5:not-a-digest", "pass", "L2", {"publisher_checksum": {"algorithm": "md5", "digest": "not-a-digest"},
                                        "compared": False}),
    (f"crc32:{MD5[:8]}", "pass", "L2", {"publisher_checksum": {"algorithm": "crc32", "digest": MD5[:8]},
                                        "compared": False}),
], ids=["match", "mismatch", "absent", "malformed", "unsupported"])
def test_publisher_checksum(stated, outcome_, level, expect):
    v = checked(stated)
    c = outcome(v, "files-checksummed")
    (f,) = v["files"]
    assert f == {"path": "wells.csv", "url": BASE + "wells.csv", "bytes": len(DATA), "sha256": SHA256, **expect}
    assert (c["outcome"], v["level"]) == (outcome_, level)
    if outcome_ == "fail":
        assert c["detail"] == f"publisher checksum mismatch: wells.csv: publisher md5 {'0' * 32}, computed {MD5}"
    elif expect.get("compared"):
        assert "publisher checksums match for 1 of 1" in c["detail"]
    else:
        assert "publisher checksums" not in c["detail"]


@pytest.mark.parametrize("stated", [
    hashlib.sha1(DATA).hexdigest(),                       # bare hex, 40 digits: sha1
    {"type": "SHA-256", "value": SHA256.upper()},          # Dataverse form, upper case
    "sha256:" + SHA256,                                    # GitHub release digest form
    {"algorithm": "MD5", "digest": MD5},
])
def test_publisher_checksum_algorithms(stated):
    v = checked(stated)
    assert (v["files"][0]["compared"], v["level"]) == (True, "L2")
    bad = checked(stated, data=DATA + b"tampered")
    assert (outcome(bad, "files-checksummed")["outcome"], bad["level"]) == ("fail", "L1")


def test_stated_checksum_forms():
    assert stated_checksum("md5:ABC") == {"algorithm": "md5", "digest": "ABC"}
    assert stated_checksum({"type": "MD5", "value": "x"}) == {"algorithm": "MD5", "digest": "x"}
    assert stated_checksum("a" * 32) == {"algorithm": "md5", "digest": "a" * 32}
    assert stated_checksum("a" * 64) == {"algorithm": "sha256", "digest": "a" * 64}
    assert stated_checksum("zz-top") == {"algorithm": "unstated", "digest": "zz-top"}
    assert stated_checksum("") is None and stated_checksum(None) is None


# --- E23: generated exports ----------------------------------------------------------------------

LAYER = json.dumps({"type": "Feature Layer", "maxRecordCount": 2000, "fields": [],
                    "editingInfo": {"lastEditDate": 1761213703000}}).encode()


def exported(body, max_records=2000):
    rec = copy.deepcopy(REC)
    rec["origin"]["manifest_url"] = BASE + "svc/0?f=json"
    rec["licence"]["url"] = BASE + "licence.html"
    layer = LAYER.replace(b"2000", str(max_records).encode())
    url = BASE + f"svc/0/query?where=1%3D1&outFields=*&f=geojson&resultRecordCount={max_records}"
    op = MapOpener({BASE + "svc/0?f=json": layer, url: body, BASE + "licence.html": LICENCE})
    v = verify_record(rec, fetch_ok, None, now=NOW, opener=op, sample=["*"])
    schema("verification.schema.json").validate(v)
    return v, op


GEOJSON = b'{"type":"FeatureCollection","features":[{"type":"Feature","geometry":null,"properties":{"a":1}}]'


def test_truncated_export_is_partial_never_a_file():
    v, _ = exported(GEOJSON + b',"properties":{"exceededTransferLimit" : true}}')
    assert "files" not in v
    (p,) = v["partial_exports"]
    assert (p["partial"], p["path"]) == (True, "query export (geojson, at most 2000 features)")
    c = outcome(v, "files-checksummed")
    assert (c["outcome"], v["level"]) == ("skip", "L1")
    assert "export truncated by the server (exceededTransferLimit)" in c["detail"]


def test_complete_export_is_a_file():
    v, _ = exported(GEOJSON + b',"properties":{"exceededTransferLimit":false}}')
    assert "partial_exports" not in v and v["level"] == "L2"
    assert v["files"][0]["sha256"] == hashlib.sha256(GEOJSON + b',"properties":{"exceededTransferLimit":false}}').hexdigest()


def test_arcgis_export_is_bounded_by_max_record_count():
    v, op = exported(GEOJSON + b"}", max_records=750)
    assert BASE + "svc/0/query?where=1%3D1&outFields=*&f=geojson&resultRecordCount=750" in op.calls
    assert v["level"] == "L2"


def test_listing_date_in_coverage():
    v, _ = exported(GEOJSON + b"}")
    assert outcome(v, "files-checksummed")["detail"].endswith("; listing dated 2025-10-23")


# --- E23: policy coverage and reasons ------------------------------------------------------------

def test_every_manifest_url_record_has_a_sample_policy():
    samples = load_samples()
    missing = sorted(rid for rid, r in load_records().items() if r["origin"].get("manifest_url") and rid not in samples)
    assert missing == []
    assert len(samples) >= 23


def test_unsampled_sentence_is_the_reason(tmp_path):
    v = verify_record(l2_fixture(tmp_path), fetch_ok, None, now=NOW, opener=dir_opener(tmp_path),
                      sample="the listing is a search result with no file addresses")
    c = outcome(v, "files-checksummed")
    assert (c["outcome"], c["detail"]) == ("skip", ("nothing to sample (verifier/samples.yaml): the listing is a "
                                                    "search result with no file addresses"))


def cause(tmp_path, kind):
    rec = l2_fixture(tmp_path)
    opener, sample = dir_opener(tmp_path), SAMPLE
    if kind == "no-manifest":
        del rec["origin"]["manifest_url"]
    elif kind == "unrecognised":
        (tmp_path / "index.json").write_bytes(b"PK\x03\x04\x00\x00binary zip")
    elif kind == "robots":
        (tmp_path / "robots.txt").write_text("User-agent: *\nDisallow: /index.json\n")
    elif kind == "budget":
        (tmp_path / "index.json").write_text(json.dumps([{"name": "big.sgy", "url": "data/a.sgy", "size": 10**12}]))
    elif kind == "no-sample":
        sample = None
    elif kind == "no-match":
        sample = ["*.zip"]
    elif kind == "licence-404":
        (tmp_path / "licence.html").unlink()
    return verify_record(rec, fetch_ok, None, now=NOW, opener=opener, sample=sample)


REASONS = {
    "no-manifest": ("files-checksummed", "no origin.manifest_url"),
    "unrecognised": ("files-checksummed", "listing format not recognised (content type not stated, first bytes 'PK\\x03\\x04"),
    "robots": ("files-checksummed", "robots.txt disallows the listing https://fixture.test/index.json"),
    "budget": ("files-checksummed", "sample would exceed the run budget (1000000000000 bytes listed for big.sgy"),
    "no-sample": ("files-checksummed", "no sample for this record in verifier/samples.yaml"),
    "no-match": ("files-checksummed", "no entry of the listing (4 entries, json) matches the sample"),
    "licence-404": ("licence-text-captured", "licence page https://fixture.test/licence.html answered HTTP 404"),
}


@pytest.mark.parametrize("kind", list(REASONS))
def test_l2_reason_texts(tmp_path, kind):
    v = cause(tmp_path, kind)
    name, text = REASONS[kind]
    assert v["level"] == "L1"
    assert outcome(v, name)["detail"].startswith(text)


def test_status_prints_each_records_own_reason(tmp_path):
    vdir = tmp_path / "verification"
    vdir.mkdir()
    picks = {"equinor/volve": "no-match", "sodir/factpages": "licence-404", "opm/norne": "unrecognised",
             "nlog/nlog": None}
    for i, (rid, kind) in enumerate(picks.items()):
        d = tmp_path / f"r{i}"
        d.mkdir()
        v = cause(d, kind) if kind else verify_record(l2_fixture(d), fetch_ok, None, now=NOW,
                                                      opener=dir_opener(d), sample=SAMPLE)
        v["record_id"] = rid
        (vdir / (rid.replace("/", "__") + ".json")).write_text(json.dumps(v))
    lines = {line.split()[1]: line for line in status_lines(vdir, now=NOW)[1:]}
    assert status_lines(vdir, now=NOW)[0].endswith(" reason")
    for rid, kind in picks.items():
        if kind is None:
            assert lines[rid].split()[0] == "L2" and "files-checksummed" not in lines[rid]
            continue
        name, text = REASONS[kind]
        assert f"{name}: {text}" in lines[rid], rid
        for other in set(picks.values()) - {kind, None}:
            assert REASONS[other][1] not in lines[rid]
    assert lines["seg/open-data-wiki"].endswith(" never verified")


# --- E23: guards ---------------------------------------------------------------------------------

def test_cut_sample_leaves_no_partial_file(tmp_path):
    budget = ByteBudget(600)  # a.sgy is 500 bytes; b.las crosses the budget mid-stream
    v = verify_record(l2_fixture(tmp_path), fetch_ok, None, now=NOW, opener=dir_opener(tmp_path), sample=SAMPLE,
                      budget=budget)
    assert [f["path"] for f in v["files"]] == ["data/a.sgy"] and "partial_exports" not in v
    assert "data/b.las abandoned mid-stream and not recorded; 1 of 3 files hashed" in outcome(v, "files-checksummed")["detail"]


def test_record_share_of_the_run_budget(tmp_path, monkeypatch):
    monkeypatch.setattr("osd.verify.RECORD_SAMPLE_BYTES", 600)
    run = ByteBudget()
    v = verify_record(l2_fixture(tmp_path), fetch_ok, None, now=NOW, opener=dir_opener(tmp_path), sample=SAMPLE,
                      budget=run)
    assert [f["path"] for f in v["files"]] == ["data/a.sgy"]
    assert run.used <= 600 and run.remaining > 10**9   # the next record still has the rest of the run


def test_sample_and_inventory_share_one_budget(tmp_path, monkeypatch):
    monkeypatch.setattr("osd.verify.RECORD_SAMPLE_BYTES", 600)
    v = verify_record(l2_fixture(tmp_path), fetch_ok, None, now=NOW, opener=dir_opener(tmp_path), sample=["*.sgy"],
                      budget=ByteBudget(), mirror_rule=["data/*"])
    assert [f["path"] for f in v["files"]] == ["data/a.sgy"]
    assert v["inventory"]["coverage"] == "partial"


def test_unreadable_robots_is_not_called_a_disallow(tmp_path):
    rec = l2_fixture(tmp_path)
    inner = dir_opener(tmp_path)

    def opener(url):
        if url.endswith("/robots.txt"):
            raise FetchError(url, 503)
        return inner(url)

    c = outcome(verify_record(rec, fetch_ok, None, now=NOW, opener=opener, sample=SAMPLE), "files-checksummed")
    assert (c["outcome"], c["detail"]) == ("skip", ("robots.txt unreadable (HTTP 503), treated as disallow (RFC 9309 "
                                                    "section 2.3.1.4): the listing https://fixture.test/index.json not fetched"))


def test_robots_disallow_never_fetches_the_listing(tmp_path):
    rec = l2_fixture(tmp_path)
    (tmp_path / "robots.txt").write_text("User-agent: *\nDisallow: /index.json\n")
    calls = []
    verify_record(rec, fetch_ok, None, now=NOW, opener=dir_opener(tmp_path, calls), sample=SAMPLE,
                  mirror_rule=["data/*"])
    assert BASE + "robots.txt" in calls and BASE + "index.json" not in calls


# --- E23: verification/4 compatibility -----------------------------------------------------------

FROZEN_3 = paths.ROOT / "tests" / "fixtures" / "schema" / "verification-3.schema.json"


def test_verification_4_identity():
    assert schema("verification.schema.json").schema["$id"] == "https://open-subsurface-data.org/schema/verification/7"   # E38 /6, E40 /7


def test_frozen_3_is_main_085a7de():
    assert hashlib.sha256(FROZEN_3.read_bytes()).hexdigest() == (
        "61a18c30a92a78fc816f0615db12e75e5a92480ef8c80a8cce6286caae1562d9")
    assert json.loads(FROZEN_3.read_text())["$id"].endswith("/verification/3")


def test_stored_3_results_validate_against_4():
    with gzip.open(paths.ROOT / "tests" / "fixtures" / "verification" / "stored-3.jsonl.gz", "rt") as fh:
        docs = [json.loads(line) for line in fh]
    v3 = Draft202012Validator(json.loads(FROZEN_3.read_text()))
    v4 = schema("verification.schema.json")
    assert len(docs) == 96
    for d in docs:
        v3.validate(d)
        v4.validate(d)


def test_fixture_verifications_validate_against_4():
    fx = paths.ROOT / "tests" / "fixtures"   # E127's fidelity input and E07's Norne verification
    for p in (fx / "fidelity" / "verification" / "acme__two-wells.json", fx / "mirror" / "verification-2-norne.json"):
        schema("verification.schema.json").validate(json.loads(p.read_text()))


def test_inventory_keeps_e07_meaning():
    assert (schema("verification.schema.json").schema["properties"]["inventory"]
            == json.loads(FROZEN_3.read_text())["properties"]["inventory"])


def test_partial_exports_stay_out_of_files():
    base = {"record_id": "a/b", "checked_at": "2026-10-23T12:00:00+00:00", "tool_version": "t", "level": "L1",
            "checks": []}
    f = {"path": "x", "bytes": 1, "sha256": "0" * 64}
    s = schema("verification.schema.json")
    s.validate({**base, "partial_exports": [{**f, "partial": True}]})
    with pytest.raises(ValidationError):
        s.validate({**base, "files": [{**f, "partial": True}]})
    with pytest.raises(ValidationError):
        s.validate({**base, "partial_exports": [f]})


# --- H1: publishers that hide from the verifier (OSD-D20) ---------------------------------------

ORIGIN = REC["origin"]["url"]
HIDDEN = "answers a browser, not the verifier (HTTP {} to osd-verifier, HTTP {} to a browser agent)"


class Browser:
    """A fake browser probe: one answer, every URL asked recorded."""

    def __init__(self, status=200, final=None):
        self.status, self.final, self.calls = status, final, []

    def __call__(self, url):
        self.calls.append(url)
        return self.status, self.final or url


def test_503_then_200_is_L1_without_browser_probe():
    # mutation: the browser asked before the retry (on the first 5xx) -> a browser call recorded
    b, f = Browser(), Counting(Fetched(503, ORIGIN, "", 5), Fetched(200, ORIGIN, "text/html", 5))
    v = verify_record(REC, f, None, now=NOW, browser_probe=b)
    assert (v["level"], v["origin"]["reachability"], f.calls, b.calls) == ("L1", "ok", 2, [])


@pytest.mark.parametrize("status", [404, 410, 500, 503])
def test_terminal_dead_answering_a_browser_is_blocked(status):
    # mutation: the browser's answer not consulted -> dead, an origin-dead issue for a live publisher
    b, f = Browser(200), Counting(Fetched(status, ORIGIN, "text/html", 5))
    v = verify_record(REC, f, None, now=NOW, browser_probe=b)
    c = outcome(v, "origin-reachable")
    assert (f.calls, b.calls) == (2 if status >= 500 else 1, [ORIGIN])  # after the retry, once
    assert (v["origin"]["reachability"], v["level"], c["outcome"]) == ("blocked", "L0", "skip")
    assert v["origin"]["http_status"] == status  # the verifier's answer; the browser's is in the detail
    assert c["detail"] == HIDDEN.format(status, 200) + "; blocked since 2026-10-23"


@pytest.mark.parametrize("answer,reach", [
    (Fetched(401, ORIGIN, "", 5), "dead"),
    (Fetched(400, ORIGIN, "", 5), "dead"),
    (Fetched(0, ORIGIN, "", 20000, error="timeout"), "dead"),
    (Fetched(0, ORIGIN, "", 3, error="dns"), "dead"),
    (Fetched(403, ORIGIN, "text/html", 5), "blocked"),
    (Fetched(429, ORIGIN, "text/html", 5), "blocked"),
    (Fetched(200, ORIGIN, "text/html", 5), "ok"),
    (Fetched(302, ORIGIN, "text/html", 5), "ok"),
], ids=["401", "400", "timeout", "dns", "403", "429", "200", "302"])
def test_browser_probe_only_after_404_410_5xx(answer, reach):
    # mutation: the browser asked after every dead answer -> 401, 400, timeout and dns call it
    b = Browser(200)
    v = verify_record(REC, Counting(answer), None, now=NOW, browser_probe=b)
    assert (b.calls, v["origin"]["reachability"]) == ([], reach)
    assert "answers a browser" not in outcome(v, "origin-reachable")["detail"]


@pytest.mark.parametrize("answer", [0, 404, 403, 301, 500], ids=["no-answer", "404", "403", "301", "500"])
def test_browser_failure_leaves_dead(answer):
    # mutation: any browser answer below 400 accepted -> an unfollowed 301 calls the origin blocked
    b = Browser(answer)
    v = verify_record(REC, Counting(Fetched(404, ORIGIN, "", 5)), None, now=NOW, browser_probe=b)
    c = outcome(v, "origin-reachable")
    assert b.calls == [ORIGIN]
    assert (v["origin"]["reachability"], v["level"], c["outcome"], c["detail"]) == (
        "dead", "L0", "fail", f"HTTP 404 from {ORIGIN}")


def test_browser_redirect_to_2xx_counts():
    # mutation: the browser's final URL required on the origin's host -> a redirected 200 left dead
    b = Browser(200, "https://www.elsewhere.example/landing?x=1")
    v = verify_record(REC, Counting(Fetched(410, ORIGIN, "", 5)), None, now=NOW, browser_probe=b)
    assert v["origin"]["reachability"] == "blocked"
    assert outcome(v, "origin-reachable")["detail"].startswith(HIDDEN.format(410, 200))


def test_challenge_after_404_is_blocked_without_browser_probe():
    # mutation: the browser asked before the challenge test -> the challenge detail replaced
    b = Browser(200)
    v = verify_record(REC, Counting(Fetched(404, ORIGIN, "text/html", 5, body=CHALLENGE)), None, now=NOW,
                      browser_probe=b)
    assert (b.calls, v["origin"]["reachability"]) == ([], "blocked")
    assert outcome(v, "origin-reachable")["detail"].startswith(
        f"blocked from this runner (challenge page, HTTP 404 from {ORIGIN})")


class Unread:
    """A response (or an error's body) whose read raises: proof that nobody read it."""

    def __init__(self, status=200, url=ORIGIN, data=None):
        self.status, self.url, self.data, self.closed = status, url, data, False
        self.headers = {"Content-Type": "text/html"}

    def geturl(self):
        return self.url

    def read(self, *_):
        if self.data is None:
            raise AssertionError("the browser probe read a body")
        out, self.data = self.data, b""
        return out

    def close(self):
        self.closed = True

    def __enter__(self):
        return self

    def __exit__(self, *_):
        self.close()


def test_browser_probe_never_reads_a_body(monkeypatch):
    # mutation: the probe reads its response (resp.read()) -> AssertionError from the body
    sent, answers = [], iter([
        Unread(200, "https://elsewhere.example/landing"),
        urllib.error.HTTPError(ORIGIN, 404, "Not Found", {}, Unread()),
        urllib.error.URLError(TimeoutError("timed out"))])

    def urlopen(req, timeout=None):
        sent.append((req.full_url, req.get_header("User-agent")))
        a = next(answers)
        if isinstance(a, Exception):
            raise a
        return a

    monkeypatch.setattr("urllib.request.urlopen", urlopen)
    assert http_browser_probe(ORIGIN) == (200, "https://elsewhere.example/landing")
    assert http_browser_probe(ORIGIN) == (404, ORIGIN)
    assert http_browser_probe(ORIGIN) == (0, ORIGIN)
    assert sent == [(ORIGIN, BROWSER_USER_AGENT)] * 3


def test_browser_agent_only_on_the_origin_request(tmp_path, monkeypatch):
    # mutation: the opener (listings, licence, files) sends BROWSER_USER_AGENT -> the log shows it
    rec = l2_fixture(tmp_path)
    log = []

    def urlopen(req, timeout=None):
        url, agent = req.full_url, req.get_header("User-agent")
        log.append((url, agent))
        if url == ORIGIN:
            if agent == BROWSER_USER_AGENT:
                return Unread(200, url)
            raise urllib.error.HTTPError(url, 404, "Not Found", {}, io.BytesIO(b"not here"))
        p = tmp_path / url[len(BASE):].split("?")[0]
        if not url.startswith(BASE) or not p.is_file():
            raise urllib.error.HTTPError(url, 404, "Not Found", {}, io.BytesIO(b""))
        return Unread(200, url, p.read_bytes())

    monkeypatch.setattr("urllib.request.urlopen", urlopen)
    v = verify_record(rec, http_fetch, None, now=NOW, opener=http_open, sample=SAMPLE,
                      browser_probe=http_browser_probe)
    assert v["origin"]["reachability"] == "blocked"
    assert [u for u, a in log if a == BROWSER_USER_AGENT] == [ORIGIN]
    assert {a for u, a in log if (u, a) != (ORIGIN, BROWSER_USER_AGENT)} == {USER_AGENT}
    read = [u for u, _ in log]
    assert BASE + "index.json" in read and BASE + "licence.html" in read and BASE + "data/a.sgy" in read


def test_browser_probe_is_paced():
    # mutation: the browser probe unpaced -> no pause after the verifier's own request to the host
    t, slept = [100.0], []
    pacer = Pacer(clock=lambda: t[0], sleep=lambda s: (slept.append(s), t.__setitem__(0, t[0] + s)))
    fetch, _ = paced(lambda u: Fetched(404, u, "", 5), lambda u: iter([]), pacer)
    v = verify_record(REC, fetch, None, now=NOW, browser_probe=paced_probe(lambda u: (200, u), pacer))
    assert v["origin"]["reachability"] == "blocked" and slept == [pytest.approx(2.0)]


def hidden_result():
    return verify_record(REC, Counting(Fetched(404, ORIGIN, "", 5)), None, now=NOW, browser_probe=Browser(200))


def test_cli_verify_prints_the_origin_detail(monkeypatch, capsys):
    # mutation: the origin check's detail dropped from the verify line -> only "HTTP 404" printed
    monkeypatch.setattr("osd.cli.verify_all", lambda **_: [hidden_result()])
    assert cli_main(["verify"]) == 0
    line = capsys.readouterr().out.splitlines()[0]
    assert line.startswith(f"  L0  {REC['id']}  (origin blocked HTTP 404: {HIDDEN.format(404, 200)}")


def test_status_reason_names_why_blocked(tmp_path):
    # mutation: the blocked branch removed from l2_reason -> the reason names an L2 skip instead
    vdir = tmp_path / "verification"
    vdir.mkdir()
    (vdir / (REC["id"].replace("/", "__") + ".json")).write_text(json.dumps(hidden_result()))
    (line,) = [x for x in status_lines(vdir, now=NOW) if x.split()[1] == REC["id"]]
    assert line.endswith(f"origin-reachable: {HIDDEN.format(404, 200)}; blocked since 2026-10-23")


# --- H1 design 8: a manifest_url that is itself the file ---------------------------------------

CSV = b"well,url\nA-1,https://elsewhere.example/a.sgy\nB-2,https://elsewhere.example/b.sgy\n" * 20
MANIFEST = BASE + "exports/wells.csv"


class Stream:
    """One response: its chunks and the headers check_files reads; how often it was iterated."""

    def __init__(self, data, content_type="", disposition="", length=None):
        self.data, self.content_type, self.content_disposition = data, content_type, disposition
        self.content_length, self.iterated = length, 0

    def __iter__(self):
        self.iterated += 1
        yield from (self.data[i:i + 7] for i in range(0, len(self.data), 7))


def served(**headers):
    calls = []

    def open_(url):
        calls.append(url)
        if url == MANIFEST:
            return Stream(CSV, **headers)
        raise FetchError(url, 404)  # robots.txt: none, everything allowed
    return open_, calls


def manifest_record():
    rec = copy.deepcopy(REC)
    rec["origin"]["manifest_url"] = MANIFEST
    return rec


@pytest.mark.parametrize("headers,sample", [
    ({"content_type": "application/zip"}, ["*"]),
    ({"content_type": "application/json", "disposition": 'attachment; filename="wells.csv"'}, ["*.csv"]),
    ({}, {"file": True}),
], ids=["content-type", "attachment", "file-flag"])
def test_file_manifest_is_the_one_entry(headers, sample):
    # mutations: each rule removed (content type, attachment, file: true) -> the CSV read as a listing
    opener, _ = served(**headers)
    c, files, _ = check_files(manifest_record(), sample, opener, ByteBudget())
    assert c["outcome"] == "pass" and "the manifest_url is the file itself" in c["detail"]
    assert files == [{"path": "wells.csv", "url": MANIFEST, "bytes": len(CSV), "sha256": hashlib.sha256(CSV).hexdigest()}]


def test_csv_manifest_is_a_file_not_a_url_list():
    # mutation: "CSV rows read as URLs" (text/csv treated as a listing type) -> the rows' URLs listed
    assert names_a_file("text/csv; charset=utf-8") and names_a_file("application/octet-stream")
    assert not any(names_a_file(t) for t in ("", "text/html; charset=utf-8", "application/json", "text/plain",
                                             "application/geo+json", "application/rss+xml", "text/xml"))
    opener, calls = served(content_type="text/csv; charset=utf-8")
    c, files, _ = check_files(manifest_record(), ["*"], opener, ByteBudget())
    assert c["outcome"] == "pass" and [f["url"] for f in files] == [MANIFEST]
    assert not any("elsewhere.example" in u for u in calls)


def test_file_manifest_is_fetched_once():
    # mutation: the manifest opened again to hash it -> two GETs of the file
    opener, calls = served(content_type="text/csv")
    check_files(manifest_record(), ["*"], opener, ByteBudget())
    assert calls.count(MANIFEST) == 1


def test_file_manifest_over_budget_is_not_hashed():
    # mutation: Content-Length ignored -> the file hashed past the record's share
    opener, _ = served(content_type="application/zip", length=10**12)
    c, files, _ = check_files(manifest_record(), ["*"], opener, ByteBudget())
    assert (c["outcome"], files) == ("skip", [])
    assert c["detail"].startswith("sample would exceed the run budget (1000000000000 bytes listed for wells.csv")


def test_samples_file_form(tmp_path):
    (tmp_path / "s.yaml").write_text("a/b: {file: true}\nc/d: {file: true, sample: ['*.zip']}\n")
    assert load_samples(tmp_path / "s.yaml") == {"a/b": {"file": True}, "c/d": {"file": True, "sample": ["*.zip"]}}
    for rid, entry in load_samples().items():  # the committed entries use the forms check_files reads
        if isinstance(entry, dict):   # E38: or {sort: <property>} for a WFS feature type
            assert set(entry) <= {"file", "sample", "sort"} and (entry.get("file") is True
                                                                 or isinstance(entry.get("sort"), str)), rid


# --- H1 design 9: robots.txt that cannot be read -----------------------------------------------

@pytest.mark.parametrize("status", [500, 503])
def test_robots_5xx_is_unreadable_and_treated_as_disallow(tmp_path, status):
    # mutation: a 5xx robots.txt allowed (or called a disallow) -> the listing fetched / wording lost
    rec, calls = l2_fixture(tmp_path), []
    inner = dir_opener(tmp_path, calls)

    def opener(url):
        if url.endswith("/robots.txt"):
            raise FetchError(url, status)
        return inner(url)

    c = outcome(verify_record(rec, fetch_ok, None, now=NOW, opener=opener, sample=SAMPLE), "files-checksummed")
    assert c["outcome"] == "skip"
    assert c["detail"] == (f"robots.txt unreadable (HTTP {status}), treated as disallow (RFC 9309 section 2.3.1.4): "
                           f"the listing {BASE}index.json not fetched")
    assert "disallows" not in c["detail"] and BASE + "index.json" not in calls


def test_robots_404_allows(tmp_path):
    # mutation: a 4xx robots.txt treated as unreadable -> no file hashed
    rec = l2_fixture(tmp_path)
    v = verify_record(rec, fetch_ok, None, now=NOW, opener=dir_opener(tmp_path), sample=SAMPLE)
    assert outcome(v, "files-checksummed")["outcome"] == "pass" and v["level"] == "L2"


# --- E41: the deposit check from custody (designs 2 and 3; acceptance 3) ------------------------

DEPOSIT_DIR = paths.ROOT / "tests" / "fixtures" / "deposits" / "f3-demo-2023"
DEED = b"<html><body><h1>Attribution-ShareAlike 3.0 Unported</h1><p>You are free to share.</p></body></html>"


def deposited_custody(tmp_path) -> Path:
    """The fixture deposit put into a local store and synced, as `osd mirror custody` writes it."""
    from osd import mirror
    s = mirror.LocalDirectory(tmp_path / "store", "https://mirror.test/")
    mirror.deposit(copy.deepcopy(REC), DEPOSIT_DIR, s, obtained="2026-10-29", by="maintainer",
                   page_url="https://terranubis.com/datainfo/F3-Demo-2023", page=DEPOSIT_DIR / "page.html",
                   licence=DEPOSIT_DIR / "licence.html", now=NOW)
    mirror.sync_custody(s, tmp_path / "custody")
    return tmp_path / "custody"


def deposits(tmp_path) -> list[dict]:
    from osd import mirror
    return mirror.deposits_of(mirror.held_custody(deposited_custody(tmp_path)), REC["id"])


def licence_opener(ok: bool):
    def open_(url):
        if ok and url == REC["licence"]["url"]:
            return iter([DEED])
        raise FetchError(url, 503)
    return open_


def verified_deposit(tmp_path, fetch=fetch_ok, licence_ok=True, held=None):
    from osd.reasons import reason
    v = verify_record(copy.deepcopy(REC), fetch, None, now=NOW, opener=licence_opener(licence_ok),
                      deposits=deposits(tmp_path) if held is None else held)
    Draft202012Validator(json.loads((paths.SCHEMA_DIR / "verification.schema.json").read_text())).validate(v)
    return v, reason(v, REC)


def test_deposit_check_lists_the_files_and_gives_L2(tmp_path):
    v, why = verified_deposit(tmp_path)
    d = outcome(v, "deposit")
    assert [f["path"] for f in d["files"]] == ["F3_Demo_2023.zip", "docs/README.txt", "wells/F02-1.las"]
    for f in d["files"]:
        assert hashlib.sha256((DEPOSIT_DIR / f["path"]).read_bytes()).hexdigest() == f["sha256"]
        assert f["key"] == f"mirror/terranubis/f3-demo-2020/{f['sha256']}/{f['path'].rsplit('/', 1)[-1]}"
    assert "files-checksummed" not in [c["name"] for c in v["checks"]]     # the skip gave way to the deposit
    assert d["licence_text_sha256"] == v["licence_text_sha256"]           # this run's capture of licence.url
    assert (d["obtained_at"], d["by"]) == ("2026-10-29T00:00:00Z", "maintainer")
    assert level_from_checks(v["checks"]) == v["level"] == "L2"
    assert why == "deposited by a maintainer from the publisher's download, 2026-10-29"


def test_deposit_without_licence_text_stays_L1(tmp_path):
    v, why = verified_deposit(tmp_path, licence_ok=False)
    assert (outcome(v, "licence-text-captured")["outcome"], v["level"]) == ("fail", "L1")
    assert outcome(v, "deposit")["licence_text_sha256"] == deposits(tmp_path)[0]["deposit"]["licence_text_sha256"]
    assert why.startswith("deposited, licence text not captured: licence page https://creativecommons.org")


@pytest.mark.parametrize("answer,level,needle", [
    (Fetched(404, "https://terranubis.com/x", "", 5), "L0", "origin-reachable: HTTP 404"),
    (Fetched(403, "https://terranubis.com/x", "text/html", 5, body=CHALLENGE), "L0", "origin-reachable: blocked"),
], ids=["dead", "blocked"])
def test_deposit_with_origin_failing_names_the_deposit(tmp_path, answer, level, needle):
    v, why = verified_deposit(tmp_path, fetch=lambda url: answer)
    assert v["level"] == level and outcome(v, "deposit")["outcome"] == "pass"
    assert why.startswith(needle) and why.endswith(
        "files deposited 2026-10-29, held in the mirror; L1 needs the origin to answer")


def test_no_custody_no_deposit_check(tmp_path):
    v, why = verified_deposit(tmp_path, held=[])
    assert "deposit" not in [c["name"] for c in v["checks"]] and v["level"] == "L1"
    assert outcome(v, "files-checksummed")["detail"] == "no origin.manifest_url"
    assert why.startswith("files-checksummed: no file address is published to us")


def test_verify_all_reads_the_custody_beside_the_results(tmp_path, monkeypatch):
    """The workflow's layout: results and custody/ in one directory; two runs, the same check."""
    out = tmp_path / "verification"
    out.mkdir()
    deposited_custody(tmp_path).rename(out / "custody")
    monkeypatch.setattr("osd.verify.load_samples", dict)
    runs = [verify_all([REC["id"]], fetch=fetch_ok, opener=licence_opener(True), out_dir=out)[0] for _ in range(2)]
    assert [v["level"] for v in runs] == ["L2", "L2"]
    assert outcome(runs[0], "deposit")["files"] == outcome(runs[1], "deposit")["files"]


def test_verifier_ignores_derived_custody(tmp_path):
    """A derived artefact is never the record's file: alone it writes no check; beside a deposit it
    is not listed and the level is the deposit's (acceptance 7)."""
    from osd import mirror
    starters = paths.ROOT / "tests" / "fixtures" / "starters"
    pack = json.loads((starters / "packs" / "terranubis__f3-demo-2020__starter.json").read_text())
    s = mirror.LocalDirectory(tmp_path / "store", "https://mirror.test/")
    mirror.put_derived(pack, copy.deepcopy(REC), starters / "artefacts" / "terranubis__f3-demo-2020__starter", s, now=NOW)
    mirror.sync_custody(s, tmp_path / "derived-only")
    held = mirror.held_custody(tmp_path / "derived-only")
    assert held and mirror.deposits_of(held, REC["id"]) == []
    v, _ = verified_deposit(tmp_path / "a", held=mirror.deposits_of(held, REC["id"]))
    assert "deposit" not in [c["name"] for c in v["checks"]] and v["level"] == "L1"
    both = mirror.held_custody(deposited_custody(tmp_path / "b")) + held
    v, why = verified_deposit(tmp_path / "c", held=mirror.deposits_of(both, REC["id"]))
    assert len(outcome(v, "deposit")["files"]) == 3 and v["level"] == "L2"
    assert why == "deposited by a maintainer from the publisher's download, 2026-10-29"


# --- E42 slice 0 (record/7): a held deposit counts as a stored input (L3) and a file (L4) ----------

F3_ZIP = "0debce3849227a20dfc7f457af6a2949d32ee705810c69fae8c48af8f531c91d"      # the fixture zip
F3_ZIP_INPUT = "86a7f4917b15b2d35c5b5770786a7cfd8c4ca3ed0ff89543c145edd14f4c3362"   # sha256 of "<F3_ZIP>  F3_Demo_2023.zip\n"
F3_PAGE = "https://terranubis.com/datainfo/F3-Demo-2023"


def deposited_files(tmp_path) -> list[dict]:
    from osd.verify import deposit_check
    return deposit_check(deposits(tmp_path), None)["files"]


def deposit_outline(digest: str, n: int = 5) -> dict:
    """An outline as Ophiolite's starter recipe writes it (starter_archive.outline): one input, named
    by the record's input name, with its digest; n derived features."""
    rid = REC["id"]
    feats = [{"type": "Feature", "geometry": {"type": "Point", "coordinates": [4.8 + i / 100, 54.8]},
              "properties": {"record_id": rid, "kind": "wellbore", "name": f"W{i}", "approximate": False,
                             "source": "test", "feature_id": f"{rid}#wellbore/W{i}", "input": "survey-archive"}}
             for i in range(n)]
    return {"type": "FeatureCollection", "licence": "CC-BY-SA-3.0",
            "inputs": {"survey-archive": {"url": F3_PAGE, "sha256": digest}}, "features": feats}


def test_the_record_names_the_deposited_archive_as_its_input():
    assert REC["inputs"] == [{"name": "survey-archive", "url": F3_PAGE, "format": "opendtect-archive", "crs": "EPSG:23031",
                              "stated": REC["inputs"][0]["stated"]}]


def test_a_deposited_zip_is_a_stored_input(tmp_path):
    from osd import outlines
    files = deposited_files(tmp_path)
    assert [f["path"] for f in files] == ["F3_Demo_2023.zip", "docs/README.txt", "wells/F02-1.las"]
    assert files[0]["sha256"] == F3_ZIP
    assert outlines.stored_inputs(REC["id"], tmp_path / "none", REC, files) == {F3_PAGE: F3_ZIP_INPUT}
    # the real deposit (custody ba6301cf…, 1 Dec 2026) gives the digest Ophiolite's outline_sums gives
    real = [{"path": "F3_Demo_2023.zip", "sha256": "ba6301cf31c700d61502e187bb479dd99835696a32dc4ac048fecd510923889a"}]
    assert outlines.stored_inputs(REC["id"], tmp_path / "none", REC, real) == {
        F3_PAGE: "23dea8d5bb3652838662246e84d7c1121ccbc1931ea6e8edd857e225c36cfdb3"}


def test_a_deposit_is_stored_only_for_one_zip_and_the_archive_format(tmp_path):
    from osd import outlines
    files = deposited_files(tmp_path)
    assert outlines.stored_inputs(REC["id"], tmp_path / "none", REC, []) == {}                       # no deposit
    two = files + [{**files[0], "path": "F3_Demo_2023b.zip"}]
    assert outlines.stored_inputs(REC["id"], tmp_path / "none", REC, two) == {}                      # two archives
    assert outlines.stored_inputs(REC["id"], tmp_path / "none", REC, files[1:]) == {}                # no archive
    segy = {**REC, "inputs": [{**REC["inputs"][0], "format": "segy"}]}
    assert outlines.stored_inputs(REC["id"], tmp_path / "none", segy, files) == {}                    # not the format
    assert outlines.stored_inputs(REC["id"], tmp_path / "none", None, files) == {}                    # no record


def test_the_deposit_gives_outline_derived(tmp_path):
    from osd import outlines
    rule = outlines.load_rules()[REC["id"]]
    assert rule == {"min_features": 5}
    stored = outlines.stored_inputs(REC["id"], tmp_path / "none", REC, deposited_files(tmp_path))
    assert outlines.check(REC, deposit_outline(F3_ZIP_INPUT), rule, stored) == (
        "pass", "5 features derived from 1 inputs, every input sha256 equal to the stored bytes (min_features 5)")
    off = F3_ZIP_INPUT[:-1] + ("0" if F3_ZIP_INPUT[-1] != "0" else "1")
    o, d = outlines.check(REC, deposit_outline(off), rule, stored)
    assert o == "fail" and d.startswith("derived from bytes that differ from the stored input " + F3_PAGE)
    assert outlines.check(REC, deposit_outline(F3_ZIP_INPUT), rule, {})[0] == "skip"
    assert outlines.check(REC, deposit_outline(F3_ZIP_INPUT, 4), rule, stored) == ("fail", "4 features, fewer than the 5 the rules record")


def test_verify_all_reaches_L3_from_the_deposit_and_fetches_no_input(tmp_path, monkeypatch):
    out, od = tmp_path / "verification", tmp_path / "outlines"
    out.mkdir(), od.mkdir()
    deposited_custody(tmp_path).rename(out / "custody")
    (od / "terranubis__f3-demo-2020.geojson").write_text(json.dumps(deposit_outline(F3_ZIP_INPUT)))
    monkeypatch.setattr("osd.verify.load_samples", dict)
    asked = []
    lic = licence_opener(True)
    def opener(url):
        asked.append(url)
        return lic(url)
    for flags in ({}, {"fetch_inputs": True}, {"derive": True}):
        [v] = verify_all([REC["id"]], fetch=fetch_ok, opener=opener, out_dir=out, outlines_dir=od,
                         inputs_dir=tmp_path / "inputs", **flags)
        assert outcome(v, "outline-derived")["outcome"] == "pass", outcome(v, "outline-derived")
        assert v["level"] == "L3"
    assert set(asked) == {REC["licence"]["url"]}          # the licence page only: no input was fetched
    assert not (tmp_path / "inputs").exists()


def deposit_fidelity(files: list[dict]) -> dict:
    doc = json.loads((paths.ROOT / "tests" / "fixtures" / "fidelity" / "fidelity.json").read_text())
    conv = doc["inputs"][0]
    doc["record"] = REC["id"]
    doc["inputs"] = [{**conv, "sha256": f["sha256"], "name": f["path"]} if f["path"].endswith(".zip")
                     else {"sha256": f["sha256"], "name": f["path"], "result": "failed", "reason": "not translated"}
                     for f in files]
    return doc


def test_a_deposit_is_a_file_the_fidelity_answers_for(tmp_path):
    from osd.verify import apply_fidelity, conversion_files
    v, _ = verified_deposit(tmp_path)
    files = deposited_files(tmp_path)
    assert "files" not in v and conversion_files(v) == files              # nothing is written into files
    out, why = apply_fidelity(REC["id"], deposit_fidelity(files), v)
    c = outcome(out, "canonical-conversion")
    assert c["outcome"] == "pass" and c["detail"].startswith("1 of 3 inputs converted to kinds well-log;")
    assert why == ["L4 needs the catalogue's own L1-L3: its own checks reach L2"]
    failed = dict(v, checks=[dict(c, outcome="fail") if c["name"] == "deposit" else c for c in v["checks"]])
    out, why = apply_fidelity(REC["id"], deposit_fidelity(files), failed)
    assert outcome(out, "canonical-conversion")["outcome"] == "fail"
    assert f"input F3_Demo_2023.zip ({F3_ZIP[:12]}…) is not a file of the latest verification" in outcome(out, "canonical-conversion")["detail"]


def test_a_passed_conversion_is_carried_while_the_deposit_is_the_same(tmp_path):
    from osd.verify import carried_conversion
    v, _ = verified_deposit(tmp_path)
    passed = {"name": "canonical-conversion", "level": "L4", "outcome": "pass", "detail": "1 of 3 inputs converted"}
    previous = dict(v, checks=v["checks"][:-1] + [passed])
    files = deposited_files(tmp_path)
    assert carried_conversion(previous, files) == passed
    changed = [dict(files[0], sha256="f" * 64)] + files[1:]
    assert carried_conversion(previous, changed)["detail"] == "the record's hashed files changed since the fidelity record; export it again"
    again = verify_record(copy.deepcopy(REC), fetch_ok, None, now=NOW, opener=licence_opener(True),
                          previous=previous, deposits=deposits(tmp_path / "again"))
    assert outcome(again, "canonical-conversion") == passed


