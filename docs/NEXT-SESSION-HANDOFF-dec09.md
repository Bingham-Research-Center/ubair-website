# Next Session Handoff — Dec 09

Where things stood at 10:15Z on 9 Dec 2026, for John and for the next agent on either website
box: the dev box reads it from `origin/dev`, and the ops box, which has no route to the dev box,
with `git show origin/dev:docs/NEXT-SESSION-HANDOFF-dec09.md`. CHPC sessions start from
`NWP-PRODUCER-HANDOFF-nov20.md` §0 instead. Check every line against `scripts/probe.py` and
`gh pr list` before acting. Rules that last are in `CLAUDE.md`. This file holds only where
things stand, and the next `*-HANDOFF-*.md` replaces it (the v2.4.0 to v2.5.1 trains are in
git history).

**The v2.5.2 train is open** (John, 9 Dec: bump, then `ops`, then `main`). basinwx.com runs
v2.5.1 and `main` mirrors it. `dev` carries six PRs merged after v2.5.1 (§2): the aviation
tidy, the U.S./Metric switch on `/forecast_weather`, the roads hour buttons and dead CSS, the
`airport_wx` ignore line and a DEPLOYMENT note. `.dev` has run all of it since 09:58Z. This
file's PR strips `dev` to 2.5.2; the promotion PR is a draft until it merges. **Until the
reopen nothing else merges into `dev`, and `.dev` is not deployed.** John wants every airport
file on both hosts: the go to CHPC is brc-data-ops O27 (§4).

## 1. Where things stand

