# NWP Producer Handoff — Nov 20

**Status:** temporary, and since 1 Dec 2026 **the one list of what the website asks of the
producers** (CHPC `brc-tools` and `brc-data-ops`, `clyfar`, `brc-ffion`, the ADS-B hub). Written
2026-11-20; on 1 Dec the still-open parts of `CHPC-INGEST-HANDOFF-nov21.md`,
`CHPC-INGEST-REPLY-nov21.md`, the root ledger `WEBSITE-BRCTOOLS-OPEN-ASKS.md` and
`NWP-DASHBOARD-PLAN-nov20.md` were folded in and those four files deleted (read them with
`git show ecd857b:<path>`). The permanent rules are in
[`WEBSITE-BRCTOOLS-CONTRACT.md`](WEBSITE-BRCTOOLS-CONTRACT.md) §2 and §5d–5e; this file is the
to-do list, the worked example and the evidence. Delete it when every row in §0 is done.

**The short version.** The website is ready to receive tiered LLM forecast text
(`llm_forecasts`) and aircraft products (`aircraft`); it never writes text itself. **Website
v2.0.0 is held until a real Ffion tabs file (`llm_forecasts`, P2) renders on basinwx.dev.** The
code that writes that file is `brc-ffion` PR #1 (1 Dec). **It ran on CHPC on 1 Dec and its first
file renders on basinwx.dev** (P2 below); lifting the hold is John's word, and the schedule and
the send to both hosts are still to come.

---

## 0. Every ask, as of 1 Dec 2026 (P44 to P46 opened on John's word, 24 Dec; P43's schedule in manifest 2.18.1 and on `.dev`, at 04:00Z on 23 Dec; P43 live on `.dev`, and P42 seen in a browser, at 23:40Z on 22 Dec; P42 done, on both hosts, at 23:25Z on 22 Dec; P42 and the outlook limit, 22 Dec; P42, the missed outlooks and HRRR's 23Z run, 21 Dec; P39's clyfar #30 merged, and P40, P41 and Clyfar's late runs answered, 18 Dec; P39, P40 and the late runs restated earlier that day; P39 to P41 added 14 Dec; P20 and P32 on 12 Dec; P30 to P32 added 4 Dec; P11 to P13 and P30 to P32 restated 5 Dec; P13, P20, P31 and P32 again at 19:00Z that day, P13 at 20:15Z; P3 and P6 on 8 Dec; P33 to P38 added 8 Dec; P3's cadence on 9 Dec; P33 to P38 on 9 Dec: sent to `.dev`, checked there, and John's go for both hosts; P32 and P33 to P38 at 19:30Z that day: on both hosts since O27, scheduled in manifest 2.12.1)

"Checked" says how the state is known: **5 Dec** = read that day from the files on `.dev`, or
from CHPC's note of that day (brc-tools `19d5c72`, brc-data-ops `ab05925`); **today** = read on 1 Dec from the files on `.dev`,
`scripts/probe.py` against both boxes, or the repo named; **carried** = as the 21 Nov documents
left it, not re-checked. The O-numbers are rows in `brc-data-ops` `docs/OPS-BACKLOG.md`; the
A-numbers are the old ledger's (§10).
Rows restated at 19:00Z on 5 Dec, after website 2.1.0 reached both boxes, are from CHPC's note
of that hour and from the files on both boxes.

### Open

