# E42 rehearsal R1: what the deposited F3 survey holds, read through odbind (1 Dec 2026)

Input: `F3_Demo_2023.zip`, 4,782,432,978 bytes, sha256 `ba6301cf…889a` (the deposit, read in place).
Members: 275 (253 files, 22 folders); 0 absolute or `..` names, 0 links. Extracted with `unzip -n` into a new
0700 folder on the HC volume (7.6 GB, 68 s); read with OpendTect 7.0.10's own Python 3.10.11 and odbind, `HOME`
inside the work folder. Survey files after every read: 253 of 253 unchanged (sha256 before and after).
Scripts are not in the repository (lane scratch). Names are the publisher's; no sample value is recorded.

## Survey

`F3 Demo 2023`: 2D3D, EPSG:23031, z twt in ms, xy in m; inlines 100–750, crosslines 300–1250, z 0–1848 ms step 4.

## 3D cubes (15)

| Cube | Components | Traces | Undefined samples (full read) |
|---|---|---|---|
| 1 Original Seismics | 1 | 600,515 | 8,605,320 |
| 4 Dip steered median filter | 1 | 600,515 | 8,605,318 |
| 5 ChimneyCube | 1 | 590,732 | 7,664,060 |
| 7a AI Cube Std | 1 | 600,515 | 56,781,267 |
| 8a PorosityCube from HC-NN | 1 | 600,513 | 59,183,487 |
| 7b AI Cube from HorizonCube | 1 | 600,513 | 56,781,435 |
| 8b Gamma from HorizonCube | 1 | 619,101 | 56,984,805 |
| 9-2 Dip-steered diffusion filter | 1 | 101,124 | 0 |
| 9 Similarity on Original seismic | – | – | not readable: `TypeError: unable to access 3D geometry information.` |
| 9-1 Similarity on FEF seismic | 1 | 102,400 | 0 |
| Velocity model (INT) | 1 | 951 | 0 |
| Velocity model (RMS) | 1 | 951 | 0 |
| 9-3 Fault enhancement filter | 1 | 600,515 | 8,605,318 |
| 3b Steering FFT225 MF113 | 2 | 593,963 | not read (2 components) |
| 3a Steering PCA111 MF225 | 2 | 600,515 | not read (2 components) |

Every full-grid single-component cube holds undefined samples. For `1 Original Seismics` they are the
18,586 absent traces of inlines 701–750 (381 per inline at most; z-slices at 400 and 1000 ms) times 463
samples, plus 2 samples inside traced bins (inline 155 crossline 1098 and inline 179 crossline 1095, both at
524 ms). The only cubes without them are two attribute sub-volumes (9-1, 9-2) and the two one-inline
velocity models. The cube is stored as 2 bytes a sample (568,100,474 bytes for 600,515 × 463), not 8-bit.

## 3D horizons (8)

| Horizon | Inlines | Crosslines | Nodes | Defined |
|---|---|---|---|---|
| Demo 7 --> shallow | 104–745 | 304–1248 | 606,690 | 606,690 |
| Demo 6 --> FS8 | 100–750 | 300–1250 | 619,101 | 619,101 |
| Demo 5 --> FS7 | 100–750 | 300–1250 | 619,101 | 619,101 |
| Demo 4 --> Truncation | 100–750 | 300–1250 | 619,101 | 619,101 |
| Demo 3  --> Top Foresets | 106–747 | 303–1246 | 606,048 | 456,943 |
| Demo 2 --> FS6 | 106–748 | 612–1248 | 409,591 | 303,622 |
| Demo 1 --> MFS4 | 100–750 | 300–1250 | 619,101 | 619,101 |
| Demo 0 --> FS4 | 100–750 | 300–1250 | 619,101 | 619,101 |

## Wells (4)

| Well | Track stations | Logs | Markers |
|---|---|---|---|
| F02-1 | 2 | 11 | 18 |
| F03-2 | 2 | 11 | 18 |
| F03-4 | 17 | 11 | 18 |
| F06-1 | 2 | 11 | 18 |

Logs (same eleven in each well), with odbind's unit: Density (g/cc); Sonic (us/ft); Gamma Ray (API); Porosity (Fraction); P-Impedance (m/s x kg/m3); P-Impedance_rel (m/s x kg/m3); Vp (m/s); Vp_BLI (m/s); Vs_BLI (m/s); Density_BLI (g/cc); Litholog (10=sand 15=silt 20=silty shale 30=shale) (none).
Units holding a space: `m/s x kg/m3` (P-Impedance, P-Impedance_rel) in all four wells.

## Other objects (not translated; R-44.6 counts)

