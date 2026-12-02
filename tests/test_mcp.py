"""E60 slice 2: `osd mcp`, the ask engine as an MCP server over stdio (strategy section 3). A scripted client over
pipes drives the real process on the E57 fixture tables (acceptance 6); the protocol's details are checked on
`mcp.Server` in process. The SDK's own client connecting is in the evidence (docs/program/evidence/e60/)."""

import json
import subprocess
import sys
from pathlib import Path

import pytest
from jsonschema import Draft202012Validator, FormatChecker

from osd import ask as A
from osd import mcp

ROOT = Path(__file__).resolve().parents[1]
FIX = ROOT / "tests" / "fixtures" / "ask"
TABLES = str(FIX / "tables")
GOLDEN = FIX / "golden"
LOOKUPS = json.loads((GOLDEN / "lookups.json").read_text())
ANSWER = Draft202012Validator(json.loads((ROOT / "schema" / "ask.schema.json").read_text()),
                              format_checker=FormatChecker())
TEST_CASE = {"area_kind": "licence", "area": "ZZ:9046", "publisher": "fixa", "unit": "F1"}


def _init(rev=mcp.REVISION, id_=1):
    return {"jsonrpc": "2.0", "id": id_, "method": "initialize",
            "params": {"protocolVersion": rev, "capabilities": {}, "clientInfo": {"name": "test", "version": "0"}}}


def _call(id_, name, args):
    return {"jsonrpc": "2.0", "id": id_, "method": "tools/call", "params": {"name": name, "arguments": args}}


# --- acceptance 6: a scripted client over pipes -------------------------------------------------------------

def test_a_scripted_client_over_pipes():
    lines = [_init(), {"jsonrpc": "2.0", "method": "notifications/initialized"},
             {"jsonrpc": "2.0", "id": 2, "method": "tools/list"},
             _call(3, "wells_in_area_reached_unit", TEST_CASE),
             "this is not json",
             _call("four", "wells_in_area", {"area_kind": "licence"}),
             {"jsonrpc": "2.0", "id": 5, "method": "resources/list"},
             _call(6, "find_unit", {"words": "hugin"})]
    stdin = "".join((x if isinstance(x, str) else json.dumps(x)) + "\n" for x in lines)
    r = subprocess.run([sys.executable, "-m", "osd.cli", "mcp", "--tables", TABLES], input=stdin,
                       capture_output=True, text=True, timeout=60, check=False)
    assert r.returncode == 0, r.stderr
    out = [json.loads(x) for x in r.stdout.splitlines()]
    assert [o["id"] for o in out] == [1, 2, 3, None, "four", 5, 6], "one line per request, none per notification"
    assert out[0]["result"]["protocolVersion"] == mcp.REVISION
    assert [t["name"] for t in out[1]["result"]["tools"]] == [
        "wells_in_area", "wells_reached_unit", "wells_in_area_reached_unit", "units_met_by_well",
        "find_area", "find_unit"]
    res = out[2]["result"]
    golden = (GOLDEN / "06-test-case.json").read_text(encoding="utf-8")
    assert res["isError"] is False and A.canonical(res["structuredContent"]) + "\n" == golden
    assert not list(ANSWER.iter_errors(res["structuredContent"]))
    text = res["content"][0]["text"].splitlines()
    assert "6 of 10" in text[0]
    assert text[-1] == "Link: https://opensubsurfacedata.org/#" + json.loads(golden)["address"]
    assert out[3]["error"]["code"] == mcp.PARSE_ERROR
    assert out[4]["result"]["isError"] is True and "'area' is a required property" in out[4]["result"]["content"][0]["text"]
    assert out[5]["error"]["code"] == mcp.METHOD_NOT_FOUND
    assert out[6]["result"]["structuredContent"]["candidates"] == LOOKUPS["units"][0]["candidates"]
    assert "MCP 2025-11-25" in r.stderr, "logs on stderr only"


# --- the lifecycle and version negotiation (answer 3) ------------------------------------------------------

def _server():
    return mcp.Server(TABLES)


