## E63 Dots: a dataset served as a map layer is drawn by the publisher's own shapes, and says what it is made of — CHARTERED 2 Dec 2026 (Kernel + Records; strategy at lane open; one Codex round)

Authority: owner's ok of 2 Dec 2026 on the Paper board Dots 01 (`7L5-0`, page "Dots: what a dataset's
mark on the map says"; script `~/.local/share/osd-program/prototype-2026-11-25/b10-changes-dots.py`),
ideas 1 and 3, kept with the planner's reading in
`~/.local/share/osd-program/inbox/findings-2026-12-02-owner-paper-afternoon.md` (point 3). Idea 2 is
done (H7). Builds on E03 (outlines from the data), E29 (record/5, input format `arcgis`), H7.

**Outcome.** A dataset that its publisher serves as a map layer is on our map as the publisher's own
shapes, not as one dot in the middle of a box, and its opened row can say what it is made of,
counted ("40 fields, 33 gas, 7 oil, one file each"). First the one the owner clicked, "UKCS
petroleum production data by field" (`nsta/production-data-by-field`: 40 field shapes); then the
other map-layer records still shown as dots (28 by the planner's count: 29 records have a Server
`manifest_url`, 1 has an outline). Such a dataset then also reaches "Outline from the data", and
names a licence only where one of its shapes lies (H7).

**Context today (main `ad9d4a8`; the lane's strategy verifies and corrects).** `src/osd/outlines/`
derives a record's committed outline from its `inputs` under rules in `rules.yaml` (OSD-D11); the
input format `arcgis` (an ArcGIS Map or Feature Server layer) exists since record/5 and nine records
use it (E29), eight with a committed outline (`va-energy/gas-oil-wells` has none: its certificate had
expired, E36). Of the 29 records with a Server `manifest_url`, the other 20 carry the layer's address
only as the verifier's listing address, not as an outline input, so 21 are still dots, not 28. Why
(corrected by the lane, 2 Dec, inbox `e63.md` note 1): E29's scope was the 13 ArcGIS records listed at
main `7d86017` (four refused for size, over 50,000 features); 16 records were added after it by the
catalogue lanes, and adding a record never adds an outline input. A record
without an outline is placed by its box middle and since H7 names no country or licence from it.
The catalogue's `records.json` says nothing about what a dataset's shapes are.

**The design the charter fixes.**

1. *The publisher's layer becomes the record's outline input*, as a publisher fact (url, CRS and
   units as the publisher states them), per record, only where the publisher's terms and robots
   rules allow the read (checked and written per publisher in the evidence; NSTA's terms are
   OSD-D38). Extraction rules are tool configuration in `rules.yaml`, never record fields.
2. *The outline is derived by the existing path* (`osd verify <id> --outlines`, the network run a
   maintainer or the verify workflow makes), committed under `outlines/`, and checked by the weekly
   verify like every other outline. No new network path. A layer too large to commit as it is
   (the strategy sets the bound from the files already committed) is simplified by the existing
   rule or left as a dot with the reason written; nothing is approximated silently.
3. *"Inside": what the dataset is made of, counted at build time.* Where the rule for a record
   names a publisher attribute to count by (for the fields layer: the field type, gas or oil), the
   build writes into that record's catalogue entry a small list: the thing counted in the
   publisher's word (fields), the total, and the counts per value. Only counts of the committed
   outline's features; nothing about files unless the listing gives one file per feature and the
   strategy can state that from the listing. The page shows it in a later Surface slice (E64); this
   epic ends at the catalogue field, with its contract stated (a build-output field: if a schema
   under `schema/` describes that output, it is bumped and named in the pull request title).
4. *A click target per shape.* Each outline feature keeps the publisher's name for it and, where
   the publisher gives one, the address of that feature's own file, so that the page can name the
   field and link its file (shown by E64). Publisher's words only.
5. *Order.* Slice 1: `nsta/production-data-by-field` end to end (input, rule, outline committed,
   "Inside" in the catalogue, the record at "Outline from the data" in a local verify, licences
   named only where a field lies, with the count stated). Slice 2: the survey of the other
   map-layer records as a table in the evidence (id, layer, feature count, geometry kind, terms,
   verdict: draw, simplify, leave with reason), then those with verdict "draw" in batches by
   publisher, one pull request per batch.

**Acceptance.**

1. Offline, in the gate: a fixture ArcGIS layer of polygons with a type attribute derives to the
   committed fixture outline; the build writes "Inside" for it (thing, total, per value) and no
   "Inside" for a record whose rule names no attribute; a feature keeps its publisher name and file
   address (mutations named in the pull request: the count taken from the wrong attribute; a
   feature dropped).
2. Offline: with its outline, the fixture record names the fixture licence its shape lies in and
   not the one its box middle lies in (the H7 tests extended, not replaced).
3. Slice 1, recorded in the pull request from a local build and a local verify: 40 features, 33
   gas and 7 oil (or the lane's numbers with the difference explained); the licences and blocks the
   record now names; its level; the committed file's bytes; a screenshot of the map around the
   southern North Sea from the local build with the shapes drawn and no dot.
4. Slice 2: the survey table committed; for each batch the same numbers per record; records left
   as dots listed with the reason.
5. The first-load budget test of the site stays green; the outline tiles' size before and after is
   stated in each pull request.
6. Every existing outline is byte-identical after the change (the derivation of other records is
   untouched).

**Out of scope.** Anything in `site/**` (the "Inside" row, the click card and the three marks are
E64); fields as an area kind (parked under E56); datasets that are not served as a map layer;
publishing shapes whose terms do not allow it.

**Stop rules.** If a publisher's terms or robots rules forbid the read or the display, that record
stays a dot, with the reason in the survey; continue. If "Inside" needs a schema change that would
invalidate existing catalogue files, stop and write the note. If slice 1's outline moves the
first-load weight over the budget, write the numbers and continue on the default "outline tiles
only, nothing added to first load".

**Ownership and dependencies.** Kernel + Records lane. Paths: `records/**` (only the `inputs` of the
map-layer records it draws, named per pull request), `src/osd/outlines/**`, `outlines/**` (new
files for those records), `src/osd/build.py` (the "Inside" field only), `tests/test_outlines*.py`,
`tests/test_build.py` (its tests), `tests/test_areas.py` (the H7 tests extended),
`tests/fixtures/outlines/**`, `schema/**` only if design 3 requires it (announced),
`docs/program/charters/E63-*`, `docs/program/evidence/e63/**`, `changes/**` (new files). Depends on
nothing; E64's "Inside" row depends on slice 1.
