"""E60: `osd mcp`, the ask engine as an MCP server over standard input and output, on the person's machine.

The protocol is spoken with the standard library (strategy section 3; supervisor answer 3): JSON-RPC 2.0, one
message per line on stdin and stdout, logs on stderr. It implements revision REVISION, and answers a client
that asks for one of OLDER with that revision, as the specification's version negotiation says.

What it implements: `initialize`, `notifications/initialized`, `ping`, `tools/list`, `tools/call`. Six tools:
the four questions of ask/1 and the two lookups. What it does not, by choice: resources, prompts,
completions, logging, sampling, roots, elicitation, progress, cancellation (read and ignored), list-changed
notifications, pagination, tasks, batches, any HTTP transport, the stateless 2026-07-28 envelope.

A question's result: `structuredContent` is the ask/1 answer exactly; the text carries the sentence, the depth
words, the rows (at most ROWS_IN_TEXT) and the site link. Wrong arguments, an unknown area, unit or well and
tables that cannot be read are a tool result with `isError: true` and the sentence, never a crash.
"""
from __future__ import annotations

import json
import sys
from typing import IO

from . import __version__
from . import ask as A

REVISION = "2025-11-25"   # the one place a protocol revision is named (supervisor answer 3)
OLDER = ("2024-11-05", "2025-03-26", "2025-06-18")
STRUCTURED_SINCE = "2025-06-18"   # the first revision with `structuredContent`
ROWS_IN_TEXT = 200

PARSE_ERROR, INVALID_REQUEST, METHOD_NOT_FOUND, INVALID_PARAMS, NOT_INITIALIZED = -32700, -32600, -32601, -32602, -32002

INSTRUCTIONS = (
    "Answers questions about wells from the tables Open Subsurface Data publishes (wells, formation tops, units), "
    "on this machine. Find the area with find_area and the unit with find_unit first; never guess an id. "
    "Give the person the answer's sentence as it is: it says what the count is out of. A well with no published "
    "top is 'not known', never 'did not reach'. Every row carries its source, licence and day read.")

REACHED = (
    "'Reached' a unit means the well has a published top of that unit, or of a unit below it in the publisher's "
    "hierarchy when the publisher gives one (the answer's 'rule' says which). A well with no published top from "
    "that publisher is counted apart as not known: never say it did not reach the unit. ")
ROWS = ("Each row carries its source (dataset id), licence and the day it was read; give the licence with the "
        "rows. The result's structuredContent is the ask/1 answer (schema/ask.schema.json); the text ends with a "
        "link to the same result on the site.")
COUNT = "count_only: true gives the counts and the sentence without rows (default false)."


