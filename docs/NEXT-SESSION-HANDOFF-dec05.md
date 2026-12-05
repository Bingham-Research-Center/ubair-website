# Next Session Handoff — Dec 05

Where things stood at 22:45Z on 5 Dec 2026, for John and for an agent starting cold. Check
every line against `scripts/probe.py`, `gh pr list` and
`gh pr list -R Bingham-Research-Center/brc-ffion` before acting. Rules that last are in
`CLAUDE.md`; this file is replaced by the next `*-HANDOFF-*.md`. The record of the v2.1.0 and
v2.1.1 trains is in this file's history.

**The Clyfar page is built and waits on John (§2): #515 is open, with a preview at
theme.basinwx.dev. The next jobs, in order: his read of the preview and choice of colours,
merge #513 and #515, deploy `.dev`, then the release (§3).**

## 1. Where things stand

**v2.1.1 is released and on every branch and box that should carry it.** `dev` is reopened at
2.1.2-dev.

| | Version | Commit |
|---|---|---|
| `ops` | 2.1.1, tag `v2.1.1`, release published | `2401773` (#508, 5 Dec) |
| www.basinwx.com | 2.1.1, manifest 2.8.0 (`probe.py`: `release matches newest tag v2.1.1`) | `2401773`, started 5 Dec 21:08Z |
| `main` | v2.1.1 | `163f2a0` (#510, 5 Dec) |
| `dev` | 2.1.2-dev (reopened by #511) | `374ddcd` (#512 and #509, 5 Dec), plus this handoff |
| www.basinwx.dev | 2.1.2-dev, manifest 2.8.0 | `374ddcd`, started 5 Dec 21:46Z |

- **`.dev` carries everything on `dev` but this file.** It was deployed at 21:46Z on John's OK,
  after #512 and #509, and checked: `probe.py` ok, the three weather views and the homepage at
  390 px and 1366 px with no failed request, console error or sideways scroll.
- **v2.1.1 was checked on basinwx.com** at 21:10Z: `probe.py` ok, and the homepage, `/roads`
  and the three weather views loaded at 390 px and 1366 px with no failed request, console
  error or sideways scroll. It carried Michael's eight roads fixes (#477, #478, #491 to #496),
  manifest 2.8.0 (#504) and the town chart's one-run case (#505).
- The suite is 1,654 tests in 106 suites, green at `6de59b8`; CI green on every PR of the train.
- The launch sash ("Version 2!") is still up on both boxes. When it comes down is John's call;
  `public/js/launchBanner.js` lists the five things to delete.
- **#509 is merged** (the weather discussion hides once the GEFS chart is from a newer run
  than the text describes). **#513 is its follow-up, open:** the rule applies only while a
  chart is on show, so Public keeps its text whatever view was opened first.
- **Michael opened #514 at about 22:20Z** (the roads map draws each road along its surveyed
  centreline). CI green; not reviewed. It merges cleanly with #513 and #515.

## 2. The Clyfar page from JSON: built, waits on John

**#515** (`feat/clyfar-page-json`) redraws `/forecast_air_quality` from Clyfar's JSON.
`docs/features/CLYFAR-FORECAST-PAGE.md` on that branch has each part, its cost and the code
map; `CLAUDE.md` there has his calls as rules. In short:

- **His calls (5 Dec, by question):** three views that add a layer each (Public: all 31 runs
  at once; Industry: plus the levels' definition, Clyfar's scenarios and the shares over 50,
  60 and 75 ppb; Forecasters: plus any single run with its ppb). An all-runs cell is the
  **mean** of the runs' possibilities. The legend is a shade scale, with the four overlapping
  ranges drawn for Industry and Forecasters. Colours: "show me candidates on the preview".
- **Two new routes,** `/api/clyfar-forecast` (3.4 kB) and `/api/clyfar-forecast/members`
  (11.7 kB, Forecasters only), fold a run's 64 files into two answers. No PNG, no Plotly, no
  CDN, no full file list. Manifest 2.9.0 records the files as delivered.
- **Preview:** https://theme.basinwx.dev/forecast_air_quality, port 3003, pm2 app
  `basinwx-preview-theme`, worktree `/srv/ubair-website-preview-theme` (detached at the
  branch). Two things there are on no branch: a colour-set switch (`?palette=figure`,
  `?palette=ink`; files `public/js/preview-palette.js`, the end of `clyfar-forecast.css`, one
  script tag in the view), and the preview's own `public/api/static/llm_forecasts/` holding a
  Ffion test file with `clyfar.summary`. Every other data folder there is a link to `.dev`'s.
  A side-by-side sheet of the three colour sets was made in that session's scratchpad.
- **Waits on John:** which colour set (A is on the branch: blue, gold, red, purple, checked
  for colour-blind readers; B is Clyfar's own figure colours; C is one ink); whether the dashed
  "coarser model grid from here" line stays (kept from Clyfar's figure, not asked); then his OK
  for #513 and #515 by number, and a `.dev` deploy.
- **Ffion's text for the page:** `brc-ffion` **#5** (draft) adds `clyfar.summary` to the tabs
  run, written only beside a current Clyfar run. One real run on the dev box (21:57Z, about
  $0.07) made the file the preview shows; it was uploaded nowhere. It conflicts with brc-ffion
  #4 on the version line only. Until a producer sends the placement, the block stays hidden
  on `.dev` and `.com`.
- **Take the preview down** once `.dev` carries #515: `docs/howto/preview-a-branch.md`, but
  here `public/api/static` is a real folder of links, so remove it with `rm -r` (it holds only
  links and the test file), not `rm` of one link.
- **After the release is on both boxes,** the 62 heatmap PNGs a run sends are read by no page:
  stopping them is a new producer ask, and only then.

## 3. The release

Once the Clyfar work is merged to `dev` and checked on `.dev` (a `.dev` deploy is his OK):

1. **Ask John the number.** `dev` is 2.1.2-dev; by precedent a page redesign is a minor
   (2.1.0 was the weather page), which would make this 2.2.0. It carries a new manifest
   version (2.9.0) and whatever else is merged by then (#513, perhaps Michael's #514). The `v2.2.0` milestone holds
   many unrelated issues; releasing 2.2.0 does not close them.
2. Strip PR into `dev` (squash) → promotion PR, head `dev`, base `ops`, merge commit
   `Merge dev into ops: vX.Y.Z`; re-read `git log origin/ops..origin/dev` first (#509 is in it,
   and any teammate PR merged by then ships with it) → tag `ops` (lightweight), `gh release create` →
   John deploys prod as root → `probe.py` says `release matches newest tag` → browser check of
   the pages touched → `Merge ops into main: vX.Y.Z release` → reopen `dev` at the next `-dev`.
   Each merge is John's OK by number; each gets a terse audit comment after it.
3. Then tell CHPC what it may stop sending (§2), if John agrees.

## 4. What needs John, besides the two jobs

- **Ffion's text is on basinwx.com.** `llm_forecast_ffion_20261205_2054Z.json` reached both
  boxes at 20:54Z on 5 Dec, the first such file on `.com`, so its homepage now shows the "LLM
  forecast" block. No commit in `brc-data-ops` or `brc-ffion` explains the change of host (the
  trial, brc-data-ops #5, was `.dev` only), so it was likely sent by hand. Whether the hold is
  lifted is his; if not, CHPC pins Ffion to `.dev` and the block hides when that file expires
  (08:51Z on 6 Dec). The text read sensibly, with its disclaimer; it said snow from 4 to 9 PM
  around Vernal while the "Tonight" tile read "Nothing notable".
- **Rotating the UDOT key** is his call, now that #491 is on prod.
- **Telling CHPC that the GEFS precipitation job can be scheduled** (§5): both boxes report
  manifest 2.8.0.
- **Three calls in Michael's roads PRs went in as built** and are his to change: in #492 the
  0.05° (about 5 km) rule that makes a closure event and a closed road report one closure; in
  #495 slush at or below 32 °F is yellow; in #496 the corridor table has no SR-87 row (UDOT
  sends no report for it).
- **The roads issues: none of the ten can be closed** (checked against the code on 5 Dec,
  bullet by bullet). #479 has its timeouts done and five bullets left (page views still call
  UDOT; a failed fetch still answers success with an empty list). #480 has the offline card
  and non-image bytes done; the cold-raises-confidence, smoothing and age-limit bullets are
  left. #483 has "Slushy"/"Damp" and the 0 °F case done; precipitation "Yes", visibility and
  passes are left. #484 to #490 are untouched by the eight PRs.
- **The camera passwords.** #497's description held the RTSP logins of the four site cameras
  for about two hours on 5 Dec. Seth is asked to change them; the old revision stays in the
  PR's edit history until John deletes it in the GitHub UI.
- **#500, Seth's webcams page:** the sidebar's webcams link is dead (ubair.usu.edu is gone).
  Where the stills job runs, and how old a still may be, are open in the issue.
- **A chance of rain or snow (P32):** declared in manifest 2.8.0, read by no page. Which amounts
  to show is his.
- **Merged branches:** the eleven named in the last handoff were deleted on 5 Dec on his OK,
  with their local copies and `preview/roads-all`. Left on GitHub, his OK by name:
  `docs/handoff-clyfar-next` (#512) and `fix/ffion-chart-cycle` (#509). Michael's `fix/roads-*`
  branches are his.
- **My readings, his to change:** liquid amounts keep hundredths of an inch; chart axes are in
  inches alone with both units in the readout; `/roads` keeps its own unit switch;
  `LONG_RUN_MAX_AGE_HOURS = 15` in `server/pointRuns.js`.
- **The keep-window (#168):** the map files add about 66 MB a day to each box.
- **#451** (outlook email, draft): the SMTP values in `/srv/ubair-website/.env`.
- Still his from before: the 12 Nov test outlook on `.com` (#253); Rangely on the homepage map
  (`home: true` on `K4V0`); #311 in the GitHub UI; dark mode (#355); the funders list (#291);
  the colour proposal on #337; Derek's name on #317 and #291; #317's press assets.

## 5. The producers: what is next at CHPC

Merged since the last handoff: **brc-tools #101** (GEFS precipitation, 18:58Z) and **clyfar
#27** (stop the five meteogram PNGs, 20:45Z). One prompt per repo, for an agent there:

| Repo | Ask |
|---|---|
| **clyfar** | Pull the checkout the cron runs so it carries #27; confirm the next cycle sends no `meteogram_*` PNG to either host while the heatmaps and JSON still go. Nothing else: Clyfar is frozen. (At 21:45Z the 06Z run's five meteograms were still the newest on `.dev`.) |
| **brc-data-ops** | Pull brc-tools with #101; write the Slurm job for `scripts/export_gefs_basin_precip.py` (backlog O12; 12 to 15 minutes, about 4,000 byte-range requests, never on a login node); schedule it per GEFS cycle to both hosts; send the website the cron line so a patch can set the product's `frequency` (now `ad-hoc`) |
| **brc-data-ops** | The 48-hour points cron "moves an hour with the clocks" under MDT. If that is an hour earlier by UTC, the job starts about 70 minutes after the run, before the 48th hour is on S3 (105 to 117 minutes): what does it send then? Fix before March |
| **brc-data-ops #5** | The Ffion trial: what ran, which cycles were delivered, what blocks it; and how the 20:54Z file reached `.com` (§4) |

Not urgent, all in [`NWP-PRODUCER-HANDOFF-nov20.md`](NWP-PRODUCER-HANDOFF-nov20.md) §0: **P4**,
the GEFS percentiles and member files year-round (before about March, or the weather page's
GEFS charts go dark when Clyfar stops); **P26**, `producer` and wind-frame stamps; **P21 to
P24**, observations (Fruitland `QFL`, NO and NO2, drop six never-reporting stations, UB-AIR
monitors inside CHPC's own file); the 7 of 40 `llm_outlooks` cycles skipped from 20 to 30 Nov.
Keep the id `split_mountain` (its name is "Jensen"; `lookups.toml` has a separate `jensen`).

## 6. Open

| Where | PR or branch | What | State |
|---|---|---|---|
| ubair-website | #515 `feat/clyfar-page-json` | The Clyfar page drawn from JSON, in three views | Open; preview up; waits on his colours and OK |
| ubair-website | #513 `fix/llm-text-chart-on-screen` | The LLM text is compared with the GEFS chart only while a chart is on show | Open, CI green; worktree `~/worktrees/llm-chart-on-screen` |
| ubair-website | #514 `fix/roads-centrelines` | Michael: the map draws each road along its surveyed centreline | Open, CI green; not reviewed |
| brc-ffion | #5 `feat/tabs-clyfar-summary` | `clyfar.summary` in the tabs run | Draft; worktree `~/worktrees/ffion-clyfar-tabs`; conflicts with #4 on the version line |
| brc-ffion | #4 `fix/tabs-source-wording` | Ground the tabs text in dated ensemble and road steps | Open; not this session's |
| ubair-website | #451 `feat/outlook-email` | An outlook is emailed once, after a hold | Draft; worktree `~/worktrees/outlook-email` |
| ubair-website | #401 `quinten-changes` | Quinten's draft | Untouched; conflicts with `dev`. Keep the branch and his authorship |
| ubair-website | #419 (issue) | Roads: data-honesty follow-ups of 20 Nov | Its last comment says what is left |
| brc-data-ops | #5 | Ffion tabs trial on `.dev` | Open |
| brc-ffion | #2 `feat/bundle-1.2.0` | The outlook written from a digest | Open |

Local-only branches kept on purpose: `preview/theme` (#355) and
`rebased/feature/braxton-sports`. Worktrees in use: `~/worktrees/clyfar-page` (#515),
`~/worktrees/llm-chart-on-screen` (#513), `~/worktrees/outlook-email` (#451),
`~/worktrees/ffion-clyfar-tabs` (brc-ffion #5) and the preview's. **`theme.basinwx.dev` (port
3003) is taken by the Clyfar preview** (§2).

## 7. Where outstanding work lives

- **GitHub milestones.** `v2.2.0` holds #71, #144, #168, #238, #241, #291, #301 to #303, #306,
  #311, #355, #410 to #413, #419, #479 to #490 and #500. `v2.0.0 Ozone season open` still holds
  #253 and #317.
- **Asks to the producers:** [`NWP-PRODUCER-HANDOFF-nov20.md`](NWP-PRODUCER-HANDOFF-nov20.md)
  §0 (P1 to P32).
- **Ideas:** Discussion #342.

## 8. Found but not fixed

- **Rhiannon:** no repo and no spec; the ADS-B Linode cannot upload until it has a hostname in
  `UPLOAD_ALLOWED_HOSTS` on each box.
- No job fetches RRFS: one hand-run file from 21 Nov sits on `.dev`, read by nothing.
- The town file has no precipitation type, so the town chart cannot say rain or snow.
- `views/forecast_data.html` has no route and no link: delete it or route it.
- `/api/latest` answers `filename: null` for products that are not JSON (outlooks).
- The two 2024 sample outlooks say 2025 in their text.
- The outlook page loads its markdown script from a CDN with no fallback.