@pytest.mark.parametrize("rev", [*mcp.OLDER, mcp.REVISION])
def test_a_supported_revision_is_answered_with_itself(rev):
    s = _server()
    r = s.handle(_init(rev))["result"]
    assert r["protocolVersion"] == rev
    assert r["capabilities"] == {"tools": {"listChanged": False}} and r["serverInfo"]["name"] == "osd"
    res = s.handle(_call(2, "wells_in_area_reached_unit", TEST_CASE))["result"]
    golden = (GOLDEN / "06-test-case.json").read_text(encoding="utf-8").rstrip("\n")
    if rev >= mcp.STRUCTURED_SINCE:
        assert A.canonical(res["structuredContent"]) == golden and len(res["content"]) == 1
    else:   # no structuredContent before 2025-06-18: the answer is the second text item
        assert "structuredContent" not in res and res["content"][1]["text"] == golden


@pytest.mark.parametrize("rev", ["2099-01-01", "2026-07-28", None, 7])
def test_an_unknown_revision_gets_the_servers_own(rev):
    assert _server().handle(_init(rev))["result"]["protocolVersion"] == mcp.REVISION


def test_tools_before_initialize_and_ping_any_time():
    s = _server()
    assert s.handle({"jsonrpc": "2.0", "id": 1, "method": "ping"}) == {"jsonrpc": "2.0", "id": 1, "result": {}}
    assert s.handle({"jsonrpc": "2.0", "id": 2, "method": "tools/list"})["error"]["code"] == mcp.NOT_INITIALIZED
    assert s.handle(_call(3, "find_area", {"words": "PL"}))["error"]["code"] == mcp.NOT_INITIALIZED


def test_notifications_get_no_response():
    s = _server()
    s.handle(_init())
    for m in ("notifications/initialized", "notifications/cancelled", "notifications/whatever"):
        assert s.handle({"jsonrpc": "2.0", "method": m, "params": {"requestId": 1}}) is None
    assert s.handle({"jsonrpc": "2.0", "id": 9, "result": {}}) is None, "a response from the client is not answered"


@pytest.mark.parametrize(("msg", "code"), [
    ([{"jsonrpc": "2.0", "id": 1, "method": "ping"}], -32600),
    ("ping", -32600),
    ({"jsonrpc": "1.0", "id": 1, "method": "ping"}, -32600),
    ({"jsonrpc": "2.0", "id": 1, "method": 5}, -32600),
    ({"jsonrpc": "2.0", "id": 1.5, "method": "ping"}, -32600),
    ({"jsonrpc": "2.0", "id": True, "method": "ping"}, -32600),
    ({"jsonrpc": "2.0", "id": 1, "method": "server/discover"}, -32601),
    ({"jsonrpc": "2.0", "id": 1, "method": "tools/call", "params": ["x"]}, -32602),
    ({"jsonrpc": "2.0", "id": 1, "method": "tools/call", "params": {"name": "drill"}}, -32602),
], ids=["batch", "string", "jsonrpc", "method", "float-id", "bool-id", "discover", "params", "unknown-tool"])
def test_protocol_errors_and_the_session_lives_on(msg, code):
    s = _server()
    s.handle(_init())
    got = s.handle(msg)
    assert got["error"]["code"] == code
    assert s.handle({"jsonrpc": "2.0", "id": "next", "method": "ping"}) == {"jsonrpc": "2.0", "id": "next", "result": {}}


# --- the tools (Codex F5) -------------------------------------------------------------------------------------

def test_the_tools_input_schemas_are_ask1s_arguments():
    args = A.schema("ask")["$defs"]["args"]
    for t in mcp._tools():
        sch = t["inputSchema"]
        assert sch["type"] == "object" and sch["additionalProperties"] is False and t["description"]
        for k, v in sch["properties"].items():
            if k in args:
                assert {a: b for a, b in v.items() if a not in ("description", "default")} == args[k], (t["name"], k)
        if t["name"] in A.questions():
            assert set(sch["properties"]) == set(A.order(t["name"]))
            assert set(sch["required"]) == set(A.order(t["name"])) - {"count_only"}
    words = " ".join(t["description"] for t in mcp._tools())
    assert "never say it did not reach" in words and "licence" in words and "find_area" in mcp.INSTRUCTIONS