Fault: 1 (Fault A); fault stick sets 0; 2D horizons 0; pickset groups 8; random lines 0; bodies 0; wavelets 1. E137 s0 (Ophiolite) counted 1 2D dataset with 10 lines.

Member names by extension (`unzip -Z1`, files only, no decoding):

```text
     44 wll
     26 par
     25 cbvs
     15 txt
     14 bak
     13 omf
     12 sgd
     10 geom
      8 hor
      8 disp
      4 wlt
      4 wlm
      4 well
      4 tie
      4 shx
      4 shp
      4 prj
      4 pck
      4 dbf
      4 csmdl
      4 attr
      4 3dhc
      3 ts
      3 hov
      3 hcs
      2 hci
      1 zip
      1 wvlt
      1 terranubis_key
      1 survey
      1 stratlevels
      1 sti
      1 sgy
      1 sfw
      1 rdl
      1 proc
      1 log
      1 las
      1 ini
      1 ico
      1 flt
      1 fileformats
      1 defs
      1 body
      1 ai
```

The archive also holds the publisher's own exchange files under `Rawdata/`: `Seismic_data.sgy`
(699,003,060 bytes), seven horizon ASCII files, `F02-01_logs.las`, an F02-01 track, markers and TD files,
`All_wells_RawData.zip`, `Velocity_functions.txt` and `Faults/FaultA.txt`.

## The publisher's SEG-Y against `1 Original Seismics` (supervisor's answer 10; 1 Dec)

Asked for the ruling on route (c). Counts only; no sample value recorded. `Rawdata/Seismic_data.sgy` was read with
segyio 1.9.15 (`ignore_geometry`, a venv outside the extraction) and `1 Original Seismics` with odbind. Survey files
were unchanged afterwards (253 of 253).

| | SEG-Y (segyio) | Cube (odbind) |
|---|---|---|
| Traces | 600,515 (600,515 distinct bins) | 600,515 |
| Inlines, crosslines | 100–750, 300–1250 | 100–750, 300–1250 |
| Time | 462 samples, 4–1848 ms, 4 ms | 463 samples, 0–1848 ms, 4 ms |
| Sample format | 3 (2-byte integer), coordinate scalar −10 | 2 bytes a sample |
| Inlines 701–750 | 28,964 of 47,550 bins hold a trace | the same 18,586 absent |

100 traces drawn by seed 20261201 from the SEG-Y's trace order (numpy `default_rng`, without replacement),
each read from the cube at the same inline and crossline: 100 of 100 found, 100 of 100 equal sample for sample over
4–1848 ms (largest difference 0), no undefined sample among them. The cube's extra sample is z = 0 ms.

The two undefined cube samples (inline 155 crossline 1098, inline 179 crossline 1095, 524 ms) are, in the SEG-Y,
the 2-byte integer's extreme value, which OpendTect reads as undefined.

What this means for route (c): the SEG-Y holds the same grid, the same traces and the same values. It has the same
18,586 absent bins, so taking it changes the reader but not the gap. The two odd samples become finite extremes
instead of undefined values.

## R2 rehearsal: `ophiolite starter export`, horizons and wells alone (supervisor's answer 15; 1 Dec)

A rehearsal, not the pack: nothing here is committed as the pack or uploaded. Ophiolite at the pinned commit
`cce46afccbd82257d94ae3d098c95ef1380eedea` (`git archive`, SDK installed into its own venv); OpendTect 7.0.10's Python
through a wrapper that sets `LD_LIBRARY_PATH` to OpendTect's own `Python/lib` (without it odbind fails to load:
`libgssapi_krb5` lacks `k5_sname_compare`). The definition is the draft `starters/terranubis__f3-demo-2020__f3.yaml`
as JSON with `built_at` set; the catalogue, verification result and custody document are main's at `e53b3ad`; the
deposit is read in place (a hard link, read only).

| What | Result |
|---|---|
| Wall clock | 1 min 51 s (12:41:25Z to 12:43:16Z) |
| Peak resident memory | 390 MB (`/usr/bin/time -v`) |
| Exit | 0, `{"exported": true}` |
| Files written | 17 (`derived.json` beside them), 219,430,892 bytes |
| Horizons | 8 CSV (x,y,z,inline,crossline); rows and non-empty z equal R1's nodes and defined counts for all eight |
| Wells | 4 LAS (11 curves each, 0.5 m step, NULL −999.25, MD from 29 to 50 m down to 1499.5 to 2139.5 m) and 4 position CSVs (2, 2, 17, 2 stations, as R1) |
| Outline | `outline.geojson`: 4 wellbore features; its input binds `survey-archive` to sha256 `23dea8d5…` (record/7) |
| Survey stated | `F3_Demo_2023`, EPSG:23031, inline 100–750, crossline 300–1250, TWT in ms, depth m |
| Not read | the 15 cubes, each "not in the definition's contents" |

