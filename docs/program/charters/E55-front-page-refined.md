## E55 The front page, refined by the owner's reading of it: worded levels and filters at the top, licences first, labels, a short table in the opened row — CHARTERED 1 Dec 2026 (Surface; no strategy, no Codex round; a screenshot is each slice's proof)

Authority: the owner's 13 comments of 1 Dec 2026 on the Paper boards drawn from the live site
(build `2e40608`), kept verbatim with their thread ids in
`~/.local/share/osd-program/inbox/owner-paper-comments-2026-12-01.md` (points 1 to 13; "Reading"
lines there are the design session's, not the owner's); OSD-D44 (Selection wording); OSD-D46
(this charter's two defaults); AGENTS.md (one HTML, one JS, one CSS, no build step, no framework).

**Outcome.** A visitor who has never heard of our levels reads the front page without meeting a
code: what was checked is said in words, and the same words are filters in a bar at the top beside
the kinds of data, applied by a click as on any catalogue site. The map opens with the licences
that hold data drawn; countries are not a choice because the map shows them anyway; each outline
choice has a small picture of what it draws; labels of datasets, wells and licences can be seen
when zoomed in and switched off. Every how-obtained icon says in words what it means. An opened
row is a summary and a short table, not a page of prose. Nothing a visitor could do before is lost:
old links keep their meaning.

**Context today (main `f8bb66b`).** The front page is `site/index.html`, `site/app.js` (944
lines), `site/style.css`; its journeys are `tests/site/front.test.mjs`, with `switch.test.mjs`,
`old-links.test.mjs`, `words.test.mjs`, `pages.test.mjs`, `status.test.mjs`. The level shows as a
badge `L0`…`L4` on each row (`levelBadge`), as a "Level at least" select inside the Filters panel
(`#minlevel`), and in the opened row with "Why this level" and "Known issues" sections. The count
line is `#checked` ("237 datasets, 237 checked this week", a link to status.html). The outline
switch offers Countries, Provinces, Basins, Licences (`KIND_LABEL`), Countries first. The
how-obtained icon carries `title` and `aria-label` only (no visible tooltip on focus, nothing on
touch). A row with "blocked since …" pushes its plus button out of line. Licences exist for the
United Kingdom and Norway (E51). The laptop "usable within 2 s" line is a known miss in Safari
(3487 ms by hand, 1 Dec; status page says so). All front-page points live in the same three
files, so the slices are sequential pull requests of one lane, not parallel lanes: two lanes never
share a path.

**The design the charter fixes.**

1. *No level code where a visitor reads (points 1 to 3).* `L0`…`L4` leave rows, the opened row,
   filters, `how.html`, `status.html` and `starters.html` as visible text; words take their place.
   Starting wording, to be shown to the owner live and changed on their word: L0 "Listed", L1 "Page
   checked", L2 "Files checked", L3 "Outline from the data", L4 "Ready for your tools". The record
   and catalogue field `level` and its values do not change (no schema change, no build change);
   addresses keep `#l=L2` and the like working. `words.test.mjs` gains the rule: no `L[0-4]` token
   in any text a visitor reads.
2. *A filter bar at the top (points 1 to 3).* Visible without opening a panel, above the list and
   map: the worded levels and the kinds ("holds") as chips that toggle; a click applies at once to
   list and map and is written to the address as today's filters are. The Filters panel keeps only
   what does not fit the bar, or goes. On a phone the bar scrolls sideways in one line; it never
   covers the map's controls. It is a bar of chips, never a row of cards.
3. *Less said (points 4, 5).* "In this view" goes. The count line goes; status.html stays reachable
   from the top links or the foot.
4. *The outline switch (points 6, 7, 9).* Countries is not an option. Order: Licences, Basins,
   Provinces. Licences is the default when the address names none. An old link with `o=country`
   opens with no outline drawn and keeps its other meaning (`old-links.test.mjs`). Each option has
   a small thumbnail of what it draws (inline SVG or a few hundred bytes each, no new request on
   first load), in the manner of a map's layer chooser.
5. *The default's speed is measured, not assumed (owner file note on point 7).* Before the default
   changes: the measuring mode's numbers for the default view with and without licences, on the
   controller in Chromium and WebKit, laptop and phone sizes, five runs each, written to
   `docs/program/evidence/e55/default-with-licences.md` and reported in the pull request. If
   licences-on costs more than 200 ms to usable on the controller, the lane says so in the inbox
   before merging and proposes drawing licences after usable; it does not drop the default
   silently. A real-laptop number is one visit by hand through the owner file, never an automated
   opening.
6. *Labels (point 8).* From a zoom where they fit: dataset names, well names where a dataset has
   wells drawn, licence names. One switch per kind of label in the map's controls, state in the
   address, on by default for datasets and licences.
7. *Icons that say what they mean (points 10, 11).* Every how-obtained icon (lock, tag and the
   rest), on rows and in the opened row, shows its words in a tooltip on hover and on keyboard
   focus; on touch the words stand beside the icon. The tag icon is checked against what it means:
   if it reads as "to pay", the lane proposes another drawing in the pull request.
8. *The opened row as a short table (point 12).* Summary, then a table: When, Get it (one link),
   Licence, Holds (a list of the data types by their catalogue names). "Why this level" and "Known
   issues" leave the row; they stay on status.html and in the catalogue. The QGIS and Python
   snippets stay, collapsed, below the table.
9. *Plus buttons in line (point 13).* The plus button has a fixed place in every row whatever the
   badges say.

**Slices (one lane, sequential pull requests; each moves its journey tests in the same pull request).**
A, today: design 3, 7, 9 (points 4, 5, 10, 11, 13). B: design 1 and 2 (points 1 to 3), including
the wording on how.html, status.html, starters.html. C: design 4, 5, 6 (points 6 to 9). D: design 8
(point 12). Each slice bumps `?v=` in `site/index.html`, adds one `changes/` file, and attaches
laptop and phone screenshots (`docs/program/evidence/e55/`).

*Slice E, added 1 Dec (the owner's Chrome measuring visit on build `4c7fdab`: map and list blank
for about 10 s; finding file `inbox/finding-blank-map-10s-2026-12-01.md`).* `site/app.js` awaits the
headers of both tile archives before it makes the map, and the list waits too; on that visit the
cache worker answered the outlines header only at 10116 ms. Design 10: *the map and the list wait
on no tile archive.* The map is made and the list drawn from `records.json` at once; each archive's
source and layers are added when its header arrives; a header that has not come within a stated
limit (start: 2 s) is asked again past the worker, from the network, and whichever answers first is
used; an archive that never answers leaves a map and a list that work, without its outlines.
Acceptance 11: with the outlines header delayed 10 s (and, separately, the areas header), the list
is drawn and the map usable within the laptop target on the controller, the outlines appear when
the header does, and no error is thrown; with the header never answering, the same and the network
retry is observed. status.html's known-miss line gains the reading: Chrome on the owner's MacBook,
return visit, 10792 ms usable on 1 Dec, 60 of 60 frames a second, cause inside the cache worker not
verified. The worker's own hold time in the measuring mode, and why it held a cached header 9 s,
are E50's (`site/sw.js`, `site/measure.js`), not this lane's.

**Acceptance.** Offline, in `tests/site/**`.
1. No text node or attribute a visitor reads on any page matches `\bL[0-4]\b`; `#l=L2` in an
   address still filters.
2. The bar's chips are in the first viewport at 1280x800 and 393x690 with no panel opened; a click
   on "Files checked" leaves only rows at that level or above (or exactly: the lane fixes which and
   says so) in list and map, and the address carries it; a reload restores it.
3. Neither "In this view" nor "checked this week" is on the front page; status.html is one click
   from it.
4. The switch lists Licences, Basins, Provinces in that order, no Countries; a fresh address draws
   licences; `#o=country` draws none and throws nothing; each option has its thumbnail and the first
   load makes no request for them.
5. The evidence file of design 5 exists with the two sets of numbers; the speed tests still pass.
6. Label switches turn each kind on and off; the state survives a reload.
7. Each how-obtained icon shows its words on hover and on focus (a visible element, not only
   `title`); at 393 px the words are beside the icon.
8. An opened row has the four table rows and neither "Why this level" nor "Known issues"; the
   snippets are present and collapsed.
9. The plus buttons of a blocked row and of a plain row have the same left edge (measured).
10. Every journey that passed before passes, moved where its target moved; none is deleted without
    its replacement in the same pull request.

**Out of scope.** The level contract and the verifier; new countries' licences (E51); the starter
project row (E42, E43); the speed work itself (E50 keeps `site/measure.js`, `site/sw.js`).

**Stop rules.** If wording a level needs the record or schema to change, stop. If the default with
licences fails a speed test that passes today, stop and write the numbers to the inbox.

**Ownership and dependencies.** One coding lane (surface). Paths: `site/index.html`,
`site/app.js`, `site/style.css`, `site/page.css`, `site/how.html`, `site/status.html`,
`site/starters.html`, `tests/site/**` (not `speed.test.mjs` beyond the default's address, agreed
with E50), `docs/program/evidence/e55/**`, `changes/**` (new files). E50 keeps `site/measure.js`,
`site/sw.js`, `tests/site/speed.test.mjs`, its evidence, and asks through the supervisor before it
touches `site/app.js`.

**When a point is live.** The supervisor writes its Paper thread id and the build under a "Live"
heading in the inbox file named above; the design session resolves the thread from that.
