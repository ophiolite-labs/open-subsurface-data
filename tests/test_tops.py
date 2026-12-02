"""E59: `osd tops read <cc>`, the reader of a regulator's stratigraphy tables (src/osd/tops.py): the reading it
commits, the guards that keep the committed files, the robots record, the CLI and the network sentence. The fetcher
is injected: no network."""
import argparse
import hashlib
import json
import shutil
import urllib.error
from pathlib import Path

import pytest

from osd import tops
from osd.paths import ROOT
from osd.verifier import layers

FIX = Path(__file__).parent / "fixtures" / "tops"
DAY = "2026-12-01"


@pytest.fixture(autouse=True)
def fixa_rules(monkeypatch):
    """Sodir's rules with the fixture's source record: the reading's columns are Sodir's own."""
    monkeypatch.setitem(tops.READERS, "no", {**tops.SODIR, "source": "fixa/register", "publisher": "fixa"})


def served(**change) -> dict[str, bytes]:
    """{url: body} of the two served fixture tables; change={name: function(text) -> text}."""
    out = {}
    for name, spec in tops.SODIR["inputs"].items():
        body = (FIX / "served" / f"{name}.csv").read_bytes()
        if name in change:
            body = change[name](body.decode("utf-8-sig")).encode("utf-8")
        out[spec["url"]] = body
    return out


def getter(bodies: dict[str, bytes]):
    return lambda url: bodies[url]


def tree(d: Path) -> dict[str, bytes]:
    return {p.relative_to(d).as_posix(): p.read_bytes() for p in sorted(d.rglob("*")) if p.is_file()}


@pytest.fixture
def committed(tmp_path) -> Path:
    d = tmp_path / "tops"
    shutil.copytree(FIX / "readings", d)
    return d


# --- acceptance 2: the reader writes the fixture reading ---------------------------------------------------------

def test_the_reader_writes_the_fixture_reading(tmp_path):
    s = tops.read_to_file("no", getter(served()), DAY, tmp_path)
    assert s["status"] == "written" and s["finding"] is None and s["read"] == DAY
    assert s["after"] == {"wellbore": 17, "overview": 7} and s["wellbores"] == 10 and s["units"] == 7
    assert tree(tmp_path) == tree(FIX / "readings")


def test_the_reading_keeps_the_publishers_columns_verbatim_sorted_and_names_what_was_served(tmp_path):
    tops.read_to_file("no", getter(served()), DAY, tmp_path)
    head, first, *_ = (tmp_path / "no" / "wellbore.csv").read_text().splitlines()
    assert head == "wlbName,wlbNpdidWellbore,lsuNpdidLithoStrat,lsuName,lsuLevel,lsuTopDepth,lsuBottomDepth"
    assert first == "9/1-1,1,G3,NORDLAND GP,GROUP,90,1700"            # sorted by wellbore id, then top depth
    assert "datesyncNPD" not in (tmp_path / "no" / "overview.csv").read_text()   # the daily sync day is not kept
    doc = json.loads((tmp_path / "no" / "reading.json").read_text())
    body = served()[tops.SODIR["inputs"]["wellbore"]["url"]]
    assert doc["inputs"]["wellbore"]["sha256"] == hashlib.sha256(body).hexdigest()
    assert doc["inputs"]["wellbore"]["bytes"] == len(body) and doc["read"] == DAY
    assert doc["source"] == "fixa/register" and doc["reader"] == "no" and doc["robots"] == {}


def test_a_second_read_of_the_same_tables_changes_nothing_not_even_the_day(committed):
    before = tree(committed)
    reordered = served(wellbore=lambda t: t.splitlines()[0] + "\r\n" + "\r\n".join(reversed(t.splitlines()[1:])))
    s = tops.read_to_file("no", getter(reordered), "2026-12-09", committed)
    assert s["status"] == "unchanged" and s["read"] == DAY
    assert tree(committed) == before


def test_a_changed_top_rewrites_the_reading_with_the_day_read(committed):
    s = tops.read_to_file("no", getter(served(wellbore=lambda t: t.replace("3900,4000", "3901,4000"))), "2026-12-09",
                          committed)
    assert s["status"] == "written" and s["read"] == "2026-12-09"
    assert "9/2-2,8,F3,SLEIPNER FM,FORMATION,3901,4000" in (committed / "no" / "wellbore.csv").read_text()
    assert json.loads((committed / "no" / "reading.json").read_text())["read"] == "2026-12-09"


# --- acceptance 2: the guards ------------------------------------------------------------------------------------

