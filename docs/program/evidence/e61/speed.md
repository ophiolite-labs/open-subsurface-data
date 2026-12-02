| browser | visit | usable ms | answer ms | answer after usable, ms (median of 5) |
|---|---|---:|---:|---:|
| Chromium | first, nothing cached | 3345 | 2354 | -1032 |
| Chromium | again, from the cache | 3018 | 2047 | -980 |
<!-- Chromium runs {"cold":[[3251,2227.300000190735],[3345,2354.1000003814697],[3885,2745.2000007629395],[3848,2721],[3206,2174]],"warm":[[3018,2011.7000007629395],[2920,1959.9000005722046],[3047,2057.7000007629395],[3066,2085.8999996185303],[3015,2047.4000005722046]]} tables fetched [["wells.json",244769],["wells.csv.gz",3593426],["tops.json",2000],["tops.csv.gz",379704],["units.json",1491],["units.csv.gz",2181]] -->
| WebKit | first, nothing cached | 2348 | 2126 | -342 |
| WebKit | again, from the cache | 1846 | 1514 | -343 |
<!-- WebKit runs {"cold":[[2475,2126],[2059,2179],[2348,2006],[1957,2090],[2539,2188]],"warm":[[1961,1577],[1846,1514],[1785,1385],[1766,1423],[2070,1742]]} tables fetched [["wells.json",244769],["wells.csv.gz",3593426],["tops.json",2000],["tops.csv.gz",379704],["units.json",1491],["units.csv.gz",2181]] -->