Findings:

- The draft's horizon `nulls` decision says "undefined omitted"; the export keeps every node and leaves `z` empty
  where it holds no value (`Demo 2 --> FS6`: 409,591 rows, 303,622 with z). The words are not the draft's to
  change: `starter_archive` refuses any other value (`NULLS['horizons']`, starter_archive.py:46, checked at :853), so
  the sentence Ophiolite requires says the opposite of what its export writes (inbox note 16).
- `not_read` names the cubes only. The fault, the 8 pickset groups, the wavelet and the 2D lines that R1 counts are
  not named in it (inbox note 16).

## R3 to R7 rehearsal: build, the two OpendTect GUI steps, the targets and the oracle, without the cube (answer 15; 1 Dec)

Still a rehearsal: no pack committed, nothing uploaded, `finalise` refused (below). Same pinned commit. The project is a
loopback gateway started per run from the `git archive` of `cce46afccbd82257d94ae3d098c95ef1380eedea`
(`conformance/roundtrip/live_target.LiveTarget`, project `p`, PostgreSQL 16 on 127.0.0.1:55432 in the data folder,
the file limits of `live_run`), stopped at the end of each run; the gateway stores and the PostgreSQL instance were
removed afterwards. Gateway start lines (`steps.jsonl`):

| Run | Gateway origin, start | Build | What stopped it |
|---|---|---|---|
| 1 | 127.0.0.1:41795, 12:46:26Z | refused | "The Python target reads a cube or a 2D line; this export has neither. No pack document was written." |
| 2 | 127.0.0.1:40407, 12:47:05Z | refused | "The export at … is not of this definition and archive; run ophiolite starter export again." (definition without the Python target, export of the old one) |
| 3 | 127.0.0.1:37247, 12:49:25Z | refused | "This file is 27.3 MiB. This deployment accepts files up to 8 MiB" (gateway default limits; `live_run`'s used from run 4) |
| 4 | 127.0.0.1:37843, 12:49:50Z | ok, 213.3 s | `starter opendtect`: "No module named 'lasio'" in OpendTect's Python (this host's venv lacked `lasio==0.32`, which ophiolite-opendtect declares; installed) |
| 5 | 127.0.0.1:38373, 12:58:36Z | ok, 213.3 s | `opendtect` ran (16.1 s); hand-made survey: horizons refused |
| 6 | 127.0.0.1:40345, 13:05:53Z | ok, 218.8 s | `opendtect` ran (89.7 s); survey geometry as dGB's: horizons placed |

From run 2 on the definition is the draft without the Python target (a second export of it: 1 min 50 s, 398 MB, exit 0,
the same 17 files byte for byte). Run 6 as a whole, gateway start to close: 5 min 26 s (pytest, 1 passed).

**Before the survey exists** (run 4) the OpendTect target refuses with: "There is no OpendTect survey at …/F3_pack. Make
it in OpendTect first (Survey > Select/Setup, then Create New Survey) on this pack's sampling: inlines 104-745,
crosslines 304-1248 (as in horizons/Demo_7_--__shallow.csv), coordinate system EPSG:23031; then run the import again.
Nothing was placed." The ranges are the first horizon's, not the survey's (100–750, 300–1250); it names no Z range and
no bin-to-coordinate transform, and the pack carries neither.

**GUI step 1, the survey** (OpendTect 7.0.10 under Xvfb :42 with openbox, xdotool, alone on the host; `free -g` 13 GB
available before): Survey > Select/Setup > Create New Survey, `F3_pack`, 3D only, entered by hand: inline 100–750 step
1, crossline 300–1250 step 1, Z 0–1848 ms step 4, SRD 0; coordinates from three corners of `Demo_0_--__FS4.csv`
((100,300) 605835.52, 6073556.50; (100,1250) 629576.26, 6074220.01; (750,300) 605381.81, 6089799.77); EPSG:23031.
**GUI step 2, the well paths**: Survey > Import > Wells > ASCII > Track, once per well (`files/wells/<well>-positions.csv`,
fixed header 1 line, comma, X col 2, Y col 3, Z (TVDSS) col 4, MD col 1, metres, no depth-to-time model). The dialog
proposes the file stem (`F02-1-positions`) as the well's name; each was renamed to the well (`F02-1` …). Four imports,
each "Well Track successfully imported". Screenshots 01–31 in the data folder (`work/r4/shots`), not committed.
OpendTect ran from 12:53:42Z to 12:57:46Z.

