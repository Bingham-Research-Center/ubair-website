# Next Session Handoff — Dec 05

Where things stood on 5 Dec 2026, for John and for an agent starting cold. Check every line
against `scripts/probe.py`, `gh pr list` and
`gh pr list -R Bingham-Research-Center/brc-ffion` before acting. Rules that last are in
`CLAUDE.md`; this file is replaced by the next `*-HANDOFF-*.md`. The hour-by-hour record of
the v2.0.0 and v2.0.1 trains is in this file's history (`NEXT-SESSION-HANDOFF-dec01.md`).

## 1. Where things stand

| | Version | Commit |
|---|---|---|
| `ops` → www.basinwx.com | 2.0.1, tag `v2.0.1` (`probe.py`: `release matches newest tag v2.0.1`) | `404297c`, started 1 Dec 16:42Z |
| `main` | v2.0.1 | `2745391` |
| `dev` | 2.1.0-dev | `eeb9741`, plus this PR |
| www.basinwx.dev | 2.1.0-dev, the redesigned weather page | `eeb9741`, started 5 Dec 02:30Z |

- **`.dev` was deployed on 5 Dec at 02:30Z** on John's OK (pull, `npm install`, the clean pm2
  start). The three views were checked on it at 390 px and 1366 px. It does not yet have the
  `route` reader (§2a): that is this PR, and needs another deploy.
- No preview is running; `theme.basinwx.dev` (:3003) is free.
- The suite on `dev` is 1,506 tests in 95 suites with this PR, green.
- The launch sash ("Version 2!") is still up on both boxes. When it comes down is John's
  call; `public/js/launchBanner.js` lists the five things to delete.

## 2. What changed on 4 and 5 Dec: the weather page redesign

Four PRs, each merged on John's OK by number. All stay at 2.1.0-dev and ship together as
v2.1.0. What each part shows, what it costs the box and the code map are in
[`features/WEATHER-FORECAST-PAGE.md`](features/WEATHER-FORECAST-PAGE.md).

| PR | Commit on `dev` | What |
|---|---|---|
| #468 | `85542e8` | Three views (Public, Industry, Forecasters) as tabs; the place picker as a strip of US-40 (nine places, `split_mountain` shown as Jensen); a three-panel town chart with one pointer; tables behind "Show the numbers"; alerts as one-line rows with one "Show NWS text"; map layers as grouped buttons; "What is an inversion?" on About |
| #470 | `a01cb70` | "Snow level, hour by hour": height against time, in place of the rain-to-snow table |
| #471 | `8a93eb3` | The GEFS ensemble drawn by the site (a band and the middle run on Industry; all five variables with the 31 member lines on Forecasters); the PNG viewer removed; `/api/weather-forecast/gefs` and `/gefs/members`; manifest 2.6.1. Closed #409 |
| #469 | `c77b4ca` | Producer asks P30 to P32, and what brc-tools already holds for them |

Checked in headless Chromium at 390 px and 1366 px on the preview: no failed request, console
error or sideways scroll in any view. Public never asks for the map's run or for GEFS;
Industry asks for `/gefs` only; Forecasters for both.

**Not checked in a browser:** a real 48-hour point file (only a made-up 49-step run, in
tests). The Public view's two-column layout, with the LLM text beside the chart, was seen on
`.dev` on 5 Dec once a current file arrived.

## 2a. 5 Dec: what the producers changed, and the `route` reader

From CHPC's note of 5 Dec (brc-tools `19d5c72`, brc-data-ops `ab05925`), each checked against
the files on `.dev`:

