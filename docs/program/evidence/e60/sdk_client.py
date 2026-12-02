"""The MCP Python SDK's own client (mcp==2.3.0, throwaway venv) connected to `osd mcp` over stdio."""
import asyncio, json, sys
from mcp import ClientSession, StdioServerParameters
from mcp.client.stdio import stdio_client

OSD, WIRE, TABLES = sys.argv[1], sys.argv[2], sys.argv[3]
cmd = f"tee {WIRE}/client-to-server.jsonl | {OSD} mcp --tables {TABLES} | tee {WIRE}/server-to-client.jsonl"


async def main():
    params = StdioServerParameters(command="bash", args=["-c", cmd])
    async with stdio_client(params) as (r, w):
        async with ClientSession(r, w) as s:
            init = await s.initialize()
            print("initialize:", init.protocol_version, init.server_info.name, init.server_info.version)
            tools = await s.list_tools()
            print("tools:", [t.name for t in tools.tools])
            a = await s.call_tool("find_area", {"words": "PL 046"})
            print("find_area PL 046:\n" + a.content[0].text)
            u = await s.call_tool("find_unit", {"words": "Hugin"})
            print("find_unit Hugin:\n" + u.content[0].text)
            res = await s.call_tool("wells_in_area_reached_unit",
                                    {"area_kind": "licence", "area": "NO:21156", "publisher": "sodir", "unit": "69"})
            print("wells_in_area_reached_unit (isError %s):\n%s" % (res.is_error, res.content[0].text))
            sc = res.structured_content
            print("structuredContent counts:", json.dumps(sc["counts"]), "rows:", len(sc["rows"]), "version:", sc["version"])
            bad = await s.call_tool("wells_in_area", {"area_kind": "licence", "area": "NO:0"})
            print("unknown area (isError %s): %s" % (bad.is_error, bad.content[0].text.splitlines()[0]))
            bad = await s.call_tool("wells_in_area", {"area_kind": "block", "area": "x"})
            print("bad argument (isError %s): %s" % (bad.is_error, bad.content[0].text))

asyncio.run(main())
