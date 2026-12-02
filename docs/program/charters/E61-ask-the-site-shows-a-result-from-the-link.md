## E61 Ask: the site shows a result from the link the tool returns — CHARTERED 2 Dec 2026 (Surface; strategy at lane open; a screenshot is its proof)

Authority: family `ASK-family.md` (step 5 of the owner's accepted order; Paper boards Ask 01 and
Ask 02); contract `schema/ask.schema.json` (ask/1: the address form, the answer, the goldens in
`tests/fixtures/ask/golden/`); the engine and its link (E60, PRs #175, #176; the lane's closing
note 7 in the E60 inbox, copied into the strategy); OSD-D44 and OSD-D49 (the page's words); the
first-load budget as Pages sends it (440,000).

**Outcome.** A person who follows the link that `osd ask`, `osd.ask` or the MCP tool returned sees
the same result on the site: the sentence that says what the count is out of, the wells as rows
with their source, licence and day read, the wells marked on the map, and the tables it was
answered from. The page works it out in the browser from the published tables; no server of ours.
`https://opensubsurfacedata.org/#ask=wells_in_area_reached_unit&area_kind=licence&area=NO:21156&publisher=sodir&unit=69&count_only=false`
shows 17 of 114.

**Context today (main `1789e72`; the strategy verifies).** The link is the site's root page with
the question in the fragment (`osd.ask.link`); the page ignores `ask=` today. The page keeps its
own state in the fragment (`map=`, `sel=`, `k=`, `o=` …). The tables are at `data/tables/` with
header documents carrying each file's sha256; `wells.csv.gz` is 3.6 MB (168,156 rows), tops
0.38 MB, units 2 kB; none is in the first load. The site is one HTML, one JS, one CSS and deletable
modules loaded apart (`foot.js`, `sw.js`).

**The design the charter fixes.**

1. *A deletable module,* `site/ask.js`, requested only when the address carries `ask=`; nothing of
   it, and no table, in the first load of an address without it (the budget test shows it). With
   the module deleted the page works as today.
2. *The address is read as ask/1 says and refused as ask/1 refuses:* a missing, repeated, unknown
   or out-of-order argument gives the refusal in words in the panel, never a guess. `ask=` beside
   the page's own keys: the result panel shows, the map keeps `map=` when given; the other keys
   are kept in the address and take effect when the panel is closed.
3. *The same answer as the engine's.* The module's answerer gives, for each of the 18 goldens,
   the canonical answer byte for byte (the site tests run it on the fixture tables); the sentence,
   the depth words and the refusals are the contract's, verbatim, not rewritten for the page.
4. *Files checked before use:* each table file against its header's sha256 in the browser; a
   mismatch is said and nothing is shown from it. Only the tables the question needs are fetched
   (`wells_in_area`: the wells pair only).
5. *What is shown:* a panel in the list's place, with: the question in words; the sentence; the
   depth words where the answer has them; the rows (well name, the publisher's identifier, source
   as a link that opens that dataset's row, licence, day read), all of them reachable (a long
   answer scrolls, it is not cut); "Answered from" (the tables, their build day, the sources
   read); the link itself to copy; how to ask it oneself (the `osd ask` line for this question);
   Close, which returns the list. On the map the answer's wells are marked apart from everything
   else and the view goes to them when the address has no `map=`.
6. *While it loads* the panel says what is being fetched and how large it is (3.6 MB on a phone is
   a wait the person should see), and the page stays usable; a failed fetch is said with the
   file's name.
7. *The words:* no checking levels, no bag, basket, cart or shop words; "not known" stays "not
   known" (no published top is never "did not reach").
8. *Speed and weight:* an address without `ask=` is unchanged in bytes and in time to usable. With
   it: the test case's answer on the controller within 4 s of usable from a warm cache of the
   site's own files, measured and stated; the wells file is fetched once per visit.

**Acceptance.** Offline, in the site tests, unless marked.

1. All 18 goldens: the module's canonical answer equals the golden's (fixture tables served by
   the harness).
2. The test case's address on the fixture catalogue shows the golden sentence, its rows with
   source, licence and day read, and marks exactly those wells on the map; Close returns the
   list; the address without `ask=` requests neither `ask.js` nor any table (request log).
3. Refusals: an address with an unknown argument, one out of order and one naming an area not in
   the tables each show the contract's sentence; a table whose bytes do not match its header
   shows the mismatch and no rows.
4. The budget test and the speed tests of the plain address are unchanged and green.
5. words.test green; the panel at 1280, 850 and 393 px covers no map control (as the strip's test).
6. Not in the gate, in the pull request: screenshots at the three widths of the live test case
   (17 of 114) and of `wells_in_area` for PL 046 (114); seconds from usable to answer on the
   controller, Chromium and WebKit; the bytes fetched.
7. A `changes/` file; `osd ask`'s link opened by hand once after the merge (the supervisor does it).

**Out of scope.** A form to compose questions on the page (the page shows a result; asking is the
tool's); free text; other countries (E62); a hosted service (OSD-D47); any change to ask/1 or the
tables; the country question's land outlines (with the planner).

**Stop rules.** A golden the module cannot equal without changing the contract; the test case
over 8 s from usable on the controller; any byte added to the first load of the plain address
beyond the lines that notice `ask=` (state them).

**Ownership and dependencies.** Site lane (the E64 lane continues). Paths: `site/ask.js` (new),
`site/app.js` (the lines that notice `ask=`, mark the wells and give the panel its place),
`site/index.html`, `site/style.css`, `tests/site/ask.test.mjs` (new), `tests/site/front.test.mjs`
and `tests/site/harness.mjs` (the fixture tables' route and the request-log assertions),
`package.json` (the test's name in the `site-test` line), `tools/shot.mjs`,
`docs/program/charters/E61-*`, `docs/program/evidence/e61/**`, `changes/**` (a new file). Reads,
does not change: `tests/fixtures/ask/**`, `schema/ask.schema.json`. Depends on E60 (merged).

**Evidence to inspect.** The three screenshots of the test case; the request log of the plain
address; the seconds.