def _drop_column(col):
    def f(t):
        rows = [ln.split(",") for ln in t.splitlines()]
        i = rows[0].index(col)
        return "\r\n".join(",".join(r[:i] + r[i + 1:]) for r in rows)
    return f


REFUSALS = [
    ("empty body", {"wellbore": lambda t: ""}, "wellbore: the answer is empty"),
    ("header only", {"overview": lambda t: t.splitlines()[0] + "\r\n"}, "overview: the answer has no rows"),
    ("a column missing", {"wellbore": _drop_column("lsuTopDepth")}, "wellbore: the column lsuTopDepth is missing"),
    ("shrunk by more than a fifth", {"wellbore": lambda t: "\r\n".join(t.splitlines()[:13])},
     "wellbore: 12 rows against 17 committed (more than a fifth fewer)"),
    ("a depth not a number", {"wellbore": lambda t: t.replace("3900,4000", "3900,4000 m")},
     "lsuBottomDepth is not a number: '4000 m'"),
    ("a unit without its id", {"overview": lambda t: t.replace("HUGIN FM,F1,", "HUGIN FM,,")},
     "overview: line 3 has no lsuNpdidLithoStrat"),
    ("not UTF-8", {"overview": lambda t: "\udcff"}, "overview: the answer is not UTF-8 text"),
    ("not CSV", {"wellbore": lambda t: t.replace("9/1-1,90", '9/1-1,"90', 1)}, "wellbore: the answer is not CSV"),
]


@pytest.mark.parametrize("label,change,finding", REFUSALS, ids=[r[0] for r in REFUSALS])
def test_a_refused_read_says_why_and_leaves_the_committed_reading_untouched(committed, label, change, finding):
    before = tree(committed)
    bodies = served()
    for name, f in change.items():
        url = tops.SODIR["inputs"][name]["url"]
        text = bodies[url].decode("utf-8-sig")
        bodies[url] = f(text).encode("utf-8", "surrogateescape")
    s = tops.read_to_file("no", getter(bodies), "2026-12-09", committed)
    assert s["status"] == "refused" and finding in s["finding"], s["finding"]
    assert s["read"] == DAY and s["after"] == s["before"]
    assert tree(committed) == before


def test_a_fifth_fewer_rows_is_still_taken(committed):
    keep = 17 - int(0.2 * 17)   # 14: three of 17 missing, under a fifth (3.4)
    s = tops.read_to_file("no", getter(served(wellbore=lambda t: "\r\n".join(t.splitlines()[:keep + 1]))),
                          "2026-12-09", committed)
    assert s["status"] == "written" and s["after"]["wellbore"] == keep


def test_a_first_read_of_a_tiny_table_is_not_a_shrink(tmp_path):
    s = tops.read_to_file("no", getter(served(wellbore=lambda t: "\r\n".join(t.splitlines()[:2]))), DAY, tmp_path)
    assert s["status"] == "written" and s["after"]["wellbore"] == 1


@pytest.mark.parametrize("error", [layers.Incomplete("HTTP 503 for the address"),
                                   layers.Incomplete("robots.txt does not allow the address")])
def test_no_answer_or_a_robots_refusal_is_a_refusal(committed, error):
    before = tree(committed)

    def get(url):
        raise error
    s = tops.read_to_file("no", get, "2026-12-09", committed)
    assert s["status"] == "refused" and s["finding"] == f"wellbore: {error}"
    assert tree(committed) == before


def test_no_reader_for_a_country_is_a_refusal(tmp_path):
    s = tops.read_to_file("zz", getter(served()), DAY, tmp_path)
    assert s["status"] == "refused" and "no reader for 'zz'" in s["finding"] and not any(tmp_path.iterdir())


def test_number_keeps_the_publishers_integer_and_refuses_what_is_not_a_number():
    assert tops.number("97") == 97 and type(tops.number("97")) is int
    assert tops.number("3000.5") == 3000.5 and tops.number("") is None and tops.number(" ") is None
    for bad in ("nan", "inf", "-Infinity", "1,5", "4000 m"):
        with pytest.raises(ValueError):
            tops.number(bad)


# --- the client: robots recorded, the generic name, a final 5xx refused ------------------------------------------

