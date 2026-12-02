"""E59: `osd tops read <cc>`, a regulator's public stratigraphy tables to the committed reading under tops/<cc>/.

The one network command of this module, run by the `tops` workflow or a maintainer; tests inject `get`. A reader
is chosen by country code (READERS); everything publisher-specific is in its rules. The reading keeps the columns
the tables use, under the publisher's own names, values verbatim, sorted so a re-read diffs by row; and one
derivation document, reading.json (address, bytes and sha256 of what was served, the day read, the rows). A read
that fails a guard writes nothing; a read that changed nothing writes nothing (the day read stays the day the
committed content was read). The build turns the reading into tops/1 and units/1 rows (osd.tables), offline.
"""

from __future__ import annotations

import csv
import hashlib
import io
import json
import math
from pathlib import Path

from . import paths

TOPS_DIR = paths.ROOT / "tops"
SHRINK = 0.2   # more than this share of a table's committed rows missing: the read is refused (the areas rule)

_FP = "https://factpages.sodir.no/public?/Factpages/external/tableview/{}&rs:Command=Render&rc:Toolbar=false" \
      "&rc:Parameters=f&IpAddress=not_used&CultureCode=en&rs:Format=CSV&Top100=false"
_ATTR = "https://factpages.sodir.no/en/strat/Attributes"

# Sodir (E57's addresses and words, docs/program/evidence/e57/README.md).
SODIR = {
    "source": "sodir/factpages",
    "publisher": "sodir",
    "terms": "NLOD 2.0 (records/sodir/factpages.yaml; evidence/e51/terms.md); factpages.sodir.no has no robots.txt "
             "(404, E57); read with a generic client name, robots.txt obeyed",
    "left_out": "Every other column Sodir serves (the tables use none of them), among them datesyncNPD: the day "
                "of Sodir's daily sync, the same on every row and new every day, so keeping it would change every "
                "row at every weekly read.",
    "inputs": {
        "wellbore": {"url": _FP.format("strat_litho_wellbore"),
                     "columns": ["wlbName", "wlbNpdidWellbore", "lsuNpdidLithoStrat", "lsuName", "lsuLevel",
                                 "lsuTopDepth", "lsuBottomDepth"],
                     "sort": ["wlbNpdidWellbore", "lsuTopDepth", "lsuNpdidLithoStrat"],
                     "filled": ["wlbNpdidWellbore", "lsuNpdidLithoStrat", "lsuName", "lsuLevel"],
                     "numbers": ["lsuTopDepth", "lsuBottomDepth"]},
        "overview": {"url": _FP.format("strat_litho_overview"),
                     "columns": ["lsuNpdidLithoStrat", "lsuName", "lsuLevel", "lsuNpdidLithoStratParent"],
                     "sort": ["lsuNpdidLithoStrat"],
                     "filled": ["lsuNpdidLithoStrat", "lsuName", "lsuLevel"],
                     "numbers": []},
    },
    # tops/1 and units/1 from the reading: the publisher's columns per row column
    "tops": {"input": "wellbore", "wellbore": "wlbNpdidWellbore", "unit": "lsuNpdidLithoStrat",
             "unit_name": "lsuName", "level": "lsuLevel", "top": "lsuTopDepth", "bottom": "lsuBottomDepth"},
    "units": {"input": "overview", "unit": "lsuNpdidLithoStrat", "name": "lsuName", "level": "lsuLevel",
              "parent": "lsuNpdidLithoStratParent"},
    # what the publisher's words state (E57 section 1); never inferred from the numbers
    "depth": {"length_unit": "m", "top_measure": "measured depth", "top_reference": "kelly bushing",
              "bottom_measure": "not stated", "bottom_reference": "not stated"},
    "depth_words": [
        {"words": "Top depth [m] (lsuTopDepth): \"Measured length along the wellbore from kelly bushing to start of "
                  "lithostratigraphic unit.\"", "url": _ATTR, "read": "2026-12-02"},
        {"words": "Bottom depth [m] (lsuBottomDepth): \"Depth in meters to the bottom of the lithostratigraphic "
                  "unit.\"", "url": _ATTR, "read": "2026-12-02"},
    ],
    "row_is": {"tops": "a published top of one unit in one wellbore (each sidetrack its own wellbore); one unit "
                       "may have several tops in one wellbore",
               "units": "a lithostratigraphic unit in Sodir's own naming (group, subgroup, formation, member)"},
}

