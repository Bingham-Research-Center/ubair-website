# Next Session Handoff — Dec 09

Where things stood at 19:30Z on 9 Dec 2026, for John and for the next agent on either website
box: the dev box reads it from `origin/dev`, and the ops box, which has no route to the dev box,
with `git show origin/dev:docs/NEXT-SESSION-HANDOFF-dec09.md`. CHPC sessions start from
`NWP-PRODUCER-HANDOFF-nov20.md` §0 instead. Check every line against `scripts/probe.py` and
`gh pr list` before acting. Rules that last are in `CLAUDE.md`. This file holds only where
things stand, and the next `*-HANDOFF-*.md` replaces it (the v2.4.0 to v2.5.2 trains are in
git history).

**v2.5.2 has shipped:** basinwx.com runs it, `main` mirrors `ops`, and `dev` is at 2.5.3-dev.
**Every airport file reaches both hosts** since CHPC's O27 went live at 14:41Z. After the
release, `dev` took CHPC's manifest 2.12.1 (the airport schedules, #589), the mobile-menu fix
(#595) and manifest 2.12.2 (Clyfar's schedules in UTC, #594). `.dev` has run the first two since
19:03Z and takes #594 and this file at the deploy after this file's PR (John's OK, 9 Dec).
Nothing is mid-train.

## 1. Where things stand

| | Version | Commit |
|---|---|---|
| `ops` | 2.5.2, tag `v2.5.2`, GitHub release | `c3e1f6b` (#586) |
| www.basinwx.com | 2.5.2, manifest 2.12.0 (`probe.py`: `release matches newest tag v2.5.2`) | `c3e1f6b`, started 10:33:54Z |
| `main` | v2.5.2, the same tree as `ops` | `917bf55` (#587) |
| `dev` | 2.5.3-dev, manifest 2.12.2 | `3ce54f2` (#594), plus this file's PR |
| www.basinwx.dev | 2.5.3-dev, manifest 2.12.1 | `87b5b97`, started 19:03:08Z, until the deploy after this file's PR |

- **The v2.5.2 train:** the strip (#585), the promotion (#586), the tag and the release, then
  John's deploy of prod (10:33Z), `main` (#587) and the reopen (#588), each on John's OK.
  Its PRs, #583, #582, #573, #574, #567, #575 and #584, are in git history.
- **basinwx.com after the deploy:** from the dev box, 25 loads in U.S. and Metric at 390 and
  1366 px (`/`, `/live_aq`, `/roads`, `/forecast_weather` in three views, `/aviation`): no
  failed request, console error or sideways scroll.
- **`.dev` at `87b5b97`** (19:03Z, on John's OK):
  - `probe.py` ok. The six aviation families and `gefs_precip` read `fresh` against their
    schedules, where they read `unscheduled` before.
  - pm2 alone on 3001, no Claude variable by name, the first upload accepted at 19:05:49Z.
  - The same 25 loads, all clean.
- **The suite:** 2,119 tests in 135 suites, green on `dev` with #595 (dev box, `iconNames`
  with the symlink).
- **Tidied on John's word (9 Dec):**
  - The v2.5.2 strip and reopen branches and worktrees, and #595's.
  - The three agents' navbar branches (#591 to #593, closed for #595).
  - Three old local branches.
  - #401: closed. Ten of Quinten's thirteen commits shipped through #350; the other three were
    for features since removed.
  - Quinten's May sports dashboard (the local branch `rebased/feature/braxton-sports`, his
    commit): kept as the tag `parked/quinten-sports-2026-05`, the branch deleted. The sports
    work is all Quinten's now.
- **Files the manifest does not list:**
  - `test_obs.json`: tracked in git since 30 Sep 2025, and this file's PR deletes it. `.dev`
    loses it at the next deploy.
  - On prod, John deletes it by hand before the next deploy (§3). If `npm run test-api` ever
    rewrote the copy there, a pull that deletes it would refuse; deleting it first is safe
    either way.
  - `clustering_summary.json` on `.com`: Clyfar's unstamped prototype of 4 Feb, which
    `pruneStatic` keeps.
  - `forecast_rrfs_surface_layers_*` on `.dev`: the hand-run RRFS draft of 21 Nov (O9), which
    waits on a manifest entry.

## 2. Pull requests

**Merged into `dev` after v2.5.2** (#589 and #595 on John's OK by number, each with an audit
comment; #594 from John's account at 19:20Z):

| PR | Who | What | Merge |
|---|---|---|---|
| #589 | the CHPC session | Manifest 2.12.1: the six aviation families and GEFS precipitation get CHPC's installed lines as their `frequency`, in UTC (P38) | `7bd5f63` |
| #595 | Claude | Only the arrow button opens the mobile menu; a sideways swipe left still closes it (not on `/roads`); its label reads "Open menu" / "Close menu". Fixes #590. Thanks to Taylor for spotting it | `87b5b97` |
| #594 | the CHPC session | Manifest 2.12.2: Clyfar's eight schedules in UTC, `15 4,10,16,22 * * *`, as CHPC's O8 wrapper now submits (brc-data-ops #20, 19:01Z, John's OK). The same instants under MST; the interval stays 360 minutes | `3ce54f2` |

#595 was chosen over three agents' drafts (Copilot's #591 pushed nothing; Claude's #592 and
Codex's #593 opened from the left edge only, which phones keep for "back"). It was checked in
Chromium with emulated touch; emulated touches report `screenX` as 0, so the old bug does not
show there. A real phone is still to try (§3).

**Open:**

| PR | Who | What | State |
|---|---|---|---|
| this file's, `docs/close-dec09` | Claude | This file, the producer handoff's §0, the README's credits, the Braxton leftovers in a script and a doc, `test_obs.json` out of git | Ready |
| #576 `fix/open-meteo-bounded` | Michael | Fix 5 of #540: Open-Meteo is asked only about the roads page's own places, at most four times an hour each | Waits: John asked why the site uses Open-Meteo at all (§3) |
| #451 `feat/outlook-email` | John | An outlook emailed once, after a hold | Draft, set aside 8 Dec |

## 3. What needs John

- **On prod:**
  - The stopgap: delete the `airport_wx` line from `.git/info/exclude`, since `ops`'s
    `.gitignore` carries it (#582). Check with
    `git check-ignore -v public/api/static/observations/airport_wx_20261209_1000Z.json`,
    which should name `.gitignore`. Skip it if already done.
  - Before the next deploy:
    `rm public/api/static/observations/test_obs.json public/api/static/forecasts/clustering_summary.json`.
- **Open-Meteo, and so #576:** John asked why the site uses it.
  - What uses it:
    - `/roads`' camera and road clicks, and the summary cards' fallback, through
      `/api/road-weather/openmeteo/:lat/:lon`.
    - `/fire`'s fire-weather numbers at the Basin's middle (`server/fireWeatherService.js`).
  - It is free, keyless and non-commercial, under 10,000 calls a day.
  - The choice: keep it and bound it (#576), or replace the roads lookups with CHPC's HRRR
    points.
- **#574's call:** hold the gzipped bytes of `/api/road-weather` too? A held answer costs
  14.4 ms of CPU on `.dev`, about 12 of it JSON and gzip again per request. Holding the bytes
  would make it about 2.
- **On a phone, after the next `.dev` deploy or now:**
  - #595: panning a chart to the right leaves the menu shut, the arrow opens it, and a swipe
    left closes it.
  - #539: on `/roads`, press "HRRR forecast", go to another page, then press back. The hour
    buttons should still work.
- **Set aside, still John's:** #451 (is the email wanted this season, and whose SMTP server).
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

- **The airport files (P33 to P38) are done.**
  - Every family has reached both hosts since O27 went live at 14:41Z (brc-data-ops #17).
    - The first `.com` file is `airport_wx_20261209_1450Z.json`.
    - REFS on `.com` starts with the 12Z run, at about 16:13Z.
    - REFS's first file, the 06Z run, reached `.dev` at 10:13:24Z: four airports, 60 steps,
      14 members.
  - The page draws every family at all four airports.
  - P38 is manifest 2.12.1 (#589): on `.dev` now, on `.com` with the next release.
- **O5 (brc-data-ops #18, 17:30Z):** the points48 and GEFS-precipitation lines gate on the UTC
  hour, as REFS does, so their UTC times hold under MDT.
- **O8 (brc-data-ops #20, 19:01Z, John's OK):** Clyfar's line sits behind a wrapper that submits
  only at 04, 10, 16 and 22 UTC, so Clyfar keeps 04:15 to 22:15Z all year. Manifest 2.12.2
  (#594) states it. Every job tied to a model run now keeps its UTC time.
- **Left from the contract check of brc-tools #107 and #108:**
  - A run with no ceiling at all sends all-null series (`aviation.py:173` says it never does).
    The HRRR row then reads "not known" for every hour.
  - The manifest's `nbm_airports` note says hours 27 to 72, but NBS sends whatever follows
    hour 25. The note wants rewording.
  - Unseen so far: how AWC's JSON writes M1/4SM. An unknown string would give a null
    visibility, so the worst fog would read "not known".
- **The tropopause** reaches both boxes on the hub's schedule: 01:00, 06:25, 12:30 and
  18:30 UTC. If `.com` falls behind, read `~/adsb-data/website-tropopause.log` on the hub
  (403: prod's `.env` lost the hub; 401: the hub's key is not prod's).
- **brc-data-ops #13** (`bin/issue-outlook`) takes the template from `origin/ops`.
- **Ffion's daily discussion PDF** and **Rhiannon's file** (every three hours): both boxes
  read both.
- **clyfar:** stop the meteogram PNGs (clyfar #27), then John's call on the heatmap PNGs.

## 5. Next steps

1. **The prod steps** (§3): the stopgap line and the two stray files.
2. **#576,** once John decides on Open-Meteo (§3). Michael offered a small follow-up to #567:
   drop the "+3h" from the roads caption and popup title.
3. **#552, part 3:** the homepage tiles and town temperatures. The lights' sentences carry °F
   and mph from the server (`server/statusLights.js`), so this is a design of its own. Road
   tiles take km/h on Metric.
4. **The `nbm_airports` manifest note** (§4).
5. **Prod's own numbers for #574** (the held road answer), on the prod box.
6. **The rest of #489** (dead roads scripts, CSS and routes): Michael's issue.
