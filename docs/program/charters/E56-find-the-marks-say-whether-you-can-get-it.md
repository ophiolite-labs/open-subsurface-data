## E56 Find: with a kind pressed, the marks say whether the data can be got — CHARTERED 2 Dec 2026 (Surface; no strategy, no Codex round; a screenshot is each slice's proof)

Authority: owner go of 2 Dec 2026 ("go with your recommendation", on the Paper boards Find 01 `7XK-0`
and Find 02 `84W-0`, page "Find: which areas hold the data you are after"), kept with the planner's
reading in `~/.local/share/osd-program/inbox/owner-go-2026-12-02-find-and-ask.md` (part A); OSD-D48
(the four words and the `api` default); OSD-D44 (Selection wording); OSD-D46 (level words);
AGENTS.md (one HTML, one JS, one CSS, no build step, no framework).

**Outcome.** A visitor presses a kind of data ("Well logs", "3D seismic", any other) and sees where
that data is and whether they can have it: every matching mark on the map carries one of four
looks, a key on the map names them, and what is known to exist but is offered by no matching
dataset stays on the map, faint. The same four words stand on the list rows and in the Selection.
Place first, areas second (owner's correction).

**Context today (main `12a98d1`; the lane verifies at open and corrects this paragraph in its first
pull request if the code disagrees).** The kinds are chips in the filter bar at the top (E55);
pressing one narrows list and map to the matching datasets. Things drawn from registers (well
points, survey outlines) that belong to no matching dataset are removed from the map: the Norwegian
wells vanish under "Well logs", 636 Sodir 3D survey outlines under "3D seismic". A row shows a
how-obtained icon with a tooltip in words (E55 slice A) and the level in words (OSD-D46). The
catalogue gives each dataset `origin.access` (anonymous, registration, api, request, purchase) and
`level` (L0 to L4); nothing new is needed from the build.

**The design the charter fixes.**

1. *Four words, one rule.* A dataset has exactly one of: "To get now" (access anonymous or api, and
   level L2 or higher); "After a step" (registration or request); "To buy" (purchase); "Listed,
   files not checked" (anonymous or api, level L0 or L1). The rule is one function of `access` and
   `level` in `site/app.js`, used by marks, rows and Selection alike. The words are the starting
   wording, shown live for the owner's correction (OSD-D48).
2. *Marks.* With one or more kinds pressed, the marks of matching datasets (dots, well points,
   outlines) take the look of their dataset's word. With no kind pressed the map is as today. Four
   looks that differ by more than hue (shape, fill or dash as well as colour: readable in grey and
   by a colour-blind reader), chosen by the lane and shown in the screenshots.
3. *Known, not offered.* Things drawn that no matching dataset offers stay visible and faint, never
   removed, and never selectable as if they matched. The key calls them "Known, no matching dataset".
4. *Key.* A small key on the map, present only while a kind is pressed, names the looks in use in
   the current view (not the ones absent). It covers no control at 393, 850 and 1440 px.
5. *Rows and Selection.* Each list row carries its word (the how-obtained icon stays; the level
   words stay one click deeper, in the opened row). The Selection says "N to get now, M need a step
   first" (purchase and not-checked counted in words of their own when present).
6. *The honest limit, on the page.* The answer is per dataset, not per well or per survey: the key
   says so in one short line ("by dataset, not by well").
7. *Old links keep their meaning.* `k=` addresses open as before, now with the looks.
8. *Speed.* The first-load budget test stays green; the measured "usable" on the controller with a
   kind pressed (measuring mode, Chromium and WebKit, 5 runs, median) is reported in the pull
   request beside today's.
9. *Slices.* 1: designs 1 to 4, 6, 7 (marks, faint, key). 2: design 5 (rows, Selection). One pull
   request each, in that order. PARKED, not in this lane until the planner says: areas coloured the
   same way with a list of areas and counts; fields as an area kind, United Kingdom first (Find 01).

**Acceptance.** Site tests in `tests/site/`, offline, on the harness catalogue.

1. With "Well logs" pressed, a fixture dataset of each of the four words draws its marks in the
   look of that word (asserted on the layer's paint or feature state, one per word).
2. A fixture register's points with no matching dataset are still rendered, at the faint look, and a
   click on one selects nothing (mutation: the old filter that removes them makes the test fail).
3. The key lists exactly the looks present in the view and the line "by dataset, not by well";
   with no kind pressed there is no key. At 393, 850 and 1440 px it overlaps no control.
4. The rule: a table test over all access and level pairs gives the word of design 1 (25 pairs).
5. Rows show the word; the Selection sentence counts by word for a mixed fixture selection.
6. `words.test.mjs`: no level code and no bag, basket, cart or shop word in any new text.
7. An old address with `k=` and `l=` opens the same datasets as on main.
8. Budget test green; the measured numbers of design 8 in the pull request.
9. Laptop (1280x800), 850x929 and phone (393x690) screenshots of "Well logs" and "3D seismic"
   pressed over the North Sea in `docs/program/evidence/e56/`, named in the pull request; the live
   counts by word (whole map, by dataset and by mark) stated beside the boards' numbers (wells under
   "Well logs": 6,738 / 44,022 to buy / 115,652 known only; 3D surveys 483 / 3 / 1 / 636), with any
   difference explained.

**Out of scope.** Any per-well or per-survey answer; areas coloured by word and the areas list;
fields; any schema, record or build change; `site/sw.js`, `site/measure.js`, `site/foot.js`.

**Stop rules.** If a look cannot be drawn for a mark kind without a build change (a tile lacking the
dataset id or its access), stop that mark kind, write the smallest list of fields needed to the
inbox and continue with the others. If the faint marks cost more than 300 ms of "usable" on the
controller, write the numbers and continue on the default "faint marks drawn after usable".

**Ownership.** Surface lane. Paths: `site/index.html`, `site/app.js`, `site/style.css`,
`tests/site/**` (not `speed.test.mjs` beyond an address), `tools/shot.mjs` (selectors it moves),
`docs/program/evidence/e56/**`, `changes/**` (new files). E55 is closed by this charter's opening;
the owner's corrections to E55's wording come to this lane while it is open.

## Amendment, 2 Dec 2026 (afternoon; owner's Paper comments and the Dots boards)

- *Slice 0, before slice 1, its own pull request* (owner, Paper threads c-9y3bqe and c-wan843, in
  `~/.local/share/osd-program/inbox/findings-2026-12-02-owner-paper-afternoon.md`): (a) the highlight
  of an opened dataset's shapes is thinner: survey outlines about 1.5 (from 3.5), other highlighted
  lines at most 2.5, the colour and fill carry the highlight; before and after screenshots of the
  NLOG row opened at the same view. (b) The Names switch (Datasets / Wells / Licences) leaves the
  map: the outline thumbnails are enough; names show by default where they fit (areas with their
  outline kind, datasets, wells at their zooms). `n=`, `nd=`, `nw=` in old addresses are accepted
  without error and change nothing a visitor would miss (stated per switch in the pull request).
- *Design 4's key is the first form of one strip.* E64 (Dots) makes it the strip that also counts
  the view: build the key as a strip element that E64 extends, not as a separate box.
- After slice 2 the lane continues with E64 in the same files.

## Amendment, 2 Dec 2026 (evening; owner ruling OSD-D49). Where it differs from the text above, this holds.

Owner, verbatim: "users dont give a crap. we need to ensure all these are checked and if not then
not list them. once checked each dataset gives either a direct download link or the link so that
the user can click through and download themselves." The Names switch going and the thumbnails
staying is now the owner's word as well (thread c-6fdk8g): slice 0 as amended this afternoon.

1. *The rule (replaces design 1).* A dataset at level L0 is **not listed**. Every listed dataset
   has exactly one word: access purchase "To buy"; registration or request "After a step";
   otherwise (anonymous, api) "Download" at L2 or higher and "At the publisher" at L1. "Listed,
   files not checked" does not exist. One function of `access` and `level`; a table test over the
   25 pairs.
2. *No checking level on the front page.* The level chips and the level label on rows and in the
   opened row go; nothing on `index.html` names a level in a word or a code. In the chips' place:
   chips for the four words (a chip is shown only when the catalogue has such a dataset). "Ready
   for your tools" is not shown until a starter project exists (its filter is E42/E43's to add).
   status.html and how.html keep the levels in words, unchanged, and status.html gains one line:
   how many datasets are not listed and why (from the catalogue's `reason`), with their names one
   click deeper.
3. *Not listed means the front page:* list, map marks (dots, outlines, well points of that
   dataset), search, counts, Selection. No build, record or schema change: the page leaves them
   out. An old address naming such a dataset opens the page with one line ("We could not check
   this dataset, so it is not listed. The publisher's page: …") and nothing selected.
4. *Every listed row gives its link, in the row and in the opened row:* "Download" leads to the
   files (the existing Select / Get the data path, and the direct file link where the catalogue has
   one file); the other three words carry a link that opens the publisher's page in a new tab,
   worded by the word ("At the publisher", "Sign up or ask at the publisher", "Buy at the
   publisher": the lane's wording, shown for correction). The how-obtained icons (lock, price)
   stay with their tooltips. Acceptance: on the harness catalogue every listed dataset has exactly
   one of the two kinds of link, and none has neither (mutation: a dataset without an origin
   address fails the test and is reported, not hidden).
5. *Old addresses.* `l=L2`, `l=L3`, `l=L4` press "Download"; `l=L0` and `l=L1` are accepted and
   ignored. `k=` as before.
6. *Marks (designs 2 to 4, 6):* unchanged except that the looks are the four words of point 1.
7. *Slices, replacing design 9:* 0 thinner highlight, no Names switch (in flight); 1 this ruling
   (points 1 to 5: not listed, no levels, word and link on every row, word chips); 2 marks by word,
   known-not-offered faint, the strip's first form; 3 the Selection sentence. Then E64.
8. *Acceptance added:* `words.test.mjs` gains: no level word of OSD-D46 and no level code in any
   text of `index.html` as rendered; a harness dataset at L0 is absent from list, map layers'
   features, search results and counts, and its old address shows the one line; counts stated in
   the pull request from the live catalogue (2 Dec: 89 Download-capable by level, 124 at the
   publisher by level, 24 not listed; by word after access is applied: the lane's numbers).
9. *Stop rule added.* If a not-listed dataset's marks cannot be left out without a build change (a
   tile feature without its dataset's level), write the smallest field needed and continue on the
   default "its marks are drawn at the faint look of known-not-offered and cannot be opened".

