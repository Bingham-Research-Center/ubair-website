# Next Session Handoff — Dec 08

Where things stood at 21:50Z on 8 Dec 2026, for John and for an agent starting cold. Check
every line against `scripts/probe.py` and `gh pr list` before acting. Rules that last are in
`CLAUDE.md`; this file holds only where things stand and is replaced by the next
`*-HANDOFF-*.md`. It replaces `NEXT-SESSION-HANDOFF-dec06.md` (the v2.3.0 train, in git
history).

**v2.5.0 is being released.** It is one PR, #566: the aviation page's four airports, flight
categories and three forecasts, in views that share no part (`docs/features/AVIATION-PAGE.md`;
manifest 2.12.0). It merged on John's OK, `.dev` runs it since 21:40Z, and this file's PR is
the strip. The producers' files it reads are asked for (P33 to P38, `NWP-PRODUCER-HANDOFF-nov20.md`
§12) and not yet sent, so each forecast part stays hidden or says so. v2.4.0 stays on
basinwx.com until John deploys v2.5.0. The tropopause file's move to basinwx.com still waits
on the hub's sender (`brc-adsb-buffer` #3; §5, §6).

## 1. Where things stand

| | Version | Commit |
|---|---|---|
| `ops` | 2.4.0, tag `v2.4.0`, GitHub release | `0ade1fe` (#560, 8 Dec) |
| www.basinwx.com | 2.4.0, manifest 2.11.2 (`probe.py`: `release matches newest tag v2.4.0`) | `0ade1fe`, started 8 Dec 19:28Z |
| `main` | v2.4.0, the same tree as `ops` | `9f2b9f6` (#561, 8 Dec) |
| `dev` | 2.5.0 once this strip PR merges (2.4.1-dev before it), manifest 2.12.0 | `ffc314e` (#566), plus this PR |
| www.basinwx.dev | 2.4.1-dev, manifest 2.12.0: the tree v2.5.0 is cut from | `ffc314e`, started 8 Dec 21:40Z |

- **The v2.5.0 train, each step on John's OK by number:** #566 merged, `.dev` deployed and
  checked at 21:40Z (`probe.py` ok; `/aviation` in every view at Vernal, Roosevelt and
  Duchesne, and the homepage, `/forecast_weather`, `/live_aq`, `/roads` and
  `/forecast_air_quality`, in headless Chromium: no failed request, console error or sideways
  scroll). Next: this strip, the promotion (`dev` into `ops`), the tag and release, John's
  deploy of prod, `ops` into `main`, the reopen at 2.5.1-dev. Between this strip and the
  reopen nothing else merges into `dev`: #557, #564 and #565 wait for 2.5.1-dev.
- **The suite: 2,051 tests in 131 suites, green** on #566's head, on the dev box with
  `iconNames` running.
- **The producers (v2.5.0):** brc-tools #106 (tasks A1 to A11 in `WISHLIST-TASKS.md`) and
  brc-data-ops #14 (cron rows O22 to O28) merged on John's OK. Every new file goes to
  basinwx.dev first, and to basinwx.com once `probe.py` shows manifest 2.12.0 there.
  `probe.py` warns `no_data` for the six new products until they arrive.
- **v2.4.0's train, all on 8 Dec:** #558 (strip), #560
  (promotion), tag and release at 16:44Z, John's deploy of prod at 19:28Z, #561 (`ops` into
  `main`), #562 (reopen).
- **Prod's deploy was checked from both sides.** On the box: pm2 holds port 3000, no session
  variable in the app's environment, the release's scripts match git. From the dev box:
  `probe.py` ok; in headless Chromium at 390 px and 1366 px the homepage, `/live_aq`,
  `/roads`, and `/forecast_weather`, `/aviation` and `/forecast_air_quality` in their views,
  with no failed request, console error or sideways scroll.
- **`.dev` is deployed straight after this file's PR merges, on John's OK of 8 Dec.**
  `probe.py` then reports 2.4.1-dev, manifest 2.11.3 and #563's merge commit. If it still
  says 2.4.0-dev at `bd5df56`, the deploy did not happen: ask John before doing it. Nothing a
  visitor sees changes with it: `.dev` already ran v2.4.0's code.
- **Prod's `.env` has `UPLOAD_ALLOWED_HOSTS=.chpc.utah.edu,brc-adsb-hub`** since that deploy.
  Checked at 19:35Z from the dev box: a POST as `brc-adsb-hub` to a made-up dataType answers
  400 (allowed), as `localhost` 403. Those two lines are in prod's refused log.
- **No `aircraft` file is on basinwx.com yet,** so `probe.py` warns `aircraft missing` there
  and `/aviation` hides the tropopause part. It waits for the hub (§5).
- **The suite: 1,998 tests in 126 suites, green** on `dev` at `83bc27c`; nothing but docs,
  the manifest's notes and `package.json` has changed since. This file's PR ran 125 suites
  green in a worktree, where `iconNames` cannot run.
- `main` and `ops` are the same tree. `ops` is "ahead" of `dev`, and `main` of `ops`, by the
  release merge commits alone, one more each release.
- `theme.basinwx.dev` (port 3003) is idle (502).

## 2. What v2.5.0 ships

| PR | What |
|---|---|
| #566 | **Aviation:** Vernal, Roosevelt, Rangely and Duchesne above the tabs, each with an FAA runway diagram (Detailed adds the wind) and the category it reports; U.S. Aviation or Metric units. Public: now in words and the crosswind. Industry: NBM's chances of a low ceiling or low visibility, hour by hour, over the wind. Forecasters: NBM, REFS and HRRR side by side for one threshold, the METAR and Vernal's TAF, Rhiannon's summary, the tropopause. Manifest 2.12.0 declares every file it reads |

## 2. What v2.4.0 shipped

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
| #555 | Roads: `/api/road-weather` sends one built answer for 15 seconds (#540, fix 3; Michael) |
| #556 | **Units (#552, part 1):** one stored choice shared by the three switches; a station popup on the two maps gives snow depth as one amount |
| #550 | Clyfar page: the daily 12Z ozone discussion as a PDF link, Forecasters only; the page asks `/api/latest` for one name per link (the route takes `?ext=`) and no longer lists the folder. Manifest 2.11.0 |
| #551 | Aviation: Rhiannon's summary beside the runway chart, Forecasters only, shown only beside the run it describes; Public and Industry do not ask for the LLM file. Manifest 2.11.1 |
| #535, #549 | Docs: what a surge of visitors costs prod (#540); `CLAUDE.md` trimmed |

- **Not yet confirmed on a real phone:** #539's return by the back button. Headless Chromium
  keeps no page for the back button, so the return was sent by hand (§6, step 2).
- **The tropopause part shows on `.dev` since 05:00Z on 8 Dec,** when the hub's first file
  arrived. It shows on `.com` once the hub sends there (§5).
- **Two more parts wait for a producer's file,** hidden until it arrives: the discussion PDF
  (#550) and Rhiannon's summary (#551). Each was checked in a browser with a made-up file
  that never left the preview. §5 has what to tell the producers.
- **Both boxes run manifest 2.11.2.** 2.11.3 (this file's PR) changes notes only: who sends
  the tropopause file, and where.

## 3. Open pull requests

**Merged on 8 Dec, each on John's OK for that PR by number, with an audit comment:** #548,
#536, #537, #539, #545, #546, #547 and #553 in the first batch; then #550, #556, #555, #551
and #554 (this file). The last five were merged together on the dev box first (1,998 tests
green) and ran on `theme.basinwx.dev`: at 390 px and 1366 px the homepage, `/live_aq`,
`/roads`, `/aviation` and `/forecast_air_quality` in all three views, and
`/forecast_weather`, loaded with no failed request, console error or sideways scroll.

**Then the train:** #558, #560, #561 and #562 (§1), and #559 before it (the hub's schedule as
manifest 2.11.2).

**#563 (this file's PR)** merged on John's OK: the tropopause decision in the docs and
manifest 2.11.3, `CLAUDE.md` made terser, the README rewritten for a junior developer.

**Open:**

| PR | What | State |
|---|---|---|
| `brc-adsb-buffer` #3 | The hub's sender posts to `.dev`, then `.com` | **Open at 20:15Z, and no hub upload had reached basinwx.com.** John ran the steps on the Linode at about 20:00Z; from outside nothing showed they finished. Only its website tests ran on the dev box (3 passed): the full suite runs on the Linode |
| #557 `fix/roads-incident-popup` | Michael: a closure drawn on top, popups clear of the controls | His draft; not reviewed |

**Set aside by John on 8 Dec, still open:**

| PR | What | State |
|---|---|---|
| #451 `feat/outlook-email` | An outlook is emailed once, after a hold | Draft, 150+ commits behind. Worktree `~/worktrees/outlook-email` |
| #401 `quinten-changes` | Quinten's draft | Nothing left to land (his 24 Nov note). Keep the branch and his authorship |

Other repos (8 Dec, not rechecked since 01:00Z): brc-ffion #2 (the outlook bundle);
brc-data-ops #12 (draft: one reviewed dev-only aviation issue); clyfar #29 (draft: standalone
Ffion on current Clyfar), and the older #17, #18, #25, #26.

## 4. What needs John

- **The hub's step** (§6, step 1): `brc-adsb-buffer` #3 on the Linode, then the first file
  to basinwx.com.
- **#539 on a phone** (§6, step 2).
- **Which metric wind unit** (#552): on Metric the two AQ maps print m/s and `/roads` prints
  km/h. Part 2 of the switch needs one answer.
- **How often Rhiannon writes** (#551): her summary shows only beside the run it describes,
  and the runway run changes every hour. Written every three hours it would show for about
  one hour in three (§5).
- **Branches:** on John's word of 8 Dec, `chore/reopen-dev-2.4.1`, `docs/tropopause-to-prod`
  and the eight merged `fix/roads-*` branches are deleted after this PR merges.
  `fix/roads-incident-popup` stays: it is the head of Michael's open #557.
- **On prod, `/root/.env.ubair-backup-2026-12-08` holds the secrets.** John said on 8 Dec he
  would delete it; that cannot be seen from the dev box.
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
| **The ADS-B hub** (`brc-adsb-buffer`, the Linode `brc-linode-dev`) | **Send to basinwx.com too** (John, 8 Dec). Its files have reached `.dev` since 05:00Z on 8 Dec, four a day. In a Linode worktree run `uv run pytest` on `brc-adsb-buffer` #3, merge it, pull `main` between jobs, then send the newest file to production alone: `.venv/bin/python -m adsb_buffer.ops.website send <file> --host www.basinwx.com` (the steps are in that repo's `docs/handoffs/2026-12-08-website-tropopause-production.md`) | Now: basinwx.com runs v2.4.0 and allows `brc-adsb-hub` | The send prints `HTTP 200 success=true`; `probe.py www.basinwx.com` reads `aircraft` fresh; `/aviation?view=forecasters` on basinwx.com shows "Tropopause over Vernal"; after the next analysis `~/adsb-data/website-tropopause.log` has two HTTP 200 lines |
| **Ffion** (`brc-ffion`, with the Clyfar job) | Send the daily discussion as `LLM-DISCUSSION-YYYYMMDD_1200Z.pdf` to `/api/upload/llm_outlooks` on both hosts, one a day, stamped `_1200Z` only. Nothing changes for `LLM-OUTLOOK-…` | Now: `.dev` reads it since 04:52Z on 8 Dec. basinwx.com is safe at any time, but links it only after v2.4.0 | `curl -s "https://www.basinwx.dev/api/latest/llm_outlooks?prefix=LLM-DISCUSSION-&ext=.pdf"` names it; the Forecasters view of `/forecast_air_quality` shows "Daily ozone discussion (PDF)" above "Run by run" |
| **Rhiannon** (P3; no repo yet) | Write an `llm_forecast/1` file with persona `rhiannon` and the `expert` tier of `aviation.summary`. Set `describes.hrrr` to the `init_time` of the `forecast_hrrr_kvel_crosswind_*` file the text was written from, and write again when a new run lands: the page shows the text only beside that run | Now: `.dev` reads it since 04:52Z on 8 Dec. First file to `.dev` only | `curl -s https://www.basinwx.dev/api/llm-forecasts/latest` has a `rhiannon` file; `/aviation?view=forecasters` shows the block under the chart |
| **brc-data-ops** | Schedule the Slurm job for `scripts/export_gefs_basin_precip.py` per GEFS cycle to both hosts, and send its cron line to the website (`gefs_precip` reads `unscheduled` on both boxes) | Any time | `probe.py`: `gefs_precip` fresh |
| **brc-data-ops** | The 48-hour points cron under MDT starts before the 48th hour is on S3 | Before March | — |
| **clyfar** | Stop the five meteogram PNGs a run (clyfar #27, waiting on John), then John's call on the 62 heatmap PNGs a run that no page reads | Any time | `probe.py` uploads list shows no `meteogram_*` |

- **Nothing is needed from CHPC for v2.4.0 itself.** Every file it reads already arrives.
- Carried from 6 Dec, not rechecked, not urgent: P4 (GEFS files outside ozone season, before
  March), P26, P21 to P24.

## 6. Next steps: easy or important

1. **The tropopause on basinwx.com** (important; the hub's row in §5). First ask
   `probe.py www.basinwx.com`: if `aircraft` is fresh it is done. If not, look at
   `brc-adsb-buffer` #3: while it is open the hub still sends to `.dev` alone, and a `send
   --host` there fails before it sends anything (the old sender has no such option). A 403
   from the new sender means prod's `.env` lost the hub; a 401, that the hub's key is not
   prod's.
2. **#539 on a phone** (easy): on basinwx.dev open `/roads`, press "HRRR forecast", go to
   another page, press back. The hour buttons should still work.
3. **#555's numbers into `docs/DEPLOYMENT.md` §12** (easy). Timed on `.dev` on 8 Dec: 30
   requests a second apart gave two builds (205 and 105 ms) and 28 held answers at a median
   of 15 ms. §12 still has its estimate; prod runs v2.4.0 now, so its own numbers can be
   taken. The README's "Server resources" names the fixes still open (#540).
4. **#552, part 2** (important): the switch on `/forecast_weather`, Public and Industry: the
   town tiles and table, the chart axes and readouts, the map layers and keys. Needs John's
   metric wind unit first (§4).
5. **#552, part 3:** the homepage tiles and town temperatures. The lights' sentences are
   written on the server with °F and mph in them (`server/statusLights.js`), so the answer
   has to carry both or carry numbers apart from words: a design of its own.
6. **Tell the producers** (§5): Ffion and Rhiannon can be told now; both boxes read their
   files.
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