| | Version | Commit |
|---|---|---|
| `ops` | 2.5.1, tag `v2.5.1`, GitHub release (08:08Z) | `84f5f8f` (#579) |
| www.basinwx.com | 2.5.1, manifest 2.12.0 (`probe.py`: `release matches newest tag v2.5.1`) | `84f5f8f`, started 08:20:39Z |
| `main` | v2.5.1, the same tree as `ops` | `cc4871e` (#580) |
| `dev` | 2.5.2-dev until this file's PR, then 2.5.2; manifest 2.12.0 | `06e0a90` (#584, 09:57Z), plus this file's PR |
| www.basinwx.dev | 2.5.2-dev, manifest 2.12.0 | `06e0a90`, started 09:58:25Z. **v2.5.2 is cut from it** |

- **v2.5.1 carries #557, #564, #565 and #577:** road popups and closures, the road forecast
  along US-40, the Interim Update outlook kind, and the aviation Industry axis.
  - The dev box ran the strip (#578), the promotion (#579), the tag and the release.
  - John deployed prod at 08:20Z.
  - The ops session merged #580 and #581 (08:21–08:22Z), each with its audit comment.
  - `.dev` was deployed at the reopen (08:30Z, on John's OK). After it: `probe.py` ok, pm2
    alone on 3001, no Claude variable by name, an upload accepted at 08:30:47Z.
- **basinwx.com after the deploy:** from the dev box, at 390 and 1366 px, `/roads`,
  `/forecast_outlooks` and `/aviation` (three views, KVEL and K74V): no failed request,
  console error or sideways scroll. The ops session checked the port and the served scripts.
- **An unattended upgrade restarted the dev box's pm2 at 06:09Z.** libc6 and libicu were
  upgraded, then needrestart restarted `pm2-deploy.service`, and the apps came back from the
  saved dump, healthy. basinwx.com restarted at 06:22Z the same morning, probably for the
  same reason.
- **Tidied on John's word:** the merged worktrees and branches of #577, #578 and #581, and
  eight old local branches already in `dev`.
- **The suite:** 2,115 tests in 134 suites, green on a trial merge of `dev` with the six PRs
  below and this file's (dev box, `iconNames` with the symlink): the tree `dev` now has, plus
  docs.
- **Files on basinwx.com that the manifest does not list:** `probe.py www.basinwx.com` names
  `test_obs.json` (observations) and `clustering_summary.json` (forecasts). John's to keep or
  delete (prod only).

## 2. Pull requests

**Merged into `dev` on 9 Dec, after v2.5.1** (each on John's OK by number, in the merge Q&A,
each with an audit comment):

| PR | Who | What | Merge |
|---|---|---|---|
| #583 | Claude | `/aviation`: nothing empty takes room (headwind only when there is one, keys only for what is drawn, no TAF line where none is issued, no empty chart boxes) | `8c3f94d` |
| #582 | the ops session | `.gitignore` for `airport_wx_*.json`. Prod has the same line in `.git/info/exclude` as a stopgap, to delete once this reaches `ops` | `6742871` |
| #573 | Claude | Part of #489: dead roads popup and legend CSS gone; ratchet lowered | `bd78465` |
| #574 | Claude | `DEPLOYMENT.md` §12 fix 3, #555 measured on `.dev` (the gzip call stays open, §3) | `5e4323b` |
| #567 | Michael | `/roads`: the map's hour buttons are hours still ahead, the corridor table's four | `41c45a1` |
| #575 | Claude | #552 part 2: the U.S./Metric switch on `/forecast_weather`, with the metric map bands as proposed (accepted by John) and its `CLAUDE.md` lines | `a840729` |
| #584 | Claude | The handoff closed out; `CLAUDE.md` and the README up to date. `.dev` deployed at it, 09:58Z: `probe.py` ok, pm2 alone on 3001, an upload accepted, the changed pages clean in U.S. and Metric | `06e0a90` |

They were checked as one trial merge first: `npm test` (2,115), then the changed pages over
live `.dev` at 390 and 1366 px in U.S. and Metric (`/`, `/live_aq`, `/roads`,
`/forecast_weather` in three views, `/aviation`). There was no failed request, console error
or sideways scroll. On Metric, the only °F or mph left are in the LLM text, shown as written.

**Open:**

| PR | Who | What | State |
|---|---|---|---|
| this file's, `chore/strip-v2.5.2` | Claude | The strip: `package.json` 2.5.2-dev → 2.5.2, this file, and the producer handoff's P33 to P38 | Ready; squash |
| the promotion, `dev` → `ops` | Claude | `Merge dev into ops: v2.5.2` | Draft until the strip merges |
| #576 `fix/open-meteo-bounded` | Michael | Fix 5 of #540: Open-Meteo is asked only about the roads page's own places, at most four times an hour each | Waits: John asked why the site uses Open-Meteo at all (§3) |
| #451 `feat/outlook-email` | John | An outlook emailed once, after a hold | Draft, set aside 8 Dec |
| #401 `quinten-changes` | Quinten | His draft | Nothing left to land; tell Quinten before closing |

## 3. What needs John

- **Open-Meteo, and so #576:** John asked why the site uses it. It answers `/roads`'
  camera and road clicks and the summary cards' fallback, through
  `/api/road-weather/openmeteo/:lat/:lon`, and `/fire`'s fire-weather numbers at the Basin's
  middle (`server/fireWeatherService.js`). It is free, keyless and non-commercial, under
  10,000 calls a day. Keep it and bound it (#576), or replace the roads lookups with CHPC's
  HRRR points.
- **#574's call:** hold the gzipped bytes of `/api/road-weather` too? A held answer costs
  14.4 ms of CPU on `.dev`, about 12 of it JSON and gzip again per request. Holding the bytes
  would make it about 2.
- **The v2.5.2 train, each step on its own OK:** the strip (squash); the promotion (a merge
  commit); the tag `v2.5.2` and the GitHub release; John's deploy of
  prod; `Merge ops into main: v2.5.2 release`; the reopen at 2.5.3-dev, then a `.dev` deploy.
- **On prod, right after the v2.5.2 deploy:** delete the `airport_wx` line from
  `.git/info/exclude`, as `.gitignore` then carries it (#582). Check with `git check-ignore -v`.
- **The airport files to both hosts** (John, 9 Dec: all of them): the CHPC session needs his
  OK for brc-data-ops O27, a PR there and one crontab line (§4).
- **#539 on a phone:** on either site, open `/roads`, press "HRRR forecast", go to another
  page, press back. The hour buttons should still work.
- **Set aside, still John's:** #451 (is the email wanted this season, and whose SMTP server)
  and #401.
- **Carried from 6 Dec, not rechecked:**
  - Ffion's text on basinwx.com on a schedule (keep it, or `.dev` only).
  - What the road colours mean (#337).
  - Rotating the UDOT key, and the camera passwords (Seth).
  - #500 (the webcams link).
  - P32 (which chance of rain or snow to show).
  - #168 (the keep-window).
  - When the launch sash comes down (`public/js/launchBanner.js`).
  - The 12 Nov test outlook on `.com` (#253).
  - Rangely on the homepage map.
  - #311 in the GitHub UI.
  - Dark mode (#355).
  - The funders list (#291).

## 4. The producers

Every ask and its state is in `NWP-PRODUCER-HANDOFF-nov20.md` §0; the airports are §12.

- **The airport files (P33 to P38).** brc-tools #107 and #108 merged at 05:30Z on 9 Dec.
  - On `.dev`:
    - `airport_wx_*` every 10 minutes.
    - The crosswind at all four airports, 18 h with ceiling and visibility. KVEL's is written
      at :57 and the other three at :07, with no sign of the old 6-hour KVEL line beside it.
    - NBM's airport file, hourly runs.
    - No REFS file yet.
  - On basinwx.com: KVEL's crosswind file alone.
  - **John, 9 Dec: every airport file to both hosts, REFS from its first file.** The airport,
    NBM and METAR files were checked on `.dev` (the page draws them at all four airports, in
    every view). For CHPC: brc-data-ops O27, one PR there with John's OK per crontab change.
    Drop the `.dev` pin in the O24–O26 wrappers and `slurm/refs_airports.slurm`; the KVEL
    wrapper sends all four airports; remove O23's `5 * * * *` line. Then O28: send the
    installed lines back for the manifest's frequencies (P38).
  - **REFS** (O25): the first submission was due 10:10Z on 9 Dec, and no file had reached
    either box by 10:13Z. Its log is `~/logs/refs_airports.log` and the Slurm output beside it.
- **Left from the contract check of #107 and #108:**
  - A run with no ceiling at all sends all-null series (`aviation.py:173` says it never does).
    The HRRR row then reads "not known" for every hour.
  - The manifest's `nbm_airports` note says hours 27 to 72, but NBS sends whatever follows
    hour 25. The note wants rewording.
  - Unseen so far: how AWC's JSON writes M1/4SM. An unknown string would give a null
    visibility, so the worst fog would read "not known".
- **The tropopause** reaches both boxes on the hub's schedule: 01:00, 06:25, 12:30 and
  18:30 UTC. If `.com` falls behind, read `~/adsb-data/website-tropopause.log` on the hub
  (403: prod's `.env` lost the hub; 401: the hub's key is not prod's).
- **brc-data-ops #13** (`bin/issue-outlook`) takes the template from `origin/ops`, so its
  `interim` command drafts the right title now that v2.5.1 is on `ops`.
- **Ffion's daily discussion PDF** and **Rhiannon's file** (every three hours): both boxes
  read both.
- **brc-data-ops:** the GEFS basin-precip Slurm job (`gefs_precip` reads `unscheduled`), and
  the 48-hour points cron under MDT (before March).
- **clyfar:** stop the meteogram PNGs (clyfar #27), then John's call on the heatmap PNGs.

## 5. Next steps

1. **The v2.5.2 train** (§3), the stopgap on prod, and CHPC's O27.
2. **#576,** once John decides on Open-Meteo (§3). Michael offered a small follow-up to #567:
   drop the "+3h" from the roads caption and popup title.
3. **#552, part 3:** the homepage tiles and town temperatures. The lights' sentences carry °F
   and mph from the server (`server/statusLights.js`), so this is a design of its own. Road
   tiles take km/h on Metric.
4. **The `nbm_airports` manifest note** (§4).
5. **Prod's own numbers for #574** (the held road answer), on the prod box.
6. **The rest of #489** (dead roads scripts, CSS and routes): Michael's issue.
