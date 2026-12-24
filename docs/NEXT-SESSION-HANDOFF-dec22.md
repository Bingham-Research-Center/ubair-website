# Next Session Handoff — Dec 22

Where things stood at 18:00Z on 22 Dec 2026, with RRFS, the day notes and §3 to §5 brought up to
23:40Z, and §1 to §4 to 04:10Z on 23 Dec (#650, #651, `.dev`'s deploy). basinwx.com runs v2.5.7;
`.dev` runs 2.5.8-dev, manifest 2.18.1, with RRFS in the weather map (#647), fed by CHPC's two
scheduled lines since 21:49Z. This is for John and the next
agent on either website box (the ops box reads it with
`git show origin/dev:docs/NEXT-SESSION-HANDOFF-dec22.md`); CHPC sessions start from
`NWP-PRODUCER-HANDOFF-nov20.md` §0. Check each line against `scripts/probe.py` and
`gh pr list` first. Rules that last are in `CLAUDE.md`. The next `*-HANDOFF-*.md` replaces this
file; 21 Dec (the v2.5.7 release, both deploys, the 23Z diagnosis) is in
`git show 26954a7:docs/NEXT-SESSION-HANDOFF-dec21.md`.

## 0. Addendum, 23 Dec (dev box, to 18:20Z)

This section is newer than the rest: where they differ, it holds.

- **v2.5.8 is released:** tag `v2.5.8` on `ops` at `d689f6d` (#657). It ships RRFS in the
  Forecasters map (#647, #651), `hosts` for a product sent to one box (#653, manifest 2.19.0:
  status `elsewhere`), John's limits on the camera snow check (#655) and #656 (30-day windows
  for `airport_wx`, NBM, REFS and GEFS precipitation; three unused confidence helpers gone).
  Prod's deploy is in the ops box's lines at the end of this section.
- **`.dev`** ran `2475530` (2.5.8-dev) from 17:45Z on 23 Dec, rehearsed with `/roads` and the
  homepage at both widths. It wants a deploy after this reopen, on its own OK.
- **#168:** `.dev` was pruned for the first time at 17:30Z (2,399 files, 223.1 MB) and
  `deploy`'s crontab runs `prune-static.js --apply` daily at 09:17 UTC, logging to
  `~/logs/prune-static.log`. Prod has neither: the dry run, `--apply` and the cron are John's
  there, as root, once v2.5.8 is deployed (so the new windows apply). Still without a window:
  Clyfar's JSON, `llm_outlooks`, Ffion's text and the aircraft files.
- **After prod's deploy, check:** `clyfar_background_experiment` should read `elsewhere` on
  `.com`. If it still reads `no_data`, prod's nginx is not passing the public hostname to the
  app (nothing breaks; the warning stays). CHPC's freshness alert then sends one "recovered"
  mail. From the dev box, load `.com`'s `/forecast_weather?view=forecasters` (the picker
  should list HRRR runs only: no RRFS file is sent there) and `/roads`.
- **John's decisions of 23 Dec:** the #480 thresholds (two-hour verdicts; too warm means air
  and pavement both above 36 °F; posted on the issue, which is Michael's to close); the
  gzipped road answer is not held (`docs/DEPLOYMENT.md` §12); the confidence badge was never
  built and its helpers are removed (the rest of #489 is open).
- **Still John's to call:** close #538 (the ozone chart is live on both boxes)? #552 part 3
  (homepage tiles on Metric); dark mode (#355); whether a file we hold can replace Open-Meteo
  on the roads cards; RRFS to `.com`.
- **CHPC is owed nothing.** A new product for one box declares `hosts` in the manifest.
  brc-tools #113 (a failed upload puts the earlier index back) merged on 23 Dec.

**Ops box, 23 Dec, 18:20Z to 18:40Z** (after the lines above; where they differ, these hold)

- **www.basinwx.com runs v2.5.8** (`d689f6d`, manifest 2.19.0), started 18:31:18Z, on John's OK:
  `git pull --ff-only origin ops` `30c51b4` → `d689f6d`, `npm install`, the clean restart just
  after the 18:31Z `airport_wx` upload; each exited 0. pm2 alone on 3000, no Claude variable by
  name. `probe.py` (keyed): ok, `release matches newest tag v2.5.8`; `map_obs` accepted at
  18:33:21Z, after the restart; 151 camera verdicts restored from disk; no error in the app's log.
- **The check asked for above holds:** `clyfar_background_experiment` and `rrfs_surface_layers`
  read `elsewhere` on `.com` (prod's nginx passes `Host`). With no browser there: seven pages
  answer 200, the served `forecast_weather.js` and `mapRuns.js` hash to the tag's blobs, and
  `/api/latest` answers 200 with `filename: null` for RRFS, so the picker asks for no index.
  **Still owed, from the dev box:** `.com`'s `/forecast_weather?view=forecasters` and `/roads`
  in a browser at 390 and 1366 px.
- **Read before the deploy:** all of `30c51b4..d689f6d`; Jest on `d689f6d` in a worktree, 2,325
  pass (the outlook-email tests and `iconNames` fail there, as in any worktree). One bug, not a
  blocker: the map drew a run's file whenever it arrived, so a slow run could land over the run
  picked after it, and an RRFS run could reach the Industry or Public map on `.dev`. **#660**
  (draft) drops the late answer. It was found by reading and wants the dev box's browser check
  with the network slowed (its body says how).
- **The order from here:** #658 (`main` takes `ops`), then this reopen, each on John's OK by
  number; then `.dev`'s deploy on its own OK; then #660 once it is checked.
- **Prod's #168 is still John's:** the dry run is free; `--apply` and a cron are his, as root.

**Dev box, 23 Dec, 18:50Z to 19:30Z** (after the lines above; where they differ, these hold)

- **Both sites are where John wants to leave them and watch them: nothing pending.**
  basinwx.com runs v2.5.8 (`d689f6d`), `.dev` runs 2.5.9-dev (`f7c762f`), and no PR is open but
  the one that carries this note. His call: no v2.5.9 for #660 (it rides the next release), and
  no new work on either site until he says.
- **#660 merged** (squash `f7c762f`, on John's OK). Reproduced first on live `.dev`, in headless
  Chromium with the network slowed to 120 KB/s: pick RRFS's long run, then before it lands pick
  HRRR's newest, or switch to Industry, or pick RRFS's short run. Each time the long run drew over
  what the picker named (390 and 1366 px). With the branch's file routed over the page, never.
  basinwx.com cannot hit it today: its picker has one HRRR run and no RRFS.
- **`.dev`'s deploy, 19:23Z** (John's OK): `merge --ff-only` `2475530` → `f7c762f`,
  `npm install`, the clean restart 4 s after the 19:23Z `map_obs` upload; each exited 0. pm2
  alone on 3001, no Claude variable by name. `probe.py` (keyed): ok on both boxes; `map_obs`
  accepted at 19:28:17Z, after the restart; no refused upload on record on either box. The served
  `forecast_weather.js` hashes to `dev`'s blob, and the three races, run again on the live page
  at both widths, all come out right. Nothing new in the app's error log.
- **The browser check owed for `.com` is done.** Fifteen addresses (every page; the weather
  page's three views; Forecasters on the Clyfar and aviation pages) on both boxes at 390 and
  1366 px before the deploy, and `.dev`'s again after it: 90 loads, each 200, with no failed
  request, console error or sideways scroll. `.com`'s Forecasters picker lists one HRRR run.
- **Read:** the code in `v2.5.7..v2.5.8` (the map's runs, `hosts`, the camera limits, the prune
  windows). Nothing found beyond #660.
- **Seen, not touched:** `[Analytics] Failed to rotate log` (ENOENT) in `.dev`'s error log, 41
  lines since 25 Nov, 15 of them at 15:01:17Z on 23 Dec. When `access.log` passes 10 MB every
  write in flight tries the same rename and all but the first fail; the log does rotate.
- **Still open, all John's, none urgent:** prod's #168 prune; the merged branches to delete
  (§4, and now `fix/map-run-stale-answer` and `chore/reopen-dev-2.5.9`, whose worktree is
  `~/worktrees/reopen-259`); the calls listed under "Still John's to call" above.

**Ops box, 24 Dec, 16:50Z to 17:30Z** (after the lines above; where they differ, these hold)

- **John's call: basinwx.com is held to the end of December** as a stable version left to run:
  v2.5.8, or v2.5.9 if #662 ships first. Work goes to `dev` and `.dev` under the usual OKs; only
  a hotfix reaches `ops` (`CLAUDE.md`: Start here, and "A hotfix" under the release train). This
  replaces "no new work on either site" above.
- **#661 merged** (squash `7360636`, John's OK by number). `.dev` needs no deploy for it.
- **#662 (draft): Ffion's outlook PDF is linked on basinwx.dev alone, and the Clyfar page's top
  pane is one row** (John, 24 Dec: the public page should not offer the long PDF). Jest in a
  worktree: 2,332 pass. **Owed from the dev box:** the three browser checks in its body, at 390
  and 1366 px. Reaching basinwx.com is a release of its own (v2.5.9 would carry it and #660).
- **Both boxes checked at 16:53Z:** `probe.py` (keyed) ok, every scheduled product fresh. On
  `.com`: no refused upload since 15 Dec but one probe's 401; no 5xx from nginx on 22 to 24 Dec;
  disk at 65% (17 GB free, about 55 MB a day now that HRRR's file is compact); memory level at
  about 19% for three days. The certificates have 83 and 85 days; the domains run to June and
  December 2027.
- **Prod restarted itself at 06:38:31Z on 24 Dec:** unattended-upgrades (libc6) and needrestart,
  as on 9 and 13 Dec. pm2 brought `ubair-site` back from `dump.pm2`: alone on 3000, restart
  count 0, no Claude variable by name, no upload missed. `/var/run/reboot-required` is set
  (libc6); the box does not reboot itself, and the reboot is John's.
- **UDOT's camera list answers 500 now and then** since 19:05Z on 23 Dec: 51 of the five-minute
  refreshes by 16:50Z on 24 Dec (about one in six that day); roads and stations are not
  affected, and v2.5.8 did not change the request. Both boxes serve all 151 cameras. From the
  code, a failed refresh lets the list lapse for up to four minutes (held 360 s, asked every
  300), and in that gap a `/roads` request asks UDOT itself, at most once a minute (#479).
  Seen, not touched; `.dev`'s log is the dev box's to read.
- **The Ozone tile turns grey at about 15:18Z on 26 Dec** unless an outlook is issued: the last
  is from 21 Dec, 8:18 am MT, and an outlook lights the tile for five days. The rule, not a fault.
- **Prod's #168 dry run:** 238,984 of 313,067 files, 16.2 GB. Not applied: `--apply` is John's,
  and the disk does not need it this month.
- **`CLAUDE.md` pass** (this note's PR): the hold; the ops box's work path and Jest line; merges
  run with `-R` and never `--delete-branch`; a hotfix path, tried locally only.
- **Not seen from here:** CHPC's cron and the LLM login its outlook and Ffion jobs use; `.dev`'s
  logs.

**Ops box, 24 Dec, 17:50Z to 20:15Z** (after the lines above; where they differ, these hold)

- **v2.5.9 is released and on basinwx.com, and it is the version held to the end of December.**
  It ships #662 (Ffion's outlook PDF linked on basinwx.dev alone; the Clyfar page's top pane as
  one row) and #660, with the docs of #661 and #663: front-end files only. Each step on John's
  OK by number: #662 (squash `16920a0`, 17:56Z, after the dev box's three browser checks held
  at 390 and 1366 px), the strip #664 (squash `dc29bf0`, 19:45Z), the promotion #665 (merge
  `b2b3632`, 20:01Z), then tag `v2.5.9` and the release.
- **Prod's deploy, 20:03Z to 20:06Z** (John's OK): `git pull --ff-only origin ops` `d689f6d` →
  `b2b3632`, `npm install`, the clean restart two seconds after the 20:05:38Z `map_obs` upload;
  each exited 0. Started 20:05:42Z. pm2 alone on 3000, restart count 0, no Claude variable by
  name; 151 camera verdicts restored from disk. `probe.py` (keyed): ok, `release matches newest
  tag v2.5.9`; `map_obs` accepted at 20:10:37Z, after the restart. The four changed page files
  hash to the tag's blobs; nine pages answer 200; the served Clyfar page has no pane heading and
  its outlook link is `hidden` in the source. Nothing new in the error log.
- **Then:** #666 (`main` takes `ops`) and this reopen at `2.5.10-dev`, each on John's OK by
  number.
- **Owed from the dev box:** `.dev`'s deploy on its own OK (it runs `f7c762f`, without #662, and
  `probe.py` warns `2.5.9-dev vs newest tag v2.5.9` until then); and a look at basinwx.com's
  `/forecast_air_quality` in a browser at 390 and 1366 px now that it is deployed (the pane as
  one row, no outlook link, no `LLM-OUTLOOK` request).
- **Not done, on John's word for each:** deleting the merged branches
  `docs/handoff-dec23-freeze`, `docs/claude-md-hold-dec24`, `feat/clyfar-outlook-link-dev`,
  `chore/strip-dev-2.5.9` and, once merged, `chore/reopen-dev-2.5.10`. The outlook PDFs still
  reach both boxes and stay reachable at their addresses on basinwx.com: keeping them off it is
  a CHPC change (`hosts` in the manifest), not asked for.

**Dev box, 24 Dec, 19:50Z to 20:50Z** (after the lines above; where they differ, these hold)

- **John's asks of 24 Dec, built as #668 (draft):** every view of the Clyfar page steps back
  through the last eight forecasts (Earlier and Later); on an earlier forecast Industry and
  Forecasters get the LLM text written about it; Forecasters get "Change from forecast to
  forecast", Clyfar's shares from all eight by calendar day; and the view tabs on the weather,
  Clyfar and aviation pages are shaded boxes on an accent rule. Nothing in the Experimental
  tab, nothing asked of CHPC, no manifest change. It adds two routes, so it needs a restart.
- **His calls, by a dialog:** an earlier forecast shows that run's text only (no outlook PDF,
  Public none); a site-drawn grid with Ffion's text for the change between forecasts; "Run by
  run" goes back to its first run on a step, with a line that a run's number does not carry
  over; at most four scenarios, the background-only group being one; the Forecasters tree to be
  drawn much more simply: #669 (draft), large buttons for at most four groups, the full
  drawing behind a disclosure. #668 and #669 merge cleanly together and were loaded together.
- **The hold has one exception, John's (24 Dec, about 20:50Z):** this feature ships to
  basinwx.com, as an urgent help to the forecasters who write the ozone alert outlooks; after
  it, hotfixes only (`CLAUDE.md`, Start here). His words for the rest: merge #668 and #669,
  deploy `.dev`, no preview, review it in use after the deploy, and get it ready for ops. The
  version (2.5.10 or 2.6.0) is his to say at the strip.
- **His call on the full tree, the same message:** it goes to the Experimental tab, which
  only basinwx.dev has; Forecasters keeps the simple tree alone (#669).
- **Checked:** Jest in the worktree, 2,364 pass (32 new; `iconNames` and one outlook-email test
  fail there as in any worktree). In headless Chromium at 390 and 1366 px, the live `.dev`
  page with the branch's files routed over it and the branch's routers reading this box's
  uploads: all eight forecasts step in each view, the pane being read stays within 2 px, no
  failed request, console error or sideways scroll. basinwx.com holds the eight runs' files
  and their eight LLM files (read from outside, 20:30Z).
- **Found while reading Ffion's dRisk/dt text, and written up on his word** (producer handoff
  §0, P44 to P46): the long outlook lowered Days 6–10 on 22 Dec because "the clyfar012 signal
  disappeared" (brc-ffion #11); the tabs text compares three earlier runs (brc-ffion #12);
  Clyfar's clustering has given one large group and a lone member in 110 of 135 runs
  (clyfar #41). No code was pushed to either repo.
- **The look at basinwx.com that the ops box asked for is done (20:44Z).** v2.5.9 (`b2b3632`),
  `/forecast_air_quality` in each of its three views at 390 and 1366 px: the top pane is the
  run line and "About" on one row, the outlook link is hidden, no request names `LLM-OUTLOOK`,
  and there is no failed request, console error or sideways scroll in the six loads.
- **Still owed from the dev box:** `.dev`'s deploy of `dev` (`9f2f817`), on its own OK.

**Ready to paste, CHPC, 24 Dec** (John asked for these; each agent opens PRs and waits for his
OK before a merge, a pull of a live tree or a pin move)

Two facts first. The long outlook in production is **Clyfar's bundled Ffion 1.1.4**
(`clyfar`: `LLM-GENERATE.sh`, `templates/llm/prompt_body.md`), not `brc-ffion`. The website
text (the tabs) is **`brc-ffion`, pinned**: `brc-data-ops` `cron/run_ffion_tabs.sh` runs the
worktree `~/gits/brc-ffion-wt/tabs-4d2d7ad` and refuses any other commit.

1. **notchpeak1, Claude Code in `~/gits/clyfar`** (P44, the outlook):

   > From the website, 24 Dec. Read `gh issue view 11 -R Bingham-Research-Center/brc-ffion` and `AGENTS.md`. The 18Z outlook of 22 Dec lowered Days 6–10 because "the clyfar012 signal disappeared": a member's number does not carry over between GEFS cycles (John). In a worktree, add a bundled Ffion 1.1.5 whose prompt forbids comparing a named member or singleton scenario with an earlier run and states "what would change the level" in ensemble terms only, and make `scripts/validate_llm_outlook.py` refuse a sentence with `clyfar\d{3}` beside run-to-run wording. 1.1.4 stays selectable and byte-identical. Replay the 12Z and 18Z CASEs of 22 Dec with uploads off and show me both outlooks. Open the PR as a Clyfar patch release; do not merge or switch the live revision without my OK. Then tell me what `brc-ffion` needs to mirror it.

2. **notchpeak1, Claude Code in `~/gits/brc-ffion`** (P44's tabs check and P45):

   > From the website, 24 Dec. Read `gh issue view 12 -R Bingham-Research-Center/brc-ffion`, issue 11 and `AGENTS.md`. The website (ubair-website #668) now steps through the last eight Clyfar runs. In a branch: `build_site_digest` reads seven earlier runs for `clyfar.trend` (it reads three); a new tabs prompt version has the expert `clyfar.summary` say the eight-run range and direction in one sentence, inside its 120-word budget; `ffion/checks.py` refuses a named member beside run-to-run wording; mirror the 1.1.5 guardrail from clyfar once that PR exists. Unit tests, then one tabs run against `https://www.basinwx.dev` with no upload, and show me the three `clyfar.summary` texts. Open the PR; do not merge without my OK.

3. **notchpeak1, Claude Code in `~/gits/brc-data-ops`**, only after 2 has merged:

   > From the website, 24 Dec. brc-ffion's tabs change (issue 12) is merged at `<sha>`. Make the pinned worktree `~/gits/brc-ffion-wt/tabs-<sha7>`, open a PR that moves both pin lines in `cron/run_ffion_tabs.sh` to it, and after my OK merge, pull the live tree and check the next two scheduled issues on both hosts: the bytes, and that the expert text compares eight runs and names no member. Record it in `docs/OPS-BACKLOG.md`.

4. **Clyfar's clustering (P46, clyfar #41) is not ready to paste:** John picks an option
   there first. Nothing in the crontab changes for any of this, and the website needs none of
   it to ship.

**Dev box, 24 Dec, 20:50Z to 21:15Z** (after the lines above; where they differ, these hold)

- **#668 and #669 are merged,** each on John's OK by number ("merge 668 669"), with audit
  comments: #668 as squash `cc80a16` (20:54Z), #669 as squash `a13a411` (21:00Z). #669 changed
  first, on his call: the full drawing of the tree is in the Experimental tab, so on
  basinwx.dev alone, and Forecasters keeps the simple tree.
- **`.dev`'s deploy, 21:01Z** (John's OK): `merge --ff-only` `f7c762f` → `a13a411`,
  `npm install`, the clean restart 34 s after the 21:00:47Z `map_obs` upload; each exited 0.
  Started 21:01:22Z, 2.5.10-dev. pm2 alone on 3001, no Claude variable by name. `probe.py`
  (keyed): ok on both boxes; `map_obs` accepted at 21:05:36Z, after the restart, and no upload
  refused since. Nothing new in the error log.
- **Seen in a browser on live `.dev`, 390 and 1366 px:** sixteen loads (the Clyfar page's four
  views, the weather and aviation pages in two each) and the features in use (a step to an
  earlier forecast in Public, Industry and Forecasters; the grid of eight forecasts; a split
  of the tree; the full drawing in Experimental). No failed request, console error or sideways
  scroll. A step moved the pane being read by 0 px, and put "Run by run" back on run 000.
- **The exception release is staged, not run:** this strip (2.5.10, the version `dev`
  carried) and the promotion PR opened beside it. Each merges on John's OK by number; then
  the tag and the release; prod's deploy is his, as root; then `main`, the reopen at
  2.5.11-dev and `.dev`'s deploy. He reviews the feature in use on `.dev` meanwhile (his
  words: no preview, review after the deploy).
- **Kept, to delete on John's word:** the merged branches `feat/clyfar-eight-forecasts` and
  `feat/clyfar-simple-tree`, with worktrees of those names in `~/worktrees`.

**Ops box, 24 Dec, 22:00Z to 22:35Z** (after the lines above; where they differ, these hold)

- **v2.5.10 is on basinwx.com, and it is the version held to the end of December.** The dev
  box ran the train on John's OKs by number: the strip #670 (squash `ca6796a`), the promotion
  #671 (merge `f664102`, 21:59Z), tag `v2.5.10` and the release.
- **Prod's deploy, 22:22Z** (John's OK, "Deploy now" in a dialog): `git pull --ff-only origin
  ops` `b2b3632` → `f664102`, `npm install`, the clean restart; each exited 0. The pull began
  one second after the 22:22:19Z `road-forecast` upload and the app started at 22:22:23Z, so
  the new page files sat over the old routes for about two seconds. pm2 alone on 3000, restart
  count 0, no Claude variable by name; 151 camera verdicts restored from disk. `probe.py`
  (keyed): ok, `release matches newest tag v2.5.10`; `nbm_airports` accepted at 22:25:19Z and
  `map_obs` at 22:25:31Z, after the restart. The error log's one new line is the
  `fireRestrictionsSummaries.json` notice every start prints.
- **The two new routes answer, read over public HTTPS:** `/api/clyfar-forecast/history` is a
  200 with eight runs, `20261224_0600Z` back to `20261222_1200Z`, the same eight `.dev` lists.
  `/api/clyfar-forecast?run=20261223_1800Z` is a 200 for that run, with `runs` of eight and the
  newest run's days; so are `/members?run=` and the oldest stamp. A made-up `run` gets the
  newest (the same 3,701 bytes). `/api/llm-forecasts/clyfar/20261223_1800Z` is a 200,
  `status: ok`. `/api/clyfar-forecast/experimental` is a 404 there, as it should be.
- **With no browser here:** seven pages answer 200, and the served `forecast_air_quality.js`,
  `clyfarTree.js`, `clyfarModel.js`, `clyfar-forecast.css` and `weather-views.css` hash to the
  tag's blobs.
- **Then:** #672 (`main` takes `ops`) and this reopen at `2.5.11-dev`, each on John's OK by
  number. After them, hotfixes only on `ops` to the end of December.
- **Owed from the dev box:** basinwx.com's `/forecast_air_quality` in its three views at 390
  and 1366 px, with a step to an earlier forecast (#672's second box); and `.dev`'s deploy
  after this reopen, on its own OK (`probe.py` warns `2.5.10-dev vs newest tag v2.5.10` there
  until then).
- **Not done, on John's word for each:** deleting the merged branches `chore/strip-dev-2.5.10`,
  `feat/clyfar-eight-forecasts`, `feat/clyfar-simple-tree` and, once merged,
  `chore/reopen-dev-2.5.11`.

## 1. Where things stand

| | Version | Commit |
|---|---|---|
| `ops`, `main` | 2.5.7, tag `v2.5.7` | `30c51b4`, `3ada594` |
| www.basinwx.com | 2.5.7, manifest 2.17.0, `release matches newest tag v2.5.7` | `30c51b4`, started 22:28:51Z on 21 Dec |
| `dev` | 2.5.8-dev, manifest 2.18.1: #646, #648, #647 (RRFS), #649, #650, #651 | `d877482` before this note |
| www.basinwx.dev | 2.5.8-dev, manifest 2.18.1 | `d877482`, started 04:00:37Z on 23 Dec (John's OK) |

**22 Dec, each on John's OK:** #646 (squash `26954a7`), #648 (squash `38458e5`) and #647
(merge `8097e3d`) merged, with audit comments; the merged branches `docs/hrrr-23z-explained` and
`docs/close-out-dec22` deleted; `.dev` deployed.

**23 Dec, each on John's OK:** #650 (squash `7170f29`) and #651 (squash `d877482`) merged, with
audit comments; `.dev` deployed. Their branches are kept (§4).

**`.dev`'s deploy, 17:54Z:** `merge --ff-only` `ab5f932` → `8097e3d`, `npm install`, the clean
restart; each exited 0. pm2 alone on 3001, no Claude variable by name. `probe.py` (keyed): ok,
`8097e3d`, manifest 2.18.0; `map_obs` accepted at 17:55:26Z, after the restart. One new WARN,
expected: `rrfs_surface_layers no_data` until CHPC sends a file (§3). Headless Chromium, `/forecast_weather`
in Forecasters, Industry and Public at 390 and 1366 px: no failed request, console error or
sideways scroll; only Forecasters asks for RRFS (one `/api/latest` request); the picker shows
HRRR alone; the source line reads "HRRR sends a run every hour, each about 1¾ hours after it
starts".

**Health, 17:05Z:** `probe.py` ok on both boxes; every scheduled product fresh. Prod's one WARN is
as before: `clyfar_background_experiment no_data`. LLM outlooks land again under brc-data-ops
#32's longer limit.

**Health, 23:39Z:** `probe.py` ok on both boxes, every scheduled product fresh. Each box's last
2,000 upload attempts at 20:05Z were all accepted (from 22:50Z on 20 Dec), and so was every one
since (196 on `.com`, 200 on `.dev` by 23:32Z); the two boxes got the same files, RRFS apart.
One obs slot was missed on both, 01:50Z on 22 Dec (`map_obs` and `airport_wx`); nothing went
stale. `.dev`'s RRFS WARN is gone: the product reads `unscheduled` until #651 is deployed there.

**`.dev`'s deploy, 04:00Z on 23 Dec:** `merge --ff-only` `8097e3d` → `d877482` (the manifest, docs
and one test; no page file), `npm install`, the clean restart just after the 04:00Z obs upload;
each exited 0. pm2 alone on 3001, no Claude variable by name. `probe.py` (keyed): ok, `d877482`,
manifest 2.18.1, `rrfs_surface_layers fresh`, expected every 180; `map_obs` accepted at 04:05:29Z,
after the restart; no refused upload on record. The first NWS alerts fetch after the restart
timed out (one 503 from `/api/weather-alerts`, which the page shows as unavailable); the next, at
04:02:10Z, answered. `/forecast_weather` in Forecasters at 390 and 1366 px after it: three RRFS
runs offered and drawn, no sideways scroll, and no failed request but that one.

## 2. What shipped to `.dev` today: RRFS (#647, P43)

- **John's calls:** RRFS in the Forecasters map's run picker, one model at a time, named; its
  3-hourly runs to hour 18 and its 00/06/12/18Z runs to hour 84. A long run reads
  "RRFS Tue 5 AM (12Z), to 84 h" and the slider runs to its last hour. `.dev` only.
- **Sizes** (a made-up 85-hour file from a real HRRR run): 12.2 MB indented, as brc-tools writes
  today, which the 10 MB upload limit refuses; 4.8 MB compact; 0.86 MB gzipped. Hence P43's
  asks (§4, CHPC).
- Checked before the merge with made-up runs at 390 and 1366 px; Jest 2,311 pass in the worktree.
- **Live since 21:49Z.** John merged brc-tools #112 and brc-data-ops #35, and CHPC installed both
  lines at 21:11Z (UTC: `30 2,5,8,11,14,17,20,23` to hour 18; `45 3,9,15,21` to hour 84). The 18Z
  run to hour 84 reached `.dev` at 21:49Z (4,779,301 bytes; 0.78 MB gzipped) and the 21Z run to
  hour 18 at 23:31Z (1,093,987 bytes): nine fields each, no nulls. The index listed one run, then
  two. In headless Chromium at 390 and 1366 px the picker offers both, the long one as "to 84 h",
  and each draws every layer to its last hour; no failed request, console error or sideways
  scroll; Industry and Public ask for no RRFS file. HRRR's hourly file is compact too, from its
  20Z run: 1.1 MB, was 2.76. P43's row has the rest.
- **Three runs, and the first long run over a short one (23 Dec).** The 02:30Z slot sent the 00Z
  run to hour 18 (02:33Z) and the index listed three runs. The 03:45Z slot sent it again to hour 84
  under the same name (03:51:56Z; 4,770,943 bytes, 774,552 on the wire). In headless Chromium at
  390 and 1366 px, before and after: three RRFS runs in the picker; the 00Z option gains ", to
  84 h" and its slider runs to hour 84; every layer group draws; no failed request, console error
  or sideways scroll. The two long runs so far landed 4 min 24 s and 6 min 56 s after their slots.

**Ffion's day notes (P42):** CHPC's test file `llm_forecast_ffion_20261221_2300Z.json` was drawn
over the live `.dev` Clyfar page in headless Chromium (that run's answer built from the files on
disk, the clock at 00:30Z on 22 Dec): three cells framed and numbered, the notes listed, no
errors. Screenshots went to John. brc-data-ops #34 is the merge that sends notes to both
hosts. **Since 22:56Z on 22 Dec they are on both:** John merged #34 at 17:46Z, and the 22:55Z slot
sent `llm_forecast_ffion_20261222_2255Z.json` (the 12Z run, three notes), accepted by both boxes.
P42 is in Done (producer handoff §0), with what the ops box read without a browser. **Seen in a
browser at 22:57Z** (dev box, `/forecast_air_quality` on `.dev` and `.com`, 390 and 1366 px): three
cells framed with numbered tabs, the notes listed, no failed request, console error or sideways
scroll; at 390 px the tabs on 5 and 6 Jan are 2.9 px apart on different rows and cover nothing.

## 3. What needs John

- **brc-data-ops #34:** done (merged 17:46Z on 22 Dec; notes on both hosts since 22:56Z).
- **#651** (manifest 2.18.1: RRFS's `frequency` is CHPC's first line): done (merged, and on
  `.dev` since 04:00Z on 23 Dec).
- **The one-box flag:** `.dev` no longer warns for `rrfs_surface_layers` (files since 21:49Z).
  Prod warns for `clyfar_background_experiment` and, once its release carries manifest 2.18.x,
  for `rrfs_surface_layers` too. A manifest field naming a product's boxes would stop the second kind.
  Worth it?
- **#168:** prod's prune `--apply` (root, ops box), then whether a daily cron runs it per box.
- **The three missing LLM outlooks** (19 Dec 12Z, 18Z; 20 Dec 00Z), and O36's two clyfar
  changes (the Data Logger's 340 paths; `LLM-GENERATE.sh` sets no effort or tools).
- **HRRR's 23Z run:** nothing unless he wants one of two changes (skip re-sending a run already
  sent; a :15 slot after each long run). Producer handoff §0.
- **#480** (four camera thresholds), **#489** (does `CONFIDENCE_TAXONOMY.md`'s display plan
  stand?), **#574** (hold the gzipped road answer?). clyfar #29 (draft): superseded?
- **The next release:** `dev` now carries #647 (RRFS on `.dev` only). A v2.5.8 train would take
  it to prod, where RRFS stays hidden and asks nothing until a file is sent there.
- Carried: the Open-Meteo question of 14 Dec, #538, #552 part 3, dark mode (#355), the 12 Nov
  test outlook on `.com` (kept).

## 4. Microtasks, by where they run

**Dev box** (`/srv/ubair-website` as `deploy`; worktrees in `~/worktrees`)
1. Done on 23 Dec: RRFS's short and long runs checked in a browser (§2); #651 merged and `.dev`
   deployed at 04:00Z; `probe.py` reads the product `fresh`, expected every 180 minutes (§1).
2. If John says yes to the one-box flag: a manifest field, `probe.py` reads it, a changelog entry.
3. Done at 22:57Z on 22 Dec: the 22:55Z file's notes on `/forecast_air_quality`, on both boxes, in
   a browser at 390 and 1366 px (§2; P42's row has the measurements).
4. On John's word: delete the merged branches `feat/rrfs-map-dev`, `docs/handoff-dec22-pm`,
   `docs/p42-notes-both-hosts` and `docs/rrfs-schedule-manifest` (the last two have worktrees in
   `~/worktrees`: `p42-notes`, `rrfs-schedule`).

**Ops box** (`/var/www/ubair-website` as root, John)
1. Nothing to deploy. #168's `--apply` on his OK (`.dev`'s run on 20 Dec: 127,462 files,
   5.3 GB, no restart).

**CHPC** (notchpeak1)
1. **brc-data-ops #34:** done. Pulled (`67c726a`), and the 22:55Z slot on 22 Dec sent three notes
   to both hosts.
2. **P43:** done (brc-tools #112, brc-data-ops #35; both lines installed at 21:11Z on 22 Dec).
   Left: after a week, read `~/logs/rrfs_surface.log` for a long run that missed its slot (O9).
3. On John's word only: the three missing outlooks
   (`LLM_TIMEOUT=1500 scripts/run_llm_stage.sh <init>`); O36's clyfar changes; clyfar #29.

**ADS-B hub:** nothing open; `aircraft` fresh on both boxes.

## 5. Ready to paste

**CHPC:** on notchpeak1, start Claude Code in `~/gits/brc-data-ops`, then paste:

> From the website, 22 Dec. Context: `git -C ~/gits/ubair-website fetch -q && git -C ~/gits/ubair-website show origin/dev:docs/NEXT-SESSION-HANDOFF-dec22.md` (§4, CHPC) and `git -C ~/gits/ubair-website show origin/dev:docs/NWP-PRODUCER-HANDOFF-nov20.md` (§0: P42, P43).
> 1. **RRFS (P43):** both lines are live. The website saw the 18Z run to hour 84 (21:49Z) and the 21Z run to hour 18 (23:31Z) on `.dev` and drew both. Nothing to do now; after a week read `~/logs/rrfs_surface.log` for a long run that missed its slot (O9).
> 2. **#34:** done; day notes are on both hosts since 22:56Z on 22 Dec.
> 3. **HRRR's 23Z run:** nothing to do; NOAA posts it late.
> 4. Outlooks, clyfar changes, clyfar #29: only on my word.

**Ops box:** as root, start Claude Code in `/var/www/ubair-website`, then paste:

> Prod runs v2.5.7 (`30c51b4`); nothing to deploy. Context: `git fetch && git show origin/dev:docs/NEXT-SESSION-HANDOFF-dec22.md`. #168's `--apply` only on my OK.

**Dev box:** start Claude Code in `/srv/ubair-website` as `deploy`; it reads this file first
(`CLAUDE.md`, Start here).
