# H7 follow-up: country not from the box middle. records.json before and after, one local `osd build` each (2 Dec 2026, offline)

Before: main 043ecaa (count rule `e46-count-2`). After: branch h7-country-from-own-shape (`e46-count-3`).

Exactly four records change, in country only. Province, basin, licence and blocks don't change for any record.

| record | country before (box middle) | after (region.country) |
|---|---|---|
| azu/data-room | BA | HR |
| dov/boringen-geothermie | NL | BE |
| ngu/grunnvannsborehull | SE | NO |
| sodir/faults-and-boundaries | FI | NO |

Countries that hold data: 68 before, 69 after. HR now holds data. BA, NL, SE and FI each still hold data from other records.
