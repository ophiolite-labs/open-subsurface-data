# E61 strategy: the site shows a result from the link (lane e61-ask-result, 2 Dec 2026)

Charter: `E61-ask-the-site-shows-a-result-from-the-link.md`. Brief: E56/E64 site lane continues.

## Context, verified against main dc1a911

- The link is `https://opensubsurfacedata.org/#` + the ask/1 address (`src/osd/ask.py` `SITE`, `link()`); the
  page reads its fragment in four places with `new URLSearchParams(location.hash.slice(1))` (app.js: the
  first kinds, the licence index, `hashKind`, `readHash`) and writes it in `writeHash` with `replaceState`.
  Nothing reads `ask=` today.
- **Collision:** the page's own key `area=` (the clicked area, E48) is also an ask/1 argument. Read naively,
  an ask address with `area=NO:21156` would select an area on the page.
- Tables in a local build: `site/data/tables/` wells.json 244,469 B (area names: 237 countries, 4,546
  provinces, 938 basins, 2,792 licences), wells.csv.gz 3,593,126 B (32.3 MB of CSV, 168k rows; 6,905
  lines quoted; one coordinate written `-110.0`), tops.json + tops.csv.gz 379,404 B (6.6 MB, no quotes),
  units 1,881 B. Fixture tables: `tests/fixtures/ask/tables/` (format `csv`, not gzipped); 18 goldens with
  `calls.json` (three with `withhold`), each golden the canonical answer plus a newline.
- The engine's canonical form is Python `json.dumps(sort_keys, (',', ':'), ensure_ascii=False)`; numbers are
  read with `json.loads(raw)`, so `-110.0` stays a float and prints `-110.0` (JavaScript would print
  `-110`). jsonschema here is 4.10.3 (its messages are the question refusals' words).
- Sources in wells.json are catalogue ids (`sodir/factpages`, `nlog/nlog`, ...): a row's source can open
  that dataset's row on the page.
- Pages serves `.gz` as a file (no Content-Encoding), so the bytes fetched are the bytes the header's sha256
  names.

## Design (the charter's, made concrete)

- **The address split.** The question is the run of the fragment from `ask=` up to and including the first
  `count_only=` after it (every ask/1 order ends with count_only); without one, to the end (then refused as
  missing). Everything before and after is the page's own keys. `pageHash()` in app.js returns those keys;
  the four readers use it, and `writeHash` writes the question first and the page's keys after it, so the
  question survives a pan. An unknown or misplaced argument inside the run is refused as ask/1 refuses it.
- **app.js (the lines that notice ask=):** `askOf()`/`pageHash()`, a script element for `ask.js?v=` when
  the question is there (at start and on `hashchange`), and `window.osdAskHost` (a promise of the map once
  drawn). No CSS for the panel in style.css: ask.js brings its own `<style>`.
- **ask.js:** (a) the answerer, a port of `src/osd/ask.py` (parse_address, the question checks with
  jsonschema's words, the table reader with sha256 via `crypto.subtle` and gunzip via
  `DecompressionStream`, the snapshot and `_core`/`answer` with `withhold`, the canonical form with
  Python's float text); exposed as `window.osdAskEngine` for the tests; (b) the panel in `#side` in the
  list's place (list and detail hidden while it shows), the marks on the map (a source and a circle layer of
  their own, magenta with a white rim, above every other layer), the loading line with the file and its
  size (and the bytes so far), the refusals, Close (the fragment without the question; `hashchange` makes
  the page's keys take effect).
- **Tables are kept for the visit** in the module (keyed by the header's bytes, as the engine does): the
  wells file is fetched once per visit.

## Slices

1. The answerer and the file checks: `site/ask.js` engine part, `tests/site/ask.test.mjs` (18 goldens in the
   browser over the fixture tables served by a route; a tampered file refused), `package.json`.
2. The panel, the marks, the address split in app.js, loading and refusal states, the request-log test of
   the plain address, screenshots (live test case 17 of 114 and PL 046 114 at 1280, 850, 393), seconds
   from usable to answer (Chromium, WebKit), bytes fetched, changes file.

## Stop rules (the charter's)

A golden not equalled without changing ask/1; the test case over 8 s from usable on the controller; bytes in
the plain address's first load beyond the lines that notice `ask=` (stated in the PR).
