# Next Session Handoff — Dec 08

Where things stood at 05:30Z on 8 Dec 2026, for John and for an agent starting cold. Check
every line against `scripts/probe.py` and `gh pr list` before acting. Rules that last are in
`CLAUDE.md`; this file holds only where things stand and is replaced by the next
`*-HANDOFF-*.md`. It replaces `NEXT-SESSION-HANDOFF-dec06.md` (the v2.3.0 train, in git
history).

**v2.3.0 is on basinwx.com and its train is finished. `dev` holds the next release, v2.4.0:
the aviation page's three views, the shorter homepage, and eight roads fixes merged on 8 Dec.
All of that runs on basinwx.dev. Four more PRs are checked and staged (§3); each waits for
John's OK by number. Nothing of v2.4.0 is on `ops` yet: the release is John's to call (§6).**

## 1. Where things stand

| | Version | Commit |
|---|---|---|
| `ops` | 2.3.0, tag `v2.3.0` | `28cc32b` (#529, 6 Dec) |
| www.basinwx.com | 2.3.0, manifest 2.9.0 (`probe.py`: `release matches newest tag v2.3.0`) | `28cc32b`, started 6 Dec 22:39Z |
| `main` | v2.3.0, the same tree as `ops` | `ff99f01` (#531, 6 Dec) |
| `dev` | 2.4.0-dev once this file's PR merges (2.3.1-dev before it) | `1f9a30c` (#553), plus this PR |
| www.basinwx.dev | 2.3.1-dev, manifest 2.10.0 | `1f9a30c`, started 8 Dec 04:41Z |

- **`.dev` runs `dev` as it is: `1f9a30c`.** It was deployed there at 00:36Z with `npm install`
  and the clean restart, and checked: `probe.py` ok; the homepage, `/live_aq`, `/roads`,
  `/aviation` (Public and Forecasters) and `/forecast_air_quality` at 390 px and 1366 px with
  no failed request, console error or sideways scroll. It reports 2.3.1-dev until the next
  deploy after this PR.
- **It was restarted at 04:41Z by John's other session, not by a deploy:** `brc-adsb-hub`
  was added to `UPLOAD_ALLOWED_HOSTS` in the dev box's `.env` for the hub's first `aircraft`
  upload (§5). The upload log shows that session's two checks at 04:41Z, both refused as
  intended (a 403 from `localhost`, a 400 for an unknown dataType).
- **The suite on `dev` at `1f9a30c`: 1,969 tests in 123 suites, green** (`npm test` on the
  dev box, in the live checkout, where `iconNames` can run).
- **The next release is 2.4.0, not 2.3.1:** `dev` holds new features (§2), and each release
  with a feature has been a minor one.
- `main` and `ops` are the same tree. `ops` is 22 commits "ahead" of `dev` and `main` 20
  ahead of `ops`: those are the release merge commits, one more each release, and nothing else.
- **`theme.basinwx.dev` (port 3003) runs a trial merge of everything staged** (§3), so John
  can look before he says yes. It is a local merge commit, pushed nowhere. Take it down once
  `.dev` carries the PRs (`docs/howto/preview-a-branch.md`; its `public/api/static` is a real
  folder of links, so remove it with `rm -r`, not `rm`).

## 2. What `dev` holds for v2.4.0

| PR | What |
|---|---|
| #541, #542 | **Aviation:** the three views; the crosswind as a hand-built line chart with a second panel for the wind itself; the tropopause over Vernal for Forecasters, full screen and sideways on a phone |
| #544 | **Homepage:** a shorter dashboard; the quiet level (no colour for "checked, nothing found", green for Roads now alone); the temperature now in eight towns; temperature, wind and hazard shapes on the map |
| #533 | Roads: the map redraws every five minutes, and a hidden tab asks for nothing |
| #536 | Roads: a popup opens in the units the switch is on; no "-0°C"; the page loads with storage blocked; the experimental toggle is gone; `/api/road-weather` 454 → 329 kB |
| #537 | Roads: the map waits for its box to have a size |
| #539 | Roads: the forecast works after the back button; forecast popups fit a phone; no "Invalid Date" |
| #545 | Roads: the camera tour starts when the cameras arrive, and waits in a hidden tab |
| #546 | Roads: an advisory card says where the work is; "delays.Use" is no longer a link |
| #547 | Roads: a station reading stamped ahead of the clock stays out until the station sends another (#543) |
| #548 | Roads: a forecast file that cannot be read no longer leaves the run before it held (a test that failed 3 runs in 10 on the dev box) |
| #553 | Every units switch says "U.S." and "Metric" (`/roads`, the homepage map, `/live_aq`) |
| #535, #549 | Docs: what a surge of visitors costs prod (#540); `CLAUDE.md` trimmed |

- **Not yet confirmed on a real phone:** #539's return by the back button. Headless Chromium
  keeps no page for the back button, so the return was sent by hand (§6, step 2).
- **The tropopause part shows on neither box.** It waits for the hub's first `aircraft`
  upload (§5): `probe.py` warns `aircraft missing` on both. It stays hidden until then.
- **Manifest 2.10.0** (the first aircraft product, `tropopause_kvel`) is on `dev` only.

## 3. Open pull requests

**Staged, in merge order.** John said on 8 Dec to merge what looked right, but a merge needs
his OK for each PR by number, so none of these is merged. All five were merged together on
the dev box first: **1,998 tests in 126 suites, green**, and that trial merge is what
`theme.basinwx.dev` runs. There, at 390 px and 1366 px, the homepage, `/live_aq`, `/roads`,
`/aviation` and `/forecast_air_quality` in all three views, and `/forecast_weather`, loaded
with no failed request, console error or sideways scroll. Each PR merges cleanly with `dev`
and with each of the others (`git merge-tree`, by exit code).

| Order | PR | What | State |
|---|---|---|---|
| 1 | #550 `review/ffion-discussion-slot` | The daily 12Z ozone discussion as a Forecasters-only PDF link on the Clyfar page | Ready. Manifest 2.11.0 declares the file; the page asks `/api/latest` for one name per link (the route now takes `?ext=`) and no longer lists the folder; checked with a made-up PDF |
| 2 | #551 `trial/rhiannon-forecasters` | Rhiannon's KVEL summary beside the runway chart, Forecasters only | Ready, with one step after #550: its manifest note (2.11.1) is added then, because both PRs write the top of the changelog. Public and Industry no longer ask for the LLM file; checked with a made-up file |
| 3 | #556 `feat/units-one-choice` | #552, part 1: one stored units choice shared by the three switches; a popup's snow depth as one amount | Ready |
| 4 | #555 `fix/roads-held-answer` (Michael) | `/api/road-weather` sends one built answer for 15 seconds (#540, fix 3) | Draft, reviewed with nothing to change. Its real timing is measured on `.dev` after a deploy |
| 5 | this one | Handoff, and `dev` at 2.4.0-dev | Last, so this file is true when it lands |

Then, each on John's word: **deploy `.dev`**, look at it, and **the strip PR for v2.4.0**
(not opened: it is branched from `dev` after this PR).

**Set aside by John on 8 Dec, still open:**

| PR | What | State |
|---|---|---|
| #451 `feat/outlook-email` | An outlook is emailed once, after a hold | Draft, 150+ commits behind. Worktree `~/worktrees/outlook-email` |
| #401 `quinten-changes` | Quinten's draft | Nothing left to land (his 24 Nov note). Keep the branch and his authorship |

Other repos (8 Dec, not rechecked since 01:00Z): brc-ffion #2 (the outlook bundle);
brc-data-ops #12 (draft: one reviewed dev-only aviation issue); clyfar #29 (draft: standalone
Ffion on current Clyfar), and the older #17, #18, #25, #26.

## 4. What needs John

- **The five OKs in §3**, then a `.dev` deploy, then the release (§6, step 1).
- **#539 on a phone** (§6, step 2).
- **Which metric wind unit** (#552): on Metric the two AQ maps print m/s and `/roads` prints
  km/h. Part 2 of the switch needs one answer.
- **How often Rhiannon writes** (#551): her summary shows only beside the run it describes,
  and the runway run changes every hour. Written every three hours it would show for about
  one hour in three (§5).
- **Branches to delete, each by name:** `fix/roads-units-us-label` (#553, merged). After
  their merges: `review/ffion-discussion-slot`, `trial/rhiannon-forecasters`,
  `feat/units-one-choice`, `docs/handoff-dec08`. Michael's `fix/roads-*` branches are his.
- **Set aside on 8 Dec, still John's:** #451 (is the email wanted this season, and whose SMTP
  server) and #401 (tell Quinten before it is closed).
- **Carried from 6 Dec, not rechecked:** Ffion's text is on basinwx.com on a schedule (keep
  it, or send Ffion to `.dev` only); what the road colours mean (the map colours by the blend,
  the table and the tile by UDOT alone; #337); rotating the UDOT key; the camera passwords
  (Seth); #500 (the webcams link); P32 (which chance of rain or snow to show); #168 (the
  keep-window); when the launch sash comes down (`public/js/launchBanner.js`); the 12 Nov
  test outlook on `.com` (#253); Rangely on the homepage map; #311 in the GitHub UI; dark mode
  (#355); the funders list (#291).

## 5. The producers: what to tell CHPC and the hub

Every ask and its state is `NWP-PRODUCER-HANDOFF-nov20.md` §0. These are the ones that move
something now. **The website moves first:** a row marked "after" is not sent before then.

| Who | Say this | When | How to see it worked |
|---|---|---|---|
| **The ADS-B hub** (`brc-adsb-buffer`) | Send the first `aircraft_tropopause_kvel_YYYYMMDD_HHMMZ.json` to `https://www.basinwx.dev/api/upload/aircraft`, **`.dev` only**, with the CHPC upload key and the header `x-client-hostname: brc-adsb-hub` (a hub that says `localhost` is refused) | Now: `.dev` reads it, and `brc-adsb-hub` has been allowed there since 04:41Z on 8 Dec | `probe.py` stops warning `aircraft missing` on `.dev`; `curl -s "https://www.basinwx.dev/api/latest/aircraft?prefix=aircraft_tropopause_kvel_"` names the file; `/aviation?view=forecasters` shows "Tropopause over Vernal" |
| The hub, next | Put the job on its schedule (00, 06, 12 and 18Z analyses) and send the cron line to the website, so the manifest can give the product a `frequency`. Sending to basinwx.com is John's decision, not a side effect | After the first file is seen on the page | Four files a day in the upload log |
| **Ffion** (`brc-ffion`, with the Clyfar job) | Send the daily discussion as `LLM-DISCUSSION-YYYYMMDD_1200Z.pdf` to `/api/upload/llm_outlooks` on both hosts, one a day, stamped `_1200Z` only. Nothing changes for `LLM-OUTLOOK-…` | After #550 is deployed on `.dev`. basinwx.com is safe at any time, but links it only after v2.4.0 | `curl -s "https://www.basinwx.dev/api/latest/llm_outlooks?prefix=LLM-DISCUSSION-&ext=.pdf"` names it; the Forecasters view of `/forecast_air_quality` shows "Daily ozone discussion (PDF)" above "Run by run" |
| **Rhiannon** (P3; no repo yet) | Write an `llm_forecast/1` file with persona `rhiannon` and the `expert` tier of `aviation.summary`. Set `describes.hrrr` to the `init_time` of the `forecast_hrrr_kvel_crosswind_*` file the text was written from, and write again when a new run lands: the page shows the text only beside that run | After #551 is deployed on `.dev`; first file to `.dev` only | `curl -s https://www.basinwx.dev/api/llm-forecasts/latest` has a `rhiannon` file; `/aviation?view=forecasters` shows the block under the chart |
| **brc-data-ops** | Schedule the Slurm job for `scripts/export_gefs_basin_precip.py` per GEFS cycle to both hosts, and send its cron line to the website (`gefs_precip` reads `unscheduled` on both boxes) | Any time | `probe.py`: `gefs_precip` fresh |
| **brc-data-ops** | The 48-hour points cron under MDT starts before the 48th hour is on S3 | Before March | — |
| **clyfar** | Stop the five meteogram PNGs a run (clyfar #27, waiting on John), then John's call on the 62 heatmap PNGs a run that no page reads | Any time | `probe.py` uploads list shows no `meteogram_*` |

- **Nothing is needed from CHPC for v2.4.0 itself.** Every file it reads already arrives.
- Carried from 6 Dec, not rechecked, not urgent: P4 (GEFS files outside ozone season, before
  March), P26, P21 to P24.

## 6. Next steps: easy or important

1. **Release v2.4.0** (important), once §3 is merged and `.dev` has been looked at: the strip
   PR, the promotion PR (`dev` into `ops`), the tag and the GitHub release, John's deploy of
   prod, `ops` into `main`, the reopen at 2.4.1-dev. Each merge is John's OK by number.
   Re-read `git log origin/ops..origin/dev` first.
2. **#539 on a phone** (easy): on basinwx.dev open `/roads`, press "HRRR forecast", go to
   another page, press back. The hour buttons should still work.
3. **After the `.dev` deploy** (easy): time #555 with 30 requests to `/api/road-weather` a
   second apart (two should be slow), and take down the `theme.basinwx.dev` preview.
4. **#552, part 2** (important): the switch on `/forecast_weather`, Public and Industry: the
   town tiles and table, the chart axes and readouts, the map layers and keys. Needs John's
   metric wind unit first (§4).
5. **#552, part 3:** the homepage tiles and town temperatures. The lights' sentences are
   written on the server with °F and mph in them (`server/statusLights.js`), so the answer
   has to carry both or carry numbers apart from words: a design of its own.
6. **Tell the producers** (§5): the hub now; Ffion and Rhiannon after the deploy.
7. **Dead rules** left by #522: `.road-popup` and `.color-box` in `roads.css` and
   `roads-page.css` match nothing (#489; easy).
8. **`RoadWeatherMap.js` is 1,835 lines** with 63 inline styles and about 50 raw colours; six
   PRs in two days edited it. Moving the popup builders to their own module is the natural
   cut (#488, #489).
9. **#538:** the one-week time series Seth asked for (important to him; needs a product from
   CHPC first, as the issue says).
10. **#537 left two endless 100 ms waits** for one thing (the map having a size): one
    "map ready" callback would do. No visitor meets it today.

Done on 8 Dec and not in this list any more: milestone `v2.2.0` is now **"Next release"**, so
its name stops going stale (29 open issues; rename it back in one click if a version number
is wanted); #485 and #487 have their finished boxes ticked, with a note of what is left.

## 7. Found but not fixed

- `npm audit` lists one critical, `cross-spawn`, a Windows-only injection: not reachable on
  either box. A `node-fetch` `buffer()` deprecation and an unset `FIRMS_MAP_KEY` warn on every
  start.
- A comment that cites an issue as a hash and three digits in a script under `public/js`
  reads as a colour to `styleRatchet.test.js` (met in #553): write "issue 552".
- The homepage map's units switch is a `div` with two labels, not a button a keyboard can
  reach; `/live_aq`'s is a proper switch. Met in #556, not changed there.
- On Metric the homepage map's key reads "Wind of 10 mph or more, in m/s".
- From before, not rechecked: no job fetches RRFS; the town file has no precipitation type;
  `views/forecast_data.html` has no route; the two 2024 sample outlooks say 2025; the outlook
  page loads its markdown script from a CDN with no fallback.
