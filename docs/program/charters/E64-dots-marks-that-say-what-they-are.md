## E64 Dots: the map says what its marks are and counts what the view holds — CHARTERED 2 Dec 2026 (Surface; no strategy, no Codex round; a screenshot is each slice's proof)

Authority: owner's ok of 2 Dec 2026 on the Paper boards Dots 01 (`7L5-0`, idea 4 as drawn, and the
page side of ideas 1 and 3) and Dots 02 (`7S3-0`, ideas 1 to 3; idea 4, pies, not now); scripts
`~/.local/share/osd-program/prototype-2026-11-25/b10-changes-dots.py` and `b11-dots02.py`; the
planner's reading in `~/.local/share/osd-program/inbox/findings-2026-12-02-owner-paper-afternoon.md`
(point 3). Follows E56 in the same lane and the same files.

**Outcome.** A visitor can tell, without a click, what they are looking at: a strip on the map
counts each kind of thing in the view beside the mark the map uses for it; a green circle says what
it counts ("1.1k wells") and a click on it lists the datasets behind it; a dataset with no shapes
of its own is drawn by one of three marks that say what kind of place it is; the chips at the top
say how many datasets of the view hold each kind. An opened row of a dataset drawn by the
publisher's shapes says what it is made of.

**Context today (main `ad9d4a8`; the lane verifies at open).** Green circles count wells only and do
not say so; seismic surveys are thin outlines counted nowhere; a dataset without shapes is one
black dot at its box middle, the same dot as a single well or site; the chips filter datasets and
carry no numbers; nothing on the page explains circle, outline and dot. E56 puts a key on the map
while a kind is pressed.

**The design the charter fixes.**

1. *One strip, not two.* The strip of this charter and the key of E56 are the same element: always
   present, it lists the kinds of thing in the view, each with its mark and its count (wells, 3D
   seismic surveys, 2D seismic surveys, datasets placed by a mark of design 3, and others the map
   draws), changing as the map moves; while a kind is pressed it also carries E56's looks and the
   line "by dataset, not by well". It covers no control at 393, 850 and 1440 px and can be folded.
2. *The circle says its word, and a card on click.* "1.1k wells" where there is room, the number
   alone where not; a click opens a card: the count in full, by dataset, and what else lies there
   (surveys, placed datasets), each a link that opens the row.
3. *Three marks for a dataset with no shapes to draw* (as on the board): a dot for a single place
   (a well, a test site, a core store); a ring with a number for "somewhere in this region, no
   shapes known"; a dashed box for a national register placed by its box. Which mark a dataset
   gets is one rule of fields the catalogue already has (the lane states it and lists the datasets
   per mark in the pull request; where the catalogue cannot tell a single place from a region, the
   stop rule holds). The strip names the three.
4. *Numbers on the chips.* Each kind chip carries the number of datasets of the view that hold that
   kind. Chips count datasets, the strip counts things on the map: the two must not look like the
   same number (different place, different form, and the strip's unit word on every count).
5. *"Inside" and the shape's name.* For a dataset whose catalogue entry carries E63's "Inside", the
   opened row shows it as one row of the short table ("Inside: 40 fields, 33 gas, 7 oil"); a click
   on one of its shapes names it in the publisher's words and links its file where the catalogue
   gives one. After E63 slice 1 has merged.
6. *Not now.* Circles divided by kind (pies): it waits until circles count more than wells.
7. *Slices, one pull request each, in this order:* 1 the strip (design 1; taking over E56's key);
   2 circle word and card; 3 three marks; 4 chip numbers; 5 "Inside" (when E63 slice 1 is in).
8. *Speed.* Counting the view must not move "usable": counts are computed after first draw and on
   move end; the measured "usable" on the controller is reported per slice; the budget test stays
   green.

**Acceptance.** Site tests in `tests/site/`, offline, on the harness catalogue.

1. The strip's counts equal the harness's known numbers for two views and change on a move; each
   count shows the same mark the map draws; with a kind pressed it carries the looks; no overlap
   with a control at 393, 850, 1440 px; folded state kept for the visit.
2. A circle's text carries the unit word when wide enough; its card lists the datasets with
   counts that sum to the circle's number; a link in the card opens that dataset's row.
3. Each of three fixture datasets gets its mark by the rule; the strip names them; a table test of
   the rule (mutation: the rule returning the dot for everything fails).
4. Chip numbers equal the count of listed datasets of the view per kind and differ in form from
   the strip's counts (asserted on markup, shown in the screenshot).
5. A fixture catalogue entry with "Inside" shows the row; one without shows none; a click on a
   fixture shape shows the publisher's name and the file link.
6. `words.test.mjs` passes (no level code; no bag, basket, cart or shop word). Old links open as
   on main.
7. Budget test green; measured "usable" beside main's in each pull request; laptop, 850x929 and
   phone screenshots in `docs/program/evidence/e64/`.

**Out of scope.** Pies; any schema, record or build change (E63 gives "Inside"); areas by word and
fields (parked under E56); `site/sw.js`, `site/measure.js`, `site/foot.js`.

**Stop rules.** If the rule of design 3 cannot tell a single place from a region with the
catalogue's fields, write the smallest field needed to the inbox and continue on two marks (dashed
box for national, ring for the rest). If counting the view costs more than 100 ms per move on the
controller's phone profile, count on idle and say so in the strip ("counting…").

**Ownership.** Surface lane, the same lane as E56, after E56's slices: `site/index.html`,
`site/app.js`, `site/style.css`, `tests/site/**` (not `speed.test.mjs` beyond an address),
`tools/shot.mjs`, `docs/program/evidence/e64/**`, `changes/**` (new files).