| Ask | What | State | Checked | Tracked in |
|---|---|---|---|---|
| **P2** | **Ffion tabs run**: one `llm_forecast/1` file per run, 4×/day (§3) | **The gate for v2.0.0.** `brc-ffion` exists on GitHub (private). Its PR #1 adds `python -m ffion tabs`, which reads the files the website serves and writes `home.summary` and `weather.discussion` at three levels; a file made on the dev box passed the website's validator. **First run done, 1 Dec:** `llm_forecast_ffion_20261201_0247Z.json` came from notchpeak1 to `.dev` only at 02:49Z, was accepted first time, and shows in both placements at all three levels. Do not repeat it as a rehearsal. **Still open:** John's word that the hold is lifted; then unpin so the file goes to both hosts (§1); then the 4×/day schedule. `.com` has never had an `llm_forecasts` file | today | brc-ffion #1; O10; website #406, #408 |
| **P3** | **Rhiannon run**, expert tiers only | No repo and no spec. It will run on the ADS-B Linode (`brc-linode-dev`), because aircraft data never reaches CHPC. That Linode uploads to `.dev` since 8 Dec (P6). **Every 3 h** (John, 9 Dec 2026): the page shows `aviation.summary` only beside the KVEL HRRR run its `describes.hrrr` names, so the text shows about one hour in three, and that is accepted | 9 Dec | O11; website #410, #411, #551 |
| **P6** | The hub pushes aircraft products to `aircraft` (§6) | **The first product flows to both boxes:** `tropopause_kvel`, first file to `.dev` at 05:00Z on 8 Dec (the 00Z analysis, by hand), then four a day by the hub's cron after each `upper.sh` (`brc-adsb-buffer` #2). John's decision of 8 Dec sends it to basinwx.com too: the hub posts to `.dev`, then `.com` (`brc-adsb-buffer` #3), as `x-client-hostname: brc-adsb-hub`, which both boxes' `.env` allow. A further product is declared in the manifest first, starts on `.dev` alone, and reaches `.com` on John's decision | 8 Dec | website #412 |
| **P7** | Fused inversion product (HRRR + aircraft + pseudo-profile) | Not started; after 2.0.0 | carried | website #413 |
| **P4** (year-round) | GEFS percentiles **and member files** outside the ozone season | Open. Flows now with the Clyfar job; stops in spring. Needed before about March. **Since website 2.1.0 the weather page draws both** (the band from the percentiles, the 31 lines from the members: §11), so when they stop the GEFS charts on `/forecast_weather` say "unavailable" and draw nothing | 4 Dec | O12; website #409 |
| **P5 / P13** | One point product in place of waypoints and `road-forecast`, 48 h on 00/06/12/18Z | **The 48-hour half is scheduled, 5 Dec.** `forecast_hrrr_points48_us40_dense_YYYYMMDD_HHMMZ.json` (John's name) goes to both hosts at 02:10, 08:10, 14:10 and 20:10 UTC: the same 17 stations and `route` field as the hourly file, 49 hourly steps, about 105 KB (CHPC's note of 19:00Z). **The first file, the 18Z run of 5 Dec, reached both boxes at 20:12Z** (104,793 bytes, 17 stations, 49 steps), and the join was seen with real data at 20:15Z on `.dev` and `.com`, at 390 px and 1366 px: the town chart runs 47 hours ahead with the join marked, the side view's hour slider reaches 48, and no request failed. That first join was between two files of the same run (the 18Z hourly file reaches 18 hours, the 18Z long file the rest), and the page's source line names that one run twice: true, and odd to read, for about an hour after each long file lands. Website 2.1.0 reads it (`server/pointRuns.js`): the newest hourly run, then this run's later hours after a marked line; a run older than 15 hours is left off. Keep ids, variable names and unit spellings identical to the hourly file: the join is by id and by variable. **To ask CHPC:** its note says the cron line "moves an hour with the clocks" under MDT. If that is an hour earlier by UTC, the job starts about 70 minutes after the run, and a run's 48th hour reaches S3 105 to 117 minutes after it begins: what does the job send then? **Still open:** one product in place of two | 5 Dec | — |
| **P18** | Cold-pool fields: 700 hPa temperature, boundary-layer height, a model sounding | Open | carried | — |
| **P19** | Aviation (§7) | **Asks 1, 2, 3 and 6 are now P33 to P37** (8 Dec, §12). Asks 4 and 5 (winds and temperature aloft over KVEL, the freezing level, surface pressure) stay open | 8 Dec | website #411 |
| **P20 / R3** | Retire the five meteogram PNGs per cycle | **Done (checked 12 Dec):** clyfar #27 merged at 20:45Z on 5 Dec, and the newest meteogram on basinwx.com is from the 06Z run of 5 Dec. What follows is its history. The website's side was done first; 2.1.0 is on basinwx.com since 18:02Z on 5 Dec and no page on either box reads a meteogram PNG. Clyfar's own job sends them (`export/to_basinwx.py`) and Clyfar is frozen. clyfar PR #27 (draft, 5 Dec) stops them at upload, with a test; it waits on John, and then on a pull of the checkout CHPC runs. Until then five PNGs a run land on both boxes and are read by nothing | 5 Dec | clyfar #27; website #409 |
| **P21** | Fruitland `QFL` in the observation request (§9) | Open. Not in the feed or the metadata | today | — |
| **P22** | NO and NO2 where reported (§9) | Open. Only `NOx_concentration` arrives | today | — |
| **P23** | Drop never-reporting stations from the metadata (§9) | Open. All six are still listed | today | — |
| **P24** | UB-AIR monitors back in the feed, never as a second `map_obs_*` producer (§9) | Open. None of the three is in the feed | today | — |
| **P25** (second half) | Re-send a missed run on the next cycle | Open | carried | O4 (was A7) |
| **P26** | The wind frame and a `producer` stamp in each file (§10) | Open on CHPC. The manifest has allowed both since 2.5.0; no file carries either yet | today | brc-tools PR to come |
| **P29** | The Wyoming edge (§9) | Open. No Wyoming station is requested; `K33U` (Dutch John) is requested and never arrives | today | — |
| **P30** | Name the waypoints for the places, not their stations (§11) | **Done for Jensen:** `split_mountain` is named "Jensen" in the file from the 01Z run of 5 Dec, id unchanged (seen in the file on `.dev`). **`little_red_fox` is to leave the file** (John, 5 Dec): 13 stations, Duchesne then Myton. **Done:** the file has 13 from the 02Z run of 5 Dec, on both boxes (brc-tools #100 `--exclude`, brc-data-ops #6). The website names no fixed number of stations | 5 Dec | — |
| **P32** | Precipitation in the GEFS export, with threshold probabilities (§11) | **Scheduled, on both hosts, and drawn on the weather page's Industry view** (12 Dec: John's three of its five amounts, as counts of runs): CHPC's job runs at 01:05, 07:05, 13:05 and 19:05 UTC (its line since 6 Dec; gated on the UTC hour since 17:30Z on 9 Dec, brc-data-ops #18), and manifest 2.12.1 (#589) carries that `frequency`. **The 18Z run is often late at NOAA (CHPC's O40, 28 Dec):** at 11 of the 23 slots from 6 to 28 Dec the job sent the 12Z run again, and the 18Z run never came. brc-data-ops #41 (merged at 03:01Z on 29 Dec) makes it wait up to 75 min for its own run, so that file can come as late as about 02:35Z; the crontab and `frequency` stay (manifest 2.19.1). **Left:** CHPC's word that its live tree has #41, and the first late 18Z run seen on both boxes. What follows is its history. One file a run, `forecast_gefs_precip_YYYYMMDD_HHMMZ.json`: one Basin value, the mean of the GEFS grid cells whose model terrain is below 1,850 m (nine cells to +240 h, three after); snowfall as the liquid in six-hour windows where a cell's snow flag averages 0.5 or more, at a fixed 10:1; the share of the 31 members at or over 0.01, 0.1 and 0.4 in of precipitation and 1 and 4 in of snow, per day (John's choices, 5 Dec). The method is brc-tools PR #101 (open, `9c2c6cf`). **One real file is on `.dev` only** (`forecast_gefs_precip_20261204_1800Z.json`, 36 kB, sent by hand at 04:05Z on 5 Dec). The website sent nine comments on the first draft and CHPC answered each in the file; **all nine were checked against that file and hold**: every share recounts from the member totals, each date is the Mountain date of its day's middle, daily totals are the sums of their windows, and the run stamp is the string Clyfar's files use. Nothing more is asked of the file. **Manifest 2.8.0 declares it** (`forecasts.products.gefs_precip`, with what a reader must know in its notes) with the `frequency` `ad-hoc` until a job exists. **Next, at CHPC:** merge brc-tools #101; write the Slurm job (brc-data-ops O12: a run is 12 to 15 minutes and about 4,000 byte-range requests, never on a login node); send to both hosts; tell the website the cron line. It can be scheduled once `.dev` reports manifest 2.8.0. **On the website (12 Dec):** John chose any rain or snow (0.01 in of water), 1 in and 4 in of snow, shown as "9 of 31 runs" a day on the Industry view (`server/gefsPrecip.js`, `public/js/gefsPrecip.js`). The page reads `daily.exceedance`'s `share` and `members` with `comparison` and `threshold_in`: keep those names | 12 Dec | brc-tools #101; O12 |
| **P33** | **The crosswind file for Roosevelt, Rangely and Duchesne** (§12) | **On both hosts since O27 went live at 14:41Z on 9 Dec** (brc-data-ops #17: the KVEL job sends all four airports at :55, the files land about :57); on `.dev` alone from the 04Z run before that (O23). 73 steps each; the page draws all three (checked 9 Dec) | 8 Dec | brc-tools `WISHLIST-TASKS.md`, aviation A1 to A5 |
| **P34** | **HRRR ceiling and visibility in every crosswind file, to 18 h** (§12) | **Sent since the 04Z run of 9 Dec**: KVEL to both hosts (O22), the other three with P33, to both hosts since 14:41Z. Checked on `.dev` | 8 Dec | the same, A3 and A4 |
| **P35** | **NBM's chances at the four airports, hourly** (§12) | **On both hosts hourly since O27 (14:41Z on 9 Dec)**, at :25 UTC; on `.dev` alone from the 05Z run (O24). Checked there | 8 Dec | the same, A6 and A7 |
| **P36** | **REFS member counts at the four airports, four runs a day** (§12) | **On both hosts since O27 (14:41Z on 9 Dec).** Slurm (O25), submitted at 04:10, 10:10, 16:10 and 22:10 UTC; the file lands about three minutes later. The first, the 06Z run, reached `.dev` at 10:13:24Z (four airports, 60 steps, 14 members) and the Forecasters view draws it; `.com`'s first is the 12Z run (about 16:13Z) | 8 Dec | the same, A8 and A9 |
| **P37** | **The airports' METARs and KVEL's TAF, every 10 minutes** (§12) | **On both hosts every 10 minutes since O27 (14:41Z on 9 Dec)**; `.com`'s first is `airport_wx_20261209_1450Z.json`. On `.dev` alone from 05:40Z (O26). Both boxes' `.gitignore` covers the files from website 2.5.2 (#582) | 8 Dec | the same, A10 and A11 |
| **P38** | The cron lines for P33 to P37, sent back to the website, so each product gets a `frequency` | **Done:** website #589, manifest 2.12.1 (merged 18:55Z on 9 Dec), gives each product CHPC's installed line as its `frequency`, in UTC. On `.dev` since 19:03Z, where each reads `fresh`; on `.com` with the next release | 8 Dec | brc-data-ops `docs/OPS-BACKLOG.md` |
| **P39** | Retire Clyfar's ozone heatmap PNGs: 62 a run (`heatmap_UB-dailymax_ozone_*`, `heatmap_UB-poss_ozone_*`), about 19 MB a day to each box, read by no page since 2.2.0 (the page draws the heatmaps from the `possibility_heatmap` JSON) | **John's yes, 14 Dec.** The website moves first: manifest 2.13.0 (website #604) makes `images` ad-hoc, so neither box calls it stale once the PNGs stop. Then clyfar #30 stops them at upload, with a test, as #27 did the meteograms. Manifest 2.13.1 is on both boxes since website v2.5.4, and John merged clyfar #30 at 06:02Z on 18 Dec (`7da7ae7`), before its full suite ran in the `clyfar-nov2025` env. Left: CHPC's checkout pulls it and runs that suite; until then 62 PNGs a run land on both boxes | 14 Dec | clyfar #30; website #604 |
| **P40** | **The 7-day ozone series:** one `ozone_week_*.json` a run, each station's hourly ozone for the last 175 hours (§13) | **On `.dev` since 18 Dec; `.com` waits for John's go.** CHPC built it (brc-tools #111; brc-data-ops #25, backlog O33): the first file reached `.dev` at 02:54Z by hand, the line `42 * * * *` was installed at 03:39Z and its first cron run sent at 03:42Z. Manifest 2.13.1 declares that line. CHPC ran §13's three checks on the 02:54Z file; the website ran them again on the 03:42Z file (175 consecutive hours, 11 stations, 265 station-hours equal to `map_obs` and none different) and `/live_aq` draws the chart from it. The wrapper is pinned to `.dev`: the pin ends on John's go, after basinwx.com has the release that reads the file. **Synoptic's QC flag stays unapplied (John, 18 Dec):** as in `map_obs`, so the chart and the map's dots agree | 18 Dec | §13; website #604, #608, #538; brc-tools #111; brc-data-ops #25 |
| **P41** | **Say what CHPC keeps:** the boxes are about to keep 30 days of observations, metadata, road forecasts and HRRR files (website #168, `scripts/prune-static.js`) | **Answered 18 Dec (CHPC, backlog O35):** nothing is held only on the website boxes. `map_obs` is kept 90 days at CHPC; every other product is kept from its first run, in the home directory, with nothing deleting it. So pruning the boxes loses nothing CHPC lacks; `--apply` is still John's OK per box (website #168) | 18 Dec | §13; website #168; brc-data-ops #25 |
| **P43** | **RRFS's surface layers on `.dev`:** `forecast_rrfs_surface_layers_*` with its index, the HRRR file's shape from RRFS v1, for the weather map's Forecasters view | **Live on `.dev` since 21:49Z on 22 Dec 2026, from CHPC's two scheduled lines.** John's calls that day: the run picker as built, and the long runs too. Website #647 (on `.dev` since 17:54Z; manifest 2.18.0, `forecast_hours` to 84) offers RRFS's runs in the Forecasters picker, named, one model at a time; a long run is labelled "to 84 h". **CHPC's half, each merged by John that day:** brc-tools #112 (every surface-layers file is written as compact JSON, HRRR's too; a run whose last hour is not on AWS is refused; an f18 export never shrinks an 85-hour file; `--index-runs`, so the index lists three runs) and brc-data-ops #35 (`cron/run_rrfs_surface_submit.sh` submits `slurm/rrfs_surface.slurm`; the login-node wrapper `run_rrfs_surface_push.sh` is gone). Both lines installed at 21:11Z (O9), in UTC: `30 2,5,8,11,14,17,20,23 * * *`, each 00/03/.../21Z run to hour 18; `45 3,9,15,21 * * *`, the 00/06/12/18Z runs again to hour 84 under the same name. CHPC measured a long run at 4 min 27 s and 7.0 GB at its peak, a short one at 66 s and 2.1 GB. **Seen on `.dev` (dev box, 22 Dec):** the 18Z run to hour 84 at 21:49:24Z (4,779,301 bytes; 784,854 on the wire) and the 21Z run to hour 18 at 23:31:39Z (1,093,987 bytes), each with nine fields and no null; the index listed one run, then two; nothing of RRFS went to `.com`. HRRR's hourly file is compact from its 20Z run (1.1 MB, was 2.76) on both boxes. In headless Chromium at 390 and 1366 px, after the second file: the Forecasters picker lists "RRFS Tue 2 PM (21Z)" and "RRFS Tue 11 AM (18Z), to 84 h" in a group of their own; each draws every layer and its kinds; the slider runs to hour 18 and to hour 84; the line under the map names RRFS and its cadence; back to HRRR restores it; no failed request, console error or sideways scroll; Industry and Public ask for no RRFS file. **On 23 Dec:** the index listed three runs after the 02:30Z slot (the 00Z run to hour 18, at 02:33Z), and the 03:45Z slot sent the 00Z run again to hour 84 over its 18-hour file (03:51:56Z; 4,770,943 bytes, 774,552 on the wire): the picker's option gained ", to 84 h" and drew to hour 84 at 390 and 1366 px, with no failed request or console error. The two long runs so far landed 4 min 24 s and 6 min 56 s after their slots. Website #651 (merged) gives the manifest the first line as its `frequency`: manifest 2.18.1 is on `.dev` since 04:00Z on 23 Dec, and the product reads `fresh`, expected every 180 minutes. **Left:** CHPC reads `~/logs/rrfs_surface.log` after a week, since hour 84 lands 171 to 212 min after a run starts and the long line fires at 225 (O9); `.com` is John's decision, and its first three slots would want `INDEX_RUNS=1` | 23 Dec | brc-data-ops O9, #35; brc-tools #112; website #647, #651 |
| **P44** | **Ffion's outlook never follows one member's number from run to run.** The 12Z outlook of 22 Dec put Days 6–10 at MODERATE on "singleton scenario clyfar012", and the 18Z outlook lowered it to BACKGROUND because "the clyfar012 signal disappeared". GEFS perturbs every cycle anew, so run 012 of one cycle is not run 012 of the next (John, 24 Dec 2026). Asked: a guardrail in each outlook runtime, a check that refuses a named member beside run-to-run wording, and "what would change the level" in ensemble terms | **Open, written up on John's word, 24 Dec.** The tabs texts are clean: none of the 81 dated Ffion files on `.dev` names a member. The website compares nothing between forecasts but all the runs on the same date (website #668) | 24 Dec | brc-ffion #11 |
| **P45** | **The tabs text compares the eight runs the page steps through.** `build_site_digest` reads three earlier runs for `clyfar.trend` (6, 12 and 18 h); the outlook's digest already reads seven. Asked: seven for the tabs, said in one sentence in the expert tier | **Open, written up on John's word, 24 Dec; the change is his to approve.** The website needs nothing from it: its grid of the eight forecasts is drawn from Clyfar's exceedance files | 24 Dec | brc-ffion #12 |
| **P46** | **Clyfar's scenario clustering.** On `.dev`, 105 of the 135 runs since 20 Nov used the stage-2 fallback and 110 have a scenario of one member (the last 24 in a row, since the 12Z run of 18 Dec): one large group and a lone member, a different one nearly every run. **John's call, 24 Dec 2026: at most four scenarios, the background-only group being one of them.** Options in the issue: say so when no split passes the size guard; weight the blocks by where the members differ; name scenarios by rule so they compare between runs | **Open, for John's choice.** No forecast value changes; `clusters` and what Ffion reads from them would, so it wants a Clyfar version and a replay. The website's tree is to be drawn much more simply (a website follow-up) | 24 Dec | clyfar #41 |
| **R4** | Prune old files on both boxes | The pruner from website #428 exists and has never been run; it waits on John's keep-window | carried | website #168 (was A9) |
| **A6** | Prove that a failed upload is loud: a non-zero exit, no index, and a person told (§10) | Open. The code now raises and prints an alert; nobody has shown that a person receives it | carried | O14 |
| Missed Clyfar cycles | `llm_outlooks` skipped 7 of 40 cycles from 20 Nov 18Z to 30 Nov 12Z (24 Nov 00, 06, 12Z; 28 Nov 12Z; 29 Nov 06, 12Z; 30 Nov 00Z), and again the 19 Dec 12Z and 18Z runs on both hosts, though Clyfar's JSON for both landed on time (22:38Z and 04:37Z). The 12Z discussion PDF last came for the 17 Dec run | **Explained 20 Dec (CHPC, O36): each one was the outlook's model call, cut off at 600 s on all three tries.** 10 of the 117 runs from 20 Nov 18Z to 19 Dec 18Z sent no outlook. The 20 Dec 00Z run sent none either (on neither box, checked 21 Dec). Every run from 20 Dec 06Z on has sent its outlook. brc-data-ops #32 (merged 16:40Z on 21 Dec) gives two tries of 25 min each. The 21 Dec 12Z run's outlook reached both boxes at 22:44Z; #32's limit is live, and its first run passed on the first try (CHPC, in brc-data-ops #34's body). **Left, on John's word:** the three missing outlooks, which CHPC can make with no new Clyfar model run (`LLM_TIMEOUT=1500 scripts/run_llm_stage.sh <init>`), and O36's two clyfar changes. First, the Data Logger lists about 340 paths. Second, `LLM-GENERATE.sh` sets neither an effort nor a tool set | 22 Dec | O36; brc-data-ops #32 |
| HRRR's 23Z run | Not on either box since early December: no `forecast_hrrr_surface_layers_*_2300Z.json` since 6 Dec (before 5 Dec that job sent three runs every 6 h), no `forecast_hrrr_waypoints_us40_dense_*_2300Z.json` since 7 Dec (also 22 to 26 Nov), and no `forecast_hrrr_kvel_crosswind_*_2300Z.json` since 9 Dec. Each family has 23 runs a day by its run stamps on `.dev`, and both boxes answer 404 for the 23Z files | **Explained 22 Dec, from AWS's file times; nothing on CHPC is broken. NOAA posts the 23Z run's hour 18 late.** On `noaa-hrrr-bdp-pds`, `wrfsfcf18` lands about 84 min after the run starts for every other hour, and 72 to 75 min for the long 00/06/12/18Z runs. For the 23Z run it landed after 104 min on 5 Dec, 113 on 8 Dec, 131 on 15 Dec and 141 on 20 Dec (89 to 139 in late November). Each job sends the newest run whose f18 is on AWS (`NWPSource.latest_init`). At 00:45Z the 23Z run is not up, so the job sends the 22Z run again by its fixed rule. By 01:45Z the 00Z run (up at about 01:13Z) is newer, so 23Z is never picked. The slots' cutoffs, 105 min (:45), 110 (:50) and 115 (:55), match the dates each family lost 23Z. The cost: about an hour a day (00:45Z to 01:45Z) on the 22Z run, and 22Z uploaded twice. **Nothing is asked.** John could choose to skip uploading a run already sent, or to add a :15 slot after each long run | 22 Dec | — |
| Late Clyfar runs | 8 of the 13 runs from the 12Z of 14 Dec to the 12Z of 17 Dec reached `.dev` late, by the file times of `forecast_gefs_weather_percentiles_*`: the usual landing is about :40 past 04, 10, 16 and 22 UTC, and these came at 04:16Z and 07:23Z on 15 Dec, 23:34Z on 15 Dec, 06:25Z on 16 Dec, 00:05Z, 12:29Z and 18:25Z on 17 Dec and 00:29Z on 18 Dec. Ffion waits on that file for 115 minutes: of its 13 slots from 22:55Z on 14 Dec, 5 were on time, 5 late and 3 missed (04:55Z and 22:55Z on 15 Dec, 22:55Z on 17 Dec) | **Explained 18 Dec (CHPC, backlog O34; nothing changed).** Five of the eight late runs are the stalled GEFS fetch of clyfar #26: one member task stops mid-fetch, the pool waits 90 minutes, and the job resubmits itself 30 minutes later. Four waited in the `notchpeak-shared-short` queue, up to 5 h 34 min; one run had both. The fix for the first is clyfar #26 (a draft since September: a deadline on each fetch), on John's word; the queue wait has no fix proposed | 18 Dec | clyfar #26; brc-data-ops #25 |

### Done

| Ask | What | How it is known | Checked |
|---|---|---|---|
| **P42** | Ffion's day notes on the Clyfar grid: up to three `day_notes` in the `clyfar.summary` file, each a day and level of the run with one line of 25 words at most (manifest 2.14.0; the contract in `WEBSITE-BRCTOOLS-CONTRACT.md` §5d, rule 4). **Ffion chooses the days, with no rule (John, 18 Dec 2026)**; the rejected rule, with how often it would fire, is kept as a fallback in `docs/features/CLYFAR-DAY-NOTES-FALLBACK.md` | **On both hosts since 22:56Z on 22 Dec, from the scheduled job.** John merged brc-data-ops #34 at 17:46Z on 22 Dec (`67c726a`, live on CHPC; O37: the wrapper pins `brc-ffion` `4d2d7ad` and sets `FFION_TABS_EFFORT=xhigh`), and that merge was also the `.com` decision. The 22:55Z slot sent `llm_forecast_ffion_20261222_2255Z.json` (the 22 Dec 12Z Clyfar run, three notes; `claude-opus-5-6`, `ffion-tabs 1.3.0`): accepted from notchpeak by `.dev` at 22:56:26Z and by `.com` at 22:56:28Z, the same bytes on both (sha256 `4ba1bcbd…372e83`, as CHPC gave it). CHPC checked it with the site's validator and drew both pages in headless Chrome at 1366 px. Read from the ops box at 23:25Z, with no browser: each box serves it as Ffion's newest file, and both serve the same page scripts (their git blobs); `validateLlmForecast` passes; `placementDayNotes` and `gridNotes`, given each box's own `/api/clyfar-forecast` (the 12Z run, 17 days), keep all three notes: (1) Thu 24 Dec background, (2) Tue 5 Jan elevated, (3) Wed 6 Jan moderate; the means the notes quote (0.04 and 0.35) are the page's cells (0.041 and 0.348). **Seen in a browser (dev box, 22:57Z on 22 Dec):** headless Chromium, `/forecast_air_quality` on `.dev` and on `.com`, at 390 and 1366 px, that file. On both boxes at both widths: three cells framed, each with its numbered tab; the three notes listed under the grid in the same order, (1) Thu 24 Dec, (2) Tue 5 Jan, (3) Wed 6 Jan; "Issued 3:55 PM. Describes the Clyfar 12Z run."; no failed request, console error or sideways scroll. At 390 px a day's column is 12.2 px wide and a tab is a 12.2 px square with a numeral about 9 px high. The notes on the neighbouring days, 5 Jan (elevated) and 6 Jan (moderate), sit on different rows with 2.9 px between their tabs, and no tab covers another tab or another note's frame (measured from the page, the same on both boxes). How it got here: website #626 (in v2.5.5, on both boxes since 18 Dec) declares the field, checks it at upload and draws it; John's go on 20 Dec; `brc-ffion` #9 (only a refused text is written again) and #10 (the notes) merged at 22:23Z on 21 Dec; two files by hand to `.dev` alone (`…20261220_0852Z` and `…20261221_2300Z`), the second drawn on the dev box at 390 and 1366 px with three cells framed and listed, no failed request or console error. Models: Opus at xhigh for the tabs run that carries the notes, Fable 5.2 at xhigh for the long outlook only | 22 Dec |
| **P31** | Towns off US-40: Altamont, Neola, Tabiona, Bonanza (§11) | In the `us40_dense` file from the 17Z run of 5 Dec (sent 18:51Z), on both boxes: 17 stations, the 13 on US-40 with `route` `us40`, then the four with `off_highway`, a null `reference_stid` and the place's own height (brc-tools #98). Sent only after 2.1.0 was on both boxes. Seen with real data at 18:55Z on `.dev` and `.com`, at 390 px and 1366 px: the "Off US-40" row offers the four, each opens its own chart and says no station is paired with it, the side view still draws the 13 highway points, and no request failed | 5 Dec |
| **P11 / R2** | Surface layers every hour, newest run only | Hourly since the send of 02:45Z on 5 Dec: one run a send, the newest with its last hour on S3, and the index lists that one run. `probe.py` reads the product fresh on `.dev` | 5 Dec |
| **P12** | More map fields in the surface layers | `wind_gust_10m_ms`, `snow_depth_mm`, `cloud_cover_pct` and `rh_2m_pct` are in every run since the same send (2.8 MB a run, was 1.5), and the map on `.dev` draws all four (a "Sky" button, gusts under Wind, snow on the ground under Snow). The gust is the one at the valid time, not the strongest of the hour before: manifest 2.7.0 and the map's note now say so. A field whose GRIB message is missing is left out of that run. The reserved fields (`precip_type` and the rest) are still open | 5 Dec |
| **P1** | `llm_outlooks` to both hosts (closes A5) | Fresh on both boxes | today |
| **P4** (winter) | GEFS percentiles to both hosts | Fresh on both boxes | today |
| **P8** | Gusts and visibility in the observation feed | Both variables in the newest file (visibility in statute miles) | today |
| **P9, P27** | `road-forecast` `precip_1hr` is the hourly amount | From 1 to 21 Nov, 3 of 1,677 wet point-series ever fell from one hour to the next; from 28 Nov to 1 Dec, 77 of 87 do. brc-tools #77 went live at 04:46Z on 21 Nov; the next wet day in the files was 28 Nov | today |
| **P10** | Surface-layers snowfall is a clean running total | §4 | carried |
| **P14** | Fresher point forecasts | Waypoints land 111 minutes after their run and the KVEL crosswind 116 (median of the last 48 runs each); they were 171 and 177 | today |
| **P15** | Waypoint stations added to the observation feed | §4 | carried |
| **P16 / R1** | Station metadata on change, or every six hours | 38 metadata files since 22 Nov, about six hours apart | today |
| **P17, P27** | Winds relative to true north, KVEL crosswind included | §4, §10 | carried |
| **P25** (first half) | Retry a failed send (closes A3) | brc-tools #90; §10 | carried |
| **P28** | Manifest entries for Clyfar's three undeclared families | Manifest 2.5.0. Left over, in neither manifest: `.com` holds an undated `clustering_summary.json` and `.dev` held a hand-run `forecast_rrfs_surface_layers_20261121_0000Z.json` with its index until both were deleted on 18 Dec (John's word); nothing read either | today |
| Colorado stations | Rangely `K4V0`, Dinosaur `DNOC2` and `SURC2` | In the feed since 26 Nov with current readings, so the Synoptic account now covers Colorado | today |
| A1, A2, A4, A11 | The August ledger's questions | §10 | carried |

---

## 1. Rules for every producer

1. **Send everything to both hosts, identically** (John, 20 Nov). `.com` and `.dev` get the same
   files at the same time. A product goes to `.dev` only when this file or the manifest says so,
   with the reason and the condition that ends it. Never pin by habit.

   | Dev-only today | Why | Ends when |
   |---|---|---|
   | The **first** `llm_forecasts` file | Both boxes accept it and check it against its contract (`.com` runs v1.8.1, manifest 2.5.0), and production already has the page code, so a file sent to both shows on basinwx.com at once. Send the first to `.dev`, look at it there, then send to both | John has seen the first file on `.dev` |
   | The **first** `aircraft` file | Both boxes accept the dataType, but nothing checks the file (no schema is pinned, contract §5e) and no page reads it, so a bad file is not refused and a good one shows nowhere. Send the first to `.dev` and read it back from `/api/static/aircraft/` | Its family has a manifest entry and a schema, and John has seen the file on `.dev` |
   | `forecast_rrfs_surface_layers_*` (in `forecasts`) | A hand-run draft, not a product: one RRFS run (init 2026-11-21 00Z) sent on 21 Nov with `--server-url https://www.basinwx.dev`. Same schema as the HRRR surface layers with `"model": "rrfs"`. Nothing read it, no cron sent it, the manifest did not list it; **deleted from `.dev` on 18 Dec 2026** | The manifest gains an RRFS product and a page draws it; until then nobody should schedule it |

   Pin with `BASINWX_API_URLS="https://www.basinwx.dev"` in that job's wrapper
   (`docs/DEPLOYMENT.md` §7a) and unpin in the PR after the promotion. Check first:

   ```bash
   curl -fsS https://www.basinwx.com/api/health | python3 -c "import json,sys; d=json.load(sys.stdin); print(d['version'], d['manifestVersion'])"
   ```

2. **Target `www.`**: `https://www.basinwx.com`, `https://www.basinwx.dev`. (The shared
   `~/.config/ubair-website/website_urls` on notchpeak1 still reads the bare domains, which work
   today; see §5.)
3. **A new file family needs a manifest entry first**, in a website PR. A changed field or unit
   is a manifest MAJOR and needs a producer release before the website promotes.
4. **Check the payload, not the name.** Three fields in this file meant something other than
   their names said (§4).

## 2. The asks, by repo

**The state of each ask is in §0.** The tables below are as written on 2026-11-21 06:30Z and keep the detail of each ask. "PR" means open and waiting for John's merge. A brc-tools fix
is live only after the merge **and** a `git pull --ff-only` in `~/gits/brc-tools` on notchpeak1,
which is the tree the crons run from. **"Live" below means both happened**: brc-tools #76–#79,
#83 and #75 are merged and the cron tree is at `460d5c6`.

### 2a. `brc-tools`: HRRR and observation crons

| # | Ask | Status |
|---|---|---|
| **P8** | Wind gust and visibility in the observation feed | **Live (#76).** 38 stations send gusts, 28 visibility |
| **P9** | `road-forecast` `precip_1hr` was the run total | **Live (#77).** Root cause and evidence in §4 |
| **P10** | Surface-layers `snowfall_1h_mm` was a total with dropouts | **Live (#77)**, as a clean total. A true hourly field is a later rename (manifest MAJOR) |
| **P15** | Four waypoint stations missing from the obs feed | **Live (#76).** Three added, Duchesne re-paired to KU69 |
| **P16 / R1** | Station metadata on change, not every 5 min | **Live (#76)** (every 6 h at most) |
| **P17** | Are `wind_u/v` relative to north or the grid? | **The grid.** **Live (#78)**: rotated to east/north before they leave CHPC. #83 takes the angle from the grid each GRIB declares, so no other model can be given HRRR's |
| **P11 / R2** | Surface layers **every hour**, newest run only, landing as soon after the run as `road-forecast` does (about 1 h 25 min) | Open, S: `--run-count 1` and an hourly cron in `run_hrrr_surface_push.sh` |
| **P12** | More map fields in the surface layers, names and units pinned in manifest 2.3.0: `wind_gust_10m_ms`, `snow_depth_mm`, `cloud_cover_pct`, `rh_2m_pct` (drawn on arrival); reserved, each needing a website layer first: `precip_type`, `visibility_km`, `pbl_height_m`, `temperature_700hpa_c`, `terrain_m` (once) | Open, M |
| **P5 / P13** | **One point product** in place of waypoints and `road-forecast` (they overlap at nine towns with different stations and heights): one station per place, the road fields at every place, **48 h on 00/06/12/18Z** | Open, M. P15's KU69 re-pairing removes one of the differences |
| **P14** | Fresher points: waypoints and the KVEL crosswind land about 2 h 55 min after the run; `road-forecast` manages 1 h 23 min | Open, S |
| **P18** | Cold-pool fields: 700 hPa temperature and boundary-layer height on the grid (P12 names), and a model sounding at Vernal or Ouray | Open, M |
| **P19** | Aviation, §7 | Open, S to M |
| **P21** | Add Fruitland (`QFL`, DEQ ozone) to the observation request (§9) | Open, S |
| **P22** | Send NO and NO2 where reported, not only NOx (§9) | Open, S |
| **P23** | Drop never-reporting stations from the metadata file (§9) | Open, S |
| **P24** | UB-AIR monitors back into the feed, never as a second `map_obs_*` producer (§9) | Open, S to M; waits on UB-AIR reaching Synoptic |

`brc-tools` calls itself a method library, not an operations repo. John expects the cron
wiring for these products to move to the ops repo in §2c in time. Until then, keep changes on
branches and keep the operational tree clean.

**Producer facts, read on notchpeak1 on 21 Nov** (detail: `brc-tools/docs/CHPC-REFERENCE.md`
and `brc-tools/docs/BRC-DATA-OPS-HANDOFF.md`):

- **The crontab runs in Mountain time.** It sets no `CRON_TZ`. The six lines: obs `*/5`; road
  forecast `20 * * * *`; waypoints `50 * * * *`; KVEL crosswind `55 * * * *`; surface layers
  `45 0,6,12,18`; Clyfar `15 3,9,15,21`. The two four-a-day jobs therefore land an hour
  earlier in UTC in summer than in winter (surface bundles about 01:47, 07:47, 13:47 and
  19:47 UTC now). This is the answer to open ask A4.
- **Nothing RRFS is sent.** All four model jobs are HRRR. RRFS v1 is operational and
  brc-tools can now fetch it (it needs Herbie 2026.10.0, in a new env `brc-tools-2026-11`).
  Its CONUS grid is HRRR's grid exactly. Its hourly files exist only for the 00/03/…/21Z
  runs (to 84 h at 00/06/12/18Z, 18 h otherwise); the other cycles publish 15-minute files
  alone. That bears on P11 and P14 if RRFS is ever the source.
- **NAM was retired on 3 Nov**; HRRR still publishes.
- The surface-layers job runs on `brc-tools-2026-11` since 21 Nov as a pilot. Its payload was
  identical to the old env's for the same run apart from the timestamp.

### 2b. `clyfar`: the winter ozone job (maintenance-frozen)

| # | Ask | Status |
|---|---|---|
| **P1** (half) | `llm_outlooks` to **both** hosts. `.dev` has never had one (open ask A5) | Fixed in code by clyfar#21 (31 Aug), never exercised because the job was off. **The job is back on from 20 Nov 21:15 MST**; the first cycle's outlook on `.dev` closes A5 |
| **P4** (winter) | `forecast_gefs_weather_percentiles_*` to both hosts | Comes with the Clyfar job (the upload-disabled smoke on 20 Nov built it). Same file family and dataType (`forecasts`) as last winter |
| **P4** (year-round) | The same file outside the ozone season | Open, M. The exporter needs Clyfar's per-member DataFrames, which only the full job builds; the plots-only job would need a loader from its saved GEFS parquet. Clyfar is frozen, so this is new work for the ops repo or a sanctioned clyfar change. Needed before the season ends (about March) |
| **R3 / P20** | Retire the five meteogram PNGs per cycle | After P4 flows and the website draws its own GEFS bands |

**Cron, 20 Nov:** `submit_clyfar.sh` re-enabled at `15 3,9,15,21` (MST) after an upload-disabled
smoke (Slurm 17347513, 20 Nov 12Z, 2 members). The plots-only `submit_gefs_plots.sh` is
commented out for the winter, because the Clyfar job pushes the same meteograms; re-enable it
when the season ends. Backup: `~/crontab.bak.20261120`.

### 2c. New repos: `brc-ffion`, `brc-rhiannon` and an ops repo (P2, P3)

John's decision on 20 Nov: the persona repos are the **brains** (prompts, bundles, validation,
LLM calls, no cron, no uploads). A **third, new ops repo** quarterbacks the operations: cron
jobs, schedules, pushes to both hosts. `clyfar` is not the home for new LLM work. The ops repo
is **`brc-data-ops`** (John, 20 Nov). It was created on 21 Nov as a private repo
(`Bingham-Research-Center/brc-data-ops`); since 10:31Z that day it runs the four HRRR crons, and
its `docs/OPS-BACKLOG.md` lists the open ops asks (rows O1 to O16; §0 names the row for each ask here).

| # | Ask | Repo | State |
|---|---|---|---|
| **P2** | **Ffion weather run**, 4×/day on the GEFS cycles, one `llm_forecast/1` file per run (§3) | Brain: `brc-ffion` (on GitHub since 1 Dec, private: the ozone-outlook runtime extracted from clyfar v1.0.7, runtime v1.1.5, prompt bundle 1.1.4). Ops repo runs it and uploads | **1 Dec:** brc-ffion PR #1 adds the tabs run (§0). Run once by hand on CHPC, first file on `.dev` (§0); not yet scheduled, and not yet sent to `.com` |
| **P3** | **Rhiannon run**, 8×/day (every 3 h), expert tiers only | Brain: `brc-rhiannon` (new) | Nothing exists. The name is only a persona in `brc-ffrwd/PERSONAE.md` (folded into the "analyst" bundle there). Needs a spec: inputs (observed trends), voice, the two placements it owns. **1 Dec:** it will run on the ADS-B Linode, where the aircraft data is, with the same layout as brc-ffion (shared guardrails, a digest, a number check, a token log) |

Settled on 1 Dec for P2 (the detail is in brc-ffion PR #1):

- **The model call.** One call per run through the `claude` CLI with Ffion's own system prompt
  and no tools. Measured on the dev box: about 6,300 input and 4,200 output tokens per call on
  Sonnet. Every call is logged.
- **The inputs.** The files the website itself serves, read over HTTPS: observations, HRRR
  waypoints and `road-forecast`, GEFS percentiles and the Clyfar ensemble. Python turns them
  into a digest of about 5 KB, and a text that uses a number not in the digest is refused.

### 2d. `brc-adsb-buffer` (the hub)

| # | Ask | State |
|---|---|---|
| **P6** | The hub pushes its best aircraft products to `aircraft` (§6) | The tropopause over Vernal to `.dev` since 8 Dec, and to `.com` on John's decision of that day (§0); more to come |
| **P7** | Fused inversion product (HRRR + aircraft + pseudo-profile) | Open, L; likely after 2.0.0 |

## 3. The `llm_forecast/1` file (P2, P3)

One JSON file per run per persona, uploaded to `/api/upload/llm_forecasts` (both boxes check
it; the first file goes to `.dev` only, §1).

```json
{
  "schema": "llm_forecast/1",
  "persona": "ffion",
  "issued": "2026-12-03T12:10:00Z",
  "valid_until": "2026-12-04T00:10:00Z",
  "describes": { "gefs": "2026-12-03T06:00Z", "hrrr": "2026-12-03T09:00Z", "obs_through": "2026-12-03T11:50Z" },
  "generator": { "prompt_version": "ffion-wx 1.0.0", "model": "<llm id>" },
  "placements": {
    "home.summary":           { "public": "…", "industry": "…", "expert": "…" },
    "weather.discussion":     { "public": "…", "industry": "…", "expert": "…" },
    "outlook.model_guidance": { "expert": "…" }
  },
  "sources": ["GEFS 06Z percentiles", "HRRR 09Z waypoints", "Synoptic obs to 11:50Z"]
}
```

**Filename:** `llm_forecast_<persona>_YYYYMMDD_HHMMZ.json`, where the stamp is `issued` to the
minute in UTC. The example above is `llm_forecast_ffion_20261203_1210Z.json`.

### Placements, writers and word budgets

| Placement | Where it shows | public | industry | expert |
|---|---|---|---|---|
| `home.summary` | Homepage panel | Ffion, ~35 w | Ffion, ~60 w | Ffion, ~60 w |
| `weather.discussion` | Top of the weather page | Ffion, ~40 w | Ffion, ~150 w | Ffion, ~400 w |
| `clyfar.summary` | Clyfar page, in season | Ffion, ~35 w | Ffion, ~90 w | Ffion, ~120 w |
| `aviation.summary` | Aviation page | Ffion, ~35 w | Ffion, ~90 w | **Rhiannon**, ~120 w |
| `outlook.model_guidance` | Under each ozone outlook | — | — | Ffion, ~150 w |
| `outlook.observed_trends` | Under the current ozone outlook | — | — | **Rhiannon**, ~150 w |

The machine-readable copy of this table is `dataTypes.llm_forecasts.placements` in
`DATA_MANIFEST.json`; build prompts from that, not from this page. Two sample files are in
`public/js/__tests__/fixtures/llm_forecasts/`; the rules as code are `public/js/llmForecast.js`.

### Rules the server enforces (a broken file gets `400` and is not stored)

1. Every field in the example is required. `describes` needs at least one input; its values
   are UTC times (`…Z`, seconds optional).
2. **Each tier belongs to one persona.** Ffion's file never carries `outlook.observed_trends`
   or the `expert` tier of `aviation.summary`; Rhiannon's file never carries a `public` or
   `industry` tier.
3. **A text over 1.5× its budget is refused** (a 35-word budget allows 53). The site never
   truncates, so write to length.
4. `issued` is not more than 15 minutes in the future; `valid_until` is later than `issued`.
5. The filename matches `persona` and `issued`.
6. A file may carry any subset of its persona's placements, and at least one. Leave a
   placement out rather than pad it: out of season, no `clyfar.summary`.
7. Unknown placements and tiers are refused. A new one is added on the website side first
   (`PLACEMENTS` in `public/js/llmForecast.js` and the manifest together).

The `400` body lists every reason at once (the first 25; `errorCount` is the total):

```json
{ "success": false,
  "message": "The file does not meet the llm_forecast/1 contract",
  "errors": ["\"home.summary\" public is 60 words; the budget is about 35 and the limit is 53."],
  "errorCount": 1 }
```

### Writing guidance for the prompts

- **The text is plain text.** No Markdown, no HTML, no headings, no bullet marks. A blank line
  is a paragraph break. The site shows the text exactly as written.
- **Never name the persona or call the text a chat.** The site labels every block
  "LLM forecast" and adds its own "generated by an LLM, verify with official forecasts" line;
  do not write a disclaimer into the text.
- **Public:** plain words, what it means for the day. °F, mph, inches, Mountain time, place
  names people use (Vernal, Roosevelt, Daniels Summit).
- **Industry:** operations and timing: ranges, when it starts and ends, how sure, what to plan
  around. Same units as Public.
- **Expert:** the reasoning: model runs by cycle, ensemble spread, drivers. SI units are fine;
  UTC is fine.
- **Only numbers that are in the inputs.** If an input is missing or stale, say less. The
  website hides a whole block rather than show a guess, and the text should hold itself to the
  same rule.
- **Do not issue or restate warnings as your own.** Refer the reader to the National Weather
  Service for watches and warnings.
- `sources` is shown to readers as the Expert tab's "Built from" list, so write it for them:
  "GEFS 06Z percentiles", not a file path.

### What the site does with a file

- Copies a valid upload to `latest_ffion.json` or `latest_rhiannon.json` beside it, unless the
  copy already there was issued later. Pages read those two files, through
  `GET /api/llm-forecasts/latest`. Do not upload them.
- Hides a block when its file is missing, past `valid_until`, older than **12 h** (Ffion) or
  **6 h** (Rhiannon), or describes an older GEFS cycle than the chart beside it. A missed run
  is therefore invisible for one cycle and blank after two.
- "Model guidance" under an ozone outlook is the Ffion run nearest that outlook's issue time
  and stays with it. "Observed trends" is always Rhiannon's latest and appears only under the
  current outlook.

### Check your work

```bash
# 1. Structure, offline, against the manifest's JSON Schema:
python3 - <<'EOF'
import json, jsonschema
manifest = json.load(open("DATA_MANIFEST.json"))
doc = json.load(open("llm_forecast_ffion_20261203_1210Z.json"))
jsonschema.validate(doc, manifest["dataTypes"]["llm_forecasts"]["schema"])
print("structure ok")
EOF

# 2. Everything else: upload to .dev. The server applies the persona, budget and filename
#    rules and answers 400 with the reasons, or 200.
curl -sS -X POST https://www.basinwx.dev/api/upload/llm_forecasts \
  -H "x-api-key: $BASINWX_API_KEY" -H "x-client-hostname: $(hostname -f)" \
  -F "file=@llm_forecast_ffion_20261203_1210Z.json"

# 3. Did it land, and is it the newest?
curl -fsS https://www.basinwx.dev/api/static/llm_forecasts/latest_ffion.json | head -c 300

# 4. Why was the last one refused? (needs the key)
curl -fsS -H "x-api-key: $BASINWX_API_KEY" https://www.basinwx.dev/api/monitoring/uploads
```

**Both sites show a valid file at once** (the homepage and the weather page have read
`llm_forecasts` since v1.8.0), so the rehearsal is `.dev` alone: set
`BASINWX_API_URLS=https://www.basinwx.dev` for the first runs.

## 4. Answers found on 20 Nov

Each was measured on notchpeak1 against live data; the brc-tools PRs carry the full evidence.

- **P9, `precip_1hr`.**
  - `ROAD_FORECAST_QUERY_MAP` in `brc_tools/download/hrrr_config.py` asked for a bare
    `APCP:surface`.
  - From f02 on, HRRR carries two APCP messages: the run total (`0-N hour acc`) and the hourly
    bucket (`N-1-N hour acc`). Herbie returned the total. On the 20 Nov 18Z run at f05 that was
    6.72 mm against an hourly 1.31 mm.
  - `lookups.toml` already had the anchored search; #77 uses it.
- **P10, `snowfall_1h_mm`.**
  - The field is HRRR `ASNOW`, whose only message is the run total. It is **snow depth, not
    liquid**.
  - The dropouts came from brc-tools multiplying that total by the hour's categorical-snow
    flag. #77 removes the mask, so the field is a clean total, which is what
    `runningTotalForHour` already expects.
  - For an hourly amount, difference the total. For hourly liquid equivalent, HRRR has
    `WEASD:surface:N-1-N hour acc`.
- **P17, wind frame: grid-relative.**
  - A live `wrfsfcf06` message reads `gridType lambert`, `LoV 262.5`,
    `Latin1 = Latin2 = 38.5`, `uvRelativeToGrid 1`.
  - The grid's y axis lies `sin 38.5° × (lon + 97.5°)` from true north: 7.48° west of it at
    KVEL, 8.57° at Daniels Summit.
  - Nothing rotated the winds, yet the KVEL and waypoint files labelled direction `deg_true`.
    So every forecast direction read 7.5–8.6° too high, and runway components were off by up
    to speed × sin 7.5° (about 2.6 kt in a 20 kt wind).
  - #78 rotates the winds at fetch. The website draws arrows straight from u/v and needs no
    change.
- **P15, stations.**
  - `COOPDSNU1` was already requested. It is a COOP station and sent nothing in 25 h.
  - KU69 (Duchesne airport: 3 km NE, about 90 m higher, reports hourly) is also
    `road-forecast`'s Duchesne station.
  - LRFU1, SPMU1 and UTELP were simply not requested. All three report hourly.
- **Obs cadence.** Observations and metadata go **every 5 minutes** (cron `*/5`), not every 10
  as the manifest says (`*/10`). R1 was therefore 288 identical metadata files a day per host;
  `.dev` held 59,955 by the evening.
- **A failure the asks missed.** `get_map_obs.py` sent metadata first and raised on a primary
  failure, so that run's observations were never sent. `~/logs/obs.log` shows this a few times
  a day, mostly DNS errors resolving `basinwx.com`. #76 sends each file on its own.

## 5. Website follow-ups now the brc-tools PRs are live

None is needed for the fixes to work; these use them or tidy up after them.

- **Precip amount (P9):** confirmed hourly in the files on 1 Dec (§0), so the roads page's
  "heavy precipitation" thresholds are now right and the homepage precip tile could show an
  amount. Still to update: the notes in `server/statusLights.js` and the two feature pages
  that call it a running total.
- **Snowfall (P10):** the dropout note in `public/js/hrrrFields.js` becomes history, and the
  max-so-far logic stays harmless. Renaming the field to say "total" is a manifest MAJOR, for
  later.
- **Gusts and visibility (P8):**
  - The Weather light can read gusts from the obs feed.
  - A gust row can be hours older than the station's other rows, because stations report a
    gust only while gusting. Read the row's own `date_time`.
  - **Visibility arrives in statute miles**, not SI. Add that unit to `public/js/met.js`
    before a page reads it.
  - The map gains three stations.
- **Manifest:** done in 2.4.0 (observations `*/5`, `road-forecast` `20 * * * *`).
- **`website_urls` on notchpeak1** lists `https://basinwx.com,https://basinwx.dev`, but the
  contract says `www.`. It is a one-line change on CHPC, and John's call.

## 6. The hub and the `aircraft` dataType (P6)

- **Endpoint** `POST /api/upload/aircraft`, `.json` or `.png`, filenames
  `aircraft_<product>_YYYYMMDD_HHMMZ.json`. Both boxes accept it; send the first to `.dev` (§1).
- **Hostname.** The hub is not on CHPC, so its uploads need its name on a box's allowlist.
  It sends the fixed `x-client-hostname: brc-adsb-hub` (`socket.gethostname()` prints
  `localhost` on that Linode), and both boxes' `.env` have
  `UPLOAD_ALLOWED_HOSTS=.chpc.utah.edu,brc-adsb-hub`: `.dev` since 8 Dec 2026, prod with its
  v2.4.0 deploy, on John's decision of 8 Dec to send the tropopause file there. The app reads
  `.env` at start. Setting the variable replaces the default, so `.chpc.utah.edu` stays in it.
- **Key.** The hub uses the same upload key as CHPC. The hostname is a filter against
  mistakes, not a second lock.
- **Schema.** The first product, `tropopause_kvel`, is pinned in the manifest (2.10.0) and
  drawn by the Forecasters view of `/aviation`. Propose each further product's shape as a
  manifest entry in a website PR before relying on it being displayed.

## 7. Aviation: what would be handy (P19)

In order of value for the effort:

1. **The crosswind file to 18 h, and sooner.** It covers 6 h and lands about 3 h after the run,
   so a pilot sees 3 h ahead at best. If HRRR's sub-hourly output runs to 18 h (check), send
   all of it; if not, hourly steps beyond hour 6 are still worth having.
2. **Ceiling, visibility and flight category at KVEL** in that same file (`ceiling_ft_agl`,
   `visibility_sm`, and `flight_category` as `VFR | MVFR | IFR | LIFR`). Winter cold-pool fog
   is the Basin's main aviation hazard, but see the fog question in §8.
3. **Roosevelt (`K74V`) and Duchesne (`KU69`)** as further airports, each with its own runway
   headings, in one file per airport or one file with an `airports` list. The page is written
   around one airport today and would need a picker.
4. **Winds and temperature aloft over KVEL** at 9,000 and 12,000 ft MSL, and the freezing
   level. Light surface wind under a strong wind aloft is the cold-pool signature, and it is
   wind shear on the climb out. (Upper-level HRRR winds are grid-relative too: use #78's
   helper.)
5. **Surface pressure at KVEL** (or the altimeter setting) in the forecast, so that the
   website can work out density altitude for summer afternoons.
6. **The observed flight category.** In the observation feed KVEL already sends `ceiling` and
   `altimeter`, and with #76 `visibility` too, so the "Now" card could show the observed
   category beside the forecast one.

## 8. What arrives, what the site reads, and the open questions

Measured on `.dev` on 2026-11-20 over the newest 24 files of each family. "Lands" is the time
from a model run's start to its file reaching the box.

| Family | Lands | The site reads | Sent but unread, or under-used |
|---|---|---|---|
| `forecast_hrrr_surface_layers_*` (36 × 38 grid, 19 h) | Three runs together every 6 h, 2.8 to 4.8 h after each starts | All five fields; since 1.7.7 the map also derives wind speed, wind chill, the coldest and warmest hour and a rain total | The two older runs of each batch are never compared with the newest (R2) |
| `forecast_hrrr_waypoints_us40_dense_*` (14 places, 19 h) | Hourly, 2 h 51 min | Temperature, wind, humidity, precipitation; `reference_stid` since 1.7.7 | `dewpoint_2m_c`, `mslp_hpa` |
| `road-forecast` (17 points, 12 h) | Hourly, 1 h 23 min | `/roads`; precipitation type (homepage tile, snow line); gust, temperature, wind and snow depth (homepage forecast tile) | `visibility`, `cloud_cover`, `rh_2m` are read only by `/roads` |
| `forecast_hrrr_kvel_crosswind_*` (6 h at 15 min) | Hourly, 2 h 58 min | Aviation page | Three of its six hours are past when it lands |
| `meteogram_UB-repr_*_GEFS.png` (5 variables) | Four times a day, 10.6 h after the cycle | Expert drawer, fire, air quality | Pictures: no numbers for the site to build on (R3) |
| `map_obs_*` (53 stations; 56 with #76) | **Every 5 min** | Temperature, wind, dew point, ozone, PM2.5, snow depth | `solar_radiation` (22 stations), `altimeter` (17), `outgoing_radiation_sw` (1) are read by nothing; `soil_temp`, `ceiling`, `pressure` by one file each |
| `map_obs_meta_*` | Every 5 min (#76: on change, or 6 h) | Station names, positions, heights | R1 |

Never received on `.dev` by 20 Nov: `llm_forecasts`, `llm_outlooks`, `aircraft`, GEFS
percentiles. The Clyfar job should deliver `llm_outlooks` and the GEFS percentiles.

**Four cuts John agreed on 20 Nov:**

| # | Cut | Status |
|---|---|---|
| **R1** | Station metadata on change, or every 6 h | Live (#76) |
| **R2** | Once surface layers come hourly (P11), send the newest run only, not three (4.4 MB every 6 h) | With P11 |
| **R3** | Stop the meteogram PNGs once P4 flows and the page draws its own bands | Waits on P4 and a website page |
| **R4** | Prune old files on both boxes: about 30 days of forecasts, road forecasts and observations (`.dev` holds 5.6 GB of uploads, 47% of its disk) | A website job, later PR; nothing deleted yet |

**Questions, not asks:**

- **HRRR visibility looks too foggy.** In `road-forecast`, visibility fell under one mile at a
  floor point in 347 of the last 720 runs. 1,990 of those point-hours had no precipitation,
  and 371 read exactly zero. With #76 the obs feed carries visibility at 28 stations, so this
  can now be checked against measurements before the homepage tile or the aviation page use
  it.
- **Daniels Summit's snow depth rose 8.6 inches in 12 h** in the 05Z run on 20 Nov, with
  18.6 mm of liquid (a run total, per P9). That is believable for a pass, and the homepage
  forecast tile reads the rise in `snow_depth` as new snow. Keep `snow_depth` a depth: if it
  ever became water equivalent, the tile's inch thresholds would be wrong.

## 9. Air-quality stations (P21 to P24), found 21 Nov

An audit of the observation feed against Synoptic's own metadata on 21 Nov. The feed has
carried the same 11 ozone monitors every day since April. Since #423 the website keys every
reading by station ID, so a station added to the request appears on the Live AQ map with no
website change. All four asks belong to `brc-tools` (the observation cron).

| # | Ask | Unlocks on the website | Size |
|---|---|---|---|
| **P21** | Add **`QFL` (Fruitland, Utah DEQ: ozone, NO, NO2, CO)** to the observation request. It is active on Synoptic and the only working Basin monitor the feed lacks | Western Basin ozone on both maps; it is already listed for the homepage and appears there once it arrives | S |
| **P22** | Send **`NO_concentration` and `NO2_concentration`** wherever they are reported: `A1386`, `A1388`, `A1622`, `A1633`, `QRS`, `QV4` (and `QFL`). Today only `NOx` comes, and only from the four Ute sites | NO and NO2 rows in the station popups (already wired) | S |
| **P23** | **Drop stations that never report** from the metadata file: `UFD04`, `UFD05`, `UFD06` (Dec 2011 downslope-event sites), `COOPROSU1` (inactive since Feb 2025), `COOPFTDU1` (inactive since May 2025), `K40U` (no data since 22 Aug 2026) | Fewer permanent grey dots on Live AQ | S |
| **P24** | The **UB-AIR monitors** (`UBHSP` Horsepool, `UBCSP` Castle Peak, `UB7ST` Seven Sisters; network 209) have had no data on Synoptic since Sep, Nov and Dec 2025. When they are back, add them to the request. If instead a third server sends them from storage, it must not upload its own `map_obs_*` file: the website shows only the newest observations file, so two producers would take turns. Merge into CHPC's file, or agree a separate prefix first | The three grey "not reporting since" markers turn into readings with no website change | S to M |

Not asks, but worth knowing:

- **Colorado arrived on 26 Nov.** `obs_map_stids` has long named `K4V0` (Rangely airport),
  `DNOC2` (the climate station at Dinosaur, Colorado) and `SURC2` (Dinosaur NM, Success);
  until 25 Nov Synoptic refused them to CHPC's token. All three now report in every file
  (checked 1 Dec), and the website needed no change: `config.js` already named them. Rangely
  is still off the homepage map until John says (`home: true` on `K4V0`).
- **P29, the Wyoming edge.** `obs_map_stids` names no Wyoming station. If John wants that edge,
  add the stations (Rock Springs `KRKS` is the obvious first). `K33U` (Dutch John) is requested
  and never arrives: check whether it still reports.
- **No page uses the website's own Synoptic token**, and since 1.8.1 the app does not read it.
- Still to ask Synoptic: whether the UB-AIR network will be restricted when it returns. The
  maps drop "Not reporting since" by themselves the moment a newer report arrives.
- **Keyless sources for the edges**, each checked live on 21 Nov; none is wired, by John's
  choice on 23 Nov:

  | Source | What it has near the edge | Notes |
  |---|---|---|
  | aviationweather.gov `/api/data/metar` | Rangely `K4V0`, Meeker `KEEO`, Craig `KCAG`, Rock Springs `KRKS` | METAR every 20 min |
  | api.weather.gov `/stations/{id}/observations/latest` | The same airports, RAWS (`DRAC2`), Douglas Pass RWIS `CO098`, `DNOC2`, `SURC2` | SI with unit codes; needs a User-Agent |
  | Iowa Environmental Mesonet JSON | Colorado and Wyoming RWIS, RAWS | Its RWIS is Synoptic's data by another road |
  | RCC-ACIS, CoCoRaHS export | Daily snow depth and precipitation: Rangely, Dinosaur | A day behind |

  No live air-quality monitor remains in the Colorado or Wyoming box. The nearest live ozone
  outside Utah is Rifle, through AirNow (free API key).
- **Co-op snow depth is once a day.** The maps show it up to 30 h old (every other reading,
  3 h). The feed drops a co-op row after about a day, which suits that.

## 10. Sending, checking and the old ledger (folded in on 1 Dec)

What is still useful from the 21 Nov ingest handoff, CHPC's reply to it and the August ledger.

### How a send fails, and what brc-tools does about it

- **A file missing from one box** failed a DNS lookup at CHPC. The CHPC resolvers fail a few
  lookups a day; of 822 failed attempts from 28 Sep to 21 Nov, 421 were DNS, 393 were `.com`'s
  lost-key outage of 26–27 Oct and 8 were timeouts. Since brc-tools #90 each file gets up to
  three attempts per host (`BASINWX_UPLOAD_ATTEMPTS`), 5 s then 20 s apart, after a DNS failure,
  a refused or timed-out connection, or a 502/503/504. Any other status is final, a 413
  included.
- **A file missing from both boxes was never made.** The HRRR fetch from S3 hung (Herbie's
  index requests had no timeout), and notchpeak1 is a login node whose processes share 8 GiB:
  hung runs filled it and the kernel killed whichever job came next. Each job now has a
  40-minute limit.
- **A bundle is all or nothing per host.** `FanoutSession` in `brc_tools/download/push_data.py`
  skips a host for the rest of a bundle after its first failure, the index included, so a box
  keeps its previous, honest set. A primary failure raises; a mirror failure prints
  `ALERT_MIRROR_INCOMPLETE` to stderr.
- **Every attempt leaves a receipt**: `~/logs/basinwx/push_receipts.jsonl` on notchpeak1, one
  line per file per host, with `attempt`. A receipt that says `ok` and `verified` for a file the
  box does not have would put the fault on the website: say so in a website issue.
- **Nothing compares `manifestVersion`.** brc-tools requests `/api/health` before each upload
  and skips the host only if the request itself fails.

### P26, the keys agreed (manifest 2.5.0)

- In the surface layers, `variables.wind_u_10m_ms.label` becomes "Eastward wind (10 m,
  earth-relative)" and `wind_v_10m_ms.label` "Northward wind (10 m, earth-relative)", and each
  gains `"frame": "earth"`.
- Every JSON product gains a top-level
  `"producer": {"repo": "brc-tools", "commit": "<short sha>", "ops": "brc-data-ops@<short sha>"}`,
  with `ops` null for a hand run. **Not in `observations` or `metadata`**: those files are bare
  lists, and a top-level key would make them objects, which is a MAJOR change.

### The August ledger (A-numbers)

| ID | The question | Where it stands |
|---|---|---|
| A1 | Which uploader runs the forecasts producer, and where does its output go? | `push_data.py`, from wrappers in `brc-data-ops` `cron/`; output to `~/logs/*.log` and the receipts file. Answered by the 21 Nov reply; nobody replied in the ledger |
| A2 | Gate the index on its run files | Done in code: `FanoutSession` (above) |
| A3 | Never retry a 413 | Done: brc-tools #90 retries only connection errors and 502/503/504 |
| A4 | Declared cadence against actual | Answered 21 Nov: the crontab runs in Mountain time with no `CRON_TZ` (§2a); manifest 2.4.0 took the real schedules. Whether the crons move to UTC is O5 |
| A5 | `llm_outlooks` and `images` to `.dev` | Done: P1 |
| A6 | Prove failure is loud | **Open** (§0): point the uploader at a host with a low body limit and confirm a non-zero exit, no index, and that a person was told |
| A7 | Are single missed cycles detected upstream? | The retry covers a blip; re-sending a missed run is P25's second half (O4). From outside, `GET /api/monitoring/freshness` is the one that judges each product on its own schedule. `GET /api/health/ingest` only says whether anything at all was accepted in the last 30 minutes, so the five-minute observations keep it green while Clyfar misses a cycle |
| A9 | Retention on the boxes | R4, website #168 |
| A11 | `road-forecast`'s real cadence in the manifest | Done: `20 * * * *` since 2.4.0 |

Also John's call, unchanged: Clyfar sends 165 files a run (O13), and `website_urls` on notchpeak1
still lists the bare domains, where the contract says `www.` (O7).

### Checking from CHPC

```bash
# Both boxes: version, readiness, freshness per product, the last uploads and any refusals
DATA_UPLOAD_API_KEY=... python3 scripts/probe.py

# On notchpeak1: which commit the crons run, and what main has that they do not
git -C ~/gits/brc-tools log -1 --format='%h %ci %s'
git -C ~/gits/brc-tools fetch -q && git -C ~/gits/brc-tools log --oneline HEAD..origin/main

# On notchpeak1: failed or unverified sends in the last week, by host, kind and reason
python3 - <<'EOF'
import collections, datetime, json, os
since = (datetime.datetime.utcnow() - datetime.timedelta(days=7)).strftime('%Y-%m-%d')
fails = collections.Counter()
for line in open(os.path.expanduser('~/logs/basinwx/push_receipts.jsonl')):
    try:
        r = json.loads(line)
    except ValueError:
        continue
    if r.get('ts', '') < since or (r.get('ok') and r.get('verified') is not False):
        continue
    host = (r.get('url') or '?').split('//')[-1]
    why = (r.get('error') or ('not visible afterwards' if r.get('ok') else f"HTTP {r.get('status')}"))[:70]
    fails[host, r.get('data_type'), r.get('stage'), why] += 1
for key, n in fails.most_common(20):
    print(n, *key)
EOF

# The newest file of a product, as each box sees it
curl -fsS 'https://www.basinwx.dev/api/latest/forecasts?prefix=forecast_hrrr_surface_layers_'

# P26, once done: the frame and the producer are in the file
curl -fsS https://www.basinwx.dev/api/static/forecasts/forecast_hrrr_surface_layers_index.json \
  | python3 -c 'import json,sys; print(json.load(sys.stdin)["runs"][0]["filename"])' \
  | xargs -I{} curl -fsS https://www.basinwx.dev/api/static/forecasts/{} \
  | python3 -c 'import json,sys; d=json.load(sys.stdin); print(d.get("producer"), d["variables"]["wind_u_10m_ms"])'
```

---

## 11. What the weather page redesign asks (4 Dec; P30 to P32, and P4, P13, P20 restated)

Website 2.1.0 reworks `/forecast_weather` into three views (Public, Industry, Forecasters),
with one place picker, a three-panel town chart, a snow-level chart and the GEFS ensemble
drawn by the site (`docs/features/WEATHER-FORECAST-PAGE.md`). None of it needed a producer
change. These asks are what would let it show more.

**Agreed on 5 Dec** (the table in §0 has each state): the field is `route`; the long run is
its own file, `forecast_hrrr_points48_us40_dense_*`; Jensen is named at source; and the
website moves first on both the towns and the long run. **By 19:00Z that day** the towns were in the file (P31),
the long run was scheduled (P13) and the precipitation file was declared (P32): §0 has each.
What follows is the ask as written on 4 Dec, kept for its reasons.

### P30. Names for places

The waypoints file names two points after the weather station beside them:

| id | Name in the file | Where it is | What the site does |
|---|---|---|---|
| `split_mountain` | Split Mountain | Jensen (40.38, -109.357; station `SPMU1`) | Shown as **Jensen** since 2.1.0 (`DISPLAY_NAMES` in `public/js/weatherPlaces.js`) |
| `little_red_fox` | Little Red Fox | Between Duchesne and Myton (40.18, -110.305; station `LRFU1`) | Left off the place picker; still a dot in the side view |

**Ask:** name them for the place in the file. If the id changes too, `jensen` is already
accepted by the picker and by `?place=jensen`; tell the website of any other new id so it can
be added to `STRIP_ROWS`. `reference_stid` stays as it is: that is the station.

In the producer (brc-tools `98cccf1`, read 4 Dec): the name is made from the id, at
`brc_tools/nwp/waypoint_forecast.py:143` (`wp_name.replace("_", " ").title()`). The smallest
change is an optional `name` key on a waypoint in `lookups.toml`, used when present, so the id
and every group that lists it stay as they are.

### P31. Towns off US-40

John's list: **Altamont, Neola, Tabiona** and **Bonanza** (for the south end of the Basin).

- **Ask:** add them to the waypoints file with the same variables and hours as the fourteen
  there now, each with `id`, `name`, `lat`, `lon`, `elevation_m` and, where a station in the
  feed is near, `reference_stid` (the town chart draws that station's readings as dots).
- **Say which row a point belongs to.** The fourteen are a line along US-40, and the side
  view draws them as one. A point off the highway must not be drawn into that line. A field
  on each station, for example `"route": "us40"` or `"route": "off_highway"`, lets the site
  keep the two apart; declare it in `DATA_MANIFEST.json` first. Without it the site would
  have to keep its own list.
- The picker is written to take a second row (`STRIP_ROWS`); nothing shows until the file
  carries the towns.
- Altamont is already a `road-forecast` point, with a different height convention and 12
  hours. The site does not mix the two files (P13), so that does not count.
- In the producer (brc-tools `98cccf1`, read 4 Dec) all four are already in
  `brc_tools/nwp/lookups.toml`, and all four lie inside the `uinta_basin` fetch box. Altamont,
  Neola and Tabiona are marked `kind = "landmark"` ("label only: never a waypoint_groups
  member") and none of the four has a `reference_stid`. The hourly job sends the group
  `us40_dense` (`GROUP` in brc-data-ops `cron/run_hrrr_waypoint_push.sh`). So the work is: lift
  the landmark rule for these three or define forecast points beside them, pair a station where
  one is near, add them to the group the job sends (or a second group in the same file), and
  write the route field.

### P32. A chance of rain or snow from the ensemble

The GEFS export has no precipitation. With accumulated precipitation and snowfall per member
(or their percentiles), and the share of members over a few thresholds (for example 0.01,
0.1 and 0.5 in of liquid; 1, 3 and 6 in of snow) per day, the site could draw "chance of
snow" beside the two-week bands. The thresholds would be John's. Until then the page shows no
probability of precipitation, by any name.

### P4, P13 and P20, restated

- **P4 year-round now covers the member files too.** `/api/weather-forecast/gefs` serves the
  newest `forecast_gefs_weather_percentiles_*` if its run is under 30 hours old, and
  `/gefs/members` folds that run's 31 `forecast_gefs_weather_clyfarNNN_*` files into one
  answer. Check either from CHPC:
  ```bash
  curl -fsS https://www.basinwx.dev/api/weather-forecast/gefs | python3 -c 'import json,sys; d=json.load(sys.stdin); print(d["status"], d.get("run"), d.get("reason"))'
  curl -fsS https://www.basinwx.dev/api/weather-forecast/gefs/members | python3 -c 'import json,sys; d=json.load(sys.stdin); print(d["status"], len(d.get("members", [])))'
  ```
  The site reads `°C`, `mm`, `m/s`, `hPa` and `W/m²` as the files state them today. A unit
  spelled another way is a variable left off the chart, so say so before changing one.
- **P13 at 48 hours needs a name agreed first.** The town chart and the side view draw a run
  of any length, but `/api/weather-forecast/towns` serves only the newest file named
  `forecast_hrrr_waypoints_us40_dense_<stamp>.json`. A 48-hour run sent under that name
  would show for one hour and then be replaced by the next 18-hour run. So leave the hourly
  file as it is and do not send a long run under the same name. The proposal, for John to
  agree: the 00, 06, 12 and 18Z runs also go out as a second file with its own prefix (HRRR
  runs past 18 hours only on those cycles; the exporter already takes `--max-fxx`, default
  18), declared in `DATA_MANIFEST.json` first; the website then adds a reader for it and says
  on the page which run each part of the chart comes from. Until that reader exists a long
  file changes nothing on the page.
- **P20:** stop the PNGs once website 2.1.0 is on basinwx.com (`scripts/probe.py` says which
  version each box serves).

<sub>Drafted with Claude Code on 2026-11-20 from the NWP dashboard plan and John's answers that
day; regrouped by repo the same evening from the notchpeak1 session that opened brc-tools
#76–#78 and resumed Clyfar. §9 added on 21 Nov from the air-quality map audit (#423). §0 and
§10 added on 1 Dec 2026, when the ingest handoff, CHPC's reply, the open-asks ledger and the
dashboard plan were folded in and deleted. §11 and P30 to P32 added on 4 Dec 2026 from the
weather page redesign.</sub>

## 12. The aviation page's airports and flight categories (8 Dec; P33 to P38)

John's calls of 8 Dec 2026 for `/aviation` (website 2.5.0, manifest 2.12.0;
`docs/features/AVIATION-PAGE.md`): four airports, the flight category each reports, and the
chance of a low ceiling or low visibility from NBM, REFS and HRRR side by side, never blended.
**The step-by-step tasks are in brc-tools `WISHLIST-TASKS.md`** (the aviation section, A1 to
A11), the cron lines in brc-data-ops `docs/OPS-BACKLOG.md` (O22 to O28), and what the real
feeds were checked to contain in [`AVIATION-FEEDS-FINDINGS-dec08.md`](AVIATION-FEEDS-FINDINGS-dec08.md).

- **The airports:** KVEL, K74V, K4V0 and KU69, as the observation feed and the NBM bulletins
  name them. All four already send ceiling (metres) and visibility (statute miles) in the feed.
  The FAA's runway numbers, true headings and threshold positions (NASR, cycle of 26 Nov 2026)
  are in the website's `public/js/airports.js`: use them, never the heading divided by ten
  (which names Roosevelt's 07/25 "08/26" and Duchesne's 17/35 "18/36").
- **"none" is not null.** A ceiling is a number of feet above ground, the string `"none"` (a
  sky with no broken, overcast or obscured layer), or null (no number). The page draws the
  first two and greys the third; never send a fill value, and never send null for a clear sky.
- **The order:** each file to basinwx.dev first, as soon as it is right; to basinwx.com once
  `scripts/probe.py` shows manifest 2.12.0 there. Then send each cron line back (P38).
  **Done 9 Dec:** both hosts since O27 (14:41Z); the lines are manifest 2.12.1 (#589).
- **Not asked:** a blended or "combined" chance (the page shows the three apart until each is
  scored at these airports), AWC's own `fltCat` (the page works the category out), and
  anything from GEFS (nothing calibrated reaches past about three days).

## 13. The 7-day ozone series and what CHPC keeps (14 Dec; P39 to P41)

**P40, what to send.** The contract is manifest 2.13.0, `dataTypes.observations.products.ozone_week`.
In short:

```json
{ "product": "ozone_week", "generated_at": "2026-12-14T12:41:07Z", "source": "Synoptic time series",
  "units": { "ozone": "ppb" },
  "hours": ["2026-12-07T06:00:00Z", "…", "2026-12-14T12:00:00Z"],
  "stations": [ { "stid": "QRS", "name": "Roosevelt", "ozone": [31, null, 29, "…"] } ] }
```

- **175 hours**, oldest first, none skipped: the 168 of the week ending at the newest hour any
  station has a reading for, and the 7 before, so the page has an 8-hour average for every hour
  of the week. Each station's `ozone` has one value per hour, as the monitor reported it, or
  null. Never filled in, interpolated or averaged: the page works out the 8-hour average.
- **Stations:** every station in the set `get_map_obs.py` asks for that has an ozone reading in
  the window. On 14 Dec that is 11: A1386, A1388, A1622, A1633, A3822, QCV, QHV, QHW, QRS, QSM,
  QV4. Take them from the list, not from this count.
- **File name** `ozone_week_YYYYMMDD_HHMMZ.json`, the time it was made. Upload to
  `/api/upload/observations` through `push_data` (the key, `x-client-hostname`,
  `BASINWX_API_URLS`).

**How John would like it run:** send the week once, then add to it.
1. First run, or whenever its copy is missing: one Synoptic time-series request for the 175
   hours (`ozone_concentration`, the stations above). Keep the series under
   `~/basinwx-data/ozone-week/`.
2. Each run after: ask Synoptic for the last 6 hours only. Put each reading in the slot of the
   hour its `date_time` falls in, so a late reading fills its hour. Drop hours older than 175,
   and send the whole file. The boxes merge nothing and keep no state.
3. Hourly, after the hour's readings land (25 to 90 minutes after the hour on #538's count):
   for example at :40, behind a brc-data-ops wrapper as O8's lines are.
4. **`.dev` only first.** Before John's go for `.com`, check the following:
   - The file passes the schema.
   - `hours` holds 175 consecutive hours, and every `ozone` list has 175 entries.
   - One station's last 24 hours match the `map_obs` readings on `.dev`.
5. Report the installed line back. The manifest's `ad-hoc` becomes that line, as P38 did for
   the airport files.

**Done on 18 Dec, on `.dev` alone:** brc-tools #111 and brc-data-ops #25 (O33). The line is
`42 * * * *` (the observation and airport jobs start at :40, the HRRR surface job at :45),
installed at 03:39Z; manifest 2.13.1 declares it. The three checks passed at CHPC on the
02:54Z file and on the website's own run on the 03:42Z file. The file is 14 kB, 2.7 kB
gzipped (CHPC's figures). Left: John's go for `.com`, which ends the wrapper's pin to `.dev`.
Synoptic's QC flag stays unapplied, as in `map_obs` (John, 18 Dec): the chart and the map's
dots agree.

Cost: one small Synoptic request an hour, and an upload of about 15 kB (2 to 3 kB gzipped) to
each box.

**P39:** manifest 2.13.1 is on both boxes since website v2.5.4, and clyfar #30 merged at 06:02Z
on 18 Dec. Left: pull CHPC's clyfar checkout and run its full suite in the `clyfar-nov2025` env,
on a compute node.

**P41:** the boxes are not an archive. After #168 they keep 30 days of `map_obs`, metadata, road
forecasts and HRRR files. Say whether anything CHPC or the team needs is held only on the boxes.
**Answered 18 Dec (O35):** nothing is. CHPC keeps 90 days of `map_obs` and every other
product from its first run.

