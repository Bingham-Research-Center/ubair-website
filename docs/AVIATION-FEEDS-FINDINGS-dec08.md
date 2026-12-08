# Aviation Feeds Findings — Dec 08

What the real feeds contained when the aviation files of manifest 2.12.0 were designed, checked
from the dev box on 8 Dec 2026 (20:25–20:50Z) against the public buckets and the Aviation
Weather Center's Data API. Temporary: it is the evidence behind P33 to P37
(`NWP-PRODUCER-HANDOFF-nov20.md` §12) and brc-tools' aviation tasks A1 to A11, which cite its
items as F1 to F18. Delete it once those files flow.

The products: `forecasts.products.{hrrr_kvel_crosswind, hrrr_k74v_crosswind,
hrrr_k4v0_crosswind, hrrr_ku69_crosswind, nbm_airports, refs_airports}` and
`observations.products.airport_wx`. GRIB messages were byte-ranged one at a time and decoded
with a small stdlib GRIB2 reader (template 5.3/7.3; the dev box has no eccodes). AWC was asked
once per endpoint.

**Verdict.** Four points changed the contract before it was released (F1 to F4, all settled in
2.12.0). Everything else held: HRRR `subh` has the ceiling and visibility at every 15-minute
step, REFS has exactly the six thresholds, NBM has every row named, and the AWC JSON has the
fields named.

## A. Settled in the contract (2.12.0)

**F1. REFS counts are rounded to the nearest member within 0.05.** REFS packs its
probabilities to 0.5% (GRIB2 template 5.3, reference 0, binary scale −1), so k/N is never
stored exactly:

| N (lead) | Stored values, the whole CONUS field | × N / 100 |
|---|---|---|
| 14 (f06, ceiling `<915`) | 0, 7.0, 14.5, 21.5, 28.5, 35.5, 43.0, 50.0, 57.0, 64.5, 71.5, 78.5, 85.5, 93.0, 100 | 0, 0.98, 2.03, 3.01, 3.99, 4.97, 6.02, 7.00, 7.98, 9.03, 10.01, 10.99, 11.97, 13.02, 14 |
| 13 (f48, visibility `<4829`) | 0, 7.5, 15.5, 23.0, 31.0, 38.5, 46.0, 54.0, 61.5, 69.0, 77.0, 84.5, 92.5, 100 | 0, 0.975, 2.015, 2.99, 4.03, 5.005, 5.98, 7.02, 7.995, 8.97, 10.01, 10.985, 12.025, 13 |
| 6 (f60, ceiling `<305`) | 0, 16.5, 33.5, 50.0, 66.5, 83.5, 100 | 0, 0.99, 2.01, 3.00, 3.99, 5.01, 6 |

The first draft's rule ("must come out whole, else null") would have kept only 0, 50% and
100%. 2.12.0: rounded to the nearest whole member when within 0.05 of it (at 14 members it is
never more than 0.035 off), else null.

**F2. One crosswind schema for four airports.** The KVEL schema pinned `airport` to "KVEL",
required the `_179`/`_359` keys and capped `runway_headings_deg` at two; Duchesne sends four
ends. 2.12.0: `airport` takes the four ids, up to four ends, and only `wind_speed_kt` and
`wind_dir_deg` are required by name.

**F3. A METAR visibility below a quarter mile.** US METARs write it `M1/4SM`. 2.12.0 adds
`visibility_below`: 0.25 with `visibility_below` true. None appeared in the 119 reports (no
fog that afternoon).

**F4. HRRR has no ceiling fill value: it leaves those points out.** In
`hrrr.t12z.wrfsubhf02.grib2` (75-min step) `HGT:cloud ceiling` carries a GRIB2 bitmap:
439,352 of 1,905,141 points have a value, the rest decode as missing (NaN). No value present
is a sentinel (32.5 to 12,236.8 m). So NaN means "none" only if the message arrived (F16).

## B. Checked; the contract holds

**F5. HRRR `subh` has ceiling, surface height and visibility at every 15-minute step to f18.**
`hrrr.t12z.wrfsubhf00.grib2.idx`: `VIS:surface:anl`, `HGT:surface:anl`,
`HGT:cloud ceiling:anl`. `…wrfsubhf02…`: each at 75, 90, 105, 120 min. `hrrr.t13z.wrfsubhf18…`:
each at 1035 to 1080 min. RRFS `2dfld … subh` too. No hourly fallback is needed.

**F6. HRRR's ceiling is above sea level; less the model surface it is a sane height above
ground.** Never below the terrain (0 of 439,352 points). Above ground: minimum 33.2 m, median
303.9 m, 90th percentile 1,367.6 m, maximum 11,779.4 m.

**F7. REFS: files, thresholds and members.**
- `refs.YYYYMMDD/HH/ensprod/refs.tHHz.prob.fNN.conus.grib2` (+ `.idx`); cycles 00, 06, 12,
  18Z; **f01 to f60, no f00**. Herbie 2026.10.0's `refs` builds that URL but turns `fxx=0`
  into 1 with only a warning (F17).
- The `prob` file's thresholds (f06 idx): `HGT:cloud ceiling … prob <152.4|<305|<610|<915|<1372|<1830|<3050`
  and `VIS:surface … prob <400|<800|<1600|<3200|<4829|<6400|<8049`. The contract's six:
  `cig_lifr` <152.4 m (500 ft), `cig_ifr` <305 m, `cig_mvfr` <915 m, `vis_lifr` <1600 m
  (9 m short of a statute mile), `vis_ifr` <4829 m, `vis_mvfr` <8049 m. All strict.