**Run 5, hand-made survey.** 44 logs placed; 16 differences, all log labels (below). All 8 horizons not placed: "This
horizon's position at inline 100, crossline 670 is 0.010 m from the OpendTect survey's." The CSV's x and y are rounded
to 0.01 m; a transform through three rounded corners is up to 0.0125 m from the CSV (3,064 of `Demo 0`'s 619,101 nodes
over 0.01 m, `horizons.TOLERANCE`), so a survey made from what the pack says cannot take its horizons.

**Run 6, dGB's geometry.** The five geometry lines (`Coord-X-BinID`, `Coord-Y-BinID`, three `Set Point`) of
`F3_pack/.survey` replaced by those of the deposited survey (a text edit, not a GUI step; odbind then gives the same
coordinates in both surveys to the last digit at three test bins). Placed: 8 horizons and 44 logs; 4,830,328 values;
19 differences:

| Object | Values | Differences | What |
|---|---|---|---|
| 7 horizons | 409,591 to 619,101 each | 0 | 24,222 to 56,681 nodes moved by OpendTect's storage, each within the import's allowance |
| `Demo 3 --> Top Foresets` | 606,048 | 3 | stored z off by 0.00330, 0.00330, 0.00305 ms at (309,305), (400,303), (488,344); the import allows 0.00329, 0.00329, 0.00305 on those inlines; 449,455 nodes moved |
| 44 logs, 4 wells | 112,494 | 16 | per well: `LITHOLOG…` stored with no unit and no mnemonic (2), `P_IMPEDANCE` and `P_IMPEDANCE_REL` (LAS unit `m/s_x_kg/m3`) stored with no unit (1 each); every value equal |
| 4 well paths | – | – | listed as not placed ("cannot create a well from Python"), though imported by hand before the run; the target does not compare them |

Horizons are stored as "`<name>` · Ophiolite v1". The target's oracle is "failed: OpendTect holds something other than
the pack's files (19 differences); run ophiolite starter opendtect again after fixing the survey".

**ResInsight target** (ResInsight 2026.09.0 offscreen, rips 2026.9.0.2 in its own venv with the Connectors package of the
pinned commit; OpendTect closed): 9.8 s (run 5's pack) and 8.7 s (run 6's), 86 MB; 0 differences over 22,906 values:
4 well paths read back, 23 stations, 4 LAS files, the same after save, close and reopen. "cube: false".

**Python target:** a definition naming it is refused at build (run 1); `starter python` on run 6's pack refuses: "starter.json
has no pack notebook target". A horizons-and-wells pack cannot carry the notebook.

**finalise** refuses (run 5: 16 places, run 6: 19): "The OpendTect import of terranubis/f3-demo-2020/f3 differs from the
pack in 19 places; run ophiolite starter opendtect again after fixing the survey. starter.json was not changed." Sixteen
of those are log labels that no survey change can fix.

**Design-5 oracle** (odbind, run 6's survey against the R1 reference at the same positions, the cube left out; 1.5 s,
148 MB). The pack renames logs to LAS mnemonics (`Gamma Ray` → `GAMMA_RAY`), so `oracle.py` gained a `logs` member in
NAMES.json (reference name → the pack's; the snapshot keeps the reference's names). Compared: 8 horizons at 1,600
positions, 4 wells (heads, station counts, first and last stations), 2,200 log samples. 113 differences:

- `Demo 3 --> Top Foresets`: 105 of its 200 positions off by up to 0.0034 ms, over the oracle's 0.001 ms; the other
  seven horizons 0.
- Every log sample equal; 8 unit differences: `P-Impedance` and `P-Impedance_rel` read back with no unit, reference
  `m/s x kg/m3`, in each well (the space-in-unit case of inbox note 9).
- Well heads, station counts, first and last stations: equal.

Run 5's survey, wells only: the same 8 unit differences and nothing else.

**Oracle after answer 17** (`compare.py`: a horizon read back from an imported survey is allowed its reader's 16-bit
storage step per inline, never a round number; everything else keeps 0.001 ms; `allowances` states each step range and
the largest difference). The same run-6 survey, 2.3 s: 8 horizons at 1,600 positions, 0 differences; steps 0.00057 to
0.00414 ms; the largest difference `Demo 3`'s 0.00336 ms where 0.00348 ms is allowed, the others 0.00012 ms or less.
The 8 log-unit differences remain. Test: one, 8 of 8 mutations killed (steps ignored, widened to 0.001, a round number,
65,535 steps, not halved, no float32 unit, no sentence, largest not tracked).
