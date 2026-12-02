"""E60 mutations (strategy section 4): each patch must turn a test red. Run from the repository root:
uv run python docs/program/evidence/e60/mutations.py   (restores every file; prints one line per mutation).
M11, M12, M15, M16 are the MCP server's (slice 2)."""
import subprocess
import sys
from pathlib import Path

TESTS = ["tests/test_ask.py", "tests/test_mcp.py"]
S = "src/osd/mcp.py"
A = "src/osd/ask.py"
M = [
    ("M1 sha256 check removed", A, 'if digest != f["sha256"] or len(data) != f["bytes"]:', "if False:"),
    ("M2 version check removed", A, 'header.get("version") != want:', "False:"),
    ("M3 count_only ignored", A, '"rows": [] if q["count_only"] or got["refused"]', '"rows": [] if got["refused"]'),
    ("M4 the hierarchy ignored", A, 'if not pub["hierarchy"]:', "if True:"),
    ("M5 withhold ignored", A, 'if withhold and not full["refused"]:', "if False:"),
    ("M6 no-tops wells counted as not reached", A, "x, y = len(with_p) - len(hits), len(scope) - len(with_p)",
     "x, y = len(scope) - len(hits), 0"),
    ("M7 the opener asked for a file no header names", A, 'data = read(f["file"])',
     'data = read(f["file"]); read(f"{name}.csv.gz")'),
    ("M8 the cache keyed by location only", A, "if t is None or t.header_bytes != hb:", "if t is None:"),
    ("M9 the lookups choose the first candidate", A, "return [c[-1] for c in sorted(out, key=lambda c: c[:-1])]",
     "return [c[-1] for c in sorted(out, key=lambda c: c[:-1])][:1]"),
    ("M10 import osd imports the engine eagerly", "src/osd/__init__.py", '__version__ = "0.1.0"',
     '__version__ = "0.1.0"\nimport osd.ask  # noqa'),
    ("M13 header validation removed", A, 'if p := _problem(_validator(name, "header").iter_errors(header)):',
     "if p := None:"),
    ("M14 answer validation removed", A, "    check_answer(a)\n    return Answer(a)", "    return Answer(a)"),
    ("M11 the server crashes on a malformed line", S, "        except ValueError as e:\n            return self._error(None, PARSE_ERROR",
     "        except KeyError as e:\n            return self._error(None, PARSE_ERROR"),
    ("M12 an unknown revision answered with itself", S, "self.revision = asked if asked in (REVISION, *OLDER) else REVISION",
     "self.revision = asked if isinstance(asked, str) else REVISION"),
    ("M15 a notification answered", S, "        if not has_id:   # a notification: never answered\n            return None",
     "        if not has_id:   # a notification: never answered\n            return {}"),
    ("M16 structuredContent under a revision that has none", S,
     "if self.revision is not None and self.revision >= STRUCTURED_SINCE:", "if True:"),
]
failed = 0
for name, f, old, new in M:
    p = Path(f)
    src = p.read_text()
    assert src.count(old) >= 1, (name, "patch does not apply")
    p.write_text(src.replace(old, new, 1))
    try:
        r = subprocess.run(["uv", "run", "pytest", "-q", "-x", "-p", "no:cacheprovider", *TESTS],
                           capture_output=True, text=True, check=False)
    finally:
        p.write_text(src)
    killed = r.returncode != 0
    failed += not killed
    first = next((ln for ln in r.stdout.splitlines() if ln.startswith("FAILED")), "")
    print(f"{'killed' if killed else 'SURVIVED'}  {name}  {first[:110]}")
sys.exit(1 if failed else 0)
