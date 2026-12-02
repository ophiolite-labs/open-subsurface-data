# E63 slice 1b: the nine ArcGIS register outlines record the day they were read

2 Dec 2026 (supervisor answer 6). `uv run osd verify --outlines <id>`, one publisher at a time, on branch
`e63-register-read` from main after #153 (which added outline/4 `inputs.<name>.read`). Every rewritten file names
`"read":"2026-12-02"`.

| record | before (23 Oct / 27 Oct) | after (2 Dec) | bytes before → after | outline-derived | file |
|---|---|---|---|---|---|
| sgudds/register-geotermalnych-vrtov | 307 | 307 | 103,547 → 103,567 | pass | rewritten (only `read` added) |
| nzpam/petroleum-wells | 1,302 | 1,301 | 637,305 → 636,839 | pass after answer 8: the layer's own count (`returnCountOnly`, stored `count` part) is 1,301; min_features lowered to 1,301 and re-derived from the bytes read on 2 Dec | rewritten: well MN3P10 (object id 47784) gone from the register; 3 wells' dates moved by 13 h (the publisher's epoch values, e.g. 1633957200000 → 1633910400000) |
| nzpam/seismic-surveys-2d | 990 | 990 | 5,805,041 → 5,805,061 | pass | rewritten (only `read` added) |
| wa-demirs/petroleum-wells | 4,371 | 4,375 | 2,093,512 → 2,095,364 | pass | rewritten; min_features 4,375 |
| bcer/well-surface-holes-permitted | 34,431 | 34,658 | 13,258,649 → 13,346,817 | pass | rewritten; min_features 34,658 |
| sgc/banco-informacion-petrolera-pozos | 25,013 | 25,013 | 9,010,741 → 9,010,761 | pass | rewritten (only `read` added) |
| ut-dogm/oil-gas-wells | 40,422 | 40,494 | 13,629,318 → 13,654,783 | pass | rewritten; min_features 40,494 |
| nd-dmr/wells | 44,018 | 44,120 | 17,453,929 → 17,494,650 | pass | rewritten; min_features 44,120 |
| va-energy/gas-oil-wells | none committed | 8,599 | — | **fail**: 8,599 features, fewer than the 8,605 the rules record; and no licence stated | **no file committed** (as before) |

What the registers changed since October: four grew (wa-demirs +4, bcer +227, ut-dogm +72, nd-dmr +102: new
wells; existing features' positions and names as the diff shows); three unchanged but for `read`; NZP&M's
petroleum wells lost one (1,302 → 1,301, MN3P10; the layer counts 1,301, answer 8: drawn as served) and
Virginia's six (8,605 → 8,599; no licence stated): Virginia stays without a file (answer 8).

Origin pages: sgudds and both nzpam records answered HTTP 403 to the verifier's origin check today (blocked
since 2026-12-02, level L0 in this local verify) while their ArcGIS layers answered in full; the outlines
derive from the layers. Levels here are local and not committed.

Gate: `make test-rest` 793 passed; `make test-real-build` one failure, the known tile test on tippecanoe 2.49.0.
The test of committed outlines under the frozen outline/3 now ignores an input's `read` (the only outline/4
member an old file gains).