def _tools() -> list[dict]:
    args = A.schema("ask")["$defs"]["args"]

    def schema(props: dict, required: list[str]) -> dict:
        return {"type": "object", "properties": props, "required": required, "additionalProperties": False}

    area = {"area_kind": {**args["area_kind"], "description": "The kind of area: country, province, basin or "
                          "licence (the kind find_area returned)."},
            "area": {**args["area"], "description": "The area id find_area returned, e.g. 'NO:21156' for "
                     "licence PL 046. Not the name."}}
    unit = {"publisher": {**args["publisher"], "description": "The publisher of the unit, as find_unit returned "
                          "it, e.g. 'sodir'. Unit names are per publisher, never merged."},
            "unit": {**args["unit"], "description": "The publisher's unit id find_unit returned, e.g. '69' for "
                     "Sodir's HUGIN FM. Not the name."}}
    well = {"well": {**args["well"], "description": "A well id as the rows give it, e.g. "
                     "'sodir/factpages#wellbore/218'."}}
    count = {"count_only": {**args["count_only"], "default": False, "description": COUNT}}
    return [
        {"name": "wells_in_area",
         "title": "Wells in an area",
         "description": "The wells whose own location lies in an area (a country, province, basin or licence). "
                        "A country or province area is its land outline: offshore wells sit in their licence and "
                        "basin, not in a country, so ask offshore questions by licence or basin. " + ROWS,
         "inputSchema": schema({**area, **count}, ["area_kind", "area"])},
        {"name": "wells_reached_unit",
         "title": "Wells that reached a unit",
         "description": "The wells with a published top of a stratigraphic unit, out of the wells with any "
                        "published tops from that publisher. " + REACHED + ROWS,
         "inputSchema": schema({**unit, **count}, ["publisher", "unit"])},
        {"name": "wells_in_area_reached_unit",
         "title": "Wells in an area that reached a unit",
         "description": "The wells in an area with a published top of a unit, e.g. 'wells in licence PL 046 that "
                        "reached the Hugin Formation'. The sentence gives three counts: reached; with tops from "
                        "the publisher that do not include it; with no tops from the publisher, so not known. "
                        + REACHED + ROWS,
         "inputSchema": schema({**area, **unit, **count}, ["area_kind", "area", "publisher", "unit"])},
        {"name": "units_met_by_well",
         "title": "Units a well met",
         "description": "The published tops of one well: each unit, its depths with the measure and reference "
                        "the publisher states (or 'not stated'). No published tops means not known. " + ROWS,
         "inputSchema": schema({**well, **count}, ["well"])},
        {"name": "find_area",
         "title": "Find an area",
         "description": "Areas whose name holds the words or whose id is them, e.g. 'PL 046' or 'North Sea'. "
                        "Returns candidates (kind, area id, name), never an answer: if several fit, ask the person "
                        "which they mean.",
         "inputSchema": schema({"words": {"type": "string", "minLength": 1, "description": "The words to look for."},
                                "kind": {**args["area_kind"], "description": "Only areas of this kind."}},
                               ["words"])},
        {"name": "find_unit",
         "title": "Find a unit",
         "description": "Stratigraphic units whose name holds the words, e.g. 'Hugin', each labelled with its "
                        "publisher (publisher, unit id, name, level). Names are the publishers' own and are never "
                        "merged: the same word from two publishers gives two candidates. Never an answer.",
         "inputSchema": schema({"words": {"type": "string", "minLength": 1, "description": "The words to look for."},
                                "publisher": {**args["publisher"], "description": "Only this publisher's units."}},
                               ["words"])},
    ]


