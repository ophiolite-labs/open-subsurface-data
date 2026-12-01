"""H4 (OSD-D45): the weekly timer that dispatches the all-record verify on main, and what that run does."""
import yaml

from osd.paths import ROOT

WF = ROOT / ".github" / "workflows"


def load(name):
    wf = yaml.safe_load((WF / name).read_text())
    return wf, wf.get("on", wf.get(True))


def test_verify_weekly_only_dispatches_the_all_record_verify_on_main_once_a_week():
    wf, on = load("verify-weekly.yml")
    assert set(on) == {"schedule", "workflow_dispatch"} and on["workflow_dispatch"] is None
    assert [c["cron"] for c in on["schedule"]] == ["23 3 * * 0"]   # Sunday 03:23 UTC, once a week
    assert wf["permissions"] == {"actions": "write"}
    (job,) = wf["jobs"].values()
    assert "permissions" not in job and job["env"] == {"GH_TOKEN": "${{ github.token }}"}
    # one step, no checkout, no inputs: the dispatch a person makes with empty ids
    assert job["steps"] == [{"run": 'gh workflow run verify.yml --repo "${{ github.repository }}" --ref main'}]


def test_an_input_free_dispatch_of_verify_on_main_is_the_sharded_all_record_run_that_republishes():
    wf, on = load("verify.yml")
    inputs = on["workflow_dispatch"]["inputs"]
    assert all(i.get("default", "") == "" for i in inputs.values())   # no input given = every record
    assert wf["jobs"]["snapshot"]["if"] == "github.event_name == 'workflow_dispatch' && inputs.ids == '' && inputs.takedown_sha256 == ''"
    assert wf["jobs"]["verify"]["if"].startswith("(github.event_name == 'pull_request' || inputs.ids != '')")
    store = next(s for s in wf["jobs"]["finish"]["steps"] if s.get("name") == "store results and republish")
    assert store["if"] == "github.ref == 'refs/heads/main'"
    assert store["run"].rstrip().splitlines()[-1].strip() == "gh workflow run pages.yml --repo ${{ github.repository }} --ref main"
    assert wf["jobs"]["finish"]["permissions"]["actions"] == "write"
    _, pages = load("pages.yml")
    assert "workflow_dispatch" in pages
