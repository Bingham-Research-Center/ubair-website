# Next Session Handoff — Dec 09

Where things stood at 07:30Z on 9 Dec 2026, for John and for an agent starting cold. Check
every line against `scripts/probe.py` and `gh pr list` before acting. Rules that last are in
`CLAUDE.md`; this file holds only where things stand and is replaced by the next
`*-HANDOFF-*.md`. It replaces `NEXT-SESSION-HANDOFF-dec08.md` (the v2.4.0 and v2.5.0 trains,
in git history).

**The v2.5.1 train is open.** basinwx.com runs v2.5.0 and `main` mirrors it. `dev` carries
Michael's two roads fixes, the interim outlook kind and #577 (the Industry chart's axis), all
running on `.dev` since 07:17Z. This file's PR strips `dev` to 2.5.1; the promotion PR (`dev`
into `ops`) is a draft until it merges. **Until the reopen nothing else merges into `dev`:**
#573, #574 and #575 wait. brc-tools #107 and #108 merged at 05:30Z, and their files reach
`.dev` only (§6): the METARs and TAF, the crosswind at all four airports, NBM's chances; not
yet REFS.

## 1. Where things stand

| | Version | Commit |
|---|---|---|
| `ops` | 2.5.0, tag `v2.5.0`, GitHub release (8 Dec 21:56Z) | `14c2b87` (#569) |
| www.basinwx.com | 2.5.0, manifest 2.12.0 (`probe.py`: `release matches newest tag v2.5.0`) | `14c2b87`, deployed 9 Dec 00:04Z; restarted 06:22:23Z (below) |
| `main` | v2.5.0, the same tree as `ops` | `e81d462` (#570) |
| `dev` | 2.5.1-dev until this file's PR, then 2.5.1; manifest 2.12.0 | `213ff92` (#577, 9 Dec 07:14Z), plus this file's PR |
| www.basinwx.dev | 2.5.1-dev, manifest 2.12.0 | `213ff92` (#577), started 9 Dec 07:17:35Z |

- **`.dev` was deployed three times on 9 Dec, each on John's OK:** `7dc3063` at 04:35Z (the
  reopen), `0d9a71b` at 06:16Z (#557, #564, #565; a handoff from the ops session) and
  `213ff92` at 07:17Z (#577). Each a fast-forward, `npm install`, the clean restart; after
  each, pm2 alone holds 3001, no Claude variable in the app's environment (by name),
  `probe.py` `RESULT: ok`. **v2.5.1 is cut from `213ff92`.**
- **The browser pass of `.dev`** (9 Dec, from the dev box, 390 and 1366 px; no failed request,
  console error or sideways scroll anywhere): at `0d9a71b`, `/roads` (#557: UDOT's popup inside
  the map, clear of the controls, with its "Where:" line; no closure that night to check
  "drawn on top"; #564: 8 dashed pieces along US-40), `/forecast_outlooks` (#565: the 3 Dec
  Official Outlook as before; no Interim Update on the box to show) and `/aviation` at all four
  airports in all three views, on the first real airport files. It found #577's bug. At
  `213ff92`, `/aviation` Industry with the live NBM file and with none.
- **An unattended upgrade restarted the dev box's pm2 at 06:09Z:** libc6 and libicu, then
  needrestart restarted `pm2-deploy.service` (both apps came back from the 9 Nov dump,
  healthy) and the sshd listener (open sessions survive that). basinwx.com's start time moved
  to 06:22:23Z the same morning, probably the same cause, not checked from the prod box:
  there, `ss -ltnp 'sport = :3000'` should show only pm2's node.
- **The browser pass of basinwx.com is done** (9 Dec, 04:40Z, from the dev box): 13 pages
  (`/`, `/aviation` in three views, `/roads`, `/forecast_weather` and its Forecasters view,
  `/live_aq`, `/forecast_air_quality` and its Forecasters view, `/forecast_outlooks`, `/fire`,
  `/about`) at 390 and 1366 px: no failed request, console error or sideways scroll.
- **Prod's deploy of v2.5.0** (John's OK, 9 Dec 00:04Z) and the shredded `.env` backup are as
  the dec08 handoff's last state said (git history).
- **Tidied on John's word (9 Dec):** the dev box's worktrees `aviation-airports` and
  `strip-2.5.0` and their local branches (`feat/aviation-airports`, `chore/reopen-dev-2.5.1`,
  `chore/strip-v2.5.0`), all merged and gone from GitHub. The milestone "v2.0.0 Ozone season
  open" is closed; #253, #317 and #451 moved to "Next release". `parked/unfinished-pages`
  stays.
- **The suite: 2,077 tests in 132 suites, green** on this file's branch (`dev` at `213ff92`
  with the strip; dev box, `iconNames` with the symlink). #575's branch had 2,100 in 133.
- `probe.py www.basinwx.com` lists `test_obs.json` under observations as not in the manifest:
  a test file from 19 Dec 2025, John's to keep or delete (prod only).

## 2. What v2.5.0 shipped

| PR | What |
|---|---|
| #566 | **Aviation:** Vernal, Roosevelt, Rangely and Duchesne above the tabs, each with an FAA runway diagram and the category it reports; "U.S. Aviation" or "Metric". Public: now in words and the crosswind. Industry: NBM's chances of a low ceiling or low visibility. Forecasters: NBM, REFS and HRRR side by side, the METAR and Vernal's TAF, Rhiannon's summary, the tropopause. Manifest 2.12.0 declares every file it reads |

## 3. What v2.5.1 carries: merged into `dev` since v2.5.0 (each on John's OK by number, 9 Dec)

| PR | Who | What | Merge |
|---|---|---|---|
| #557 | Michael | A closure drawn on top; popups clear of the controls; UDOT's text whole, with a "Where:" line | `dde3262` |
| #564 | Michael | The forecast's line follows US-40 (8 pieces, none off the road) | `1e87b73` |
| #565 | John | An Interim Update outlook kind, read from the title, website only | `5a9cb6f` |
| #577 | Claude | `/aviation` Industry: with no NBM run to draw, the axis now runs on to the wind's last step (`chartSpan`); before, HRRR's wind was drawn off the chart | `213ff92` |

The first three were checked as one trial merge: `npm test` green (2,073), and in headless
Chromium with the files over live `.dev` at both widths. #577 on its own: 2,077, a test that
fails on the old axis, and Chromium with no NBM file and with the live one (the same chart
then, but for where "now" falls). Each PR has an audit comment. #572 (this file) is docs.

## 4. Open pull requests

| PR | Who | What | State |
|---|---|---|---|
| this file's, `chore/strip-v2.5.1` | Claude | The strip: `package.json` 2.5.1-dev → 2.5.1, and this file | Ready; squash |
| the promotion, `dev` → `ops` | Claude | `Merge dev into ops: v2.5.1` | Draft until the strip merges |
| #573 `chore/roads-dead-popup-css` | Claude | Part of #489: `.road-popup`, `.road-status`, `.color-box` rules gone; ratchet lowered | Ready; after the reopen |
| #574 `docs/deployment-held-road-numbers` | Claude | `DEPLOYMENT.md` §12 fix 3: #555 measured on `.dev` | Ready; John's gzip call (§5); after the reopen |
| #575 `feat/units-weather-page` | Claude | #552 part 2: the U.S./Metric switch on `/forecast_weather` | Ready but for John's bands (§5); after the reopen |
| #567 `fix/roads-forecast-hours-ahead` | Michael | The map's forecast hours are hours still ahead | Draft |
| #451 `feat/outlook-email` | John | An outlook emailed once, after a hold | Draft, set aside 8 Dec |
| #401 `quinten-changes` | Quinten | His draft | Nothing left to land; tell Quinten before closing |

`git merge-tree --write-tree` exits 0 for each of #573, #574 and #575 against `dev` at
`213ff92`. **#575 needs one more commit once the train is done:** its `CLAUDE.md` line
("`/forecast_weather` and the homepage tiles not yet") sits beside #572's new wind rule, so it
is changed after a merge of `dev` into the branch, not before.

## 5. What needs John

- **The metric map bands in #575** (its table): bands of their own at round numbers, proposed.
  Set or change them, then the merge.
- **#574's call: hold the gzipped bytes of `/api/road-weather` too?** A held answer costs
  14.4 ms of CPU on `.dev`, about 12 of it JSON and gzip again per request; holding the bytes
  would make it about 2. #555 left this until the `.dev` timing, which #574 records.
- **The v2.5.1 train, each step on its own OK:** the strip (this file's PR, squash); the
  promotion PR (a merge commit, `Merge dev into ops: v2.5.1`); the tag `v2.5.1` and the
  GitHub release; John's deploy of prod; `Merge ops into main: v2.5.1 release`; the reopen at
  2.5.2-dev, then a `.dev` deploy. `.dev` is not deployed between the strip and the reopen.
- **Merges after the reopen, each by number:** #573, #574, #575 (after the bands).
- **Which airport files go to basinwx.com, and when** (§6): not before prod runs v2.5.1.
- **#539 on a phone** (easy): on basinwx.com or `.dev`, open `/roads`, press "HRRR forecast", go
  to another page, press back. The hour buttons should still work.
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

- **The airport files (P33 to P38): brc-tools #107 (A1–A5, crosswinds for four airports to
  18 h, with ceiling and visibility) and #108 (A6–A11, NBM, REFS, METARs and Vernal's TAF;
  stacked on #107)**, both merged at 05:30Z on 9 Dec. The gate for basinwx.com (row O27)
  opened at 00:04Z. The order stands: each file to `.dev` first, once right, then both hosts;
  each crontab line on John's OK. **On `.dev` at 07:30Z** (`probe.py` and the files on disk):
  `airport_wx_*` every 10 minutes since 05:40Z; the crosswind at all four airports from the
  04Z run on, 73 steps (18 h) with ceiling and visibility, KVEL written at :57 and the other
  three at :07 (two KVEL files so far, both 18 h: no sign yet of the old 6-hour line beside
  it); `forecast_nbm_airports_20261209_0500Z.json` at about 06:30Z; no REFS file. **On
  basinwx.com:** none of them but KVEL's crosswind file. Send `airport_wx` there only once prod
  runs v2.5.1: on v2.5.0, reports with no NBM run to draw (none, or one over 3 hours old) put
  the Industry wind off the chart (#577).
- **Contract check of #107 and #108 against manifest 2.12.0 and the page's readers** (9 Dec,
  by a read-only review agent, nothing posted; point 1 re-read by hand): **the contract holds.** File names, dataTypes, fields, units,
  times (`…Z`) and missing values (null; every exporter writes with `allow_nan=False`) all match
  what the page reads. The live KVEL file's name, headings and series are unchanged; it gains
  only the two optional series. Four small points:
  1. With `taf: null` for KVEL (the request failed, or no TAF is current), `flightSources.js:208`
     prints "No TAF is issued for Vernal Regional: of these four airports only Vernal has
     one", which contradicts itself. A website fix.
  2. `aviation.py:173` says the ceiling and visibility series are "never all-null", but a run
     with no ceiling at all sends them all-null; the HRRR row then shows grey "not known" for
     every hour. The manifest allows it.
  3. The manifest's `nbm_airports` note says hours 27 to 72; NBS sends whatever follows hour 25
     (28 to 70 from 23Z). The reader takes any; the note wants rewording.
  4. #108's body says the NBM payload "equals the website's fixture part by part"; no test
     compares them. No effect on the page.
  Not verified: the brc-data-ops wrappers (O22–O26). **One risk there:** if a new four-airport
  line (O23) runs beside today's `--airport KVEL --max-fxx 6` line, both write the same KVEL
  file name each run, and KVEL's file would switch between 6 and 18 hours. Also unseen so far:
  how AWC's JSON writes M1/4SM (an unknown string would give a null visibility, so the worst
  fog would read "not known").
- **The tropopause reaches basinwx.com on the hub's schedule.** Done: the first scheduled send
  (00Z analysis) reached both boxes at 01:00:47Z on 9 Dec. Runs at 01:00, 06:25, 12:30 and
  18:30 UTC. If `.com` falls behind `.dev`, read `~/adsb-data/website-tropopause.log` on the
  hub (403: prod's `.env` lost the hub; 401: the hub's key is not prod's).
- **brc-data-ops #13** (`bin/issue-outlook`, interim or official) takes the template from
  `origin/ops`: its `interim` command drafts the right title once #565 ships, in v2.5.1.
- **Ffion's daily discussion PDF** and **Rhiannon's file** (now every three hours): both boxes
  read both.
- **brc-data-ops:** the GEFS basin-precip Slurm job (`gefs_precip` reads `unscheduled`), and
  the 48-hour points cron under MDT (before March).
- **clyfar:** stop the meteogram PNGs (clyfar #27), then John's call on the heatmap PNGs.

## 7. Next steps

1. **The v2.5.1 train** (§5), then John's calls in §5, the merges and a `.dev` deploy.
2. **#575's `CLAUDE.md` line** after the reopen (§4).
3. **#552, part 3:** the homepage tiles and town temperatures. The lights' sentences carry °F
   and mph from the server (`server/statusLights.js`): a design of its own. Road tiles take
   km/h on Metric.
4. **The website side of §6's point 1** (the TAF sentence when `taf` is null), and point 3's
   manifest note.
5. **Prod's own numbers for #574** (the held road answer), on the prod box.
6. **The rest of #489** (dead roads scripts, CSS and routes): Michael's issue.
7. **`.gitignore` for `airport_wx_*.json`:** only `map_obs_*` is ignored in `observations/`, so
   `.dev`'s live checkout lists every METAR file as untracked, and prod's will once they arrive
   (one `git add -A` there would commit them). A one-line PR, after the reopen.
