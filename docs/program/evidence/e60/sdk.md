# The MCP Python SDK, measured (strategy section 3; Codex F8)

2 Dec 2026, on ophiolite-epic-01 (Linux x86_64, Python 3.12, uv). In a throwaway directory outside the
repository:

    uv venv mcpvenv --python 3.12
    VIRTUAL_ENV=$PWD/mcpvenv uv pip install mcp          # resolved mcp==2.3.0 (and mcp-types 2.3.0)
    du -sh mcpvenv/lib/python3.12/site-packages          # 33M
    VIRTUAL_ENV=$PWD/mcpvenv uv pip list | wc -l         # 30 (28 packages and two header lines)
    find mcpvenv/lib/python3.12/site-packages/mcp -name '*.py' | xargs cat | wc -l   # 28027

`mcp` 2.3.0 requires anyio, httpx2, jsonschema, mcp-types, opentelemetry-api, pydantic, pyjwt,
python-multipart, sse-starlette, starlette, typing-extensions, typing-inspection and uvicorn. Its
`mcp_types/version.py` lists the handshake revisions 2024-11-05, 2025-03-26, 2025-06-18 and 2025-11-25, plus
the stateless 2026-07-28.

What we own instead: `src/osd/mcp.py`, 238 lines, standard library, revision 2025-11-25 (with the three
older handshake revisions negotiated). It is tested in the gate over pipes and in process
(`tests/test_mcp.py`). The same throwaway environment runs the SDK's own client against it
(`sdk_client.py`, `mcp-sdk-client-live.txt`).