- **Map runs are hourly** since the send of 02:45Z, one run a send, and each carries gusts,
  snow on the ground, cloud cover and humidity. The map drew all four with no release (a
  "Sky" button; gusts under Wind; snow on the ground under Snow). A run is 2.8 MB (was 1.5),
  about 245 kB on the wire, and the map files now add about 66 MB a day to each box (#168).
- **`split_mountain` is named "Jensen" at source** from the 01Z run.
- **An LLM file arrived on `.dev` at 02:40Z** (`llm_forecast_ffion_20261205_0240Z.json`) and
  shows on all three views.
- **`little_red_fox` is to leave the town file** (John): not yet in the files. The site names
  no fixed number of stations, and a test now draws a 13-point run.

This PR is the website's half of the off-highway towns: manifest 2.7.0 declares `route` on
each town-forecast point, the place picker gains an "Off US-40" row of buttons (hidden while
the file carries no such town), and the side view draws highway points only. Checked in a
browser with a made-up run carrying the four towns; no real file has them yet.

**Copilot posted no review on any of the four PRs**, though `CLAUDE.md` says it reviews every
push. Whether it is still switched on for the repo is worth a look in the GitHub settings.

## 3. John's standing calls for the weather page

| Topic | Call |
|---|---|
| Inversions | Not mentioned on the forecast page. About explains them; more there "in due course" |
| Chart style | Hand-built SVG with a pointer readout; no zoom, no Plotly. Tables only behind a disclosure |
| Side view "Across the Basin" | Stays as it is. It lengthens only when a longer run arrives |
| Amber or red bands on charts | Parked for a brainstorm. Add none, and no new thresholds |
| GEFS | Stays as built (one Basin point; a run older than 30 hours is not shown). John will look at the models and how representative the point is (adjusting by elevation) himself |
| Off-highway towns | Altamont, Neola, Tabiona, and Bonanza for the south end |
| Version | Everything above is 2.1.0 |

## 4. What needs John

- **Deploy `.dev` again** once this PR is merged, so that it reads `route`.
- **The v2.1.0 release.** The producers send the off-highway towns only when a site that
  reads `route` is on **both** boxes, and stop the GEFS PNGs on the same condition. Both wait
  on 2.1.0 reaching basinwx.com.
- **The 48-hour point run (P13)** is read (this PR): one chart, the newest hourly run and
  then the long run's later hours after a dotted line, on John's "draw one" of 5 Dec. Seen
  only with a made-up long run. CHPC can schedule the file once this is on `.dev`. A long
  run older than 15 hours is left off (`LONG_RUN_MAX_AGE_HOURS`): John's number to change.
- **Inches first, metric in brackets** (John, 5 Dec, "all round"; never more than one decimal
  for snow) is applied on the weather page, the homepage's new-snow line and the station
  popups' snow depth. Liquid keeps hundredths of an inch: my reading, to confirm with him.
  **Not applied:** `/roads`, which has its own unit switch, and chart axes, which are in
  inches alone with both units in the readout.
- **GEFS precipitation (P32):** CHPC's proposal is in the producer handoff §0; the website's
  comments went back through John on 5 Dec. Not to be declared until a real file arrives.
- **LLM text on the page.** A file reached `.dev` on 5 Dec; `.com` has never had one, and
  whether the run is now scheduled is CHPC's to say. Still open on brc-ffion #1: the
  sensitive-groups threshold, whether Clyfar's ppb are 8-hour averages, the AQI ozone bands,
  and the model.
- **The keep-window (#168)** matters more now: the map files add about 66 MB a day to each box.
- **#451** (outlook email, draft): the SMTP values in `/srv/ubair-website/.env`.
- **Deleting `docs/handoff-dec05`** (merged as #472): his OK by name. The four redesign
  branches were deleted on 5 Dec on his OK.
- Still his from before: the 12 Nov test outlook on `.com` (#253); Rangely on the homepage
  map (`home: true` on `K4V0`); #311 in the GitHub UI (the ruleset API answers 422); dark
  mode (#355); the funders list (#291); the colour proposal on #337;
  Derek's name on #317 and #291; #317's press assets.

## 5. Order that matters for the producers

- **The website moves first on the off-highway towns.** A site without the `route` reader
  draws every station in the `us40_dense` file, in file order, as one line along US-40. The
  towns go into that file only when 2.1.0 is on basinwx.com as well as `.dev`.
- **The 48-hour run is not scheduled until a reader ships.** The hourly file stays exactly
  as it is.
- Keep the id `split_mountain`: `lookups.toml` also has a separate `jensen` waypoint, and the
  two must never be in the same sent group.
- The five GEFS PNGs can stop once 2.1.0 is on basinwx.com, not before.
- The GEFS charts go dark when the Clyfar job stops in spring unless the percentiles and
  member files keep coming (P4, year-round).

## 6. Open

| Where | PR or branch | What | State |
|---|---|---|---|
| ubair-website | #451 `feat/outlook-email` | An outlook is emailed once, after a hold | Draft; worktree `~/worktrees/outlook-email` |
| ubair-website | #401 `quinten-changes` | Quinten's draft | Untouched; conflicts with `dev`. Keep the branch and his authorship |
| ubair-website | #419 | Roads: old station readings shown as current; "Snow" in the Basin summary from a camera outside the Basin | Not started; both faults are on prod |
| brc-ffion | #1 `feat/tabs-run` | The tabs run | Open; ran once on CHPC on 1 Dec |
| brc-ffion | #2 `feat/bundle-1.2.0` | The outlook written from a digest | Open |

Local-only branches kept on purpose: `preview/theme` (the look switcher, #355) and
`rebased/feature/braxton-sports`.

## 7. Where outstanding work lives

Three places, and no others:

- **GitHub milestones.** `v2.1.0` holds #71, #144, #168, #238, #241, #291, #301, #302, #303,
  #306, #311, #355, #410, #411, #412, #413, #419. `v2.0.0 Ozone season open` still holds #253
  and #317.
- **Asks to the producers:** [`NWP-PRODUCER-HANDOFF-nov20.md`](NWP-PRODUCER-HANDOFF-nov20.md)
  §0 (P1 to P32), with §11 for the weather page.
- **Ideas:** Discussion #342.

## 8. Not built, and found but not fixed

- **Rhiannon.** No repo and no spec. Expert tier only, on the ADS-B Linode, which cannot
  upload yet: it needs a hostname and `UPLOAD_ALLOWED_HOSTS=.chpc.utah.edu,<name>` in each
  box's `.env` (prod: John, as root).
- **A chance of rain or snow.** Nothing sent carries one: GEFS has no precipitation (P32) and
  no job fetches RRFS. One hand-run RRFS file from 21 Nov sits on `.dev`; nothing reads it.
- **A longer town chart and side view:** the reader for the 48-hour file (§4).
- **Rain or snow in the town chart:** the town file has no precipitation type.
- `views/forecast_data.html` has no route and no link: delete it or route it.
- `/api/latest` answers `filename: null` for products that are not JSON (outlooks).
- The two 2024 sample outlooks say 2025 in their text.
- The outlook page loads its markdown script from a CDN with no fallback.
- `llm_outlooks` skipped 7 of 40 cycles between 20 and 30 Nov; the reason is in CHPC's Slurm
  logs.