READERS = {"no": SODIR}


class ReadRefused(Exception):
    """The read is not taken: the reason is the finding."""


def rules(cc: str) -> dict:
    if cc.lower() not in READERS:
        raise ReadRefused(f"no reader for {cc!r}: the readers are {', '.join(sorted(READERS))}")
    return READERS[cc.lower()]


def number(text: str) -> int | float | None:
    """A depth as the publisher wrote it: an integer text gives an int, other number text a float, empty None.
    Anything else raises ValueError."""
    t = text.strip()
    if not t:
        return None
    try:
        return int(t)
    except ValueError:
        v = float(t)
    if not math.isfinite(v):
        raise ValueError(t)
    return v


def _sort_key(row: dict, cols: list[str]):
    key = []
    for c in cols:
        try:
            key.append((0, float(row[c]), ""))
        except ValueError:
            key.append((1, 0.0, row[c]))
    return key, [row[c] for c in sorted(row)]


def parse(name: str, body: bytes, spec: dict) -> list[dict]:
    """The served table to the kept rows (columns in spec order, values verbatim), sorted. Raises ReadRefused."""
    if not body.strip():
        raise ReadRefused(f"{name}: the answer is empty")
    try:
        text = body.decode("utf-8-sig")
    except UnicodeDecodeError as e:
        raise ReadRefused(f"{name}: the answer is not UTF-8 text ({e.reason} at byte {e.start})") from None
    try:
        reader = csv.DictReader(io.StringIO(text, newline=""), strict=True)
        have = reader.fieldnames or []
        served = list(reader)
    except csv.Error as e:
        raise ReadRefused(f"{name}: the answer is not CSV ({e})") from None
    if missing := [c for c in spec["columns"] if c not in have]:
        raise ReadRefused(f"{name}: the column{'s' if len(missing) > 1 else ''} {', '.join(missing)} "
                          f"{'are' if len(missing) > 1 else 'is'} missing (served: {', '.join(have[:12]) or 'none'})")
    rows = []
    for i, r in enumerate(served, start=2):
        row = {c: (r.get(c) or "").strip() for c in spec["columns"]}
        if empty := [c for c in spec["filled"] if not row[c]]:
            raise ReadRefused(f"{name}: line {i} has no {', '.join(empty)}")
        for c in spec["numbers"]:
            try:
                number(row[c])
            except ValueError:
                raise ReadRefused(f"{name}: line {i} {c} is not a number: {row[c]!r}") from None
        rows.append(row)
    if not rows:
        raise ReadRefused(f"{name}: the answer has no rows")
    return sorted(rows, key=lambda r: _sort_key(r, spec["sort"]))


def csv_text(rows: list[dict], cols: list[str]) -> bytes:
    """The committed reading's form: UTF-8, LF, header row, RFC 4180 quoting where needed."""
    out = io.StringIO(newline="")
    w = csv.writer(out, lineterminator="\n")
    w.writerow(cols)
    w.writerows([r[c] for c in cols] for r in rows)
    return out.getvalue().encode("utf-8")


def load_reading(d: Path) -> dict | None:
    p = d / "reading.json"
    return json.loads(p.read_text()) if p.exists() else None


def read_rows(d: Path, name: str) -> list[dict]:
    with (d / f"{name}.csv").open(encoding="utf-8", newline="") as f:
        return list(csv.DictReader(f))


def http_get(opener=None, **kw):
    """`get` for osd tops read: the areas client (osd.areas.http_get: a generic client name, robots.txt obeyed,
    a pause per request, retries) whose every request passes through a recorder of each robots.txt answer, kept
    as `get.robots` {address: "200 sha256 <hex>" | "HTTP <status>" | "no answer"} for reading.json. `opener`
    (url -> bytes) stands in for the request itself in tests."""
    import urllib.error
    import urllib.request

    from . import areas

    seen: dict[str, str] = {}

    def request(url: str) -> bytes:
        req = urllib.request.Request(url, headers={"User-Agent": areas.READ_AGENT})
        with urllib.request.urlopen(req, timeout=60) as r:
            return r.read()

    def recorded(url: str) -> bytes:
        robots = url.endswith("/robots.txt")
        try:
            body = (opener or request)(url)
        except urllib.error.HTTPError as e:
            if robots:
                seen[url] = f"HTTP {e.code}"
            raise
        except (urllib.error.URLError, OSError):
            if robots:
                seen[url] = "no answer"
            raise
        if robots:
            seen[url] = f"200 sha256 {hashlib.sha256(body).hexdigest()}"
        return body

    get = areas.http_get(opener=recorded, **kw)
    get.robots = seen
    return get


