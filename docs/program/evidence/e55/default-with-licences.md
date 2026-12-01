# E55 slice C: the default with licences on, measured before the default changed (charter design 5)

Measured on the controller only (ophiolite-epic-01, headless), on 1 Dec 2026, against this tree's site
before slice C's edits (branch e55-levels-in-words), through the measuring mode
`/?measure=1#map=5.00/57.0000/3.0000` with `&o=country` (then the default) and `&o=licence` (the
proposed default). Script: `licences-speed.mjs` beside this file (reuses the E50 way: `osdMeasure.done`,
"usable" = `idleMs`). Five runs per variant, the order alternating each run. Laptop 1280×800 @2x;
phone 393×690 @3x, touch, in Chromium throttled to 30/15 Mbit/s, 40 ms. No browser opened on the Mac.

| browser | size | Countries usable (median ms) | Licences usable (median ms) | difference |
|---|---|---|---|---|
| Chromium | laptop | 2278 | 2264 | −14 |
| Chromium | phone | 2257 | 2326 | +69 |
| WebKit | laptop | 1864 | 1799 | −65 |
| WebKit | phone | 1519 | 1540 | +21 |

All five runs (ms): Chromium laptop 2278 2336 2164 2278 2465 vs 2264 2273 2359 2195 2264; Chromium phone
2382 2257 2205 2229 2344 vs 2326 2200 2371 2450 2270; WebKit laptop 1961 1864 1972 1722 1648 vs 1583 1899
1803 1768 1799; WebKit phone 1494 1607 1519 1537 1491 vs 1468 1540 1660 1517 1646.

At idle the licence view moves about 138 kB more from the site (968 vs 830 kB, 21 vs 20 requests): the
licence index and its outlines replace the country outlines.

Reading: every difference is inside the run-to-run spread (100–300 ms) and far under the charter's stop
line of 200 ms; licences are drawn at the start, not after usable. Raw runs: `build/e55-licences-speed.json`
on the controller (not committed). A real-laptop number, if wanted, is one visit by hand (inbox).
