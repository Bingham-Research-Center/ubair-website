# Next Session Handoff — Dec 06

Where things stood at 22:45Z on 6 Dec 2026, for John and for an agent starting cold.
Check every line against `scripts/probe.py`, `gh pr list` and
`gh pr list -R Bingham-Research-Center/brc-ffion` before acting. Rules that last are in
`CLAUDE.md`; this file is replaced by the next `*-HANDOFF-*.md`. The v2.1.0 to v2.2.0 trains
are in the history of `NEXT-SESSION-HANDOFF-dec05.md`, which this file replaces.

**v2.3.0 is released and on basinwx.com: Michael's roads work (#522 to #525), the box above the map on a phone
(#527) and the ozone page's LLM text following the Clyfar run on screen (#526). What is left of
the train is in §3. After it come John's calls (§4) and the producers (§5); §7 is the next 20
steps in order.**

## 1. Where things stand

| | Version | Commit |
|---|---|---|
| `ops` | 2.3.0, tag `v2.3.0`, release published 22:37Z | `28cc32b` (#529, 6 Dec) |
| www.basinwx.com | 2.3.0, manifest 2.9.0 (`probe.py`: `release matches newest tag v2.3.0`) | `28cc32b`, started 6 Dec 22:39Z |
| `main` | v2.2.0; v2.3.0 waits in #531 | `68b6744` (#521, 5 Dec) |
| `dev` | 2.3.0 (stripped by #528); the reopen at 2.3.1-dev waits in #530 | `baa5f91` (#528), plus this handoff |
| www.basinwx.dev | 2.2.1-dev, manifest 2.9.0 | `296ae6c` (#527), started 6 Dec 22:08Z |

- **`.dev` ran all of v2.3.0 but the version line** before the strip. It was deployed at 22:08Z
  on 6 Dec on John's OK and checked: `probe.py` ok; `/roads`, the homepage, the three Clyfar
  views and the weather page at 390 px and 1366 px with no failed request, console error or
  sideways scroll; and the refresh jobs on their real timer for 13 minutes with no error
  (essential at :00/:05, frequent at :02/:07, infrequent at :05/:20/:35/:50 plus jitter;
  posted on #524).
- **v2.3.0 was checked on basinwx.com** at 22:40Z, just after John's deploy: `probe.py` ok;
  `/roads` (30 lines), the homepage, the three Clyfar views and the weather page at 390 px and
  1366 px with no failed request, console error or sideways scroll; on a phone the box keeps the
  map in place; roads, cameras, stations, passes (16) and rest areas (5) answer from the jobs
  (UDOT listed no plows on either box at 22:41Z).
- The suite was 1,780 tests in 112 suites at #527's head `a1f841a` (in a worktree, where only
  `iconNames` cannot run), and #526 adds one; CI green on every PR of the train.
- The launch sash ("Version 2!") is still up on both boxes; when it comes down is John's call
  (`public/js/launchBanner.js` lists the five things to delete).

## 2. What v2.3.0 is

- **#522 (Michael): each stretch on the roads map is a banded line** with a ring at each end;
  closed is red with white squares, no data a hollow grey line; the stretch chosen opens a box in
  place of the popup; the Legend's key is drawn with the lines' classes; the colours are the
  status tokens. The colours are still the blend (§4).
- **#527: on a phone the box takes the controls' place** above the map while open, so it covers
  none of the map (it covered the top 162 of 506 px at 390 px); the panel keeps its height, so
  the map does not move; Close returns focus to the line. Desktop is unchanged.
- **#523 (Michael): the corridor table's "Now" ranks by kind** in the homepage tile's order
  (`KIND_ORDER`, a copy of `ROAD_KINDS` held by a test), so both name the same stretch.
- **#524 (Michael): only the timed jobs ask UDOT.** A page view reads the copy the last run left
  (held a minute longer than the longest gap between runs); with none held it asks once, joined
  and at most once a minute. 56 requests an hour for the six road feeds whatever the traffic
  (45 to 105 before). A failed plow, pass or rest-area fetch is a failure, not an empty list.
- **#525 (Michael): the blend reads the forecast hour in progress**, a new run on the next
  request (by file time and size), the run's age on every request, and no run whose
  `init_time` cannot be read.
- **#526: the ozone page's LLM text follows the Clyfar run on screen** (`describes.clyfar`),
  ready for brc-ffion #5.

## 3. The v2.3.0 train: what is left

Done on 6 Dec, each merge on John's OK by number with its audit comment: #522 to #527 into
`dev`; `.dev` deployed and checked (§1); the strip #528 (squash, `baa5f91`); the promotion #529
(`Merge dev into ops: v2.3.0`, `28cc32b`); the lightweight tag `v2.3.0` and the published
release; John's deploy of basinwx.com at 22:39Z, checked (§1). Left, each John's OK by number:

1. **#531**, `ops` into `main` (merge commit `Merge ops into main: v2.3.0 release`). Prod is
   checked, so it is ready.
2. **#530**, the reopen at 2.3.1-dev (squash), then a `.dev` deploy so it reports 2.3.1-dev.
3. **Branch deletions, by name:** `fix/roads-stretch-box-phone` (#527),
   `fix/clyfar-llm-chart-run` (#526), `chore/strip-dev-2.3.0` (#528), and after their merges
   `chore/reopen-dev-2.3.1` (#530) and this file's `docs/handoff-dec06`. Michael's `fix/roads-*`
   and `feat/roads-tube-lines` branches are his.

## 4. What needs John

- **Ffion's text is on basinwx.com on a schedule,** not once: both boxes held
  `llm_forecast_ffion_20261206_1655Z.json` on 6 Dec, so the `.com` homepage shows the LLM
  block. Keep it, or have CHPC send Ffion to `.dev` only (brc-data-ops #5).
- **Michael's calls in v2.3.0, as built:** a plow's position up to 5 minutes old and a pass's
  readings up to 15 (#524); temperature and wind read up to an hour ahead of the clock (#525);
  the road popup's badge and camera-analysis lines dropped (#522).
- **What the road colours mean.** The palette is sound, also for red-green colour blindness
  (simulated: every pair apart), and closed and no data have shapes. But the map colours a road
  by the blend while the corridor table and the homepage tile read UDOT alone. All 30 agreed at
  about 21:50Z on 6 Dec; they part when the model tips the blend (3 of 30 on 5 Dec, through #484's
  0.1 mm rule). The cheap step is the box saying when and why the map departs from UDOT; the
  larger is the colour proposal on #337. Amber and green are light on a light map (2.2:1 and
  2.5:1 against white): if they read faint outdoors, a dark edge is the fix.
- **The roads issues.** #479: the page-view and empty-list boxes are done by #524 (and
  timeouts earlier); one bad record failing a whole feed and the status-email rate are left.
  #484: the hour now and the new run are done by #525; the thresholds (0.1 mm at or below
  0 °C is red; the nearest forecast point at any distance) and an age limit for a road report
  are left. #480, #483 and #485 to #490 as in the last handoff.
- **Rotating the UDOT key**; **the camera passwords** (Seth; #497's old description is still in
  its edit history until deleted in the GitHub UI); **#500** (the dead webcams link);
  **P32** (which chance of rain or snow to show); **#168** (the keep-window, about 66 MB a day
  a box); **#451** (SMTP values in `/srv/ubair-website/.env`).
- Still his from before: the 12 Nov test outlook on `.com` (#253); Rangely on the homepage map
  (`home: true` on `K4V0`); #311 in the GitHub UI; dark mode (#355); the funders list (#291);
  Derek's name on #317 and #291; #317's press assets; renaming the `v2.2.0` milestone.

## 5. The producers: what is next at CHPC

Unchanged from the 5 Dec handoff, one prompt per repo for an agent there:

| Repo | Ask |
|---|---|
| **brc-ffion** | Merge #4, then #5 (`clyfar.summary`; it holds #4, tested together). Pull the checkout the tabs run uses. With v2.3.0 on both boxes the ozone page shows the text only beside the Clyfar run it describes (#526) |
| **brc-data-ops** | Pull brc-tools with #101; write the Slurm job for `scripts/export_gefs_basin_precip.py` (12 to 15 minutes, never on a login node); schedule it per GEFS cycle to both hosts; send the website the cron line so a patch can set the product's `frequency`. On 6 Dec `.com` had no file of it and `.dev` one, 41 hours old |
| **brc-data-ops** | The 48-hour points cron under MDT starts before the 48th hour is on S3: fix before March |
| **brc-data-ops #5** | The Ffion trial, and how Ffion's files reach `.com` (§4) |
| **clyfar** | Pull the cron checkout so it carries #27 and confirm no `meteogram_*` PNG goes to either host. Then, John's call: stop the 62 heatmap PNGs a run (no page reads them; an export switch, Clyfar is frozen) |

Not urgent, in [`NWP-PRODUCER-HANDOFF-nov20.md`](NWP-PRODUCER-HANDOFF-nov20.md) §0: P4 (GEFS
files year-round before about March), P26, P21 to P24, the skipped `llm_outlooks` cycles.

## 6. Open

| Where | PR or branch | What | State |
|---|---|---|---|
| ubair-website | #531 `ops` → `main` | v2.3.0 into `main` | Staged; prod checked, ready |
| ubair-website | #530 `chore/reopen-dev-2.3.1` | Reopen `dev` at 2.3.1-dev | Staged |
| ubair-website | #451 `feat/outlook-email` | An outlook is emailed once, after a hold | Draft; worktree `~/worktrees/outlook-email` |
| ubair-website | #401 `quinten-changes` | Quinten's draft | Untouched; keep the branch and his authorship |
| brc-ffion | #5, #4, #2 | `clyfar.summary`; tabs wording; the outlook bundle | Open |
| brc-data-ops | #5 | Ffion trial | Open |

Local-only branches kept on purpose: `preview/theme` (#355) and
`rebased/feature/braxton-sports`. `theme.basinwx.dev` (port 3003) is idle.

## 7. The next 20 steps

1. Merge #531 (`ops` into `main`): prod is checked.
2. Merge #530 (reopen at 2.3.1-dev) and deploy `.dev`.
3. Delete the merged branches named in §3, by name.
4. Ffion on `.com`: keep it, or pin it to `.dev`.
5. brc-ffion: merge #4.
6. brc-ffion: merge #5.
7. CHPC pulls brc-ffion where the tabs run; the ozone page shows its text.
8. CHPC writes the GEFS precipitation Slurm job.
9. CHPC schedules it per GEFS cycle to both hosts.
10. The website sets the product's `frequency` from that cron line.
11. CHPC pulls clyfar #27; confirm no meteograms arrive.
12. John decides on stopping the 62 heatmap PNGs a run.
13. CHPC fixes the 48-hour points cron for MDT, before March.
14. Rotate the UDOT key (both `.env` files, then a clean restart of each app).
15. Seth changes the camera passwords; delete #497's old revision in the GitHub UI.
16. A date for the launch sash to come down.
17. Look at the Clyfar page again on a run with a real episode.
18. P32: which chance of rain or snow to show.
19. #500: the webcams link, and where the stills job runs.
20. #168: the keep-window for map files; rename the `v2.2.0` milestone.

## 8. Found but not fixed

- **#522 left two dead rules:** `.road-popup` (`roads.css`, `roads-page.css:251`) and
  `.color-box` (`roads.css`) match nothing.
- `npm audit` lists one critical, `cross-spawn`, a Windows-only injection: not reachable on
  either box. A `node-fetch` `buffer()` deprecation and an unset `FIRMS_MAP_KEY` warn on every
  start, as since April and May.
- From before: Rhiannon has no repo or spec; no job fetches RRFS (one file from 21 Nov on
  `.dev`); the town file has no precipitation type; `views/forecast_data.html` has no route;
  `/api/latest` answers `filename: null` for outlooks; the two 2024 sample outlooks say 2025;
  the outlook page loads its markdown script from a CDN with no fallback.