def test_the_client_records_robots_as_found_and_the_reading_carries_it(tmp_path):
    asked = []

    def opener(url):
        asked.append(url)
        if url.endswith("/robots.txt"):
            raise urllib.error.HTTPError(url, 404, "Not Found", {}, None)
        return served()[url]
    get = tops.http_get(opener=opener, pause=0, sleep=lambda s: None)
    s = tops.read_to_file("no", get, DAY, tmp_path)
    assert s["status"] == "written"
    assert asked[0] == "https://factpages.sodir.no/robots.txt" and len(asked) == 3   # robots once, two tables
    assert json.loads((tmp_path / "no" / "reading.json").read_text())["robots"] == {
        "https://factpages.sodir.no/robots.txt": "HTTP 404"}


def test_the_product_opener_records_each_robots_answer_with_the_generic_client_name(monkeypatch):
    import io

    from osd import areas
    sent = []

    class Answer(io.BytesIO):
        def __enter__(self):
            return self

        def __exit__(self, *a):
            return False

    def urlopen(req, timeout):
        sent.append(req.get_header("User-agent"))
        if req.full_url.endswith("/robots.txt"):
            return Answer(b"User-agent: *\nDisallow: /EPiServer/\n")
        return Answer(served()[req.full_url])
    monkeypatch.setattr("urllib.request.urlopen", urlopen)
    get = tops.http_get(pause=0, sleep=lambda s: None)
    get(tops.SODIR["inputs"]["overview"]["url"])
    want = hashlib.sha256(b"User-agent: *\nDisallow: /EPiServer/\n").hexdigest()
    assert get.robots == {"https://factpages.sodir.no/robots.txt": f"200 sha256 {want}"}
    assert set(sent) == {areas.READ_AGENT} and "@" not in areas.READ_AGENT


def test_a_final_server_error_is_a_refusal_with_its_issue_text(committed):
    def opener(url):
        if url.endswith("/robots.txt"):
            raise urllib.error.HTTPError(url, 404, "Not Found", {}, None)
        raise urllib.error.HTTPError(url, 503, "Unavailable", {}, None)
    get = tops.http_get(opener=opener, pause=0, sleep=lambda s: None, wait=0)
    s = tops.read_to_file("no", get, "2026-12-09", committed)
    assert s["status"] == "refused" and "HTTP 503" in s["finding"]
    title, comment = tops.issue_text(s, "2026-12-09")
    assert title == "Tops: NO read refused"
    assert "`tops/no/` stays as read on 2026-12-01" in comment and "HTTP 503" in comment


# --- the CLI and the workflow's texts ------------------------------------------------------------------------------

def _args(tmp_path, tops_dir, *cc):
    return argparse.Namespace(country=list(cc), tops=str(tops_dir), summary=str(tmp_path / "summary"))


def test_cli_writes_the_summary_and_exits_0(tmp_path, capsys):
    from osd.cli import cmd_tops_read
    assert cmd_tops_read(_args(tmp_path, tmp_path / "t", "no"), get=getter(served()), today=DAY) == 0
    assert capsys.readouterr().out == "NO: written, overview 0 -> 7, wellbore 0 -> 17\n"
    out = tmp_path / "summary"
    assert (out / "pr-title.txt").read_text() == f"Tops read {DAY}\n"
    body = (out / "pr-body.md").read_text()
    assert body.startswith("What a user can do after this merges:")
    assert "| NO | wellbore | written | 0 | 17 | 2026-12-01 |" in body and not list(out.glob("issue-*"))


def test_cli_exits_1_and_writes_the_issue_on_a_refusal(tmp_path, committed):
    from osd.cli import cmd_tops_read
    bad = getter(served(wellbore=lambda t: ""))
    assert cmd_tops_read(_args(tmp_path, committed, "no"), get=bad, today="2026-12-09") == 1
    issue = (tmp_path / "summary" / "issue-no.md").read_text()
    assert issue.startswith("Tops: NO read refused\n2026-12-09: the read of NO's tops was refused")


def test_cli_without_a_fetcher_uses_the_tops_client(tmp_path, monkeypatch):
    from osd.cli import cmd_tops_read
    made = []
    monkeypatch.setattr(tops, "http_get", lambda **k: made.append(k) or getter(served()))
    assert cmd_tops_read(_args(tmp_path, tmp_path / "t", "no"), today=DAY) == 0 and made == [{}]


# --- the network sentence and the gate ----------------------------------------------------------------------------

def test_agents_and_claude_name_the_one_new_network_command():
    for f in ("AGENTS.md", "CLAUDE.md"):
        text = (ROOT / f).read_text()
        assert "`osd tops read <cc>`, which reads the named regulator's public stratigraphy tables into `tops/`" in text


def test_check_never_reads_a_regulator():
    assert "tops read" not in (ROOT / "Makefile").read_text()
    assert "tops read" not in (ROOT / ".github" / "workflows" / "ci.yml").read_text()


