# E56 slice 2: usable with a kind pressed (controller, 2 Dec 2026)

`node docs/program/evidence/e56/speed.mjs <main's site/>`: the live catalogue's local build, Chromium 1280x800 (SwiftShader), WebKit 850x929, a fresh profile per run, no service worker, 5 runs, the median. "main" is main at 0db4f03 (before E56 slice 1) on the same data.

| browser | page | view | usable ms (median of 5) | list ms |
|---|---|---|---:|---:|
| Chromium | branch | no kind | 1912 | 260 |
| Chromium | branch | Well logs | 2029 | 318 |
| Chromium | branch | 3D seismic | 1955 | 286 |
| Chromium | main | no kind | 2023 | 292 |
| Chromium | main | Well logs | 1853 | 267 |
| Chromium | main | 3D seismic | 1799 | 267 |
| WebKit | branch | no kind | 1598 | 409 |
| WebKit | branch | Well logs | 1564 | 384 |
| WebKit | branch | 3D seismic | 1562 | 359 |
| WebKit | main | no kind | 1446 | 353 |
| WebKit | main | Well logs | 1367 | 336 |
| WebKit | main | 3D seismic | 1431 | 347 |

Runs:
```
{"browser":"Chromium","page":"branch","view":"no kind","usable":1912,"list":260,"runs":[2394,1651,1843,2315,1912]}
{"browser":"Chromium","page":"branch","view":"Well logs","usable":2029,"list":318,"runs":[2170,2046,1898,2029,1965]}
{"browser":"Chromium","page":"branch","view":"3D seismic","usable":1955,"list":286,"runs":[1955,2193,1986,1881,1866]}
{"browser":"Chromium","page":"main","view":"no kind","usable":2023,"list":292,"runs":[2071,1754,2029,1900,2023]}
{"browser":"Chromium","page":"main","view":"Well logs","usable":1853,"list":267,"runs":[1831,2073,1857,1731,1853]}
{"browser":"Chromium","page":"main","view":"3D seismic","usable":1799,"list":267,"runs":[1865,1735,1799,1778,1855]}
{"browser":"WebKit","page":"branch","view":"no kind","usable":1598,"list":409,"runs":[1852,1596,1622,1598,1479]}
{"browser":"WebKit","page":"branch","view":"Well logs","usable":1564,"list":384,"runs":[2428,1564,1510,1539,1613]}
{"browser":"WebKit","page":"branch","view":"3D seismic","usable":1562,"list":359,"runs":[1495,1557,1639,1562,1598]}
{"browser":"WebKit","page":"main","view":"no kind","usable":1446,"list":353,"runs":[1446,1427,1507,1434,1598]}
{"browser":"WebKit","page":"main","view":"Well logs","usable":1367,"list":336,"runs":[1367,1562,1420,1347,1327]}
{"browser":"WebKit","page":"main","view":"3D seismic","usable":1431,"list":347,"runs":[1439,1431,1337,1315,1446]}
```
