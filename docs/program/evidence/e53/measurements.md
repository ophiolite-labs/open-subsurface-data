# E53 acceptance 4: the first load at `/`

Controller: headless Chromium with SwiftShader, 1400 × 900, offline over the build in `site/data`, 29 Nov 2026.
Four alternating runs of the measuring mode at `#map=5.00/57.0000/3.0000` (`measure-before-after.mjs`).

| page | usable (median) | list (median) | drag + zoom (median) | runs, usable ms |
|---|---|---|---|---|
| before: `/shop.html?measure=1` (main before the switch) | 1247 ms | 447 ms | 31.5 fps | 1238, 1240, 1247, 1269 |
| after: `/?measure=1` | 1253 ms | 442 ms | 32.0 fps | 1253, 1199, 1220, 1328 |

Not worse: the two are within the run-to-run spread (6 ms on the median, spread 31 ms and 129 ms).

First load from the site at `/` (the budget test in `tests/site/speed.test.mjs`): 849 204 bytes in 22
requests at the default view, 845 471 bytes in 27 requests at the North Sea, under 1 MB; the libraries
(MapLibre, PMTiles, from unpkg) and the fonts are reported apart as before.

The laptop "usable within 2 s" line stays the known miss shown on status.html (OSD-D43); a real-laptop
number after the switch is asked of the owner as one manual visit (inbox note 3).
