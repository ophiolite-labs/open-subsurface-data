# E63 slice 2, batch 5: Ontario's petroleum wells drawn as their own points

2 Dec 2026, lane osd-e63, branch `e63-on-mnr` from main `e135557`. Supervisor answers 10 to 18.

## Listed (answer 18)

Live level **L2** (`origin/verification-results` 774ca0b and the live `records.json` agree).

## The wellbore rule (answer 15): stated, for the supervisor

The publisher's words: "The locations of wells that have been drilled for **oil production, gas or salt resources
or for underground storage of hydrocarbons**" (title "Petroleum wells", Ontario Petroleum Data System). Oil and
gas wells hold under the rule; **salt-resource wells are in the same layer** and are not petroleum, gas, geothermal
or stratigraphic wells. The layer's type field was not read (the rule asks only for the name), so their number is
not known here; a `keep` on the type field would leave them out. Drawn as the publisher serves it; the choice is
the supervisor's before merge (inbox note 13).

## Terms and robots

- Terms: Open Government Licence – Ontario, redistribution allowed, attribution required (the record).
- Robots: `ws.lioservices.lrc.gov.on.ca/robots.txt` answers 404, read as no rules.
- Requests: `uv run osd verify --outlines` only (robots, origin page, layer description, count, 14 pages under
  maxRecordCount 2000), User-Agent `open-subsurface-data-verifier`.

## The record

| record | layer | the layer's count | drawn | unplaced | outline-derived | bytes |
|---|---|---|---|---|---|---|
| on-mnr/petroleum-wells | LIO_Open08/MapServer/22 | 27,303 | 27,303 | 0 | pass | 9,006,019 |

Rule: `register-arcgis`, kind `wellbore`, name `WELL_NAME` (1,080 are "(private well name)", 228 "Unknown", as
served); no uwi, no dates, no "Inside". 9.0 MB: a register over 20,000 features, under OSD-D16's 25 MB.

## Rows of the wells table (answer 14)

(a) No other record lists Ontario wells; no row shared with another source. (b) `row_is`: "a well drilled in
Ontario for oil, gas or salt, or for storing hydrocarbons underground" (the publisher's words).

## Areas (H7)

CA, CA-ON; **US, US-NY** from 15 Lake Erie wells (e.g. "Pembina" at -79.61 E, 42.59 N) that fall on the New
York side of the generalised boundary in the lake (inbox note 8's finding, again); basins usgs-5067, 5224, 5225,
5226, 5228.

## Containment (answer 10)

None.

## Weight (local, tippecanoe 2.49.0; the test as on main)

| | main `e135557` | with batch 5 | added |
|---|---|---|---|
| first load of `/`, as Pages sends it | 432,749 | 433,097 | **+348** |
| raw | 1,038,007 | 1,038,571 | +564 |
| `records.json` | 529,481 | 529,603 | +122 |
| `outlines.pmtiles` | 117,907,399 | 123,182,689 | +5,275,290 |

CI's number is named in the pull request.
