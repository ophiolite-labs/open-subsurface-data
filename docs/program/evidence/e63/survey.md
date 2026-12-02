# E63 slice 2: survey of the map-layer records still shown as dots

2 Dec 2026, lane osd-e63. The 20 records whose `origin.manifest_url` is an ArcGIS layer and that carry no
outline input, plus `va-energy/gas-oil-wells` (input since E29, outline never committed). Read per record:
the host's `robots.txt` (once per host), the layer description (`?f=json`) and the day's count
(`returnCountOnly`), User-Agent `open-subsurface-data-verifier`, one second between requests; 2 requests per
record, 11 robots reads. Study files outside the repository, deleted after this table.

Bounds (strategy section 4): over 50,000 features is refused (E29); a register of wells may reach 25 MB
(OSD-D16), anything else 2 MB at the default 50 m; the feature must have an outline kind (outline/4:
wellbore, survey-3d, survey-2d, field, block, dataset-extent); the terms must allow the read and the
display (redistribution `forbidden` or `unknown` stays a dot). Robots: 404 (no file) or 403 (the ArcGIS
Online host answers "Invalid URL") read as no rules, as the verifier does; 200 parsed, the query path allowed.

| id | layer | features | geometry | CRS (service) | terms, robots | verdict |
|---|---|---|---|---|---|---|
| wa-dnr/oil-gas-wells | Public_Geology/Oil_and_Gas_Wells/MapServer/1 | 830 | point | 2927 (ft) | allowed; 404 | **draw** (wellbore; name WELL_NAME, uwi API_NUMBER) |
| wa-dnr/geothermal-wells | Public_Geology/Geothermal/MapServer/7 | 489 | point | 2927 (ft) | allowed; 404 | **draw** (wellbore; heat-flow wells, name SITE_NAME) |
| wa-demirs/core-library-drill-holes | SLIP Industry_and_Mining/MapServer/1 | 4,148 | point | 7844 | CC BY 4.0, allowed; 404 | **leave, for the planner** (answer 15): "Index to mineral core": mineral drill holes, not petroleum, gas, geothermal or stratigraphic wells; drawn and measured in batch 2 (4,148 points, 1,536,257 bytes), kept aside, not committed |
| wa-demirs/3d-seismic-survey-polygons | SLIP Industry_and_Mining/MapServer/24 | 209 | polygon | 7844 | CC BY 4.0, allowed; 404 | **draw** (survey-3d; survey_name, period start_date/end_date) |
| nbmg/oil-gas-wells-through-2013 | MineralsAndEnergy/OilAndGas/MapServer/1 | 1,061 | point | 102100 (= EPSG:3857) | CC BY 4.0, allowed; 404 | **ready, waits on the checker rule (OSD-D49's open question)**: live level L0 (the origin page refuses the checker), so not listed; drawn and passed in #177 (squash 2bcdb7d), reverted; branch `e63-nbmg` |
| nsta/offshore-wellbores-top-holes | UKCS offshore petroleum wells top holes ETRS89/FeatureServer/0 | 13,395 | point | 4258 | NSTA, restricted, OSD-D38; 403 | **draw** (wellbore; NAME, WELLREGNO) |
| on-mnr/petroleum-wells | LIO_Open08/MapServer/22 | 27,303 | point | 4269 | OGL Ontario, allowed; 404 | **draw** (wellbore register over 20,000: up to 25 MB; first-view weight to state) |
| wa-demirs/2d-seismic-surveys | SLIP Industry_and_Mining/MapServer/23 | 35,082 | polyline | 7844 | CC BY 4.0, allowed; 404 | **measure, likely leave**: 35,082 line features; NZP&M's 990 lines are 5.8 MB, so over the 2 MB bound at 50 m is expected |
| va-energy/gas-oil-wells | DGO/DGO_wells/MapServer/0 | 8,599 | point | 102747 / 2284 | redistribution unknown; 404 | **leave**: no licence stated (terms unknown); the host answered on 2 Dec (TLS expired at E36) |
| wa-dnr/groundwater-chemistry | Public_Geology/Groundwater_Chemistry/MapServer/0 | 1,501 | point | 2927 | allowed; 404 | **leave**: water samples, no outline kind for a sample site |
| wa-dnr/geophysics-database | Public_Geology/Geophysics/MapServer/2 | 7,577 | point | 2927 | allowed; 404 | **leave**: gravity stations, no outline kind |
| wa-dnr/shear-wave-database | Public_Geology/Shearwave_Data/MapServer/12 | 599 | point | 2927 | allowed; 404 | **leave**: shear-wave sites, no outline kind |
| sodir/faults-and-boundaries | FactMapsWGS84/MapServer/702 | 3,590 | polyline | 4326 | NLOD, allowed; 404 | **leave**: faults, no outline kind |
| inp-mz/actividade-de-pesquisa-e-producao | Actividades_de_Pesquisa/FeatureServer/0 | 255 | point | 4326 | **forbidden**; 403 | **leave**: terms forbid redistribution |
| sk-mer/non-vertical-wells | Economy/Petroleum/MapServer/1 | 68,445 | polyline | 2151 | allowed; 200 ok | **leave**: over 50,000 |
| sk-mer/drill-cuttings | Economy/Petroleum/MapServer/3 | 73,718 | point | 2151 | allowed; 200 ok | **leave**: over 50,000 |
| sk-mer/drill-core | Economy/Petroleum/MapServer/2 | 104,892 | point | 2151 | allowed; 200 ok | **leave**: over 50,000 |
| sk-mer/vertical-wells | Economy/Petroleum/MapServer/0 | 119,897 | point | 2151 | allowed; 200 ok | **leave**: over 50,000 |
| pgi/cbdg-boreholes | cbdg_otwory/MapServer/0 | 337,094 | point | 2180 | CC BY 4.0, allowed; 404 | **leave**: over 50,000 |
| cgs/vrtna-prozkoumanost | Vrtna_prozkoumanost/MapServer/1 | 747,801 | point | 102067 | restricted (copyright); 404 | **leave**: over 50,000 |

Not in the table: `nsta/production-data-by-field` (slice 1, drawn). Every layer states `supportsPagination`.
Four sk-mer layers state wkid 2151 while two of their records state EPSG:2957 (to correct if ever drawn).

**Batches** (one pull request each, by publisher; each states per record the numbers of slice 1 and what it
adds to the first view; a batch that would pass 1,020,000 bytes stops with the numbers, supervisor's answer 3):
1. wa-dnr: oil-gas-wells, geothermal-wells (1,319 points, Washington).
2. wa-demirs: 3d-seismic-survey-polygons (2d-seismic-surveys measured and left; core-library-drill-holes taken out by answer 15).
3. nbmg: oil-gas-wells-through-2013.
4. nsta: offshore-wellbores-top-holes (in the first view: weight to watch).
5. on-mnr: petroleum-wells.

So of 21 dots, 7 are drawable now (8 if the 2D layer fits), 13 stay dots with the reason above.

**Rule for `kind: wellbore` (answer 15, 2 Dec 16:25).** A layer is drawn as wells only when the publisher's words
say petroleum, gas, geothermal or stratigraphic wells or boreholes. Mineral exploration holes, water bores and the
like stay a dot and are listed here with the reason, for the planner. Under it: wa-dnr/oil-gas-wells ("oil and
gas test well sites") and wa-dnr/geothermal-wells ("geothermal and heat flow wells") hold; nbmg, nsta top holes
and on-mnr are to be read against it in their batches; wa-demirs/core-library-drill-holes stays a dot.

**Live levels (answer 18, 2 Dec 17:15; `origin/verification-results` 774ca0b, and the live `records.json`, which
agree).** A record is drawn only when it is listed (level above L0).

| record | live level | state |
|---|---|---|
| wa-dnr/oil-gas-wells, wa-dnr/geothermal-wells | L2 | drawn (#167) |
| wa-demirs/3d-seismic-survey-polygons | L2 | drawn (#172) |
| nbmg/oil-gas-wells-through-2013 | **L0** | ready, waits on the checker rule (branch `e63-nbmg`) |
| nsta/offshore-wellbores-top-holes | L2 | **held** (answer 19): drawn and passed on branch `e63-nsta-top-holes`, +11.7 kB as sent in the first view; waits on where wellbore points begin in the tiles (a minimum zoom, or loaded after the page is usable), the planner's |
| on-mnr/petroleum-wells | L2 | batch 5 (#179), drawn whole as served (answer 19) |
| wa-demirs/core-library-drill-holes | L2 | dot (mineral holes, answer 15) |
| wa-demirs/2d-seismic-surveys | L1 | dot (over 64 MB a page) |
| va-energy/gas-oil-wells | L1 | dot (no licence stated; under min_features) |
| wa-dnr/groundwater-chemistry, geophysics-database, shear-wave-database | L2 | dot (no outline kind) |
| sodir/faults-and-boundaries | L2 | dot (no outline kind) |
| inp-mz/actividade-de-pesquisa-e-producao | L2 | dot (redistribution forbidden) |
| sk-mer ×4, pgi/cbdg-boreholes, cgs/vrtna-prozkoumanost | L1 | dot (over 50,000) |
