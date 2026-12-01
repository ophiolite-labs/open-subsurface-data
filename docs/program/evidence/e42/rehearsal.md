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
