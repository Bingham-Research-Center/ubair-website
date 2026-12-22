# Next Session Handoff — Dec 21

Where things stood at 22:50Z on 21 Dec 2026: the v2.5.7 train is closed. basinwx.com runs
v2.5.7, and `.dev` runs the reopen, 2.5.8-dev. This is for John and for the next agent on either
website box. The dev box reads it from `origin/dev`; the ops box, which has no route to the dev
box, reads it with `git show origin/dev:docs/NEXT-SESSION-HANDOFF-dec21.md`. CHPC sessions
start from `NWP-PRODUCER-HANDOFF-nov20.md` §0 instead.

Check every line against `scripts/probe.py` and `gh pr list` before acting. Rules that last
are in `CLAUDE.md`. The next `*-HANDOFF-*.md` replaces this file. 18 to 20 Dec are in
`git show ab5f932:docs/NEXT-SESSION-HANDOFF-dec18.md`.

Three sessions worked on 21 Dec:
- **A CHPC session** ran the release: #640 to #642, the tag and the release, and brc-data-ops
  #32 and #33.
- **The ops box** deployed prod and merged #643 and #644, each on John's OK.
- **The dev box** checked both boxes in a browser, deployed `.dev` on John's OK, and wrote this
  file.

## 1. Where things stand

