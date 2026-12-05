# Next Session Handoff — Dec 05

Where things stood at 18:05Z on 5 Dec 2026, for John and for an agent starting cold. Check
every line against `scripts/probe.py`, `gh pr list` and
`gh pr list -R Bingham-Research-Center/brc-ffion` before acting. Rules that last are in
`CLAUDE.md`; this file is replaced by the next `*-HANDOFF-*.md`. The hour-by-hour record of
the v2.0.0 and v2.0.1 trains is in this file's history (`NEXT-SESSION-HANDOFF-dec01.md`).

## 1. Where things stand

**v2.1.0 is merged into `ops` (#498), tagged and released. Prod still serves 2.0.1 until John
deploys it; `main`, the reopen of `dev` and the note to CHPC follow that deploy.**

| | Version | Commit |
|---|---|---|
| `ops` | 2.1.0, tag `v2.1.0`, release published | `05c565e` (#498, 5 Dec; its tree equals `dev`'s at `dcfeb80`) |
| www.basinwx.com | 2.0.1 (`probe.py`: `serving 2.0.1, newest tag is v2.1.0: deploy pending`) | `404297c`, started 1 Dec 16:42Z |
| `main` | v2.0.1 | `2745391` |
| `dev` | 2.1.0 (stripped by #476) | `dcfeb80`, plus this PR |
| www.basinwx.dev | 2.1.0-dev: everything in 2.1.0 but the version line | `98eaf23`, started 5 Dec 17:17Z |

- **`.dev` was deployed on 5 Dec at 17:17Z** on John's OK (pull, `npm install`, the clean pm2
  start). `probe.py` ok; the three weather views and the homepage loaded at 390 px and
  1366 px with no failed request, console error or sideways scroll. It is left at `98eaf23`
  until `dev` reopens, so the two boxes never report the same version.
- **A preview is running on `theme.basinwx.dev` (:3003):** Michael's eight roads PRs merged
  together on the local branch `preview/roads-all` (never pushed; worktree
  `/srv/ubair-website-preview-theme`, pm2 app `basinwx-preview-theme`, `8cb2f84`). Its page
  views call UDOT on the shared key (#479), so take it down once `.dev` carries the fixes
  (`docs/howto/preview-a-branch.md`).
- The suite on `dev` is 1,506 tests in 95 suites, green.
- The launch sash ("Version 2!") is still up on both boxes. When it comes down is John's
  call; `public/js/launchBanner.js` lists the five things to delete.

### The rest of the train, in order
Each merge is John's OK by number; a deploy is its own OK.

1. Done: #498 merged as `Merge dev into ops: v2.1.0` (`05c565e`).
2. Done: `ops` tagged `v2.1.0`, release published.
3. **John deploys prod, as root:**
   `cd /var/www/ubair-website && git pull --ff-only origin ops && npm install && pm2 restart ubair-site`.
   Server code changed: `/api/weather-forecast/gefs` and `/gefs/members` 404 until the restart.
   No new package and no new `.env` key. Then `probe.py`: `release matches newest tag v2.1.0`.
4. A PR `Merge ops into main: v2.1.0 release`, after the deploy.
5. A PR reopening `dev` at `2.1.1-dev` (squash), then deploy `.dev`. The roads PRs (§6) merge
   after it and ship as 2.1.1.
6. **Tell CHPC that 2.1.0 is on both boxes** (§5): the off-highway towns, the 48-hour file
   and the end of the GEFS PNGs all wait on that.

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

**Seen only with made-up data, because the producers send neither yet:** the 48-hour join and
the "Off US-40" buttons. With no such file the page behaves as before: the chart ends at 18
hours and the row of buttons is hidden. Look at both on `.dev` the day the first real file
arrives.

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

- **The prod deploy of v2.1.0, and the rest of the train** (§1).
- **Three calls in Michael's roads PRs** (§6), best made looking at the preview: in #492 the
  0.05° (about 5 km) rule in `server/statusLights.js` that makes a closure event and a closed
  road report one closure; in #495 slush at or below 32 °F is yellow, as the card has it (red
  is one line); in #496 the corridor table has three rows drawn from the feeds and none for
  SR-87, for which UDOT sends no report.
- **The UDOT key can reach a public response on prod until 2.1.1 is there.** The road-weather
  and traffic routes send `error.message`, and a network error from `node-fetch` quotes the
  request's URL, key included. It needs UDOT to be unreachable at the moment of a request.
  #491 ends it. Changing the key once 2.1.1 is on prod is John's call.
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
- **Deleting four merged branches on GitHub**, his OK by name: `feat/weather-route-field`,
  `feat/weather-long-run`, `docs/claude-md-tidy`, `chore/strip-dev-2.1.0`.
- **#500, Seth's request for a webcams page** (it was PR #497, which changed no file): the
  sidebar's webcams link is dead (ubair.usu.edu is gone) and he asks for a page that shows
  four cameras. Where the job that takes the stills runs, and how old a still may be, are
  open in the issue.
- **GEFS precipitation (P32):** one file reached `.dev` only, at 04:05Z on 5 Dec
  (`forecast_gefs_precip_20261204_1800Z.json`, 36 kB), from brc-tools PR #101, still open.
  Nothing reads it and the manifest does not declare it (`probe.py` lists it as "not in the
  manifest"). A chance-of-snow chart from it is new work: which thresholds to show is his.
- **LLM text on the page.** Files reach `.dev` (the newest at 12:27Z on 5 Dec); `.com` has
  none, so the block stays hidden there. Still open on brc-ffion #1: the sensitive-groups
  threshold, whether Clyfar's ppb are 8-hour averages, the AQI ozone bands, and the model.
- **The keep-window (#168)** matters more now: the map files add about 66 MB a day to each box.
- **#451** (outlook email, draft): the SMTP values in `/srv/ubair-website/.env`.
- Still his from before: the 12 Nov test outlook on `.com` (#253); Rangely on the homepage
  map (`home: true` on `K4V0`); #311 in the GitHub UI (the ruleset API answers 422); dark
  mode (#355); the funders list (#291); the colour proposal on #337;
  Derek's name on #317 and #291; #317's press assets.

## 5. The producers: what arrives, and what waits on 2.1.0

As read from the files on both boxes at 17:20Z on 5 Dec (brc-tools `main` at `1d9494a`,
brc-data-ops at `ee1af9f`):

- **Map runs are hourly**, one run a send, each with gusts, snow on the ground, cloud cover
  and humidity. A run is 2.8 MB, about 245 kB on the wire.
- **The town file has 13 places since the 02Z run**: `little_red_fox` is gone, and
  `split_mountain` is named "Jensen" at source. No station carries `route` yet, and no file
  carries a `producer` stamp or a wind frame (P26).
- **Not sent yet, by agreement:** the four off-highway towns (brc-tools `--route` and
  `--extra-points`, built) and the 48-hour file (the wrapper is in brc-data-ops, unscheduled).

**The website moves first.** A site without the `route` reader draws every station in the
`us40_dense` file as one line along US-40, so:

- The four towns go into the file only when 2.1.0 is on basinwx.com as well as `.dev`.
- The five GEFS PNGs stop on the same condition: prod reads them until its deploy.
- The 48-hour file is harmless to a box without the reader, so it can be scheduled now; the
  page shows it on a box with 2.1.0.
- Keep the id `split_mountain`: `lookups.toml` also has a separate `jensen` waypoint, and the
  two must never be in the same sent group.
- The GEFS charts go dark when the Clyfar job stops in spring unless the percentiles and
  member files keep coming (P4, year-round).

## 6. Open

| Where | PR or branch | What | State |
|---|---|---|---|
| ubair-website | #477, #478, #491 to #496 | Michael's eight roads fixes, each into `dev` (issues #479 to #490) | Open, CI green. Every diff read on 5 Dec and found sound; all eight merged together pass on the dev box (106 suites, 1,652 tests) and load clean on the preview at 390 px and 1366 px. For 2.1.1, each on John's OK by number, in this order: #491, #477, #478, #492, #493, #494, #495, #496 |
| ubair-website | #451 `feat/outlook-email` | An outlook is emailed once, after a hold | Draft; worktree `~/worktrees/outlook-email` |
| ubair-website | #419 (issue) | Roads: three data-honesty follow-ups of 20 Nov | Mostly done in v2.0.0 (#452, #455); its last comment says what is left |
| ubair-website | #401 `quinten-changes` | Quinten's draft | Untouched; conflicts with `dev`. Keep the branch and his authorship |
| brc-tools | #101 | GEFS precipitation per member, with shares over thresholds (P32) | Open |
| brc-ffion | #1 `feat/tabs-run` | The tabs run | Open; ran once on CHPC on 1 Dec |
| brc-ffion | #2 `feat/bundle-1.2.0` | The outlook written from a digest | Open |

Local-only branches kept on purpose: `preview/theme` (the look switcher, #355) and
`rebased/feature/braxton-sports`.

## 7. Where outstanding work lives

Three places, and no others:

- **GitHub milestones.** `v2.2.0` (opened 5 Dec) holds #71, #144, #168, #238, #241, #291,
  #301, #302, #303, #306, #311, #355, #410 to #413, #419, the roads issues opened on 5 Dec,
  #479 to #490, and #500; patch releases close issues out of it as they ship. `v2.1.0` has
  nothing open and closes once the release is on prod. `v2.0.0 Ozone season open` still
  holds #253 and #317.
- **Asks to the producers:** [`NWP-PRODUCER-HANDOFF-nov20.md`](NWP-PRODUCER-HANDOFF-nov20.md)
  §0 (P1 to P32), with §11 for the weather page.
- **Ideas:** Discussion #342.

## 8. Not built, and found but not fixed

- **Rhiannon.** No repo and no spec. Expert tier only, on the ADS-B Linode, which cannot
  upload yet: it needs a hostname and `UPLOAD_ALLOWED_HOSTS=.chpc.utah.edu,<name>` in each
  box's `.env` (prod: John, as root).
- **A chance of rain or snow.** The first GEFS precipitation file exists (§4); no page reads
  it. No job fetches RRFS: one hand-run file from 21 Nov sits on `.dev`, read by nothing.
- **Rain or snow in the town chart:** the town file has no precipitation type.
- `views/forecast_data.html` has no route and no link: delete it or route it.
- `/api/latest` answers `filename: null` for products that are not JSON (outlooks).
- The two 2024 sample outlooks say 2025 in their text.
- The outlook page loads its markdown script from a CDN with no fallback.
- `llm_outlooks` skipped 7 of 40 cycles between 20 and 30 Nov; the reason is in CHPC's Slurm
  logs.
