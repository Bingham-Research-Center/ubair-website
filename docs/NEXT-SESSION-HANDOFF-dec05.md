# Next Session Handoff — Dec 05

Where things stood at 20:45Z on 5 Dec 2026, for John and for an agent starting cold. Check
every line against `scripts/probe.py`, `gh pr list` and
`gh pr list -R Bingham-Research-Center/brc-ffion` before acting. Rules that last are in
`CLAUDE.md`; this file is replaced by the next `*-HANDOFF-*.md`. The hour-by-hour record of
the v2.0.0 and v2.0.1 trains is in this file's history (`NEXT-SESSION-HANDOFF-dec01.md`).

## 1. Where things stand

**The v2.1.0 train is finished: `ops`, basinwx.com and `main` all carry it, and `dev` is
reopened at 2.1.1-dev with Michael's eight roads fixes, manifest 2.8.0 and one weather-page
fix. CHPC was told that 2.1.0 is on both
boxes and acted within the hour (§5).**

| | Version | Commit |
|---|---|---|
| `ops` | 2.1.0, tag `v2.1.0`, release published | `05c565e` (#498, 5 Dec) |
| www.basinwx.com | 2.1.0, manifest 2.7.1 (`probe.py`: `release matches newest tag v2.1.0`) | `05c565e`, started 5 Dec 18:02Z |
| `main` | v2.1.0 | `ca3950f` (#501, 5 Dec) |
| `dev` | 2.1.1-dev (reopened by #502) | `6de59b8` (#505, 5 Dec) |
| www.basinwx.dev | 2.1.1-dev, manifest 2.8.0 | `6de59b8`, started 5 Dec 20:40Z |

- **`.dev` carries everything on `dev`,** and has reported manifest 2.8.0 since 20:40Z on
  5 Dec: the number CHPC waits on before it schedules the GEFS precipitation file (§5).
  basinwx.com reports 2.7.1 until 2.1.1 is released.
- **The roads preview is down.** `theme.basinwx.dev` answers 502 (idle, as intended), its pm2
  app and worktree are gone, and pm2 runs `regs-alpha` and `basinwx-dev` only. The local
  branch `preview/roads-all` is still there and can go.
- The suite is 1,654 tests in 106 suites, green: run on the dev box on 5 Dec at `6de59b8`.
- The launch sash ("Version 2!") is still up on both boxes. When it comes down is John's
  call; `public/js/launchBanner.js` lists the five things to delete.

### The train, as it ran on 5 Dec
1. #476 stripped `dev` to 2.1.0; `.dev` deployed at 17:17Z.
2. #498 merged as `Merge dev into ops: v2.1.0` (`05c565e`); `ops` tagged, release published.
3. John deployed prod at 18:02Z. `probe.py` ok; both GEFS routes answer 200; the three
   weather views and the homepage loaded at 390 px and 1366 px with no failed request,
   console error or sideways scroll.
4. #501 merged `ops` into `main` (`ca3950f`).
5. #502 reopened `dev` at 2.1.1-dev; the eight roads PRs merged after it (18:11Z to 18:19Z);
   `.dev` restarted on `dd1305f` at 18:22Z.
6. CHPC was told once prod was deployed, and answered within the hour (§5).
7. #504 (manifest 2.8.0) and #505 (the town chart's one-run case, §2) merged at 20:40Z;
   `.dev` restarted on `6de59b8` at 20:40Z, and the weather page loaded at 390 px and 1366 px
   with no failed request, console error or sideways scroll.

**2.1.1 is not released.** The roads fixes, #491 (below), manifest 2.8.0 and #505 reach
basinwx.com with it: a strip
PR, a promotion PR and a prod deploy, each John's OK by number.

## 2. What is in v2.1.0: the weather page redesign

Every PR was merged on John's OK by number. What each part shows, what it costs the box and
the code map are in [`features/WEATHER-FORECAST-PAGE.md`](features/WEATHER-FORECAST-PAGE.md).

| PR | Commit on `dev` | What |
|---|---|---|
| #468 | `85542e8` | Three views (Public, Industry, Forecasters) as tabs; the place picker as a strip of US-40; a three-panel town chart with one pointer; tables behind "Show the numbers"; alerts as one-line rows with one "Show NWS text"; map layers as grouped buttons; "What is an inversion?" on About |
| #470 | `a01cb70` | "Snow level, hour by hour": height against time, in place of the rain-to-snow table |
| #471 | `8a93eb3` | The GEFS ensemble drawn by the site (a band and the middle run on Industry; all five variables with the 31 member lines on Forecasters); the PNG viewer removed; `/api/weather-forecast/gefs` and `/gefs/members`; manifest 2.6.1. Closed #409 |
| #473 | `9994c91` | Towns off US-40: the `route` field read (`us40`, or none, is on the highway), an "Off US-40" row of buttons, the side view draws highway points only; manifest 2.7.0 |
| #474 | `2b9cdd5` | The 48-hour point run joined to the hourly one on the same chart (`server/pointRuns.js`), after a marked line; amounts as inches first with metric in brackets; manifest 2.7.1 |
| #469, #472, #475 | | Producer asks P30 to P32; the handoff; `CLAUDE.md` |
| #476 | `dcfeb80` | `package.json` to 2.1.0 |

**The "Off US-40" buttons have now been seen with real data** (18:55Z on 5 Dec, both boxes,
390 px and 1366 px): the row offers Altamont, Neola, Tabiona and Bonanza, each opens its own
chart and says that no station is paired with it, the side view still draws the 13 highway
points, and no request failed.

**So has the 48-hour join** (20:15Z on 5 Dec, both boxes, 390 px and 1366 px). The first
file, the 18Z run, landed at 20:12Z. The town chart runs 47 hours ahead with the join marked
("from the 11 AM run"), the summary reads "next 47 hours", the side view's hour slider reaches
48, the off-highway towns get the long run too, and no request failed.

**When both files are the same run, the page names it once** (#505, on `.dev`, not on
basinwx.com). From when a 48-hour file lands until the next hourly file does, about 40
minutes four times a day, the chart used to draw the join and name one run twice. It now has
no line and reads as any single run does; the chart still reaches 48 hours. Seen on `.dev`
with the real 18Z files at 20:41Z on 5 Dec.

**Copilot posted no review on any PR from #468 to #476**, though the repo is set to have it
review every push. Whether it is still switched on is worth a look in the GitHub settings.

## 3. John's standing calls for the weather page

| Topic | Call |
|---|---|
| Inversions | Not mentioned on the forecast page. About explains them; more there "in due course" |
| Chart style | Hand-built SVG with a pointer readout; no zoom, no Plotly. Tables only behind a disclosure |
| Side view "Across the Basin" | Stays as it is. It lengthens when the 48-hour run arrives |
| Two runs on a chart | One chart: the newest hourly run, then the 48-hour run's later hours after a marked line ("draw one", 5 Dec). Never blended |
| Amounts | Inches first, metric in brackets, on every page; never more than one decimal for snow (5 Dec) |
| Amber or red bands on charts | Parked for a brainstorm. Add none, and no new thresholds |
| GEFS | Stays as built (one Basin point; a run older than 30 hours is not shown). John will look at the models and how representative the point is (adjusting by elevation) himself |
| Off-highway towns | Altamont, Neola, Tabiona, and Bonanza for the south end |

## 4. What needs John

- **The word to CHPC that the GEFS precipitation file can be scheduled** (§5): `.dev` reports
  manifest 2.8.0.
- **His next subject, in his words (5 Dec):** "clyfar heatmap rendering versus current pngs".
  Nothing is built or decided.
- **Three things at CHPC, each in its own repo** (§5): brc-tools #101, clyfar #27, and a Slurm
  job in brc-data-ops.
- **Three calls in Michael's roads PRs went in as built** when the PRs merged on 5 Dec, and
  are his to change: in #492 the 0.05° (about 5 km) rule in `server/statusLights.js` that
  makes a closure event and a closed road report one closure; in #495 slush at or below 32 °F
  is yellow, as the card has it (red is one line); in #496 the corridor table has three rows
  drawn from the feeds and none for SR-87, for which UDOT sends no report.
- **The roads issues.** #481 and #482 closed with their PRs; #479, #480 and #483 to #490 are
  still open though all eight PRs are merged. Which of them are done is worth one pass.
- **The UDOT key can reach a public response on prod until 2.1.1 is there.** The road-weather
  and traffic routes send `error.message`, and a network error from `node-fetch` quotes the
  request's URL, key included. It needs UDOT to be unreachable at the moment of a request.
  #491 ends it and is on `dev` and `.dev`; prod has it with 2.1.1. Changing the key once
  2.1.1 is on prod is John's call.
- **The camera passwords.** #497's description held the RTSP logins of the four site cameras
  on a public page for about two hours on 5 Dec. The text is replaced and Seth is asked to
  change the passwords; the old revision stays readable in the PR's edit history until John
  deletes it in the GitHub UI (the API cannot).
- **Three readings of the units rule that are mine, not his,** and stand until he says
  otherwise: liquid keeps hundredths of an inch (at one decimal nearly every hourly amount
  reads 0.0); chart axes are in inches alone, with both units in the readout; `/roads` is
  untouched, because it has its own unit switch.
- **`LONG_RUN_MAX_AGE_HOURS = 15`** (`server/pointRuns.js`): a 48-hour run older than that is
  left off the chart. My number, his to change.
- **Deleting merged branches on GitHub**, his OK by name: `feat/weather-route-field`,
  `feat/weather-long-run`, `docs/claude-md-tidy`, `chore/strip-dev-2.1.0`,
  `docs/closeout-dec05`, `chore/reopen-dev-2.1.1`, `docs/manifest-gefs-precip`,
  `fix/town-chart-one-run`. Michael's eight `fix/roads-*` branches are
  merged too; they are his.
- **#500, Seth's request for a webcams page** (it was PR #497, which changed no file): the
  sidebar's webcams link is dead (ubair.usu.edu is gone) and he asks for a page that shows
  four cameras. Where the job that takes the stills runs, and how old a still may be, are
  open in the issue.
- **A chance of rain or snow on the page (P32).** The file is declared (manifest 2.8.0,
  #504) and no page reads it. A chart from it is new work: which amounts to show is his. What a
  reader has to handle is in the product's notes in `DATA_MANIFEST.json`: the first day is a
  part day, a day runs 11 pm to 11 pm in winter, and a share is a count of members.
- **LLM text on the page.** Files reach `.dev` (the newest at 12:27Z on 5 Dec); `.com` has
  none, so the block stays hidden there. Still open on brc-ffion #1: the sensitive-groups
  threshold, whether Clyfar's ppb are 8-hour averages, the AQI ozone bands, and the model.
- **The keep-window (#168)** matters more now: the map files add about 66 MB a day to each box.
- **#451** (outlook email, draft): the SMTP values in `/srv/ubair-website/.env`.
- Still his from before: the 12 Nov test outlook on `.com` (#253); Rangely on the homepage
  map (`home: true` on `K4V0`); #311 in the GitHub UI (the ruleset API answers 422); dark
  mode (#355); the funders list (#291); the colour proposal on #337;
  Derek's name on #317 and #291; #317's press assets.

## 5. The producers: what arrives, and what is next at CHPC

As read from the files on both boxes at 18:55Z on 5 Dec, and from CHPC's note of 19:00Z:

- **Map runs are hourly**, one run a send, each with gusts, snow on the ground, cloud cover
  and humidity. A run is 2.8 MB, about 245 kB on the wire.
- **The town file has 17 places since the 17Z run** (sent 18:51Z), on both boxes: the 13 on
  US-40 with `route` `us40`, then Altamont, Neola, Tabiona and Bonanza with `off_highway`, a
  null `reference_stid` and the place's own height (P31, done). `split_mountain` is named
  "Jensen" at source. No file carries a `producer` stamp or a wind frame (P26).
- **The 48-hour file arrives** at 02:10, 08:10, 14:10 and 20:10 UTC, on both boxes, with the
  same 17 stations (P13). The first, the 18Z run, landed at 20:12Z on 5 Dec (105 KB).
- **The five GEFS meteogram PNGs still arrive.** Nothing reads them on either box. Clyfar's
  own job sends them, so stopping them is a Clyfar change (P20).
- **One GEFS precipitation file is on `.dev`,** sent by hand; no job runs it (P32).

### What John does next at CHPC, by repo

| Repo | What | Why it waits on him |
|---|---|---|
| **brc-tools** | Merge PR #101 (`9c2c6cf`): the GEFS precipitation method and its exporter, `scripts/export_gefs_basin_precip.py` | It is the code the job below runs. The website asks no change to its file: all nine of its answers were checked against the real file |
| **brc-data-ops** | Write and schedule the Slurm job for that exporter (backlog row O12; the repo has no `slurm/` yet), sending to both hosts | A run is 12 to 15 minutes and about 4,000 byte-range requests: never on a login node. **`.dev` has reported manifest 2.8.0 since 20:40Z on 5 Dec, so it can be scheduled**; then send the website the cron line so a patch can declare it as `frequency` |
| **clyfar** | Decide on PR #27 (draft): it stops the five meteogram PNGs at upload, with a test. Then pull the checkout CHPC runs | Clyfar is frozen, so a merge there is his call. Leaving it costs only disk: five PNGs a run on each box |
| **brc-data-ops** | Answer one question about the 48-hour cron line | CHPC's note says the line "moves an hour with the clocks" under MDT. If that is an hour earlier by UTC, the job starts about 70 minutes after the run, before the 48th hour is on S3 (105 to 117 minutes). What it sends then should be known before March |

Later, and not new: the percentiles and member files year-round before Clyfar stops in spring
(P4), or the GEFS charts go dark; `producer` and wind-frame stamps (P26); one point product in
place of the waypoints and `road-forecast` (P13's other half). Every ask and its state is in
[`NWP-PRODUCER-HANDOFF-nov20.md`](NWP-PRODUCER-HANDOFF-nov20.md) §0.

**The website moves first, and has:** nothing the producers send today waits on a website
release. Keep the id `split_mountain`: `lookups.toml` also has a separate `jensen` waypoint,
and the two must never be in the same sent group.

## 6. Open

| Where | PR or branch | What | State |
|---|---|---|---|
| ubair-website | #451 `feat/outlook-email` | An outlook is emailed once, after a hold | Draft; worktree `~/worktrees/outlook-email` |
| ubair-website | #419 (issue) | Roads: three data-honesty follow-ups of 20 Nov | Mostly done in v2.0.0 (#452, #455); its last comment says what is left |
| ubair-website | #401 `quinten-changes` | Quinten's draft | Untouched; conflicts with `dev`. Keep the branch and his authorship |
| brc-tools | #101 | GEFS precipitation per member, with shares over thresholds (P32) | Open; ready to merge as far as the website is concerned |
| clyfar | #27 | Stop uploading the five GEFS meteogram PNGs (P20) | Draft; John's call |
| brc-ffion | #1 `feat/tabs-run` | The tabs run | Open; ran once on CHPC on 1 Dec |
| brc-ffion | #2 `feat/bundle-1.2.0` | The outlook written from a digest | Open |

Merged on 5 Dec and no longer open: Michael's eight roads fixes (#477, #478, #491 to #496),
#504 (manifest 2.8.0) and #505 (the town chart's one-run case), all on `dev` and `.dev`, for
2.1.1.

Local-only branches kept on purpose: `preview/theme` (the look switcher, #355) and
`rebased/feature/braxton-sports`. Left over and safe to remove: the worktrees
`~/worktrees/closeout` and `~/worktrees/manifest-gefs-precip` (their PRs, #499 and #504, are
merged) and the branch `preview/roads-all`.

## 7. Where outstanding work lives

Three places, and no others:

- **GitHub milestones.** `v2.2.0` (opened 5 Dec) holds #71, #144, #168, #238, #241, #291,
  #301, #302, #303, #306, #311, #355, #410 to #413, #419, the roads issues opened on 5 Dec,
  #479 to #490, and #500; patch releases close issues out of it as they ship. `v2.0.0 Ozone
  season open` still holds #253 and #317.
- **Asks to the producers:** [`NWP-PRODUCER-HANDOFF-nov20.md`](NWP-PRODUCER-HANDOFF-nov20.md)
  §0 (P1 to P32), with §11 for the weather page.
- **Ideas:** Discussion #342.

## 8. Not built, and found but not fixed

- **Rhiannon.** No repo and no spec. Expert tier only, on the ADS-B Linode, which cannot
  upload yet: it needs a hostname and `UPLOAD_ALLOWED_HOSTS=.chpc.utah.edu,<name>` in each
  box's `.env` (prod: John, as root).
- **A chance of rain or snow.** The GEFS precipitation file is declared and one real file is
  on `.dev` (§4); no page reads it. No job fetches RRFS: one hand-run file from 21 Nov sits on
  `.dev`, read by nothing.
- **Rain or snow in the town chart:** the town file has no precipitation type.
- `views/forecast_data.html` has no route and no link: delete it or route it.
- `/api/latest` answers `filename: null` for products that are not JSON (outlooks).
- The two 2024 sample outlooks say 2025 in their text.
- The outlook page loads its markdown script from a CDN with no fallback.
- `llm_outlooks` skipped 7 of 40 cycles between 20 and 30 Nov; the reason is in CHPC's Slurm
  logs.
