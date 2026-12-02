# Decisions

Open items are for the owner. A default is applied under the standing delegation (Ophiolite,
18 Oct 2026) and recorded; the owner can overturn it.

| # | Question | Default applied | Status |
|---|---|---|---|
| OSD-D1 | Repository home and name | `ophiolite-labs/open-subsurface-data`, public | DECIDED by the owner 23 Oct |
| OSD-D2 | Licences: Apache-2.0 for code, CC0 for records and outlines | Applied in `LICENSE`, `records/LICENSE` | DEFAULT |
| OSD-D3 | Basemap and theme: OpenFreeMap Positron (light) under a dark panel today; a dark basemap when one without a key is confirmed | Positron | DEFAULT |
| OSD-D4 | Domain | `opensubsurfacedata.org`, bought by the owner at Spaceship 23 Oct; apex to GitHub Pages, `www` CNAME | DECIDED by the owner 23 Oct; DNS records are an owner action |
| OSD-D5 | Where verification results live | A `verification-results` branch the verify workflow force-pushes; pages reads it. No bucket and no secret until mirrors (E07) need bytes; then a separate Hetzner project `open-subsurface-data` so its keys cannot reach Ophiolite's buckets | DEFAULT 23 Oct (replaces the bucket-first default) |
| OSD-D6 | Mirror policy: mirror only `redistribution: allowed`, under 20 GB, with a takedown contact; never `unknown` | As stated | DEFAULT |
| OSD-D7 | First twenty datasets: the SEG open-data list plus Sodir, NLOG, NDR, NOPIMS, NZP&M registers | As stated; E01 may swap entries with reasons | DEFAULT |
| OSD-D8 | Codex review: one round per kernel charter, none for surface and records | As stated | DEFAULT |
| OSD-D9 | Publishers that refuse automated requests | Revised 23 Oct on the E02 charter review: a 403 or challenge page is a separate observation `blocked` and awards no level (a challenge proves an intermediary answered, not that the content is reachable); the map shows "blocked since <date>" next to L0; E08 never opens a dead-link issue for a blocked record. Measured 23 Oct: SEG wiki and NOPIMS block the VPS and GitHub-hosted runners alike | DEFAULT 23 Oct, revised |
| OSD-D10 | Name of the product on the site: "Open Subsurface Data" | As stated | DEFAULT |
| OSD-D11 | Record versus tool boundary | Records hold publisher facts only, including publisher-declared listings and asset addresses with their CRS. Verifier sampling policy and outline extraction rules live in tool configuration under `src/osd/` (`verifier/samples.yaml`, `outlines/rules.yaml`), keyed by record id. No tool policy field enters `schema/record.schema.json` | DEFAULT 23 Oct (E02/E03 reviews) |
| OSD-D12 | Derived outlines are committed | `outlines/*.geojson` are committed although derived, because their inputs are remote and mutable: a rerun is a reviewable diff, and the file is the contract E04/E05 read. Every derived feature carries the input identity (address and sha256 of the bytes used). This is the one recorded exception to ENGINEERING rule R7 | DEFAULT 23 Oct (E03 review) |
| OSD-D13 | Outline licence | Outlines derived from a publisher's data carry that publisher's licence, not CC0: each feature gets `licence` from its record, and `records/LICENSE` dedicates only the hand-written records and catalogue metadata | DEFAULT 23 Oct (E03 review) |
| OSD-D14 | STAC items and time | STAC Items need a datetime or a bounded interval. Collections are always emitted; Items only for features whose record declares a `period` (publisher-stated acquisition or release interval) or whose feature carries a publisher date. The GeoJSON stays the per-feature address for everything else | DEFAULT 23 Oct (E04 review) |
| OSD-D15 | Licence statement for outlines from a register | A publisher's own entry in its national open-data catalogue (Geonorge for Sodir: FactMaps data and service, NLOD) counts as the publisher's licence statement for outlines derived from that register when the service itself carries none. A version discrepancy between catalogue and terms page is recorded in the record's `known_issues`, not resolved by us | DEFAULT 23 Oct (E03 inbox) |
| OSD-D16 | Size of derived outlines | Survey polygons derived from bin grids are simplified in the extractor with a tolerance named per record in `src/osd/outlines/rules.yaml` (default 50 m, below the bin size the staircase encodes) and `simplified_m` is recorded on each feature; wellbore points stay exact; target under 2 MB per outline file, except register outlines (Sodir, NLOG: thousands of wellbores and hundreds of surveys), which may reach 8 MB until a tiling lane produces PMTiles; input identity is carried once per file in the collection's `inputs` member and features name their input; polygon rings with area below tolerance² are dropped and counted; 2D survey polygons (buffered line networks) are written as exteriors only and polygon coordinates are rounded to 5 decimals (E03-3, Sodir 10 MB otherwise). Amended 23 Oct on E03-2 (Sodir 14 MB after simplification, mostly repeated identity). Amended 24 Oct on E32 (supervisor): since E15 the site reads PMTiles, not outline files, so a register outline file of a layer above 20,000 features may reach 25 MB (North Dakota 17.5 MB, Utah 13.6, BCER 13.3, SGC 9.0); the staged site stays under 500 MB (E32 measured 485.6 MB). The simplified file is the committed contract (OSD-D12). Tiling at scale stays the PMTiles path the E05 page already loads | DEFAULT 23 Oct (E03 inbox; NLOG and Sodir outlines were 12 MB each unsimplified) |
| OSD-D17 | STAC extension schema URL | The `osd` STAC extension schema is published at the repository's raw URL on `main` (`schema/stac-osd.json`); the program has no tags, so a breaking change publishes a new file name and the old URL keeps serving the old schema. Validation in CI maps the URL to the local file and never fetches it | DEFAULT 23 Oct (E04 inbox) |
| OSD-D21 | Starter projects: which dataset proves the chain first | F3 (`terranubis/f3-demo-2020`): replicate dGB's F3 Demo through the chain and judge the result against dGB's own survey (family "Ready for your tools", E42) | DECIDED by the owner 28 Oct 2026, 06:45 CET |
| OSD-D22 | Deposited origins: may a maintainer deposit files a publisher hands only to registered persons, when the licence allows redistribution? | Yes, as a verification fact with who/when/licence text captured, never for `restricted` or `unknown`, under the OSD-D6 caps (E41). The person registers; the tool never does | DEFAULT 28 Oct (planner), owner may overturn |
| OSD-D23 | Paid starter projects | Free, no account, no key (R-T6). A paid tier (currency, support, a target nobody else builds) is reopened only on evidence of use: a design partner asking, or request issues (E43) naming a willingness to pay | DEFAULT 28 Oct (planner); the owner raised the idea and accepted "free first" |
| OSD-D24 | Which datasets follow F3 (E44) | Planner's candidates: NLOG wells for one Dutch area, one NLOG-released 3D survey, Drogon for ResInsight; Volve as a fourth | ANSWERED by the owner 31 Oct 2026: the five TerraNubis datasets the owner downloaded (F3 Demo 2023, OGA MNSH, OGA Rockall Trough, USGS Central Alaska 2023, Poseidon 3D), all deposited; every content kind must translate to Ophiolite data types (E44 ruling, R-44.1–R-44.4); the planner's candidates move to a later round |
| OSD-D26 | The site becomes one page, "the map as a shop" (search bar, a list that follows the map window, the map; Filters is one button; a round green plus per row, a tick when in the bag; a small icon for how the dataset is obtained; Ophiolite look: Merriweather, Roboto, night blue; base map in familiar colours; Flat and Globe; no legend on the map; no colour on the map for what is in the bag). Supersedes OSD-D3 for the new page | Family `charters/MAP-AS-A-SHOP-family.md`, E47, E48, E53 | DECIDED by the owner 25 Nov 2026 (Paper boards Shop 01–06) |
| OSD-D27 | Outlines: one exclusive switch Countries / Provinces / Basins, later Licences; an area is drawn only when a dataset sits in it; every drawn area is clickable and filters the list; Names on / off, one name per area. "Sits in it" is counted when the catalogue is built, from real well positions and survey outlines; a dataset without positions uses the middle of its box; a country-wide dataset counts for the country | E46 (the count), E48 (the switch) | DECIDED by the owner 25 Nov 2026 (board Open 01). Supervisor default within it (E46 inbox note 1): Natural Earth countries are land, so an offshore dataset whose positions lie in no country counts for its stated `region.country`; no sea-zone source is added |
| OSD-D28 | Sources for the outlines: countries and provinces Natural Earth (public domain); basins USGS "Geologic Provinces of the World" (use constraints none, credit U.S. Geological Survey) | `areas/SOURCES.md` with E46 slice 1 | DECIDED by the owner 25 Nov 2026 |
| OSD-D29 | Licences: no free world layer exists; read per country from the regulator on a schedule. Order United Kingdom, Norway, United States; then Canada and Australia once their terms are read. Draw licences, only those holding a dataset; name the block in the dataset row. The schedule is a stated exception to rule R6 (no timers): a weekly workflow that opens a pull request, never pushes to main | E51 | DECIDED by the owner 25 Nov 2026 (board Open 02); the weekly period and the pull-request form are the supervisor's DEFAULT |
| OSD-D30 | The bag has three ways out: download the files, get a Python file, open in Ophiolite. The "Open in Ophiolite" button is not shipped (absent, not disabled) until the whole path works; Ophiolite's supervisor sends the landing address shape | E47 (bag), E49 (Python file); the button waits outside this family | DECIDED by the owner 25 Nov 2026 (boards Shop 04, 05) |
| OSD-D31 | Speed: map usable within 2 s, 60 pictures a second while moving, no download for an area visited before in the same visit, no download of our files on a return visit; the practices of board Shop 06; order of work: keep the present host, measure a return visit in a real browser first, add a browser cache only if that shows downloads. Four measurements are owed (real laptop and phone, return visit in a browser, zooming, globe with all wells) | E50, numbers in its PR | DECIDED by the owner 25 Nov 2026 (board Shop 06) |
| OSD-D32 | Where `import osd` comes from for the Python file | Installed from this repository (`pip install "osd[readers] @ git+https://github.com/ophiolite-labs/open-subsurface-data"`); publishing the package to PyPI is the owner's (an account and a name) and is not needed for E49 | DEFAULT (supervisor, 25 Nov 2026) |
| OSD-D33 | How the redesign lands without breaking the live site | A second path, `/shop.html`, with no link from the live pages, until the journey test (`MAP-AS-A-SHOP-family.md`, J1–J15) passes whole; then E53 replaces the front page in one PR that deletes the old page | DEFAULT (supervisor, 25 Nov 2026; brief: "behind a flag or a second path") |
| OSD-D34 | Work in progress for this family | R1 (two coding lanes plus one records lane) is a floor, not a cap, for E46–E53: as many Opus lanes side by side as have disjoint claimed paths; the claims board keeps them apart; the controller's disk is checked before a lane is added | DECIDED by the owner 25 Nov 2026 ("open as many agents as you need … so that we don't wait for features too long") |
| OSD-D35 | How a record says it covers a country | record/6, optional `region.national: true`: the publisher presents the dataset as covering the country in `region.country`. A publisher fact, filled by E52 from the publisher's page; replaces the prototype's guess from the size of the box | DEFAULT (supervisor, 25 Nov 2026) |
| OSD-D36 | The board for the Python file showed `osd.get("nlog/nlog", area="F03")`. The catalogue has no contract that says which downloadable file belongs to which well, block or area (assets are per dataset), so narrowing by area cannot be done without guessing | E49 ships `osd.get(id)` and the readers; `area=` refuses with "this dataset cannot be narrowed by area yet" before any request. Narrowing by area needs its own charter first: a versioned per-file membership in the listings | DEFAULT (supervisor, 25 Nov 2026; E49 inbox note 1, Codex F8). Owner: say if narrowing by area should be chartered next |
| OSD-D37 | Licence outlines read from regulators cannot all be CC0 (NLOD 2.0 forbids sub-licensing and changing the terms; OGL-BC, OGL-Alberta and CC BY 4.0 sources likewise), while OSD-D2 says records and outlines are CC0 | Files under `areas/licence/` keep their publisher's licence and credit, named in each file (`source.licence`, `source.credit`); they are outside the CC0 grant unless the source is public domain (BOEM, BLM). One README sentence says so, added by E51 slice 1 | DEFAULT (supervisor, 25 Nov 2026; E51 slice 0 inbox note 2) |
| OSD-D38 | United Kingdom licences: the NSTA User Agreement (June 2023) grants non-commercial use only | DECIDED by the owner, 26 Nov 2026 (owner action 139, choice b): "As opposed to Ophiolite, this is not a commercial project. So it's just an outline, shown some display. So treat it as a non-commercial." United Kingdom licence outlines may be read from NSTA and drawn on this site, kept outside the CC0 dedication, with the regulator's statement and credit beside them (OSD-D37 form). Scope: the judgement covers this catalogue site as a non-commercial display; it does not cover handing the outlines to Ophiolite or to any commercial use, and the file's `source` says so. Until 26 Nov no NSTA geometry was committed; Norway and the United States went first | DECIDED (owner). Owner action 140 (three licence pages) stays open for Canada and Australia |
| OSD-D39 | The gate is over its two minutes: `make check` on CI took 131 s on main before E46 slice 1 (75 s on another run of the same tree) and 145–154 s with it (the cold count about 12 s, area tiles 9 s; the slowest single item is the 22 s setup of `tests/site/test_how_snippets.py`) | E46 slice 1 merged on a green check so that E48 and E51 can start; E46 slice 2 brings the step back under 120 s on three consecutive CI runs before the lane closes (no new station; a cache of regenerable build products in CI is allowed if the measured numbers need it, and is recorded here) | DEFAULT (supervisor, 25 Nov 2026; E46 inbox note 3) |
| OSD-D40 | A return visit after more than ten minutes downloads our files again: GitHub Pages serves different ETags for one file of one deploy from different servers (`W/"6b0713bf-…"`, `…c0`, `…c1` seen on 25 Nov), so every revalidation is a full 200 (`records.json` 153 kB each visit); E50 measurement 2 misses its target (E50 inbox note 2) | E50 may build the browser-cache slice its charter foresees ("Then, by the numbers"): a service worker, cache-first for tile archives under a versioned name, stale-while-revalidate for `records.json` and `areas.json`. Conditions: it never caches HTML, JS or CSS; one published file switches it off and unregisters it for every visitor (tested); acceptance is 0 bytes of our files' bodies on a return visit in Chrome, and Safari reported; it starts after E48 has merged. Owner told in the owner file ("no service worker" undoes it) | DEFAULT (supervisor, 26 Nov 2026) |
| OSD-D41 | E48 puts the first load of `/shop.html` at 1,043,597 bytes, 44 KB over the 1 MB line, because `records.json` (649 kB) and `areas.json` (132 kB) are written pretty-printed (E48 inbox note 2) | The build writes `records.json` and `areas.json` compact (`separators=(",", ":")`); the 1 MB line is not relaxed. E48 makes the change in `src/osd/build.py` / `src/osd/areas.py` inside PR #104, announced in its title. The area key in the address is `area=` (E47 shipped `a=` for access); `areas.pmtiles` stays one file with three layers | DEFAULT (supervisor, 26 Nov 2026; E48 inbox notes 1–3) |
| OSD-D42 | The owner asked when an updated version is released and how to see progress, as Ophiolite has nightly builds | The site keeps publishing on every merge; there is no nightly build and no version number. Instead the site says what changed: a foot line with build date and commit, `/changes.html`, one daily note to the owner (E54) | DEFAULT (ophiolite-ee for the owner, 26 Nov 2026; put to the owner on the Paper board, goes ahead unless the owner says no) |
| OSD-D43 | May E53 switch the front page once J13 is lit and the journey passes whole, with the laptop "usable within 2 s" line still missed (Chrome 2326 ms, Safari 3499 ms on the owner's MacBook, 26 Nov), or does it wait for the line in Chrome and Safari? | Rule A: E53 opens when J13 is lit and the journey passes whole; the laptop 2 s line is a recorded known miss on `/status.html` and stays E50's work. Reason: the owner's comment of 26 Nov on the board says the reason he asked is that the .org front page is still the old one | DECIDED (owner, "approved" on the Paper board, 1 Dec 2026; first taken as a default by ophiolite-ee under the owner's standing delegation, 29 Nov 2026; the owner did not pick) |
| OSD-D44 | The shop, bag and cart words on the page | No bag, basket, cart or shop words anywhere a visitor reads. Header button "Selection" with the count; row button "Select" / "Selected" (aria "Select <title>" / "Remove <title> from the selection"); panel title "Your selection", empty text "Nothing selected yet. The green plus on a row selects a dataset."; the action "Get the data" with the choices below it (Python file, file list, later "Open in Ophiolite"); meta description "…look at a place, select what you want, get the data." Internal ids and file names may stay until E53 renames the page; the family's working title stays in the charters. Done as the first commit of E53, so the front page never shows "Bag" | DECIDED (owner, Paper comment 26 Nov 2026: "The shopping cart was just a sort of analogy. I don't think shopping cart or bag should be used for this kind of case. The end user just wants to import data."; wording by ophiolite-ee after NASA Earthdata Search and USGS EarthExplorer) |
| OSD-D45 | The front page says "237 datasets, N checked this week" and marks a row stale after 30 days, but `verify` runs only when dispatched (R6: no timers); on 28 Nov every row turned stale because nobody had dispatched it since 31 Oct | A second exception to R6 (after OSD-D29 for the licence read): a weekly timer dispatches the full `verify` on main. It reaches every publisher once a week through the same robots-respecting, sharded run a dispatch makes. The same lane makes the weekly `areas` run stop failing when it cannot open its pull request (30 Nov: GitHub Actions may not create pull requests here; the repository setting is not changed): it pushes the branch and says so on a standing issue, and the supervisor opens the pull request (H4) | DEFAULT (ophiolite-ee under the owner's default-approve rule, 1 Dec 2026; the owner can say no on the Paper board) |

## OSD-D18 (23 Oct 2026, supervisor): the gate validates every Collection and a sample of Items; the full STAC tree validates in the verify workflow

Facts: E16 gave every Sodir and NLOG feature an Item (18,432 Items). Recursive offline validation of the
whole staged tree takes 115 s locally and pushes `make check` past its two-minute budget (ENGINEERING.md
"The gate"). Ruling: `make check` validates the catalog, every Collection and, per Collection, the first
and last Item plus up to 20 Items chosen by a fixed seed; `make check-full` validates the whole tree and
runs as a step of the dispatched `verify` workflow on main (never on pull-request runs). Items are
generated by one function from one template, so a sample proves the generator; the full run on main
catches data-dependent escapes before publication. The gate budget stays at two minutes. Lane E16 lands
it with its records (claim extended to `tests/test_stac.py`, `tests/test_outlines.py` one line for the
record/2 `period` field, `Makefile` `check-full`, `.github/workflows/verify.yml` one step).

## OSD-D19 (23 Oct 2026, supervisor): the STAC `osd` extension is versioned in its identifier's query string; frozen copies live in the test fixtures

Facts: OSD-D17 placed the extension schema at one file on main's raw URL, which is also its STAC
identifier. AGENTS.md requires a new identifier on a schema change. A path-based version would
need a new file per version at a new URL. Ruling: the identifier gains `?v=<n>` (the host ignores the
query, so every version resolves to the current file online); the current schema accepts documents
naming any earlier version's URL; each superseded version is frozen as `tests/fixtures/schema/
stac-osd-<n>.json` and the compatibility test validates old documents against their frozen copy.
E19 moves to v2, E18 to v3 on its rebase. Revisit if a STAC client refuses a query string in an
extension identifier.


## OSD-D20 (23 Oct 2026, lane H1): an origin that answers the verifier 404, 410 or 5xx but a browser 2xx is `blocked`, not dead

Facts: NM OCD and PA DEP (ArcGIS Hub) and ohiodnr.gov answer 404 to the verifier's agent and 200 to a
browser agent, from the GitHub-hosted runner (verify comment on PR #30) and from the VPS
(`docs/program/evidence/e22/sources.md`); the dead-link report would open an origin-dead issue for a
publisher that is up. OSD-D9 already calls a refusal of automated requests `blocked`, which awards
no level and never opens an issue. Ruling: after the verifier's own probe and its one retry end in a
terminal 404, 410 or 5xx (never after a 403, 429 or challenge page, which are `blocked` already, and
never after 2xx), the verifier sends one more request of the same URL, paced like every other, with
a browser's user agent (`BROWSER_USER_AGENT`), and closes the response without reading it. A 2xx
after redirects makes the origin `blocked` with the detail "answers a browser, not the verifier
(HTTP <first> to osd-verifier, HTTP <second> to a browser agent)"; any other answer leaves it dead.
Headers cannot tell a 200 challenge page from content, so the detail claims no more than that a
browser was answered, and no level is awarded (OSD-D9). The browser agent is used for that one
question only: listings, licence pages, inventories and files are always fetched as the verifier,
under its own name and robots.txt. `origin.http_status` keeps the verifier's status; both statuses
live in the check detail, so verification/4 is unchanged. `osd verify` prints that detail beside
the level and `osd status` gives it as a blocked record's reason. Revisit if a publisher answers a
browser agent with content it refuses the verifier for a reason we should honour (a stated robots
policy for the origin page, a terms-of-use clause on automated access).

## OSD-D46 (1 Dec 2026, owner direction; two defaults by the supervisor): the front page shows no level code; licences are the first and default outline

Default (a) SUPERSEDED on 2 Dec by OSD-D49 for the front page: no level words there at all; the five words remain on status.html and "How it works".

Owner, Paper comments of 1 Dec 2026 (13 points, verbatim in the program inbox file
`owner-paper-comments-2026-12-01.md`): the codes L0 to L4 mean nothing to a visitor and leave the
interface for words that are also filters at the top; Countries is no outline option; Licences is
first and on at the start. Charter E55. Two things the owner has not ruled on and that go ahead by
default, shown live for correction: (a) the words, starting from Listed / Page checked / Files
checked / Outline from the data / Ready for your tools; (b) licences stay the default even though
only two countries have them, provided the measured cost to "usable" is reported with the change
(charter design 5). The record field `level` and its values are unchanged. Status: DECIDED (owner)
for the direction; DEFAULT for (a) and (b).

## OSD-D47 (2 Dec 2026, owner): the Ask tool is eventually hosted, and calls may be charged for

Owner, 2 Dec 2026, on the Paper boards Ask 01 and Ask 02: "we can do the pragmatic first but we want
to eventually make it hosted and we can charge users for mcp calls so dont forget about it." Local
first (an MCP tool and a Python function on the person's own machine, no server of ours) is the
start, not the end state. Consequences taken now, in the contract (family ASK, E57): the engine
takes the tables' location as an argument and assumes no local files; every row carries source and
licence so a hosted, paid service can leave out rows whose terms forbid it (NSTA non-commercial
display only, OSD-D38; Sodir NLOD 2.0 allows commercial reuse with attribution); the answer has a
count of rows left out by terms. Still to come, each an owner decision when it comes: a server, an
account, a payment path, and which publishers' rows a charged service may carry. Status: DECIDED
(owner) for the direction; the hosted service itself is NOT chartered.

## OSD-D48 (2 Dec 2026, owner go; two defaults by the supervisor): with a kind pressed the marks say whether the data can be got

CHANGED the same day by OSD-D49: the words are Download / At the publisher / After a step / To buy; a dataset whose page did not answer our check is not listed at all. The text below is the morning's.

Owner go of 2 Dec 2026 on the Paper boards Find 01 and Find 02 (charter E56). Four words: "To get
now" (anonymous, files checked or better), "After a step" (registration, request), "To buy"
(purchase), "Listed, files not checked" (anonymous, below files checked). What is known to exist but
offered by no matching dataset stays on the map, faint. Two defaults, shown live for correction:
(a) the four words as written; (b) access `api` (a documented service, no account, no person, no
price) counts as anonymous in this rule. Status: DECIDED (owner) for the direction; DEFAULT for (a)
and (b).

## OSD-D49 (2 Dec 2026, owner ruling; defaults by the supervisor and a reading by the planner, labelled): visitors see no checking levels; an unchecked dataset is not listed; every listed dataset gives a download or a link to click through

Owner, 2 Dec 2026, Paper thread c-x7my7n on the table of level words, verbatim: "users dont give a
crap. we need to ensure all these are checked and if not then not list them. once checked each
dataset gives either a direct download link or the link so that the user can click through and
download themselves." Kept in the program inbox file `findings-2026-12-02-owner-paper-evening.md`.

The owner's words: (a) visitors are not shown checking levels; (b) a dataset that is not checked is
not listed; (c) every listed dataset gives one of two things: a direct download link, or a link to
click through and download at the publisher.

The planner's reading, taken as the default (not the owner's words): "checked" means the
publisher's page answered our check (level L1 or higher); "direct download" means we reached the
files (L2 or higher). On the live catalogue of 2 Dec (237 datasets): 89 direct, 124 at the
publisher, 24 not listed. The lock and price icons stay: they say what the click-through costs.
"Ready for your tools" is an offer (starter projects), not a level: its own filter when the first
one exists, absent until then. The levels stay in the data, on status.html and on "How it works".

The supervisor's defaults, shown live for correction: (1) one word per listed dataset, by this
rule: access purchase "To buy"; registration or request "After a step"; otherwise (anonymous, api)
"Download" at L2 or higher and "At the publisher" at L1. (2) "Not listed" is the front page only:
list, map marks, search, counts and Selection; the catalogue files, `osd get`, the Python function
and status.html are unchanged, and status.html says how many datasets are not listed and why. (3)
An old address that names a dataset no longer listed opens the page with one line saying we could
not check it, and the publisher's link. (4) The level chips become chips for the four words; an old
`l=L2` (or higher) address presses "Download"; `l=L0`, `l=L1` are accepted and ignored. (5) The 13
datasets that answer a browser but refuse our checker stay not listed until a rule for a check
that counts exists (open question below).

This supersedes OSD-D46's default (a) (the five level words on the front page; they remain the
words of status.html and "How it works") and changes OSD-D48: "Listed, files not checked" is gone;
the words are Download / At the publisher / After a step / To buy. Charters: E56 (amended), E65.

OPEN for the owner or planner, not blocking: what check counts for a publisher that answers a
browser and refuses our checker (a browser-run check by the weekly run, or a person's dated check).
Status: DECIDED (owner) for (a), (b), (c); DEFAULT for the reading and for (1) to (5).

