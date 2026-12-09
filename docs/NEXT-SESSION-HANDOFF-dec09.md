# Next Session Handoff — Dec 09

Where things stood at 05:30Z on 9 Dec 2026, for John and for an agent starting cold. Check
every line against `scripts/probe.py` and `gh pr list` before acting. Rules that last are in
`CLAUDE.md`; this file holds only where things stand and is replaced by the next
`*-HANDOFF-*.md`. It replaces `NEXT-SESSION-HANDOFF-dec08.md` (the v2.4.0 and v2.5.0 trains,
in git history).

**The v2.5.0 train is finished, and `dev` has moved on.** basinwx.com runs v2.5.0 since 00:04Z
on 9 Dec and `main` mirrors it. `dev` (2.5.1-dev) has had Michael's two roads fixes and the
interim outlook kind merged into it. `.dev` runs the reopen commit and does not have those
merges yet. Three new PRs wait for John: #573 and #574 are small; #575 (#552 part 2) waits on
the metric map bands he is to set. Nothing the aviation page's new parts read has arrived
from a producer yet. The producer PRs for those files (brc-tools #107 and #108) are open and
passed a contract check (§6).

## 1. Where things stand

| | Version | Commit |
|---|---|---|
| `ops` | 2.5.0, tag `v2.5.0`, GitHub release (8 Dec 21:56Z) | `14c2b87` (#569) |
| www.basinwx.com | 2.5.0, manifest 2.12.0 (`probe.py`: `release matches newest tag v2.5.0`) | `14c2b87`, started 9 Dec 00:04:43Z |
| `main` | v2.5.0, the same tree as `ops` | `e81d462` (#570) |
| `dev` | 2.5.1-dev, manifest 2.12.0 | `5a9cb6f` (#565, 9 Dec 04:46Z), plus this file's PR |
| www.basinwx.dev | 2.5.1-dev, manifest 2.12.0 | `7dc3063` (#571), started 9 Dec 04:35:16Z |

- **`.dev` was deployed at `7dc3063` on John's OK (9 Dec, 04:35Z)**: fast-forward from
  `ffc314e`, `npm install`, the clean restart. After it: pm2 alone holds 3001, no Claude
  variable in the app's environment (by name), `probe.py` `RESULT: ok`. **It lags `dev` by
  #557, #564 and #565**, merged ten minutes later: a deploy wants John's OK of its own.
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
- **The suite: 2,100 tests in 133 suites, green** on #575's branch (dev box, `iconNames` with
  the symlink). `dev` at `5a9cb6f` was the tested trial merge of #557, #564 and #565: 2,073
  in 132.
- `probe.py www.basinwx.com` lists `test_obs.json` under observations as not in the manifest:
  a test file from 19 Dec 2025, John's to keep or delete (prod only).

## 2. What v2.5.0 shipped

| PR | What |
|---|---|
| #566 | **Aviation:** Vernal, Roosevelt, Rangely and Duchesne above the tabs, each with an FAA runway diagram and the category it reports; "U.S. Aviation" or "Metric". Public: now in words and the crosswind. Industry: NBM's chances of a low ceiling or low visibility. Forecasters: NBM, REFS and HRRR side by side, the METAR and Vernal's TAF, Rhiannon's summary, the tropopause. Manifest 2.12.0 declares every file it reads |

## 3. Merged into `dev` since v2.5.0 (each on John's OK by number, 9 Dec)

| PR | Who | What | Merge |
|---|---|---|---|
| #557 | Michael | A closure drawn on top; popups clear of the controls; UDOT's text whole, with a "Where:" line | `dde3262` |
| #564 | Michael | The forecast's line follows US-40 (8 pieces, none off the road) | `1e87b73` |
| #565 | John | An Interim Update outlook kind, read from the title, website only | `5a9cb6f` |

Checked first as one trial merge of the three: `npm test` green (2,073), and in headless
Chromium with the files over live `.dev` at both widths. Each PR has an audit comment.

## 4. Open pull requests

| PR | Who | What | State |
|---|---|---|---|
| #573 `chore/roads-dead-popup-css` | Claude | Part of #489: `.road-popup`, `.road-status`, `.color-box` rules gone; ratchet lowered | Ready |
| #574 `docs/deployment-held-road-numbers` | Claude | `DEPLOYMENT.md` §12 fix 3: #555 measured on `.dev` | Ready; John's gzip call (§5) |
| #575 `feat/units-weather-page` | Claude | #552 part 2: the U.S./Metric switch on `/forecast_weather` | Ready but for John's bands (§5) |
| #567 `fix/roads-forecast-hours-ahead` | Michael | The map's forecast hours are hours still ahead | Draft |
| #451 `feat/outlook-email` | John | An outlook emailed once, after a hold | Draft, set aside 8 Dec |
| #401 `quinten-changes` | Quinten | His draft | Nothing left to land; tell Quinten before closing |

`git merge-tree --write-tree` exits 0 for each of #573, #574 and #575 against `dev` and
against each other, #567 and #451. **#575 needs one more commit after this PR merges:** its
`CLAUDE.md` line ("`/forecast_weather` and the homepage tiles not yet") sits beside this PR's
new wind rule, so it is changed after a merge of `dev` into the branch, not before.

## 5. What needs John

- **The metric map bands in #575** (its table): bands of their own at round numbers, proposed.
  Set or change them, then the merge.
- **#574's call: hold the gzipped bytes of `/api/road-weather` too?** A held answer costs
  14.4 ms of CPU on `.dev`, about 12 of it JSON and gzip again per request; holding the bytes
  would make it about 2. #555 left this until the `.dev` timing, which #574 records.
- **A `.dev` deploy** for #557, #564 and #565 (and whatever else merges).
- **Merges, each by number:** #573, #574, #575 (after the bands).
- **brc-tools #107 and #108** (§6): the review, then each crontab line on its own OK.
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
  stacked on #107)**, opened 00:35Z on 9 Dec, not yet reviewed. The gate for basinwx.com (row
  O27) opened at 00:04Z. The order stands: each file to `.dev` first, once right, then both
  hosts; each crontab line on John's OK. As of 04:10Z neither box has any of the six.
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
  `origin/ops`: its `interim` command drafts the right title once #565 ships in a release.
- **Ffion's daily discussion PDF** and **Rhiannon's file** (now every three hours): both boxes
  read both.
- **brc-data-ops:** the GEFS basin-precip Slurm job (`gefs_precip` reads `unscheduled`), and
  the 48-hour points cron under MDT (before March).
- **clyfar:** stop the meteogram PNGs (clyfar #27), then John's call on the heatmap PNGs.

## 7. Next steps

1. **John's calls in §5**, then the merges and a `.dev` deploy.
2. **#575's `CLAUDE.md` line** once this PR is in (§4).
3. **#552, part 3:** the homepage tiles and town temperatures. The lights' sentences carry °F
   and mph from the server (`server/statusLights.js`): a design of its own. Road tiles take
   km/h on Metric.
4. **The website side of §6's point 1** (the TAF sentence when `taf` is null), and point 3's
   manifest note.
5. **Prod's own numbers for #574** (the held road answer), on the prod box.
6. **The rest of #489** (dead roads scripts, CSS and routes): Michael's issue.