def read_to_file(cc: str, get, today: str, tops_dir: Path = TOPS_DIR) -> dict:
    """Read one country's tables and write tops/<cc>/ unless a guard refuses or nothing changed. Returns the
    summary {country, status: written|unchanged|refused, file, before, after (rows per table), wellbores, units,
    read, finding}; a refused read leaves the committed files byte-identical."""
    from .verifier import layers

    d = tops_dir / cc.lower()
    old = load_reading(d)
    before = {n: v["rows"] for n, v in old["inputs"].items()} if old else {}
    summary = {"country": cc.upper(), "file": f"tops/{cc.lower()}/", "before": before, "after": dict(before),
               "wellbores": old.get("wellbores") if old else None, "units": old.get("units") if old else None,
               "read": old["read"] if old else None, "finding": None}
    try:
        r = rules(cc)
        got, inputs = {}, {}
        for name, spec in r["inputs"].items():
            try:
                body = get(spec["url"])
            except layers.Incomplete as e:
                raise ReadRefused(f"{name}: {e}") from None
            rows = parse(name, body, spec)
            if before.get(name) and before[name] - len(rows) > SHRINK * before[name]:
                raise ReadRefused(f"{name}: {len(rows)} rows against {before[name]} committed (more than a fifth "
                                  f"fewer)")
            got[name] = csv_text(rows, spec["columns"])
            inputs[name] = {"url": spec["url"], "bytes": len(body), "sha256": hashlib.sha256(body).hexdigest(),
                            "file": f"{name}.csv", "columns": spec["columns"], "rows": len(rows)}
            if name == r["tops"]["input"]:
                wellbores = len({row[r["tops"]["wellbore"]] for row in rows})
            if name == r["units"]["input"]:
                units = len(rows)
    except ReadRefused as e:
        return {**summary, "status": "refused", "finding": str(e)}
    summary.update(after={n: v["rows"] for n, v in inputs.items()}, wellbores=wellbores, units=units)
    if old and all((d / f"{n}.csv").exists() and (d / f"{n}.csv").read_bytes() == b for n, b in got.items()):
        return {**summary, "status": "unchanged"}
    d.mkdir(parents=True, exist_ok=True)
    for n, b in got.items():
        (d / f"{n}.csv").write_bytes(b)
    doc = {"reader": cc.lower(), "source": r["source"], "publisher": r["publisher"], "read": today,
           "inputs": inputs, "wellbores": wellbores, "units": units, "terms": r["terms"],
           "left_out": r["left_out"],
           "robots": dict(sorted(getattr(get, "robots", {}).items()))}
    (d / "reading.json").write_text(json.dumps(doc, indent=1, ensure_ascii=False) + "\n")
    return {**summary, "status": "written", "read": today}


def pr_text(summaries: list[dict], today: str) -> tuple[str, str]:
    """The `tops` workflow's pull request: title and body, the rows before and after per country and table."""
    rows = []
    for s in summaries:
        for n in sorted(set(s["before"]) | set(s["after"])):
            rows.append(f"| {s['country']} | {n} | {s['status']} | {s['before'].get(n, 0)} | {s['after'].get(n, 0)} | "
                        f"{s['read'] or '-'} |")
    body = ("What a user can do after this merges: ask which wells reached a unit with the formation tops as the "
            f"regulators publish them on {today}.\n\nWritten by the `tops` workflow (`osd tops read`); `check` gates "
            "it like any change. The workflow pushes branch `tops-read` and asks on a standing issue; the supervisor "
            "opens this pull request, so `check` runs on it.\n\n"
            "| Country | Table | Read | Rows before | After | Read on |\n|---|---|---|---|---|---|\n"
            + "\n".join(rows) + "\n")
    return f"Tops read {today}", body


def issue_text(s: dict, today: str) -> tuple[str, str]:
    """The standing issue of a country whose read was refused, and the comment for this run."""
    comment = (f"{today}: the read of {s['country']}'s tops was refused; `{s['file']}` stays as read on "
               f"{s['read'] or 'never'}.\n\nFinding: {s['finding']}\n")
    return f"Tops: {s['country']} read refused", comment
