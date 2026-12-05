# Next Session Handoff — Dec 05

Where things stood at 21:45Z on 5 Dec 2026, for John and for an agent starting cold. Check
every line against `scripts/probe.py`, `gh pr list` and
`gh pr list -R Bingham-Research-Center/brc-ffion` before acting. Rules that last are in
`CLAUDE.md`; this file is replaced by the next `*-HANDOFF-*.md`. The record of the v2.1.0 and
v2.1.1 trains is in this file's history.

**The next session has two jobs, in order: draw the Clyfar page from Clyfar's JSON in place of
its PNGs (§2), then release it with a version number (§3).**

## 1. Where things stand

**v2.1.1 is released and on every branch and box that should carry it.** `dev` is reopened at
2.1.2-dev.

| | Version | Commit |
|---|---|---|
| `ops` | 2.1.1, tag `v2.1.1`, release published | `2401773` (#508, 5 Dec) |
| www.basinwx.com | 2.1.1, manifest 2.8.0 (`probe.py`: `release matches newest tag v2.1.1`) | `2401773`, started 5 Dec 21:08Z |
| `main` | v2.1.1 | `163f2a0` (#510, 5 Dec) |
| `dev` | 2.1.2-dev (reopened by #511) | `415aab1` (#511), plus this handoff |
| www.basinwx.dev | 2.1.1-dev, manifest 2.8.0 | `6de59b8`, started 5 Dec 20:40Z |

- **`.dev` lags `dev` by docs and the version line only** (#506, #507, #511 and this file). A
  deploy is John's OK of its own; the next one can wait for real work.
- **v2.1.1 was checked on basinwx.com** at 21:10Z: `probe.py` ok, and the homepage, `/roads`
  and the three weather views loaded at 390 px and 1366 px with no failed request, console
  error or sideways scroll. It carried Michael's eight roads fixes (#477, #478, #491 to #496),
  manifest 2.8.0 (#504) and the town chart's one-run case (#505).
- The suite is 1,654 tests in 106 suites, green at `6de59b8`; CI green on every PR of the train.
- The launch sash ("Version 2!") is still up on both boxes. When it comes down is John's call;
  `public/js/launchBanner.js` lists the five things to delete.
- **#509** (John's account, opened 21:13Z): "Hide older Ffion discussion when the weather
  chart advances", against `dev`. Not reviewed in this session.

## 2. Job one: the Clyfar page from JSON

John's subject, in his words (5 Dec): "clyfar heatmap rendering versus current pngs". **Nothing
is built or decided.** Start by asking him what the page should show; what follows is what is
true today, so the questions can be specific.

### What the page does now
`/forecast_air_quality` (`views/forecast_air_quality.html`, `public/js/forecast_air_quality.js`,
522 lines; `public/js/clyfarRuns.js` parses run stamps, tested in `clyfarRuns.test.js`):

- One section, "15-Day Ozone Possibility Forecast", that shows **one PNG at a time**:
  `heatmap_UB-dailymax_ozone_<YYYYMMDD-HHMM>_clyfarNNN.png`, chosen by run, then by cluster
  (the medoid member of each cluster in `forecast_clustering_summary_*.json`) or by member,
  with keyboard shortcuts (`m`, `<`, `>`).
- It finds the PNGs by fetching **the whole `/api/filelist/images`**, and the clustering files
  with `/api/filelist/forecasts?prefix=`. `CLAUDE.md` says pages ask `/api/latest`, never the
  full file list: the redraw should fix this.
- It loads **Plotly from a CDN** (`views/forecast_air_quality.html:21`) and draws nothing with
  it (the container is still named `plotly-chart`). Both break standing rules: no Plotly on
  forecast charts, nothing from a CDN.
- The title says 15 days; a run covers 17 dates, the first of them a day already past.
- The Ffion outlook button sits at the top and is unaffected.

### What arrives, every six hours, on both boxes
Per run (checked on the 06Z run of 5 Dec, Clyfar v1.0.7), in `public/api/static/forecasts`:

| File | Count | What is in it |
|---|---|---|
| `forecast_possibility_heatmap_clyfarNNN_<stamp>.json` | 31 (000 to 030) | Per member: `forecast_dates` (17, `YYYY-MM-DD`) and `heatmap.{background, moderate, elevated, extreme}`, a possibility 0 to 1 per date. **This is the data of the dailymax PNG the page shows.** |
| `forecast_percentile_scenarios_clyfarNNN_<stamp>.json` | 31 | Per member: `scenarios.{p10, p50, p90}` in ppb per date |
| `forecast_exceedance_probabilities_<stamp>.json` | 1 | Share of the 31 members over 30, 50, 60 and 75 ppb per date, from each member's p50 |
| `forecast_clustering_summary_<stamp>.json` | 1 | Schema 1.3: the clusters and their medoids, as the page uses now |

What a reader must handle, seen in the real files:
- **The first date can be `null`** in every array, with `metadata.num_missing` and a
  `missing_dates` list. Neither field is in the manifest's schema (`DATA_MANIFEST.json` line
  247 on): declare them, with a `docs/MANIFEST-CHANGELOG.md` entry, before relying on them.
- The PNG draws a **dashed line at day 10, "coarser resolution hereon"** (GEFS changes grid
  then). No JSON field says so; deriving it from the run time is a standard rule, but ask John.
- Out of season Clyfar stops: the page must say so rather than show an old run (`probe.py`
  already reads `dormant`).

And in `public/api/static/images`, per run: the 31 `dailymax` PNGs the page shows, **31
`heatmap_UB-poss_ozone_*` PNGs no page shows** (a sub-daily version, for which no JSON is sent),
and five GEFS meteograms that stop once CHPC pulls clyfar #27 (§5). About 67 PNGs a run land
on each box.

### Rules that bind the redraw (`CLAUDE.md`, John's calls of 4 and 5 Dec)
- Hand-built SVG with `public/js/svgKit.js` and `chartStack.js`, a pointer that reads one date
  in words, no zoom, no Plotly. Numbers in a table behind a closed disclosure.
- **The four categories need their own colour tokens** in `public/css/theme/tokens.css`, read
  through `public/js/themeColours.js`; none exist (the ember tokens are decoration, the AQI and
  outlook-risk tokens mean other things). Which colours is John's.
- No colour bands for "worse" days and no new thresholds: the categories and the 30/50/60/75
  ppb lines are Clyfar's own, so showing them is not new, but anything beyond is his.
- Clyfar is frozen: **the website does all of this with the files already sent**; nothing is
  asked of CHPC. Once the page no longer reads a PNG, stopping the heatmap PNGs is a new
  producer ask (P20's pattern), and only after the release is on both boxes.
- Measure what it costs the box (31 + 31 small JSON files a run if every member is fetched;
  a server route that bundles a run, as `server/gefsWeather.js` does for GEFS, is the model)
  and write it into a new `docs/features/CLYFAR-FORECAST-PAGE.md`.
- Check in a browser at 390 px and 1366 px, with failed requests, console errors and sideways
  scroll listed, on `.dev` before the release.

### Questions to put to John first
1. One member at a time (as now, drawn), or the ensemble at once (for example the share of
   members in each category per day), or both, by view like the weather page?
2. Does the cluster/medoid picker stay?
3. Are the p10/p50/p90 ppb scenarios and the exceedance shares shown, or only categories?
4. The four category colours.
5. The day-10 resolution line: keep it?

## 3. Job two: the release

Once the Clyfar work is merged to `dev` and checked on `.dev` (a `.dev` deploy is his OK):

1. **Ask John the number.** `dev` is 2.1.2-dev; by precedent a page redesign is a minor
   (2.1.0 was the weather page), which would make this 2.2.0. The `v2.2.0` milestone holds
   many unrelated issues; releasing 2.2.0 does not close them.
2. Strip PR into `dev` (squash) → promotion PR, head `dev`, base `ops`, merge commit
   `Merge dev into ops: vX.Y.Z`; re-read `git log origin/ops..origin/dev` first (#509 or any
   teammate PR merged by then ships with it) → tag `ops` (lightweight), `gh release create` →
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
- **The roads issues.** #479, #480 and #483 to #490 are still open though all eight PRs are
  merged and released. Which are done is worth one pass.
- **The camera passwords.** #497's description held the RTSP logins of the four site cameras
  for about two hours on 5 Dec. Seth is asked to change them; the old revision stays in the
  PR's edit history until John deletes it in the GitHub UI.
- **#500, Seth's webcams page:** the sidebar's webcams link is dead (ubair.usu.edu is gone).
  Where the stills job runs, and how old a still may be, are open in the issue.
- **A chance of rain or snow (P32):** declared in manifest 2.8.0, read by no page. Which amounts
  to show is his.
- **Deleting merged branches on GitHub**, his OK by name: `feat/weather-route-field`,
  `feat/weather-long-run`, `docs/claude-md-tidy`, `chore/strip-dev-2.1.0`,
  `docs/closeout-dec05`, `chore/reopen-dev-2.1.1`, `docs/manifest-gefs-precip`,
  `fix/town-chart-one-run`, `docs/handoff-dec05-evening`, `chore/strip-dev-2.1.1`,
  `chore/reopen-dev-2.1.2`. Michael's eight `fix/roads-*` branches are his.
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
| ubair-website | #509 | Hide older Ffion discussion when the weather chart advances | Open, John's account; not reviewed |
| ubair-website | #451 `feat/outlook-email` | An outlook is emailed once, after a hold | Draft; worktree `~/worktrees/outlook-email` |
| ubair-website | #401 `quinten-changes` | Quinten's draft | Untouched; conflicts with `dev`. Keep the branch and his authorship |
| ubair-website | #419 (issue) | Roads: data-honesty follow-ups of 20 Nov | Its last comment says what is left |
| brc-data-ops | #5 | Ffion tabs trial on `.dev` | Open |
| brc-ffion | #2 `feat/bundle-1.2.0` | The outlook written from a digest | Open |

Local-only branches kept on purpose: `preview/theme` (#355) and
`rebased/feature/braxton-sports`. Safe to remove: the worktrees `~/worktrees/closeout`,
`~/worktrees/manifest-gefs-precip` and `~/worktrees/handoff-dec05-evening`, and the branch
`preview/roads-all`. `theme.basinwx.dev` (port 3003) is idle and free for a Clyfar preview.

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