| | Version | Commit |
|---|---|---|
| `ops` | 2.5.7, tag `v2.5.7`, GitHub release (16:47Z on 21 Dec) | `30c51b4` (#641, the strip; #642, the promotion) |
| www.basinwx.com | 2.5.7, manifest 2.17.0 (`probe.py`: `release matches newest tag v2.5.7`) | `30c51b4`, started 22:28:51Z on 21 Dec |
| `main` | v2.5.7, the same tree as `ops` (`847fe15`) | `3ada594` (#643, 22:31Z) |
| `dev` | 2.5.8-dev, manifest 2.17.0 | `ab5f932` (#644, the reopen, 22:32Z) |
| www.basinwx.dev | 2.5.8-dev, manifest 2.17.0 | `ab5f932`, started 22:41:33Z on 21 Dec (John's OK) |

**v2.5.7 carries three PRs merged after v2.5.6:**
- **#634, the Clyfar tree and the sunshine panel.** In Forecasters, the tree of runs from
  Clyfar 1.2.0's `scenario_tree`. On the weather page, the three-hour sunshine from
  `solar_3h`. Manifest 2.17.0. It is John's second exception to the Clyfar freeze, on both
  boxes (`CLAUDE.md`).
- **#639:** markdown-it 14.3.4 on the pages and the server.
- **#640, the outlook's logo.** It reads Bingham Research Center, in USU navy:
  `BRS_01_UStateLeft_Navy.png`, tracked under `public/api/static/outlooks/`. brc-data-ops #33
  makes `bin/issue-outlook` take whichever PNG the outlook links.

**Prod's deploy, 22:28Z** (John's, from the ops box; its comment on #643):
- `release matches newest tag v2.5.7`. `map_obs` was accepted at 22:30:41Z, after the restart.
- pm2 alone on 3000, no session variable.
- The APIs carry the tree and `solar3h`, and the logo answers 200.
- `/api/clyfar-forecast/experimental` answers 404.

**Prod from the dev box, 22:33Z to 22:37Z** (comment on #643): headless Chromium at 390 and
1366 px, with no failed request, console error or sideways scroll.
- **Pages:**
  - `/` and `/forecast_outlooks`.
  - `/forecast_air_quality`: Public, Forecasters, and `?view=experimental`, which opens
    Public with three tabs.
  - `/live_aq` and `/forecast_weather`.
  - `/roads` and `/aviation`.
- **The tree:** in Forecasters only. 31 runs, 2 rows folded, the five shades, and a row selects.
- **The sunshine panel:** in the weather page's Forecasters view only.

**The same on `.dev`, from real files** (the 06Z run of 21 Dec, at 22:28Z, before prod's
deploy). This was #634's first check with real data: its review used made-up files.

**`.dev`'s deploy, 22:41Z** (John's OK, from the dev box):
- `merge --ff-only` from `2540cf9` to `ab5f932`, then `npm install` (up to date), then the clean
  restart. Each exited 0.
- pm2 alone on 3001, and no Claude variable by name on either app.
- `probe.py`: ok, `ab5f932`. Uploads were accepted after the restart: `ozone_week` at 22:42:10Z,
  the 12Z LLM outlook at 22:44:39Z, and `map_obs` at 22:45:47Z.
- The navy logo answers 200.
- Headless Chromium at 390 and 1366 px, with no failed request, console error or sideways
  scroll:
  - `/` and `/live_aq`.
  - `/forecast_air_quality`: Public, Forecasters (the tree, 31 runs) and Experimental.
  - `/forecast_weather` (Forecasters, with the sunshine panel).
  - `/roads` and `/aviation`.

**Clyfar 1.2.0 has sent its optional fields to both boxes since the 00Z run of 20 Dec:**
- `scenario_tree` in the clustering summary.
- `solar_3h` in the GEFS percentiles and members.
- `reporting_members` in the exceedance file.

They came before the release that reads them. v2.5.6 ignored them: its answers carried neither
field, and its pages were clean in a browser on 20 Dec. So nothing misread them.

**Health at 22:26Z on 21 Dec** (`probe.py`: ok on both boxes):
- Every scheduled product is fresh. The feed's 17 variables are all in manifest 2.17.0.
- No upload has been refused since the probe's own test on 18 Dec.
- `map_obs` had no gap over 7 minutes in the 48 h before.
- Prod's one WARN is as before: `clyfar_background_experiment no_data` (§3).
- `.dev`'s disk is at 40% of 49 GB, with 2.9 GB of uploads (pruned on 20 Dec). Prod is not
  pruned.
- **Producer gaps (§4):** three LLM outlooks are missing (CHPC's side). HRRR's 23Z run never
  arrives, because NOAA posts it late: our jobs work as written.

## 2. The train is closed

- **Each step was on John's OK:** #640 to #644, the tag and the release, prod's deploy, then
  `.dev`'s deploy.
- **Branches:** John's word of 21 Dec deletes `chore/strip-dev-2.5.7`, `chore/reopen-dev-2.5.8`,
  `feat/outlook-brc-logo`, and this file's branch once it merges. The remote then holds `dev`,
  `ops`, `main`, `feat/road-surface-study`, `parked/unfinished-pages` and `quinten-changes`.
- **Both boxes serve the navy logo** (basinwx.com since 22:28Z, `.dev` since 22:41Z), so an
  outlook drafted from the new template shows it on both. The outlook of 21 Dec
  (`outlook_20261221_0818.md`) links the grey file, which stays because published outlooks
  link it.
- **Open PRs:** none once this one merges. `dev` holds nothing for v2.5.8 yet.

## 3. What needs John

- **#168, pruning prod:** `--apply` as root on the ops box. On `.dev` on 20 Dec it removed
  127,462 of 160,466 files (5.3 GB), and no restart was needed. Then: should a daily cron run it
  on each box?
- **P42, Ffion's day notes (§4):** he sees notes on `.dev`; then the pin PR in brc-data-ops;
  then `.com`. Each step is on his word.
- **The LLM outlook (§4):** should CHPC make the three missing outlooks? And O36's two changes to
  clyfar, which is frozen.
- **clyfar #29** (a draft of 8 Dec) is the only clyfar PR still open. #17, #18 and #25 were
  closed unmerged at 22:26Z on 21 Dec.
- **RRFS, draft #647 (22 Dec):** the Forecasters map's run picker would offer RRFS's runs beside
  HRRR's on `.dev`, with manifest 2.18.0 and producer ask P43. It was checked with a made-up
  run. Three calls are John's, listed in its body: where RRFS shows, which runs are sent, and
  the probe's `no_data` warning for a one-box product.
- **#574:** should the server hold the gzipped road-weather answer too? (`docs/DEPLOYMENT.md`
  §12, fix 3: a held answer is 13.9 ms of CPU, about 11 ms of it saved by holding the gzip.)
- **#480, four thresholds:**
  - An age limit on a camera's verdict (a rotation is about 75 minutes).
  - The smoothing, which counts the current frame twice and cannot be fixed without that
    limit.
  - The warm-pavement skip.
  - The confidence terms.
- **#489:** `getConfidenceBadge`, `getConfidenceTooltip` and `explainConfidence` have no
  caller, but `docs/CONFIDENCE_TAXONOMY.md` presents them as the planned display. Does that
  plan stand?
- **Prod's probe warns `clyfar_background_experiment no_data`.** The manifest has no way to say
  "this product is for one box". Is adding one worth it?
- **Carried, not rechecked:**
  - Do we already hold a dataset with the readings Open-Meteo gives the roads cards (asked
    14 Dec)? The HRRR surface layers are the first place to look.
  - The last boxes of #479 and #490 (no decision needed).
  - #538's stations, #552 part 3, and dark mode (#355).
  - The 12 Nov test outlook on `.com` (#253; kept by John's word).

## 4. The producers

Every ask is in `NWP-PRODUCER-HANDOFF-nov20.md` §0. This PR updates its P42 row, the missed
outlooks, and a new row for HRRR's 23Z run.

**HRRR's 23Z run reaches neither box, because NOAA posts it late** (found 21 Dec, explained
22 Dec from AWS's file times; nothing on CHPC is broken):
- **What is missing.** By the run stamps on `.dev`, each family gets 23 runs a day, and the 23Z
  run is the one missing. Both boxes answer 404 for the 23Z files.
  - The surface layers: missing since 6 Dec (before 5 Dec they sent three runs every 6 h).
  - The waypoints: missing since 7 Dec, and also 22 to 26 Nov.
  - The KVEL crosswind: missing since 9 Dec.
- **Why.** On `noaa-hrrr-bdp-pds`, `hrrr.tHHz.wrfsfcf18.grib2` lands about 84 min after the
  run starts for every hour but 23Z. The long 00/06/12/18Z runs land at 72 to 75 min. The 23Z
  run's last hour landed 104 min after the run started on 5 Dec, 113 on 8 Dec, 131 on 15 Dec
  and 141 on 20 Dec (89 to 139 in late November). RRFS's 00Z and 12Z runs are late in the same
  way, at about 140 min.
- **How the jobs miss it.** Each job sends the newest run whose hour 18 is on AWS (brc-tools
  `NWPSource.latest_init`), at :45, :50 and :55:
  - At 23:45Z the job sends 22Z.
  - At 00:45Z the 23Z run is not up, so the job falls back to its fixed rule and sends 22Z
    again. That second upload is the file time a box shows.
  - At 01:45Z the 00Z run (up at about 01:13Z) is newer than 23Z, so 23Z is never the newest.
- **Each slot's cutoff matches the date its family lost 23Z:** 105 min (:45), 110 min (:50) and
  115 min (:55).
- **The cost.** From about 00:45Z to 01:45Z the map, the town forecasts and the crosswind show
  the 22Z run, an hour older than usual. 22Z is also uploaded twice. Nothing a page needs is
  lost.
- **The website asks nothing** unless John chooses one of two changes: skip uploading a run
  already sent, or add a :15 slot after each long run, which would bring those runs about
  30 min sooner.

**The LLM outlooks (O36, explained 20 Dec):**
- Every outlook missing this season is the outlook's model call cut off at 600 s, three tries.
- Missing on both boxes: 19 Dec 12Z and 18Z, and 20 Dec 00Z (not in O36's list). Every run
  from 20 Dec 06Z on has its outlook.
- brc-data-ops #32 (merged 16:40Z on 21 Dec) gives two tries of 25 min each. The 21 Dec 12Z
  run's outlook reached both boxes at 22:44Z. Whether that run used #32's limit, and on which
  try, is in CHPC's logs.
- **Left, on John's word:**
  - The three missing outlooks. CHPC can make them on a compute node with
    `LLM_TIMEOUT=1500 scripts/run_llm_stage.sh <init>`, with no new Clyfar model run.
  - Two clyfar changes:
    - Since 18 Dec, the outlook's Data Logger lists about 340 file paths (56 kB of the outlook).
    - `LLM-GENERATE.sh` gives the model alias `opus`, but neither an effort nor a tool set.

**P42 (O37):**
- The first file with notes reached `.dev` alone at 08:58Z on 20 Dec:
  `llm_forecast_ffion_20261220_0852Z.json`, for the 19 Dec 18Z run, sent by hand. By CHPC's
  check, the page framed three cells.
- John merged brc-ffion #9 (only a refused text is written again) and #10 (the notes) at
  22:23Z on 21 Dec.
- **Next, each on his word:**
  1. He sees notes on `.dev`. A file sent by hand shows only until the next Clyfar run lands,
     so CHPC sends one when he can look.
  2. A brc-data-ops PR moves the wrapper's Ffion pin to that merge and sets
     `FFION_TABS_EFFORT=xhigh`.
  3. Then `.com`.

**The `map_obs` gaps of 18 and 19 Dec (O38):** the obs job hit its own 4-minute limit while
something else of ours used up the slice's CPU quota. Nothing was changed, and there has been no
gap over 7 minutes since.

## 5. The two handoffs, ready to paste

**CHPC. Start the session in `~/gits/brc-data-ops` on notchpeak1.**

> From the website, 21 Dec, 22:45Z. Context: `git -C ~/gits/ubair-website fetch -q && git -C ~/gits/ubair-website show origin/dev:docs/NWP-PRODUCER-HANDOFF-nov20.md` (§0: "Missed Clyfar cycles", P42, "HRRR's 23Z run").
> 1. **HRRR's 23Z run: nothing to do.** It reaches neither box because NOAA posts its hour 18
>    late (104 min after the run starts on 5 Dec, 141 min on 20 Dec, against about 84 for every
>    other hour). By then the 00Z run is up and is newer. The jobs work as written. Details:
>    the "HRRR's 23Z run" row in §0.
> 2. **The LLM outlook:** the 20 Dec 00Z run sent none either, so three are missing. The
>    21 Dec 12Z outlook landed at 22:44Z. Was that run under #32's limit, and on which try did
>    it succeed? Make the three missing outlooks only on my word.
> 3. **P42:** tell me when you can send a file with notes to `.dev` by hand, so I can look
>    before the next Clyfar run lands. The pin PR follows, on my word.
> 4. **Outlooks:** both boxes serve `BRS_01_UStateLeft_Navy.png` since 22:41Z, so the new
>    template's logo shows on both.
> 5. **clyfar #29** (draft): is it superseded? Propose; close nothing without my word.

**The ops box. Start the session in `/var/www/ubair-website` as root.**

> Prod has run v2.5.7 (`30c51b4`) since 22:28:51Z on 21 Dec, clean in a browser from the dev box (#643). Nothing to deploy. Context: `git fetch && git show origin/dev:docs/NEXT-SESSION-HANDOFF-dec21.md`.
> 1. **Prune with `--apply`**, only on my OK (#168). `.dev` ran it on 20 Dec: 127,462 files,
>    5.3 GB, and no restart was needed.

## 6. Next steps

1. CHPC: the outlook's first runs under #32, and P42's look on `.dev` (§5).
2. #168: prod's `--apply`, then a daily cron, on John's word.
3. #480, #489 and #574, on John's answers (§3).
4. **RRFS (#647):** John's calls; then the merge, `.dev`, and CHPC's job (P43).
5. v2.5.8: nothing on `dev` yet. The "Next release" milestone has 26 open issues, and
   Discussions #342 holds the ideas.