class Server:
    """One MCP session over two text streams. `handle(message) -> response or None` is the whole protocol."""

    def __init__(self, tables=A.DEFAULT_TABLES, opener=None, log: IO[str] | None = None):
        self.tables, self.opener, self.log = tables, opener, log or sys.stderr
        self.revision: str | None = None
        self.tools = _tools()
        self.by_name = {t["name"]: t for t in self.tools}

    # --- the envelope ---

    @staticmethod
    def _error(id_, code: int, message: str) -> dict:
        return {"jsonrpc": "2.0", "id": id_, "error": {"code": code, "message": message}}

    def handle_line(self, line: str) -> dict | None:
        try:
            msg = json.loads(line)
        except ValueError as e:
            return self._error(None, PARSE_ERROR, f"Parse error: {e}")
        return self.handle(msg)

    def handle(self, msg) -> dict | None:
        if not isinstance(msg, dict):
            what = "a batch (array)" if isinstance(msg, list) else "not an object"
            return self._error(None, INVALID_REQUEST, f"Invalid request: {what}; send one request object per line")
        id_ = msg.get("id")
        has_id = "id" in msg
        if msg.get("jsonrpc") != "2.0" or not isinstance(msg.get("method"), str) or (
                has_id and (isinstance(id_, bool) or not isinstance(id_, (str, int)))):
            if "method" not in msg and ("result" in msg or "error" in msg):   # a response: we never ask, so ignored
                return None
            return self._error(id_ if isinstance(id_, (str, int)) and not isinstance(id_, bool) else None,
                               INVALID_REQUEST, "Invalid request: jsonrpc '2.0', a string method and a string or "
                               "integer id are required")
        method, params = msg["method"], msg.get("params", {})
        if not has_id:   # a notification: never answered
            return None
        if params is None:
            params = {}
        if not isinstance(params, dict):
            return self._error(id_, INVALID_PARAMS, "Invalid params: params is an object")
        if method == "initialize":
            return {"jsonrpc": "2.0", "id": id_, "result": self._initialize(params)}
        if method == "ping":
            return {"jsonrpc": "2.0", "id": id_, "result": {}}
        if method in ("tools/list", "tools/call"):
            if self.revision is None:
                return self._error(id_, NOT_INITIALIZED, "Not initialized: send initialize first")
            if method == "tools/list":
                return {"jsonrpc": "2.0", "id": id_, "result": {"tools": self.tools}}
            name = params.get("name")
            if name not in self.by_name:
                return self._error(id_, INVALID_PARAMS, f"Unknown tool: {json.dumps(name)}; the tools are "
                                   + ", ".join(self.by_name))
            args = params.get("arguments", {})
            return {"jsonrpc": "2.0", "id": id_, "result": self._call(name, args if args is not None else {})}
        return self._error(id_, METHOD_NOT_FOUND, f"Method not found: {method}")

    def _initialize(self, params: dict) -> dict:
        asked = params.get("protocolVersion")
        self.revision = asked if asked in (REVISION, *OLDER) else REVISION
        return {"protocolVersion": self.revision,
                "capabilities": {"tools": {"listChanged": False}},
                "serverInfo": {"name": "osd", "title": "Open Subsurface Data: ask the well tables",
                               "version": __version__},
                "instructions": INSTRUCTIONS}

    # --- the tools ---

    def _result(self, text: str, structured: dict, error: bool = False) -> dict:
        out = {"content": [{"type": "text", "text": text}], "isError": error}
        if self.revision is not None and self.revision >= STRUCTURED_SINCE:   # dates in ISO form sort
            out["structuredContent"] = structured
        else:
            out["content"].append({"type": "text", "text": A.canonical(structured)})
        return out

    def _refusal(self, sentence: str) -> dict:
        return {"content": [{"type": "text", "text": sentence}], "isError": True}

    def _call(self, name: str, args) -> dict:
        if not isinstance(args, dict):
            return self._refusal("The arguments are an object.")
        try:
            if name in ("find_area", "find_unit"):
                return self._lookup(name, args)
            if "ask" in args:
                return self._refusal(f"{name} does not take 'ask': the tool is the question.")
            q = {"ask": name, **args}
            q.setdefault("count_only", False)
            a = A.ask(q, self.tables, opener=self.opener)
        except A.AskError as e:
            return self._refusal(str(e))
        except Exception as e:  # noqa: BLE001 (never crash the session; say what happened)
            print(f"osd mcp: {name}: {type(e).__name__}: {e}", file=self.log)
            return self._refusal(f"The tool failed: {type(e).__name__}: {e}")
        return self._result("\n".join(a.lines(limit=ROWS_IN_TEXT)), dict(a), error=bool(a["refused"]))

    def _lookup(self, name: str, args: dict) -> dict:
        allowed = {"find_area": {"words", "kind"}, "find_unit": {"words", "publisher"}}[name]
        if extra := sorted(set(args) - allowed):
            return self._refusal(f"{name} does not take {', '.join(extra)}; it takes {', '.join(sorted(allowed))}.")
        words = args.get("words")
        if not isinstance(words, str) or not words.strip():
            return self._refusal(f"{name} needs words, e.g. " + ("'PL 046'." if name == "find_area" else "'Hugin'."))
        if name == "find_area":
            found = A.areas(words, self.tables, kind=args.get("kind"), opener=self.opener)
            lines = [f"{c['kind']} {c['area']}: {c['name']}" for c in found]
            none = f"No area matches '{words}'."
        else:
            found = A.units(words, self.tables, publisher=args.get("publisher"), opener=self.opener)
            lines = [f"{c['publisher_name']} ({c['publisher']}) unit {c['unit']}: {c['name']} ({c['level']})"
                     for c in found]
            none = f"No unit matches '{words}'."
        text = "\n".join(lines[:ROWS_IN_TEXT] + ([f"... and {len(lines) - ROWS_IN_TEXT} more"]
                                                 if len(lines) > ROWS_IN_TEXT else [])) if found else none
        return self._result(text, {"candidates": found})


def serve(stdin: IO[str], stdout: IO[str], tables=A.DEFAULT_TABLES, opener=None, log: IO[str] | None = None) -> int:
    """Read requests line by line until EOF; write one response line per request. Returns 0 at EOF."""
    srv = Server(tables, opener, log)
    for line in stdin:
        if not line.strip():
            continue
        out = srv.handle_line(line)
        if out is not None:
            stdout.write(json.dumps(out, ensure_ascii=False, separators=(",", ":")) + "\n")
            stdout.flush()
    return 0
