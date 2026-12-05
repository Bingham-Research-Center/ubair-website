# Next Session Handoff — Dec 05

Where things stood at 23:40Z on 5 Dec 2026, for John and for an agent starting cold. Check
every line against `scripts/probe.py`, `gh pr list` and
`gh pr list -R Bingham-Research-Center/brc-ffion` before acting. Rules that last are in
`CLAUDE.md`; this file is replaced by the next `*-HANDOFF-*.md`. The record of the v2.1.0,
v2.1.1 and v2.2.0 trains is in this file's history.

**v2.2.0 is on `ops`, tagged and released. It is not on basinwx.com yet: that is John's deploy
as root (§3). After it: `ops` into `main`, then the producers (§5).**

## 1. Where things stand

| | Version | Commit |
|---|---|---|
| `ops` | 2.2.0, tag `v2.2.0`, release published | `e047950` (#518, 5 Dec) |
| www.basinwx.com | **2.1.1**, manifest 2.8.0 (`probe.py`: `serving 2.1.1, newest tag is v2.2.0: deploy pending`) | `2401773`, started 5 Dec 21:08Z |
| `main` | v2.1.1 | `163f2a0` (#510, 5 Dec) |
| `dev` | 2.2.0 until the reopen (#519, to 2.2.1-dev), manifest 2.9.0 | `cfcf9ff` (#517), plus this handoff |
| www.basinwx.dev | 2.1.2-dev, manifest 2.9.0 | `4133c76`, started 5 Dec 22:57Z |

- **v2.2.0 is** the Clyfar page drawn from Clyfar's JSON in three views (#515, §2), Michael's
  road centrelines (#514), and the weather page's LLM text hidden once its GEFS chart is from a
  newer run, while a chart is on show (#509, #513).
- **`.dev` ran all of it but the version line before the strip.** It was deployed three times
  on 5 Dec on John's OK (21:46Z, 22:26Z, and 22:57Z with #514) and checked each time:
  `probe.py` ok; the homepage, the three weather views, the three Clyfar views and `/roads` at
  390 px and 1366 px with no failed request, console error or sideways scroll.
- **`.dev` is not deployed between the strip and the reopen.** Once #519 is merged, a `.dev`
  deploy (his OK) brings it to 2.2.1-dev; it changes nothing a visitor sees.
- The suite is 1,726 tests in 109 suites, green in CI at `cfcf9ff`.
- The launch sash ("Version 2!") is still up on both boxes. When it comes down is John's call;
  `public/js/launchBanner.js` lists the five things to delete.

## 2. The Clyfar page from JSON: in v2.2.0, live on basinwx.dev

**#515** redrew `/forecast_air_quality` from Clyfar's JSON. `docs/features/CLYFAR-FORECAST-PAGE.md`
has each part, its cost and the code map; `CLAUDE.md` has John's calls as rules. In short:

- **His calls (5 Dec):** three views that add a layer each (Public: all 31 runs at once;
  Industry: plus the levels' definition, Clyfar's scenarios and the shares over 50, 60 and
  75 ppb; Forecasters: plus any single run with its ppb). An all-runs cell is the **mean** of
  the runs' possibilities. The legend is a shade scale, with the four overlapping ranges drawn
  for Industry and Forecasters. **Colours: set A** (blue, gold, red, purple; he saw three on the
  preview). **The dashed "coarser model grid from here" line stays.**
- **Two new routes,** `/api/clyfar-forecast` (3.4 kB) and `/api/clyfar-forecast/members`
  (11.7 kB, Forecasters only), fold a run's 64 files into two answers. No PNG, no Plotly, no
  CDN, no full file list. Manifest 2.9.0 records the files as delivered.
- **The preview is gone:** `theme.basinwx.dev` (port 3003) is idle and free again.
- **Ffion's text for the page:** `brc-ffion` **#5** (ready for review) adds `clyfar.summary` to
  the tabs run, written only beside a current Clyfar run. On John's call it now holds #4
  (merged in, `0609d50`; the two conflicts were the prompt paths and the version, kept at
  1.2.0): merge #4 first and #5's diff is the Clyfar change alone. With the two together the
  suite is 80 passed, and two real runs on the dev box (21:57Z and 22:50Z, about $0.07 each)
  were accepted first time; neither file was uploaded. Until a producer sends the placement,
  the block at the top of the page stays hidden on both boxes.
- **Seen with one run only.** The page was checked on the 06Z run of 5 Dec, a quiet one (no
  "extreme" anywhere, three scenarios). Look at it again on a run with a real episode.
- **After the release is on both boxes,** the 62 heatmap PNGs a run sends are read by no page:
  stopping them is a new producer ask (§5), and only then.

## 3. The v2.2.0 train: what is left

Done on 5 Dec, each on John's OK by number: the strip #517 (squash), the promotion #518
(`Merge dev into ops: v2.2.0`, `e047950`), the lightweight tag `v2.2.0` and the published
release. Left, in order:

1. **John deploys basinwx.com, as root:**
   `cd /var/www/ubair-website && git pull --ff-only origin ops && npm install && pm2 restart ubair-site`
2. **Check it:** `scripts/probe.py www.basinwx.com` says `release matches newest tag v2.2.0`,
   manifest 2.9.0, `ingest.ready`. In a browser at 390 px and 1366 px, list failed requests,
   console errors and sideways scroll on `/forecast_air_quality` (three views), `/roads`,
   `/forecast_weather` (three views) and the homepage. `GET /api/clyfar-forecast` answers
   `status: ok` with the newest run. The Clyfar page's LLM block is hidden there, as on `.dev`.
3. **`ops` into `main`:** open the PR (head `ops`, base `main`, merge commit
   `Merge ops into main: v2.2.0 release`, no `--delete-branch`), his OK by number, audit comment.
4. **The reopen, #519** (`dev` to 2.2.1-dev, squash) is staged and does not wait on the deploy:
   his OK by number. Then a `.dev` deploy, also his OK.
5. Then the producers (§5), and the PNG ask only once basinwx.com serves 2.2.0.

## 4. What needs John, besides the train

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
- **Three calls in Michael's earlier roads PRs went in as built** and are his to change: in #492 the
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
  with their local copies and `preview/roads-all`. `docs/handoff-clyfar-next` (#512),
  `fix/ffion-chart-cycle` (#509),
  `fix/llm-text-chart-on-screen` (#513), `feat/clyfar-page-json` (#515) and
  `docs/handoff-dec05-night` (#516) went the same day, and `chore/strip-dev-2.2.0` after #517.
  Left on GitHub, his OK by name: `chore/reopen-dev-2.2.1` (#519) and this file's
  `docs/handoff-v2.2.0`, once merged. Michael's `fix/roads-*` branches, `fix/roads-centrelines`
  (#514) among them, are his.
- **Three calls in #514 went in as built,** his to change: where UDOT's own line is off the road
  the map now draws the state's centreline (US-191 Vernal to Greendale Jct, up to 875 m from
  UDOT's points; US-40 Vernal to the state line, 840 m; US 6 Helper through Price, 570 m); a
  closed stretch is drawn along the centreline; four stretches keep UDOT's line.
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
| **brc-ffion** | Merge #4, then #5 (`clyfar.summary`; it already holds #4, tested together). Pull the checkout the tabs run uses. From the next cycle with a Clyfar run under 18 h old, the file carries the third placement and the Clyfar page shows the text, on whichever hosts Ffion is sent to, with no website change. Website 2.2.0 should be on basinwx.com first if the file goes there |
| **clyfar**, only after the Clyfar release is on **both** boxes | Stop sending the 62 `heatmap_UB-dailymax_ozone_*` and `heatmap_UB-poss_ozone_*` PNGs a run: no page reads them. The JSON stays exactly as it is. Clyfar is frozen, so this is an export switch, not a model change; John decides whether it is worth touching |

Not urgent, all in [`NWP-PRODUCER-HANDOFF-nov20.md`](NWP-PRODUCER-HANDOFF-nov20.md) §0: **P4**,
the GEFS percentiles and member files year-round (before about March, or the weather page's
GEFS charts go dark when Clyfar stops); **P26**, `producer` and wind-frame stamps; **P21 to
P24**, observations (Fruitland `QFL`, NO and NO2, drop six never-reporting stations, UB-AIR
monitors inside CHPC's own file); the 7 of 40 `llm_outlooks` cycles skipped from 20 to 30 Nov.
Keep the id `split_mountain` (its name is "Jensen"; `lookups.toml` has a separate `jensen`).

## 6. Open

| Where | PR or branch | What | State |
|---|---|---|---|
| ubair-website | #519 `chore/reopen-dev-2.2.1` | `dev` reopened at 2.2.1-dev | Staged; worktree `~/worktrees/reopen-2.2.1` |
| brc-ffion | #5 `feat/tabs-clyfar-summary` | `clyfar.summary` in the tabs run | Ready; holds #4, merge #4 first; worktree `~/worktrees/ffion-clyfar-tabs` |
| brc-ffion | #4 `fix/tabs-source-wording` | Ground the tabs text in dated ensemble and road steps | Open; not this session's |
| ubair-website | #451 `feat/outlook-email` | An outlook is emailed once, after a hold | Draft; worktree `~/worktrees/outlook-email` |
| ubair-website | #401 `quinten-changes` | Quinten's draft | Untouched; conflicts with `dev`. Keep the branch and his authorship |
| ubair-website | #419 (issue) | Roads: data-honesty follow-ups of 20 Nov | Its last comment says what is left |
| brc-data-ops | #5 | Ffion tabs trial on `.dev` | Open |
| brc-ffion | #2 `feat/bundle-1.2.0` | The outlook written from a digest | Open |

Local-only branches kept on purpose: `preview/theme` (#355) and
`rebased/feature/braxton-sports`. Worktrees in use: `~/worktrees/outlook-email` (#451),
`~/worktrees/reopen-2.2.1` (#519) and `~/worktrees/ffion-clyfar-tabs` (brc-ffion #5).
`theme.basinwx.dev` (port 3003) is idle.

## 7. Where outstanding work lives

- **GitHub milestones.** The release took the number 2.2.0 and closed none of the milestone's
  issues: renaming the `v2.2.0` milestone to the next minor is John's call. It holds #71, #144, #168, #238, #241, #291, #301 to #303, #306,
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
