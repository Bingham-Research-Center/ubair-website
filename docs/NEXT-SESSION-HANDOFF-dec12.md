# Next Session Handoff — Dec 12

Where things stood at 12:30Z on 14 Dec 2026, for John and for the next agent on either website
box: the dev box reads it from `origin/dev`, and the ops box, which has no route to the dev box,
with `git show origin/dev:docs/NEXT-SESSION-HANDOFF-dec12.md`. CHPC sessions start from
`NWP-PRODUCER-HANDOFF-nov20.md` §0 instead. Check every line against `scripts/probe.py` and
`gh pr list` before acting. Rules that last are in `CLAUDE.md`. This file holds only where
things stand, and the next `*-HANDOFF-*.md` replaces it (the v2.5.2 train and the days after it
are in git history and in `NEXT-SESSION-HANDOFF-dec09.md` at `ca91683`).

**v2.5.3 has shipped and the train is closed** (John, 12 Dec). basinwx.com has run it since
06:35:57Z, `main` mirrors it (#600), `dev` reopened at 2.5.4-dev (#601), and `.dev` runs that
since 06:55:06Z. It carries five PRs (§2), the newest a chart of how many GEFS runs have rain
or snow each day (#597), now seen in a browser on both hosts. **Both boxes want a reboot**
(§3), and **Clyfar's late runs cost Ffion its slots** (§4).

**14 Dec:** both boxes healthy, every product fresh; Clyfar and Ffion on time since 06:25Z on
12 Dec. #602 merged (manifest 2.12.4). John said yes to retiring Clyfar's heatmap PNGs (P39):
#604 (manifest 2.12.5) first, then clyfar #30. Eleven finished branches deleted on his word.
Reboots and Ffion are set aside (§3). Later that day, on John's calls: #605 (slush at or below
32 °F is red, #503), #606 (roads docs, #490), #607 (prune rules: images 30 days), and the
7-day ozone chart on `/live_aq` (#608), fed by CHPC's P40 file (#604, manifest 2.13.0, P40 and
P41 in the producer handoff's §13). The popup on both AQ maps is trimmed to three rows.

## 1. Where things stand

| | Version | Commit |
|---|---|---|
| `ops` | 2.5.3, tag `v2.5.3`, GitHub release | `8e9bc83` (#599) |
| www.basinwx.com | 2.5.3, manifest 2.12.3 (`probe.py`: `release matches newest tag v2.5.3`) | `8e9bc83`; deployed 06:35:57Z on 12 Dec; restarted by nobody at 06:57:34Z on 13 Dec (`ingest.ready`, uploads accepted; prod's `/var/log/apt/history.log` will say if needrestart did it) |
| `main` | v2.5.3, the same tree as `ops` | `cb53cd0` (#600) |
| `dev` | 2.5.4-dev, manifest 2.12.4 | `26fc2b3` (#602), plus this file's PR |
| www.basinwx.dev | 2.5.4-dev, manifest 2.12.3 (`probe.py`: ok) | `e92ed7e`, started 06:55:06Z on 12 Dec |

- **v2.5.3 carries:**
  - #589 and #594: manifest 2.12.1 and 2.12.2, the airport files' and GEFS precipitation's
    schedules, and Clyfar's in UTC. With them on prod, those seven products read `fresh` on
    `.com` too, so CHPC's freshness alerts (O14) can call them late there.
  - #595: only the button opens the mobile menu.
  - #596: the 9 Dec close, and `test_obs.json` out of git.
  - #597: rain and snow, day by day, on `/forecast_weather`'s Industry view; manifest 2.12.3
    (§2).
- **Health at 05:10Z on 12 Dec** (`probe.py` on both boxes: ok):
  - Every scheduled product fresh on both boxes but `llm_forecasts` (§4).
  - The last 2,000 uploads (from 15:52Z on 10 Dec) are the same files on both boxes, within a
    second; no refusal since 8 Dec.
  - The seven main pages answer 200 on both; the homepage's four lights are live, none grey.
  - Prod: pm2 alone on 3000 with no Claude variable by name; one line in the error log since
    9 Dec (an Open-Meteo timeout for `/fire`); the certificate has 35 days and renews through
    nginx on certbot's timer.
- **The deploy of prod, 06:35Z on 12 Dec (John's OK, run by Claude):**
  - The two stray files deleted first (`test_obs.json`, `clustering_summary.json`); the
    `airport_wx` stopgap line was already gone from `.git/info/exclude`.
  - `git pull --ff-only origin ops` to `8e9bc83` and `npm install`, each exit 0; the clean
    restart from `CLAUDE.md`.
  - pm2 alone on 3000, no Claude variable by name, `ingest.ready`, vendor assets ok. The first
    upload was accepted two seconds after the start. `probe.py`: ok, `release matches newest
    tag v2.5.3`, and the seven newly scheduled products read `fresh`.
  - The seven main pages, `gefsPrecip.js` and `mobile-menu.js` answer 200;
    `/api/weather-forecast/gefs/precip` answers `ok` with the three rows.
  - `dump.pm2` (28 Oct) holds `ubair-site` from this tree with no Claude variable, and
    `node.service` is disabled, so a reboot brings back 2.5.3.
- **`.dev`'s deploy, 06:55Z on 12 Dec (John's OK, from the dev box):**
  - `git merge --ff-only origin/dev` to `e92ed7e` and `npm install`, each exit 0; the clean
    restart from `CLAUDE.md`.
  - pm2 alone on 3001, no Claude variable by name on either app, `ingest.ready`. The first
    upload after the start was accepted at 06:57:32Z. `probe.py`: ok.
  - `/`, `/live_aq`, `/roads`, `/aviation` and `/forecast_air_quality` answer 200; #597 is
    clean in Chromium (§2).
  - Earlier, at 06:23:51Z, an unattended libstdc++ upgrade had restarted `pm2-deploy.service`
    through needrestart. Both apps came back from the dump, as on 9 Dec; nothing was lost.
- **Disk on prod:** 28 of 49 GB. Uploads add about 104 MB a day (forecasts 64, Clyfar's
  heatmap PNGs 19, observations 18, road forecast 3), so about six months are left. 250,000 of
  the 298,000 files under `public/api/static` are over 60 days old; nothing prunes them (#168).
- **The suite:** 2,148 tests in 137 suites, green with #597 (ops box, in a worktree with the
  live `node_modules`; `iconNames` with the symlink).

## 2. Pull requests

**Merged into `dev` after v2.5.2:**

| PR | Who | What | Merge |
|---|---|---|---|
| #589 | the CHPC session | Manifest 2.12.1: the six aviation families and GEFS precipitation get CHPC's installed lines as their `frequency`, in UTC (P38) | `7bd5f63` |
| #595 | Claude | Only the arrow button opens the mobile menu; a sideways swipe left still closes it (not on `/roads`). Fixes #590 | `87b5b97` |
| #594 | the CHPC session | Manifest 2.12.2: Clyfar's eight schedules in UTC, `15 4,10,16,22 * * *` | `3ce54f2` |
| #596 | Claude | The 9 Dec close; `test_obs.json` out of git | `ca91683` |
| #597 | Claude | GEFS rain and snow, day by day (P32), on John's calls of 12 Dec. Merged on his OK by number, with an audit comment | `1f8f77b` |
| #598, #599 | Claude | The strip to 2.5.3 (squash), then `Merge dev into ops: v2.5.3`; tag `v2.5.3` and the GitHub release. Each on John's OK by number, with an audit comment | `8574356`, `8e9bc83` |
| #600, #601 | Claude | `Merge ops into main: v2.5.3 release` (merge commit; `main`'s tree equals `ops`), then the reopen at 2.5.4-dev (squash). Each on John's OK by number, with an audit comment | `cb53cd0`, `e92ed7e` |
| #602 | Claude | Manifest 2.12.4, wording only: NBS's forecast hours as brc-tools sends them, and `road-forecast`'s series read whole (#490). On John's OK, 14 Dec. Not yet on `.dev` | `26fc2b3` |

- **#597 in short** (`docs/features/WEATHER-FORECAST-PAGE.md` has the rest):
  - Under the two GEFS charts on Industry, a small bar panel each for any rain or snow (0.01 in
    of water or more), 1 in of snow or more and 4 in or more: how many of the 31 runs reach it
    each day, for the Basin floor. "9 of 31 runs", never a chance.
  - New route `GET /api/weather-forecast/gefs/precip`: 2.4 kB, worked out once per file.
  - Every count recounts from the members' daily totals on a real file (the 18Z run of 11 Dec).
  - **Seen in Chromium from the dev box,** on basinwx.com before #600 and on `.dev` after its
    deploy: `/forecast_weather` Industry at 390 and 1366 px in U.S. and Metric, Public and
    Forecasters in U.S., 16 loads. No failed request, console error or sideways scroll. Only
    Industry asks for `/api/weather-forecast/gefs/precip` (200). At 390 px the first panel's
    title fits on one line in both units.

**Open:**

| PR | Who | What | State |
|---|---|---|---|
| this file's, `docs/handoff-dec12-dev-deploy` | Claude | This file, to 14 Dec | Ready |
| #604 `manifest/images-unscheduled` | Claude | Manifest 2.12.5: `images` ad-hoc, so neither box calls it stale once Clyfar's heatmap PNGs stop (P39). Must be on both boxes before clyfar #30 merges | Ready; CI to pass |
| clyfar #30 `fix/stop-heatmap-pngs` | Claude | Clyfar stops uploading its 62 heatmap PNGs a run, as #27 did the meteograms; they stay on disk | Draft until 2.12.5 is on both boxes; its full suite is to run in `clyfar-nov2025` |
| #576 `fix/open-meteo-bounded` | Michael | Fix 5 of #540: Open-Meteo is asked only about the roads page's own places, at most four times an hour each | Waits on John's Open-Meteo answer (§3). CI green, merges cleanly |
| #451 `feat/outlook-email` | John | An outlook emailed once, after a hold | Draft, set aside 8 Dec |

## 3. What needs John

- **Both boxes want a reboot** (set aside by John, 14 Dec):
  - Prod: kernels 6.8.0-149, -151 and -155 are installed; -147 runs. libc6 and dbus also wait.
    Up 46 days on 12 Dec. pm2 brings back 2.5.3 (§1).
  - The dev box: the same (`/var/run/reboot-required`: the three kernels, libc6, dbus), -147
    running, up 46 days. `deploy` has no sudo: root or the Linode console. pm2 brings back
    `regs-alpha` and `basinwx-dev`.
  - After each, check `ss -ltnp 'sport = :3000'` (3001 on dev), `ingest.ready` and
    `probe.py` (`CLAUDE.md`, "Checking a box").
- **Ffion misses runs when Clyfar is late** (§4): set aside by John (14 Dec), as work outside
  this repo. No slot missed from 12 to 14 Dec.
- **Decisions that unblock ready work:**
  - **Open-Meteo**: keep it and bound it (#576), or move the roads lookups to CHPC's HRRR
    points. What uses it: `/roads`' camera and road clicks and the summary cards' fallback
    (`/api/road-weather/openmeteo/:lat/:lon`), and `/fire`'s numbers (`server/fireWeatherService.js`).
    #486 (Open-Meteo values under UDOT's name) goes with it.
  - **The keep-window (#168)**: `scripts/prune-static.js` has never run with `--apply`. Its dry
    run on `.dev`, 14 Dec: 122,281 of 152,773 files, 4.7 GB, would go under its 30-day
    windows. Every Clyfar file is kept for ever, the 1.1 GB of PNGs under `images/` included.
  - **#538, a week of readings per air-quality site:** Michael measured it (8 Dec). Built on
    each request costs too much; a job on the box writing a 3 kB file per site costs next to
    nothing. Which route, and which stations, is John's.
- **#574's call:** hold the gzipped bytes of `/api/road-weather` too (about 2 ms a held answer
  against 14.4)?
- **Done on a phone (John, 14 Dec: LGTM):** #595 and #539.
- **Later, John's ask:** a ruthless de-bloat of scratch and junk: for example the local
  `pr/*` refs in the dev box's checkout, the old worktrees under `~/worktrees/`, and
  Michael's `feat/road-surface-study` (11 commits since August, no PR).
- **Set aside, still John's:** #451 (is the email wanted this season, and whose SMTP server).
- **Carried from 6 Dec, not rechecked:** Ffion's text on basinwx.com on a schedule; what the
  road colours mean (#337); rotating the UDOT key and the camera passwords (Seth); #500 (the
  webcams link); P32's other amounts (#597 shows three); #168; when the launch sash comes down
  (`public/js/launchBanner.js`); the 12 Nov test outlook on `.com` (#253); Rangely on the
  homepage map; #311 in the GitHub UI; dark mode (#355); the funders list (#291).

## 4. The producers

Every ask and its state is in `NWP-PRODUCER-HANDOFF-nov20.md` §0; the airports are §12. The
producer repos had nothing new after 9 Dec but the hub's tail names (`brc-adsb-buffer`).

- **Ffion (`llm_forecasts`) missed three of its nine slots from 10 to 12 Dec, and three others
  since 9 Dec landed late.** Its slots are
  04:55, 10:55, 16:55 and 22:55 UTC (brc-data-ops `cron/submit_ffion_tabs.sh`).
  - Missed: 16:55Z and 22:55Z on 10 Dec, 22:55Z on 11 Dec.
  - Late: 12:25Z on 9 Dec, 06:27Z on 10 Dec, 06:25Z on 12 Dec (each about 90 minutes after
    its slot).
  - The product read `stale` on both boxes at 05:10Z on 12 Dec, 12 h after the file before.
  - Why is in CHPC's `~/logs/ffion/submissions.log` and `slurm-<job>.log`. The job runs Claude
    Opus with a 115-minute limit and output checks: a timeout, a rejected text or Slurm's
    queue are each possible.
  - No alert reached John's USU inbox. Where O14's and Slurm's mail go is the open half of A6.
  - **Most misses follow a late Clyfar run.** Ffion's job waits on `.dev` for Clyfar's
    `forecast_gefs_weather_percentiles_<run>.json` and gives up at its 115-minute limit
    (brc-data-ops `cron/ffion_tabs.py`, `wait_for_run`). Clyfar normally lands about 25
    minutes after its submission (about 04:40, 10:40, 16:40 and 22:40Z). It was about two
    hours late or more five times from 9 Dec: the 00Z run of 9 Dec at 12:25Z, the 18Z of 9 Dec
    at 06:26Z, the 12Z of 10 Dec at 00:27Z, the 12Z of 11 Dec at 02:12Z and the 18Z of 11 Dec
    at 06:25Z (times on `.dev`). Ffion's three late runs follow three of those, and its 22:55Z
    miss of 11 Dec the fourth (past the limit). Its two misses of 10 Dec do not: Clyfar landed
    at 16:39Z for the first and at 00:27Z, inside the limit, for the second. Only their logs
    say why.
  - Other GEFS jobs (points48, `gefs_precip`) were on time, so GEFS itself was there. Clyfar's
    own fetch or the Slurm queue is the likelier cause; clyfar #26 (a stalled read costs one
    slice, not the run) has been open since September.
  - John's choice: let Ffion wait longer than Clyfar's delays, or fall back to the run before.
- **P20 is done:** clyfar #27 merged at 20:45Z on 5 Dec, and the newest meteogram on prod is
  from the 06Z run of 5 Dec.
- **P32 is drawn** (#597): the page reads `daily.exceedance`'s `share`, `members`,
  `comparison` and `threshold_in`, with the days' `start`, `end` and `windows`. A rename is a
  manifest MAJOR. The job has no season gate, so the chart should run all year.
- **P4** (GEFS percentiles and members outside the ozone season) is needed before about March,
  or the two GEFS charts on Industry and the Forecasters ensemble say "unavailable".
- **Left from the contract check of brc-tools #107 and #108:**
  - A run with no ceiling at all sends all-null series; the HRRR row then reads "not known".
  - The manifest's `nbm_airports` note said hours 27 to 72; NBS's hours follow the run hour
    and brc-tools sends those after hour 25. #602 rewords it (2.12.4).
  - Unseen so far: how AWC's JSON writes M1/4SM; an unknown string would read "not known".
- **The tropopause** reaches both boxes at about 01:00, 06:25, 12:30 and 18:30 UTC. If `.com`
  falls behind, read `~/adsb-data/website-tropopause.log` on the hub (403: prod's `.env` lost
  the hub; 401: the hub's key is not prod's).
- **brc-data-ops #13** (`bin/issue-outlook`) takes the template from `origin/ops`.

## 5. Next steps

1. **#604, then the v2.5.4 train,** then clyfar #30 on John's OK and a pull on CHPC (P39).
2. **#576** once John answers on Open-Meteo.
3. **The decisions in §3:** Open-Meteo (#576), the keep-window (#168), #538's route.
4. **#552, part 3:** the homepage tiles and town temperatures. The lights' sentences carry °F
   and mph from the server (`server/statusLights.js`), so this is a design of its own.
5. **Prod's own numbers for #574,** on the prod box.
6. **The rest of #489** (dead roads scripts, CSS and routes; #144's sign CSS folded in):
   Michael's issue.
7. **#479's last two boxes:** one bad record still fails a whole roads feed
   (`server/roadWeatherService.js:852`), and the scheduler's "3 views per camera" comment. The
   timeouts, cache-only page views, honest failures and stated rate are done (comment on #479).
8. **#490's other doc faults** and **#480** (UDOT's "camera is offline" card is graded).

Closed on 12 Dec as already done: #302 (haversine since 2 Nov), #306 (`met.js`, guarded by
`met.test.js`); #144 folded into #489. Branches deleted on John's word, 14 Dec: the v2.5.3
strip and reopen, `docs/handoff-dec09`, `docs/manifest-nbs-hours`, `feat/gefs-rain-snow-counts`,
`manifest/clyfar-utc`, `manifest/aviation-schedules`, `feat/outlook-interim`, and Michael's
merged `fix/roads-forecast-hours-ahead`, `fix/roads-forecast-on-the-road` and
`fix/roads-incident-popup`. Set aside: the reboots, Ffion (§3, §4).