- **Ceilings are above ground:** a chance of a ceiling below 152.4 m appears at 23,203 points
  whose terrain is above 2,000 m.
- **Members per lead**, from each idx line's `prob fcst 0/N` (12Z run): 14 for f01–f42, 13
  for f43–f48, 12 for f49–f53, 6 for f54–f60.
- Grid = HRRR's (Lambert, 1799 × 1059, 3 km). Nearest points (0-based i, j): KVEL (561, 623),
  K74V (545, 619), K4V0 (581, 608), KU69 (535, 618).
- f60 reached S3 3 h 07 min to 3 h 42 min after init; f01 about 2 h after.

**F8. NBM's station bulletins are hourly and carry every row named.**
- `blend.20261208/{17,18,19}/text/` hold `blend_nbhtx.tHHz` (28.4 MB) and `blend_nbstx.tHHz`
  (29.6 MB), on S3 45 to 73 minutes after the run.
- 9,589 station blocks each; all four airports in both. NBH: `MVC IFC LIC MVV IFV LIV`, 25
  hourly columns under a `UTC` hour row only (no date, no FHR). NBS: `DT`, `UTC` and `FHR`
  rows, FHR 06–72 every 3 h, `IFC IFV` only.
- Fixed width: a five-character row name, three characters a column. **Missing is `-99`**
  (592 chance cells in the 18Z NBH, 2,522 in NBS); no chance cell was blank. Blocks are not
  sorted; ids can be numeric; the file opens with a line `1`.
- **No NBM version** in the path or the header: `nbm_version` is left out.

**F9. AWC METAR JSON** (one request, 119 reports over 12 h): `icaoId`; **`obsTime` int, Unix
seconds**; `reportTime` (for KVEL's routine reports the hour: the 19:53Z report reads
20:00Z, so never use it); `rawOb`; **`visib` int or `"10+"`**; `clouds` `[{cover, base}]`,
**`base` in feet above ground**, `[]` for CLR; `fltCat` (not sent). `clouds` matched the sky
groups of `rawOb` in 119 of 119. Not seen: `VV`, fractions, `M1/4`, SPECI. `cache-control:
max-age=60`; no key, no rate-limit header.

**F10. AWC TAF JSON:** `issueTime` (ISO), **`validTimeFrom`/`validTimeTo` int, Unix
seconds**, `rawTAF`, `remarks` (" AMD" for an amendment, not in `rawTAF`'s first word).

**F11. `airport_wx_*` in `observations` disturbs nothing.** Every reader of that folder
filters by `map_obs_` (`server.js`, `fireWeatherService.js`, `routes/weatherForecast.js`,
`routes/statusLights.js`), and the upload route checks no content there.

## C. For the page (no contract change)

**F12. HRRR visibility runs to 90 km (55.9 SM).** No bitmap, packed to 100 m; median
19,000 m. The page shows anything over 10 SM as "10+ SM", as a report would.

**F13. A REFS step's member count is not the same at every point.** At f48 (13 members by the
idx) 3,491 points hold multiples of 1/12; under F1's rule they come out null, as they should.
But 0% and 100% fit any count. The four airports read 0 on that field.

**F14. REFS also publishes flight-category probabilities** (`FLGHT:surface`), a combined
category the contract does not use. Its codes were not checked.

**F15.** `taf: null` cannot tell "no TAF" from "the TAF request failed": the producer logs the
second. `nbm_version` will be absent (F8).

## D. For the producer (in brc-tools' tasks)

**F16. One forecast hour per fetch.** brc-tools' `NWPSource` holds every message at full CONUS
size until all are in, and leaves a failed message as NaN, which is what HRRR's "no ceiling"
also decodes to. Fetching one hour per call, cropped to the Basin, keeps memory to one hour's
messages and makes a ceiling that did not arrive a missing variable: sent as null, never as
"none".

**F17. Never ask Herbie for REFS f00:** 2026.10.0 returns f01 labelled f00.

**F18. The website's `scripts/chpc_uploader.py --validate-only` cannot check these files:** it
checks `airport_wx` against the station feed's array schema (and fails) and checks forecasts
against no schema. The producers send with brc-tools' `send_json_to_all` instead.

## Read (all anonymous HTTPS)

- NBM: `https://noaa-nbm-grib2-pds.s3.amazonaws.com/?list-type=2&prefix=blend.20261208/{17,18,19}/text/`;
  `…/blend.20261208/18/text/blend_nbhtx.t18z`, `…/blend_nbstx.t18z`
- HRRR: `https://noaa-hrrr-bdp-pds.s3.amazonaws.com/hrrr.20261208/conus/hrrr.t12z.wrfsubhf00.grib2.idx`,
  `…wrfsubhf02.grib2.idx`, `…hrrr.t13z.wrfsubhf18.grib2.idx`, `…hrrr.t12z.wrfsfcf02.grib2.idx`,
  and byte ranges of `…hrrr.t12z.wrfsubhf02.grib2`
- RRFS and REFS: `https://noaa-rrfs-ops-pds.s3.amazonaws.com/rrfs.20261208/13/…subh.f002.conus.grib2.idx`;
  listings of `refs.20261208/`; `refs.t12z.prob.fNN.conus.grib2.idx` for f01–f60; byte ranges
  of f06, f48 and f60
- Herbie at tag 2026.10.0: `src/herbie/models/refs.py`, `models/nbm.py`, `core.py`
- AWC: `https://aviationweather.gov/api/data/metar?ids=KVEL,K74V,K4V0,KU69&format=json&hours=12`,
  `https://aviationweather.gov/api/data/taf?ids=KVEL&format=json`