@pytest.mark.parametrize(("args", "words"), [
    ({**TEST_CASE, "count_only": "yes"}, "count_only: 'yes' is not of type 'boolean'"),
    ({**TEST_CASE, "depth": 3}, "Additional properties are not allowed"),
    ({**TEST_CASE, "ask": "units_met_by_well"}, "does not take 'ask'"),
    ({**TEST_CASE, "area": "ZZ:1"}, "Not in the tables: area licence ZZ:1."),
    ("NO:21156", "The arguments are an object."),
], ids=["type", "extra", "ask", "unknown-area", "not-object"])
def test_wrong_arguments_are_a_tool_error_with_the_sentence(args, words):
    s = _server()
    s.handle(_init())
    res = s.handle(_call(1, "wells_in_area_reached_unit", args))["result"]
    assert res["isError"] is True and words in res["content"][0]["text"]


def test_count_only_omitted_is_false_and_given_is_kept():
    s = _server()
    s.handle(_init())
    got = s.handle(_call(1, "wells_in_area_reached_unit", {**TEST_CASE, "count_only": True}))["result"]
    golden = (GOLDEN / "07-test-case-count.json").read_text(encoding="utf-8").rstrip("\n")
    assert A.canonical(got["structuredContent"]) == golden


def test_the_lookups_as_tools():
    s = _server()
    s.handle(_init())
    for case in LOOKUPS["areas"]:
        args = {"words": case["words"], **({"kind": case["kind"]} if case["kind"] else {})}
        res = s.handle(_call(1, "find_area", args))["result"]
        assert res["structuredContent"] == {"candidates": case["candidates"]} and res["isError"] is False
    res = s.handle(_call(2, "find_area", {"words": "nothing"}))["result"]
    assert res["content"][0]["text"] == "No area matches 'nothing'."
    res = s.handle(_call(3, "find_unit", {"words": "hugin", "publisher": "fixb"}))["result"]
    assert res["structuredContent"]["candidates"] == LOOKUPS["units"][3]["candidates"]
    assert s.handle(_call(4, "find_unit", {"words": " "}))["result"]["isError"] is True
    assert s.handle(_call(5, "find_unit", {"words": "x", "area": "y"}))["result"]["isError"] is True


def test_tables_that_cannot_be_read_are_a_tool_error(tmp_path):
    s = mcp.Server(str(tmp_path))
    s.handle(_init())
    res = s.handle(_call(1, "wells_in_area", {"area_kind": "licence", "area": "ZZ:9046"}))["result"]
    assert res["isError"] is True and "could not read" in res["content"][0]["text"]


def test_serve_writes_one_line_per_request_and_ends_at_eof():
    import io
    out = io.StringIO()
    stdin = io.StringIO(json.dumps(_init()) + "\n\n" + json.dumps({"jsonrpc": "2.0", "method": "notifications/initialized"})
                        + "\n" + json.dumps({"jsonrpc": "2.0", "id": 2, "method": "ping"}) + "\n")
    assert mcp.serve(stdin, out, TABLES, log=io.StringIO()) == 0
    assert [json.loads(x)["id"] for x in out.getvalue().splitlines()] == [1, 2]


def test_an_engine_failure_is_a_tool_error_not_a_crash(monkeypatch):
    s = _server()
    s.handle(_init())

    def boom(*a, **k):
        raise RuntimeError("disk on fire")
    monkeypatch.setattr(A, "ask", boom)
    log = []
    s.log = type("L", (), {"write": lambda self, x: log.append(x), "flush": lambda self: None})()
    res = s.handle(_call(1, "wells_in_area", {"area_kind": "licence", "area": "ZZ:9046"}))["result"]
    assert res["isError"] is True and "RuntimeError: disk on fire" in res["content"][0]["text"]
    assert any("disk on fire" in x for x in log), "and said on stderr"
