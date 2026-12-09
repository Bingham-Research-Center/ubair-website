# Next Session Handoff — Dec 09

Where things stood at 00:55Z on 9 Dec 2026, for John and for an agent starting cold. Check
every line against `scripts/probe.py` and `gh pr list` before acting. Rules that last are in
`CLAUDE.md`; this file holds only where things stand and is replaced by the next
`*-HANDOFF-*.md`. It replaces `NEXT-SESSION-HANDOFF-dec08.md` (the v2.4.0 and v2.5.0 trains,
in git history).

**The v2.5.0 train is finished.** basinwx.com runs v2.5.0 since 00:04Z on 9 Dec, `main`
mirrors it, and `dev` is open again at 2.5.1-dev. Michael's roads PRs and John's interim
outlook PR can land. Nothing the aviation page's new parts read has arrived from a producer
yet, on either box: each part stays hidden until its file does.

## 1. Where things stand

| | Version | Commit |
|---|---|---|
| `ops` | 2.5.0, tag `v2.5.0`, GitHub release (8 Dec 21:56Z) | `14c2b87` (#569) |
| www.basinwx.com | 2.5.0, manifest 2.12.0 (`probe.py`: `release matches newest tag v2.5.0`) | `14c2b87`, started 9 Dec 00:04:43Z |
| `main` | v2.5.0, the same tree as `ops` | `e81d462` (#570, 9 Dec 00:11Z) |
| `dev` | 2.5.1-dev, manifest 2.12.0 | `7dc3063` (#571, 9 Dec 00:16Z), plus this file's PR |
| www.basinwx.dev | 2.4.1-dev, manifest 2.12.0: the code v2.5.0 was cut from | `ffc314e`, started 8 Dec 21:40Z |

- **Prod's deploy (John's OK, 9 Dec, run from Claude Code on the prod box):** `git pull
  --ff-only origin ops` (0ade1fe → 14c2b87, a fast-forward), `npm install` (up to date), the
  clean restart. Checked after: pm2 holds port 3000; no session variable in the app's
  environment (pm2's record and `/proc/<pid>/environ`, by name); `ingest.ready`; vendor
  assets served; `probe.py` `RESULT: ok`. Uploads went on through the restart (map_obs at
  00:01, 00:05, 00:10 and 00:15Z all 200).
- **Pages on prod were checked over HTTPS only** (prod has no browser): the homepage,
  `/aviation` in all three views, `/roads`, `/forecast_weather`, `/live_aq` and
  `/forecast_air_quality` (and its Forecasters view) answer 200, and so do all 107 local
  scripts, styles, images and module imports they pull in. The new aviation files' routes
  answer `filename: null` for products not yet sent, which the page reads as "no file" and
  hides. **A headless Chromium pass of basinwx.com from the dev box is still owed** (390 px
  and 1366 px; failed requests, console errors, sideways scroll). `.dev` had that pass on
  the same code at 21:40Z on 8 Dec.
- **`.dev` has not been redeployed since #571** (John has the commands, 00:45Z). Its code is v2.5.0's; a deploy at `7dc3063`
  or later changes only the version it reports (2.4.1-dev → 2.5.1-dev). On John's OK, from
  the dev box (the prod box has no route there).
- **The train, all on John's OK for each step by number:** #566, #568 (strip), #569
  (promotion), tag and release, prod's deploy, #570 (`ops` into `main`, merge commit),
  #571 (reopen, squash). Each merge has an audit comment.
- **Branches deleted on John's word (9 Dec):** `feat/aviation-airports`, `chore/strip-v2.5.0`,
  `chore/reopen-dev-2.5.1`. `parked/unfinished-pages` stays.
- **`/root/.env.ubair-backup-2026-12-08` on prod is gone** (shredded on John's OK, 9 Dec),
  after checking by name that the live `.env` holds every variable in it with the same value.
- **The suite: 2,051 tests in 131 suites, green** on #566's head (dev box, `iconNames`
  running). Not run again since: #568, #571 and this PR change versions and docs alone.
- `probe.py www.basinwx.com` now also lists `test_obs.json` under observations as not in the
  manifest: manifest 2.12.0 splits the directory by product (`map_obs`, `airport_wx`). The file dates
  from 19 Dec 2025: a leftover test file, John's to keep or delete.

## 2. What v2.5.0 shipped

| PR | What |
|---|---|
| #566 | **Aviation:** Vernal, Roosevelt, Rangely and Duchesne above the tabs, each with an FAA runway diagram and the category it reports; "U.S. Aviation" or "Metric". Public: now in words and the crosswind. Industry: NBM's chances of a low ceiling or low visibility. Forecasters: NBM, REFS and HRRR side by side, the METAR and Vernal's TAF, Rhiannon's summary, the tropopause. Manifest 2.12.0 declares every file it reads |

v2.4.0's list is in `NEXT-SESSION-HANDOFF-dec08.md` (git history).

## 3. Open pull requests

| PR | Who | What | State |
|---|---|---|---|
| #557 `fix/roads-incident-popup` | Michael | A closure drawn on top; popups clear of the controls, UDOT's text whole | Ready; not reviewed |
| #564 `fix/roads-forecast-on-the-road` | Michael | The forecast's line follows US-40 | Ready; not reviewed |
| #567 `fix/roads-forecast-hours-ahead` | Michael | The map's forecast hours are hours still ahead | Draft |
| #565 `feat/outlook-interim` | John | An Interim Update outlook kind, website only | Ready; not reviewed |
| #451 `feat/outlook-email` | John | An outlook emailed once, after a hold | Draft, set aside 8 Dec |
| #401 `quinten-changes` | Quinten | His draft | Nothing left to land; tell Quinten before closing |

Michael's three touch `/roads`, and #564 and #567 both change `HRRRForecastModel.js` and
`HRRRRoadForecast.js`: check them pairwise with `git merge-tree --write-tree` (exit code)
before merging any, and branch nothing from their heads.

## 4. John's decisions of 9 Dec

- **Metric wind (#552):** km/h only for road things; m/s for weather. U.S. is mph
  everywhere. In `CLAUDE.md` ("How amounts are shown"). This unblocks #552 part 2.
- **Rhiannon writes every three hours** (#551, P3), accepting that her text shows about one
  hour in three. In `docs/features/AVIATION-PAGE.md` and the producer handoff §0.

## 5. What needs John

- **#539 on a phone** (easy): on basinwx.com or `.dev`, open `/roads`, press "HRRR
  forecast", go to another page, press back. The hour buttons should still work.
- **`.dev` at 2.5.1-dev** (§1), and the browser pass of basinwx.com from the dev box.
- **Michael's PRs** (§3): review, then each merge on its own OK by number.
- **Set aside, still John's:** #451 (is the email wanted this season, and whose SMTP server)
  and #401.
- **Carried from 6 Dec, not rechecked:** Ffion's text on basinwx.com on a schedule (keep it,
  or `.dev` only); what the road colours mean (#337); rotating the UDOT key; the camera
  passwords (Seth); #500 (the webcams link); P32 (which chance of rain or snow to show); #168
  (the keep-window); when the launch sash comes down (`public/js/launchBanner.js`); the
  12 Nov test outlook on `.com` (#253); Rangely on the homepage map; #311 in the GitHub UI;
  dark mode (#355); the funders list (#291).

## 6. The producers

Every ask and its state is `NWP-PRODUCER-HANDOFF-nov20.md` §0; the airports are §12.

- **The airport files (P33 to P38):** the gate for basinwx.com (brc-data-ops row O27,
  "once www.basinwx.com reports manifest 2.12.0") opened at 00:04Z on 9 Dec. Said so on
  brc-data-ops #14 and brc-tools #106 at 00:10Z. The order stands: each file to `.dev`
  first, once right, then both hosts; each crontab line on John's OK. As of 00:55Z neither
  box has any of the six (`probe.py`: `no_data` for `airport_wx`, `nbm_airports`,
  `refs_airports` and the K74V, K4V0 and KU69 crosswinds).
- **The tropopause on basinwx.com:** `brc-adsb-buffer` #3 (the hub posts to `.dev`, then
  `.com`) merged at 20:25Z on 8 Dec, and the 18Z file reached basinwx.com by hand at 20:20Z. The hub's
  four runs start at 01:00, 06:25, 12:30 and 18:30 UTC, so **the first scheduled send to both
  boxes is the 00Z analysis, after 01:00Z on 9 Dec.** At 00:55Z both boxes still had the 18Z
  file, and prod's upload log had no `aircraft` attempt or refusal since midnight. Check
  `/api/latest/aircraft?prefix=aircraft_tropopause_kvel_` on both: each should name
  `aircraft_tropopause_kvel_20261209_0000Z.json`. If only `.dev` has it, read
  `~/adsb-data/website-tropopause.log` on the hub (a 403 means prod's `.env` lost the hub; a
  401, that the hub's key is not prod's).
- **Ffion's daily discussion PDF** and **Rhiannon's file** (now every three hours): as in the
  dec08 handoff §5; both boxes read both.
- **brc-data-ops:** the GEFS basin-precip Slurm job (`gefs_precip` reads `unscheduled`), and
  the 48-hour points cron under MDT (before March).
- **clyfar:** stop the meteogram PNGs (clyfar #27), then John's call on the heatmap PNGs.

## 7. Next steps

1. **The browser pass of basinwx.com** from the dev box (§1), and `.dev` at 2.5.1-dev.
2. **Michael's roads PRs** (§3), pairwise `merge-tree` first.
3. **#552, part 2** (important; unblocked by §4): the switch on `/forecast_weather`, Public
   and Industry: tiles and table, chart axes and readouts, map layers and keys, with wind in
   m/s on Metric.
4. **#552, part 3:** the homepage tiles and town temperatures. The lights' sentences carry
   °F and mph from the server (`server/statusLights.js`): a design of its own. Road tiles
   take km/h on Metric.
5. **#555's numbers into `docs/DEPLOYMENT.md` §12** (easy): 30 requests a second apart on
   `.dev` gave two builds (205 and 105 ms) and 28 held answers at a median of 15 ms. Prod
   runs the fix since v2.4.0, so its own numbers can be taken.
6. **Dead rules** left by #522: `.road-popup` and `.color-box` in `roads.css` and
   `roads-page.css` match nothing (#489; easy).
