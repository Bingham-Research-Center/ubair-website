# Next Session Handoff — Dec 08

Where things stood at 01:00Z on 8 Dec 2026, for John and for an agent starting cold. Check
every line against `scripts/probe.py` and `gh pr list` before acting. Rules that last are in
`CLAUDE.md`; this file holds only where things stand and is replaced by the next
`*-HANDOFF-*.md`. It replaces `NEXT-SESSION-HANDOFF-dec06.md` (the v2.3.0 train, in git
history).

**v2.3.0 is on basinwx.com and its train is finished. `dev` holds the next release, v2.4.0:
the aviation page's three views, the shorter homepage, and eight roads fixes merged on 8 Dec.
All of it runs on basinwx.dev. Nothing of it is on `ops` yet: the release is John's to call
(§6, step 1).**

## 1. Where things stand

| | Version | Commit |
|---|---|---|
| `ops` | 2.3.0, tag `v2.3.0` | `28cc32b` (#529, 6 Dec) |
| www.basinwx.com | 2.3.0, manifest 2.9.0 (`probe.py`: `release matches newest tag v2.3.0`) | `28cc32b`, started 6 Dec 22:39Z |
| `main` | v2.3.0, the same tree as `ops` | `ff99f01` (#531, 6 Dec) |
| `dev` | 2.4.0-dev once this file's PR merges (2.3.1-dev before it) | `1f9a30c` (#553), plus this PR |
| www.basinwx.dev | 2.3.1-dev, manifest 2.10.0 | `1f9a30c`, started 8 Dec 00:36Z |

- **`.dev` was deployed twice on John's OK:** at `e87eb50` (00:07Z) and at `1f9a30c`
  (00:36Z), each with `npm install` and the clean restart. After the second: `probe.py` ok;
  the homepage, `/live_aq`, `/roads`, `/aviation` (Public and Forecasters) and
  `/forecast_air_quality` at 390 px and 1366 px with no failed request, console error or
  sideways scroll. It reports 2.3.1-dev until the next deploy after this PR.
- **The suite on `dev` at `1f9a30c`: 1,969 tests in 123 suites, green** (`npm test` on the
  dev box, in the live checkout, where `iconNames` can run).
- **The next release is 2.4.0, not 2.3.1:** `dev` holds new features (§2), and each release
  with a feature has been a minor one. A patch number would also do; what matters is that
  `dev` is ahead of the tag.
- `main` and `ops` are the same tree. `ops` is 22 commits "ahead" of `dev` and `main` 20
  ahead of `ops`: those are the release merge commits, one more each release, and nothing else.
- `theme.basinwx.dev` (port 3003) is idle again.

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

- **The eight of 8 Dec (#548, #536, #537, #539, #545, #546, #547, #553)** were each merged on
  John's OK with an audit comment. The first seven were tested merged together first: 1,965
  tests green, and `/roads` and the homepage clean on `theme.basinwx.dev`.
- **Not yet confirmed on a real phone:** #539's return by the back button. Headless Chromium
  keeps no page for the back button, so the return was sent by hand (§6, step 2).
- **The tropopause part shows on neither box.** It waits for the hub's first `aircraft`
  upload (ask P6): `probe.py` warns `aircraft missing` on both. It stays hidden until then.
- **Manifest 2.10.0** (the first aircraft product, `tropopause_kvel`) is on `dev` only.

## 3. Open pull requests

| PR | What | State |
|---|---|---|
| this one | Handoff, and `dev` at 2.4.0-dev | Staged for John's OK by number |
| #550 `review/ffion-discussion-slot` | The daily 12Z ozone discussion as a Forecasters-only PDF link on the Clyfar page | Reviewed, not merged: notes below |
| #551 `trial/rhiannon-forecasters` | Rhiannon's KVEL summary beside the runway chart, Forecasters only | Reviewed, not merged: notes below |
| #451 `feat/outlook-email` | An outlook is emailed once, after a hold | Draft, 150+ commits behind; John set it aside on 8 Dec. Worktree `~/worktrees/outlook-email` |
| #401 `quinten-changes` | Quinten's draft | Nothing left to land (his 24 Nov note); John set it aside on 8 Dec. Keep the branch and his authorship |

**#550, before it merges:**
- `LLM-DISCUSSION-YYYYMMDD_1200Z.pdf` is a new file in `llm_outlooks`. `DATA_MANIFEST.json`
  names only `LLM-OUTLOOK-…` there and describes the old way of choosing the link: declare
  the file, with a changelog entry, before a producer sends it.
- An older site is safe: it links the newest `.pdf` by name, and "LLM-D…" sorts before
  "LLM-O…". All 60 PDFs on the dev box match the new outlook pattern.
- It still asks `/api/filelist/llm_outlooks` (120 names, eight more a day). `CLAUDE.md` says
  pages ask `/api/latest`. Not new in this PR, but this is the place to fix it.
- No browser check is recorded. It wants one at 390 px and 1366 px with a made-up file.

**#551, before it merges:**
- No Rhiannon file is on either box, so the part is dormant. It wants a browser check with a
  made-up file at both widths, and the PR should say so.
- `/aviation` would load `llmText.js` in every view: one `/api/llm-forecasts/latest` request
  per page view, and again on its timer, for Public and Industry readers who are shown
  nothing from it. Ask only in the Forecasters view, or state the cost and keep it.
- The matching is sound: the text shows only beside the HRRR run it describes
  (`describes.hrrr` against the chart's `init_time`), and goes when the run moves on.

Other repos (8 Dec): brc-ffion #2 (the outlook bundle); brc-data-ops #12 (draft: one reviewed
dev-only aviation issue); clyfar #29 (draft: standalone Ffion on current Clyfar), and the
older #17, #18, #25, #26. brc-ffion #4 and #5 merged on 6 Dec; brc-data-ops #5 was closed.

## 4. What needs John

- **The release of v2.4.0** (§6, step 1), and a look at #539 on a phone before it.
- **The bracket rule in #552.** Decided on 8 Dec: one switch for the site, "U.S." and
  "Metric", U.S. the default, kept in browser storage, amounts in the switch's order
  ("11.7 cm (4.6 in)" on Metric). Proposed and waiting for a yes: one amount alone on a map
  that carries the switch and in a sentence with two or more amounts; both everywhere else.
- **#550 and #551:** merge after the notes in §3, or leave for the producers' trials.
- **Set aside on 8 Dec, still John's:** #451 (is the email wanted this season, and whose SMTP
  server) and #401 (tell Quinten before it is closed).
- **Carried from 6 Dec, not rechecked:** Ffion's text is on basinwx.com on a schedule (keep
  it, or send Ffion to `.dev` only); what the road colours mean (the map colours by the blend,
  the table and the tile by UDOT alone; #337); rotating the UDOT key; the camera passwords
  (Seth); #500 (the webcams link); P32 (which chance of rain or snow to show); #168 (the
  keep-window); when the launch sash comes down (`public/js/launchBanner.js`); the 12 Nov
  test outlook on `.com` (#253); Rangely on the homepage map; #311 in the GitHub UI; dark mode
  (#355); the funders list (#291).

## 5. The producers: what is next at CHPC and the hub

| Where | Ask |
|---|---|
| **The ADS-B hub** | The first `aircraft` upload (P6 in `NWP-PRODUCER-HANDOFF-nov20.md`): the tropopause part of `/aviation` is built and waits for it |
| **brc-data-ops** | The Slurm job for `scripts/export_gefs_basin_precip.py`, scheduled per GEFS cycle to both hosts, and its cron line sent to the website so the product gets a `frequency` (`gefs_precip` is `unscheduled` on both boxes) |
| **brc-data-ops** | The 48-hour points cron under MDT starts before the 48th hour is on S3: fix before March |
| **clyfar** | Confirm no `meteogram_*` PNG reaches either host; then John's call on the 62 heatmap PNGs a run |

Carried from 6 Dec, not rechecked. Not urgent: P4, P26, P21 to P24.

## 6. Next steps: easy or important

1. **Release v2.4.0** (important): the strip PR, the promotion PR (`dev` into `ops`), the tag
   and the GitHub release, John's deploy of prod, `ops` into `main`, the reopen at 2.4.1-dev.
   Each merge is John's OK by number. Re-read `git log origin/ops..origin/dev` first.
2. **#539 on a phone** (easy): on basinwx.dev open `/roads`, press "HRRR forecast", go to
   another page, press back. The hour buttons should still work.
3. **Merge this PR, then deploy `.dev`** so it reports 2.4.0-dev (easy).
4. **#550:** declare the discussion file in the manifest and its changelog, check the page
   with a made-up file, then merge (easy).
5. **#551:** the browser check with a made-up file, and the choice about asking in every view.
6. **Say yes or no to the bracket rule on #552** (easy), then build the one switch: a small
   module every page imports, the converters staying in `met.js` (important).
7. **Rename milestone `v2.2.0`** to what it now is, and take #451 off `v2.0.0` so that one
   can close (easy).
8. **Branches** (easy, each by name): `fix/roads-units-us-label` (#553, merged) is ours to
   delete on John's OK. Michael's seven merged `fix/roads-*` branches are his to delete.
9. **Tick off #485 and #487** against what #533 to #547 did, and close what is finished (easy).
10. **Dead rules** left by #522: `.road-popup` and `.color-box` in `roads.css` and
    `roads-page.css` match nothing (#489; easy).
11. **`RoadWeatherMap.js` is 1,835 lines** with 63 inline styles and about 50 raw colours; six
    PRs in two days edited it. Moving the popup builders to their own module is the natural
    cut (#488, #489).
12. **#538:** the one-week time series Seth asked for (important to him; needs a product from
    CHPC first, as the issue says).
13. **#537 left two endless 100 ms waits** for one thing (the map having a size): one
    "map ready" callback would do. No visitor meets it today.

## 7. Found but not fixed

- `npm audit` lists one critical, `cross-spawn`, a Windows-only injection: not reachable on
  either box. A `node-fetch` `buffer()` deprecation and an unset `FIRMS_MAP_KEY` warn on every
  start.
- A comment that cites an issue as a hash and three digits in a script under `public/js`
  reads as a colour to `styleRatchet.test.js` (met in #553): write "issue 552".
- The Clyfar page lists a whole folder to find one link (§3, #550).
- From before, not rechecked: no job fetches RRFS; the town file has no precipitation type;
  `views/forecast_data.html` has no route; `/api/latest` answers `filename: null` for
  outlooks; the two 2024 sample outlooks say 2025; the outlook page loads its markdown script
  from a CDN with no fallback.
