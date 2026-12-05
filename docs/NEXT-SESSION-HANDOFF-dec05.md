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
| `dev` | 2.1.0-dev | `c77b4ca`, plus this PR |
| www.basinwx.dev | 2.1.0-dev, **still the old weather page** | `e60289e`, started 1 Dec 16:56Z |
| theme.basinwx.dev (preview) | the redesigned weather page | `52cd0d9`: the same tree as #471's head |

- **`.dev` has not been deployed since the redesign merged.** It is John's OK of its own
  (§4). The redesign adds two routes, so the pull must be followed by the clean restart.
- **The preview stays up until `.dev` is deployed**, so the new page can be seen somewhere;
  then it comes down (`docs/howto/preview-a-branch.md`). pm2 app `basinwx-preview-theme`,
  worktree `/srv/ubair-website-preview-theme`.
- The suite on `dev` is 1,470 tests in 93 suites, green.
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

**Not checked in a browser:**
- The Public view's two-column layout (LLM text beside the chart): no LLM file was current.
- A real 48-hour point file: only a made-up 49-step run, in tests.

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

- **Deploy `.dev`:** `cd /srv/ubair-website && git pull --ff-only origin dev && npm install`,
  then the clean pm2 restart in `CLAUDE.md`. Then `probe.py`, the three views at both widths,
  and the preview comes down.
- **Three answers the producers and the website both wait on** (asked 5 Dec):
  1. A name for `little_red_fox` (between Duchesne and Myton), or leave it.
  2. Whether 48-hour point runs come as a second file that the page joins after the hourly
     run, and what the file is called. The website reads the newest `us40_dense` file only, so
     a long run under that name would show for one hour.
  3. The name of the route field that keeps off-highway towns out of the US-40 line.
- **LLM text on the page.** The block is hidden on every view: the only file is the 1 Dec
  test on `.dev`, and `.com` has never had one. On CHPC: the three calls on brc-ffion #1 (the
  sensitive-groups threshold, whether Clyfar's ppb are 8-hour averages, the AQI ozone bands)
  and the model; then send to both boxes; then four runs a day.
- **Hourly map runs (P11):** one crontab line in brc-data-ops. The manifest already declares it.
- **#451** (outlook email, draft): the SMTP values in `/srv/ubair-website/.env`.
- **Deleting the four merged branches** (`feat/weather-tabs`, `feat/snow-level-chart`,
  `feat/gefs-band-charts`, `docs/weather-asks`): his OK by name.
- Still his from before: the 12 Nov test outlook on `.com` (#253); Rangely on the homepage
  map (`home: true` on `K4V0`); #311 in the GitHub UI (the ruleset API answers 422); the
  keep-window (#168); dark mode (#355); the funders list (#291); the colour proposal on #337;
  Derek's name on #317 and #291; #317's press assets.

## 5. Order that matters for the producers

- **The website moves first on the off-highway towns.** The side view draws every station in
  the `us40_dense` file, in file order, as one line along US-40, on both boxes. The towns go
  into that file only after a release that reads the route field is on basinwx.com.
- **A long point run needs its own file name, the manifest entry and a website reader** before
  it is sent. Until then the hourly file stays exactly as it is.
- **A `name` for `split_mountain` ("Jensen") is safe at source at any time.** Keep the id:
  `lookups.toml` also has a separate `jensen` waypoint, and the two must never be in the same
  sent group.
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
- **More places on the picker, and a longer town chart:** §5.
- `views/forecast_data.html` has no route and no link: delete it or route it.
- `/api/latest` answers `filename: null` for products that are not JSON (outlooks).
- The two 2024 sample outlooks say 2025 in their text.
- The outlook page loads its markdown script from a CDN with no fallback.
- `llm_outlooks` skipped 7 of 40 cycles between 20 and 30 Nov; the reason is in CHPC's Slurm
  logs.