def test_the_committed_reading_is_text_under_the_stop_size_and_read_by_the_rules():
    d = ROOT / "tops" / "no"
    doc = json.loads((d / "reading.json").read_text())
    assert doc["source"] == "sodir/factpages" and doc["reader"] == "no"
    assert sum(p.stat().st_size for p in d.iterdir()) < 6_000_000                    # charter stop: 6 MB
    for name, i in doc["inputs"].items():
        assert i["columns"] == tops.SODIR["inputs"][name]["columns"]
        assert (d / i["file"]).read_text().count("\n") == i["rows"] + 1


# --- acceptance 4: the workflow (as E51's is tested) ---------------------------------------------------------------

def _workflow():
    import yaml
    text = (ROOT / ".github" / "workflows" / "tops.yml").read_text()
    return text, yaml.safe_load(text)


def test_workflow_is_weekly_never_pushes_main_and_states_its_permissions():
    text, wf = _workflow()
    on = wf.get("on", wf.get(True))
    assert set(on) == {"schedule", "workflow_dispatch", "pull_request"}
    assert on["schedule"][0]["cron"].split()[2:] == ["*", "*", "2"]                 # weekly, Tuesday
    assert on["workflow_dispatch"]["inputs"]["dry"]["default"] is True              # a dispatch is dry unless asked
    assert wf["permissions"] == {"contents": "write", "pull-requests": "write", "issues": "write"}
    code = "\n".join(ln for ln in text.splitlines() if not ln.lstrip().startswith("#"))
    assert "main" not in code.replace("(base main)", "") and "git push" in code
    assert [ln.strip() for ln in code.splitlines() if "git push" in ln] == [
        "git push --force origin HEAD:refs/heads/tops-read"]
    assert "uv run osd tops read no --summary build/tops-read" in text
    job = wf["jobs"]["read"]
    assert job["env"]["DRY"].startswith("${{ github.event_name == 'pull_request' ||")


def test_workflow_hands_the_branch_to_the_supervisor_and_never_creates_a_pull_request():
    _, wf = _workflow()
    steps = wf["jobs"]["read"]["steps"]
    assert "gh pr create" not in "\n".join(s.get("run", "") for s in steps)
    hand = next(s for s in steps if "HEAD:refs/heads/tops-read" in s.get("run", ""))
    assert hand["if"] == "env.DRY != 'true'"
    lines = [ln.strip() for ln in hand["run"].splitlines() if ln.strip() and not ln.strip().startswith("#")]
    assert lines[0] == '[ -z "$(git status --porcelain -- tops)" ] && { echo "no tops file changed"; exit 0; }'
    push = next(i for i, ln in enumerate(lines) if ln.startswith("git push"))
    comment = next(i for i, ln in enumerate(lines) if ln.startswith("gh issue comment"))
    assert push < comment and lines[-1] == 'gh issue comment "$n" --body-file /tmp/handover.md'
    assert 'title="Tops read: open the pull request from branch tops-read"' in lines
    create = next(i for i, ln in enumerate(lines) if ln.startswith("n=$(gh issue create"))
    assert lines[create - 1] == 'if [ -z "$n" ]; then' and 'gh issue reopen "$n" 2>/dev/null || true' in lines


def test_workflow_comments_on_a_refusal_and_the_read_step_keeps_going():
    _, wf = _workflow()
    steps = wf["jobs"]["read"]["steps"]
    read = next(s for s in steps if s.get("id") == "read")
    assert read["run"].splitlines()[0] == "set +e" and 'echo "refused=$?" >> "$GITHUB_OUTPUT"' in read["run"]
    refused = next(s for s in steps if "issue-*.md" in s.get("run", "") and "gh issue comment" in s.get("run", ""))
    assert refused["if"] == "env.DRY != 'true' && steps.read.outputs.refused != '0'"
    assert 'gh issue comment "$n" --body-file /tmp/comment.md' in refused["run"]
    title, _ = tops.issue_text({"country": "NO", "file": "tops/no/", "read": DAY, "finding": "x"}, DAY)
    assert title == "Tops: NO read refused"   # the title the step reads from the issue file's first line


def test_the_reading_names_what_was_left_out_and_why():
    for d in (ROOT / "tops" / "no", FIX / "readings" / "no"):
        doc = json.loads((d / "reading.json").read_text())
        assert doc["left_out"] == tops.SODIR["left_out"] and "datesyncNPD" in doc["left_out"]
