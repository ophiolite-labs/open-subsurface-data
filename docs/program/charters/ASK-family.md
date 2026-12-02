# Family ASK: questions about wells, answered from published tables — 2 Dec 2026

Authority: owner go of 2 Dec 2026 on the Paper boards Ask 01 `89H-0` and Ask 02 `8CA-0` (page "Ask:
questions about wells, answered from tables"); the planner's order and reading in
`~/.local/share/osd-program/inbox/owner-go-2026-12-02-find-and-ask.md` (part B); OSD-D47 (the tool
is eventually hosted and calls may be charged; local first is the start, not the end state).

**What the family achieves.** A person, or an assistant working for them, asks a question about
wells ("all wells in licence PL 046 that reached the Hugin Formation") and gets a list they can
check: each row names its source, its licence and the day it was read, and the answer says what it
is an answer over ("of the wells with published tops"). The data are tables we publish with the
catalogue; one engine answers from them, called as an MCP tool or as a Python function on the
person's own machine; the site shows the same result from a link.

**The test case of the whole family.** "All wells in licence PL 046 that reached the Hugin
Formation" = 17 of 114 (planner's count by hand, 2 Dec 2026: Sodir well points inside
`areas/licence/no.geojson` NO:21156, joined on the wellbore number to Sodir's public table
`strat_litho_wellbore`, 41,587 rows, 2,062 wellbores, 177 unit names; North Sea Graben: 145 of
7,728). Every epic of the family states how far it carries this case; the count is re-derived by
the lane, not trusted.

**Rules that hold across the family.**
- The H7 rule: a well sits in an area only by its own point; nothing from a box middle.
- Publisher facts stay publisher facts: a depth is stated with the measure and reference the
  publisher's words give, or as "not stated"; unit names are the publisher's, per publisher, never
  merged across publishers by us.
- Every table row carries source (dataset id), licence and day read, so a later hosted, paid service
  can leave out rows whose terms forbid it (NSTA: non-commercial display only, OSD-D38; Sodir: NLOD
  2.0, commercial reuse with attribution) (OSD-D47).
- The engine does not assume it runs beside the user's files: it takes the tables' location as an
  argument (a directory or a URL root), reads nothing else, writes nothing (OSD-D47).
- No server of ours in this family. A hosted service is a server, an account and a payment path,
  each an owner decision when it comes (OSD-D47).

**Epics, in order.**

| Epic | What | Kind | State |
|---|---|---|---|
| E57 | The contract: three table schemas, the questions and the answer shape; the table format chosen on a measurement | Kernel | CHARTERED 2 Dec, opens beside E56 |
| E58 | Wells as a table at every build, areas per well (point in shape) | Kernel | queued behind E57; charter at E57's merge |
| E59 | Norway's formation tops read on a schedule (the weekly areas read is the precedent; AGENTS.md network sentence, announced) | Kernel + Records | CHARTERED and opened 2 Dec (`E59-norways-tops-on-a-schedule.md`) |
| E60 | The engine, the Python function and the MCP tool on the person's own machine | Kernel | CHARTERED and opened 2 Dec (`E60-ask-the-engine-the-function-the-tool.md`) |
| E61 | The site shows a result from the link the tool returns (the question in the address) | Surface | CHARTERED and opened 2 Dec (`E61-ask-the-site-shows-a-result-from-the-link.md`) |
| E62 | More countries (Netherlands or United Kingdom next), after a records survey of who publishes tops per well and on what terms | Records + Kernel | queued behind E60 |
