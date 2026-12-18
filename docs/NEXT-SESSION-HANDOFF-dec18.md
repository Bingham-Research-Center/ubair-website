# Next Session Handoff — Dec 18

Where things stood at 04:45Z on 18 Dec 2026, for John and for the next agent on either website
box: the dev box reads it from `origin/dev`, and the ops box, which has no route to the dev box,
with `git show origin/dev:docs/NEXT-SESSION-HANDOFF-dec18.md`. CHPC sessions start from
`NWP-PRODUCER-HANDOFF-nov20.md` §0 instead. Check every line against `scripts/probe.py` and
`gh pr list` before acting. Rules that last are in `CLAUDE.md`. This file holds only where
things stand, and the next `*-HANDOFF-*.md` replaces it (12 to 14 Dec are in git history, in
`NEXT-SESSION-HANDOFF-dec12.md` at `c11dedf`).

**Fifteen pull requests merged into `dev` on 18 Dec, each on John's OK by number, and `.dev`
runs all of them since 04:35:12Z.** basinwx.com is untouched on v2.5.3: nothing is released, and
the v2.5.4 train has not begun. What `.dev` has that prod does not: manifest 2.13.1 (§4), the
7-day ozone chart drawing CHPC's hourly file, shorter popups on both AQ maps, slush at or
below 32 °F in red, Open-Meteo bounded to the roads page's own places with a 40-minute hold,
about 2,000 lines of dead roads code gone (#489), and a true start time on `/api/health`.

## Dev deployment pending for the Clyfar comparison

After this change merges, deploy on **www.basinwx.dev only**. CHPC owns
the [one paired issue](features/CLYFAR-FORECAST-PAGE.md#experimental-on-dev).
Look for `experiment_clyfar_background_20261217_1800Z.json` under
`/api/static/forecasts/` on dev. Its SHA-256 is
`a630a65decbd4ac81a844a87067836ee789482475d5b272431b5d351ee5e1ab9`.
The interface needs manifest 2.14.0 and the new app code.

As deploy in a clean normal operator shell, after checking the branch,
the incoming commits and the deployment instructions in `CLAUDE.md`, run

```bash
cd /srv/ubair-website && test "$(git branch --show-current)" = dev && test -z "$(git status --porcelain)" && git pull --ff-only origin dev && npm install && pm2 restart basinwx-dev
python3 scripts/probe.py www.basinwx.dev
```

In a Claude shell use the clean-environment PM2 procedure in `CLAUDE.md`.
Confirm the running commit, vendor assets, manifest and 31 paired members
on `/api/clyfar-forecast/experimental`. At 390 and 1366 px open the fourth
tab, check the December 17 18Z comparison, 30 paired values on January 2
and the dashed member reference. Return to Forecasters and confirm the
latest operational init and its own outlook. Check that .com still has
three tabs. No production deployment or schedule change belongs here.

## 1. Where things stand

| | Version | Commit |
|---|---|---|
| `ops` | 2.5.3, tag `v2.5.3`, GitHub release | `8e9bc83` (#599) |
| www.basinwx.com | 2.5.3, manifest 2.12.3 (`probe.py`: `release matches newest tag v2.5.3`) | `8e9bc83`; restarted by John's reboot at 01:34Z on 18 Dec (below) |
| `main` | v2.5.3, the same tree as `ops` | `cb53cd0` (#600) |
| `dev` | 2.5.4-dev, manifest 2.13.1 | `c435e0c` (#616), plus this file's PR |
| www.basinwx.dev | 2.5.4-dev, manifest 2.13.1 (`probe.py`: ok) | `c435e0c`, started 04:35:12Z on 18 Dec |

- **Health, from the dev box** (`probe.py`: ok for prod at 03:43Z and for `.dev` at 04:37Z):
  every scheduled product fresh, and none of the 2,000 uploads on record refused on either box.
  basinwx.com's certificate has 89 days. **`.dev`'s has 31 (it expires on 18 Jan 2027):** see
  that it renews; `deploy` has no sudo.
- **Prod after John's updates and reboot, seen from outside at 03:45Z:** `/`, `/live_aq`,
  `/roads`, `/forecast_weather`, `/forecast_air_quality`, `/aviation` and `/fire` answer 200,
  as do `/api/health/ingest` and `/api/road-weather`. No upload was lost across the reboot:
  `map_obs` was accepted at 01:30:42Z and at 01:35:35Z.
- **`.dev`'s deploy, 04:35Z on 18 Dec (John's OK, from the dev box):**
  - `git merge --ff-only origin/dev` from `78a230d` to `c435e0c` and `npm install`, each exit
    0; the clean restart from `CLAUDE.md`.
  - pm2 alone on 3001, no Claude variable by name on either app, `ingest.ready`, vendor assets
    ok. The first upload was accepted at 04:35:36Z. `probe.py`: ok.
  - `ozone_week` reads `fresh`, judged hourly; `images` reads `unscheduled` (P39).
  - `startedAt` is 04:35:12.855Z, half a second after pm2's own start time (#616).
  - `/`, `/live_aq`, `/roads`, `/forecast_weather`, `/forecast_air_quality`, `/aviation` and
    `/fire` answer 200.
  - **Headless Chromium at 390 and 1366 px, no failed request, console error or sideways
    scroll:** `/live_aq` (the 7-day chart from `ozone_week_20261218_0342Z.json`, all 11
    stations stepped through, the pointer readout, a trend in each of the 11 ozone popups, and
    a pressed trend opens the chart on its station), `/` and `/roads`.
  - The error log's one line at each start (`fireRestrictionsService: could not load
    summaries`) is old: it is there on 9 and 12 Dec too.
  - The checkout is clean: the ozone files are in `.gitignore` (#615).
- **Disk on `.dev`:** 53% of 49 GB, with 8.1 GB under `public/api/static`. It took 118 MB of
  uploads in the 24 hours to 03:45Z on 18 Dec (forecasts 68, images 28, observations 19, road
  forecasts 3). Prod, by its own session: 29 of 49 GB, 19 GB of it uploads, about 115 MB a
  day. Nothing prunes either (#168).
- **The ops box, 02:55Z on 18 Dec** (its own session, as root; its findings, not rechecked
  from here beyond the lines above):
  - **The 13 Dec restart was needrestart.** unattended-upgrades installed `libstdc++6` and
    `libgcc-s1` at 06:57:05Z, and `/var/log/unattended-upgrades/unattended-upgrades-dpkg.log`
    has "Restarting services... systemctl restart pm2-root.service". `history.log` lists only
    the packages. On the dev box that folder is root's: `deploy` reads `history.log` alone.
  - **John rebooted prod at 01:34Z on 18 Dec,** onto kernel 6.8.0-155 (down about 70 s); no
    reboot is pending. pm2 alone holds 3000 (`pm2-root` enabled, the old `node.service`
    disabled and inactive), no Claude variable by name, `ingest.ready`, vendor assets ok,
    nginx's config tests clean. The process came up at 01:34:36Z; `/api/health` on v2.5.3
    says 01:35:35Z, the first health call (fixed by #616, on prod with v2.5.4).
  - **The prune dry run** (nothing removed): v2.5.3's rules would remove 203,310 of 304,767
    files and free 7.1 GB (`map_obs` 4.4 GB, the HRRR surface layers 1.6 GB, the station
    metadata 0.8 GB). `dev`'s rules, run from a worktree with `--root`, 234,471 files and
    15.9 GB: the images are the other 8.7 GB.
  - **#574's timings on prod** are in `docs/DEPLOYMENT.md` §12, fix 3: a held answer is
    13.9 ms of CPU, about 11 of it saved by holding the gzipped bytes. The choice is John's.
  - It deleted the 13 merged remote branches John picked. Six old local branches remain in
    prod's checkout (`chore/strip-dev-2.5.3`, `feat/gefs-rain-snow-counts` and others); they
    change nothing the site serves.
- **The suite:** 2,185 tests in 138 suites on `dev` at `c435e0c` (a worktree on the dev box,
  where `iconNames` cannot run; CI ran it on each PR).
- **A browser for the dev box** is at `~/.cache/basinwx-browser` (Chromium, with its libraries
  under `libroot`), outside the scratchpad, so it outlives a session.
- **Seen and not looked into:** `map_obs` skipped runs on 16 Dec on both boxes alike (nothing
  between 18:18Z and 18:28Z, 18:42Z and 19:04Z, 19:43Z and 19:58Z), so the gap is CHPC's side.

## 2. Pull requests

**Merged into `dev` on 18 Dec, each with an audit comment:**

| PR | Who | What | Merge |
|---|---|---|---|
| #604 | Claude | Manifest 2.13.0: `ozone_week` declared (P40); nothing expected under `images` (P39) | `3fe00f0` |
| #607 | Claude | Prune rules: images 30 days, the ozone week 2. The airport files, GEFS precipitation, Ffion's text and the aircraft files get a rule and no window (John, 18 Dec) | `9befd1b` |
| #605 | Claude | Slush at or below 32 °F is red. Closes #503 | `2f6c399` |
| #606 | Claude | Roads docs: no accuracy claims; the September audit marked as history (part of #490) | `37d117d` |
| #608 | Claude | `/live_aq`: each ozone station's last 7 days, hidden until a file arrives; popups of three rows on both maps | `154bf69` |
| #576 | Michael | Open-Meteo is asked only about the roads page's own places (fix 5 of #540) | `24367db` |
| #609 | Claude | The Open-Meteo hold is 40 minutes (John, 18 Dec), and the request asks for 7 variables, not 13 | `5e9bd19` |
| #610 | Claude | #489, scripts: 745 dead lines, `RouteConditions.js` whole | `2238b08` |
| #611 | Claude | #489, server: 407 lines, two routes no page called, config nothing read | `603a5c8` |
| #612 | Claude | #489, CSS: 820 lines, 141 rules that can match nothing | `78a230d` |
| #603 | Claude | This file's first version | `b7fe380` |
| #613 | Claude, ops box | Prod's road-weather timings and prune dry run (`docs/DEPLOYMENT.md` §5, §12) | `b72d64d` |
| #614 | Claude, ops box | `CLAUDE.md` and the README after the ops box's checks | `584617d` |
| #615 | Claude | Manifest 2.13.1: `ozone_week` hourly at :42, CHPC's installed line; the ozone files in `.gitignore`; P40, P41 and the late Clyfar runs in the producer handoff | `09cffc6` |
| #616 | Claude | `/api/health`'s start time is the process's, not the first health call; `CLAUDE.md` loses the caveat #614 gave it | `c435e0c` |

- **Why 40 minutes** (#609): 180 places make 6,480 calls a day at most, against an allowance
  of under 10,000. At 30 minutes it was 8,640, or 11,232 if Open-Meteo counted the 13
  variables the request then had as 1.3 calls: its pricing page counts a request for more than
  10 as more than one. Nothing runs on a clock; a hold starts when a reader asks.
- **#612 was checked by computed style:** every element's style under `dev`'s stylesheets and
  the branch's was the same in 27 comparisons (390, 800 and 1366 px, nine page states). States
  the page was not in (hover, a closure, an error) rest on the name search alone.
- **Two asks of 14 Dec to Michael were wrong and are corrected on the PRs:** #480's offline
  card had merged on 5 Dec (#493, #494), and the test asked for on #576 was already in it.

**Open:**

| PR | Who | What | State |
|---|---|---|---|
| clyfar #30 `fix/stop-heatmap-pngs` | Claude | Clyfar stops uploading its 62 heatmap PNGs a run | Draft until basinwx.com has manifest 2.13.0 or later; its suite is to run in the `clyfar-nov2025` env |
| clyfar #26 `fix/gefs-fetch-deadline` | Claude | A deadline on each GEFS fetch | Draft since September. CHPC found it explains five of Clyfar's eight late runs (§4) |
| brc-data-ops #26 `ops/tidy-dec18` | Claude, CHPC | Removes the finished Rhiannon trial; records the ozone line's install | Open at 04:11Z; the CHPC session merges it on John's OK |
| #451 `feat/outlook-email` | John | An outlook emailed once, after a hold | Open, set aside 8 Dec |

**Branches.** The remote holds `dev`, `ops`, `main`, `feat/outlook-email`,
`feat/road-surface-study`, `parked/unfinished-pages`, `quinten-changes` and three merged on
18 Dec after the ops box's clean-up: `manifest/ozone-week-hourly`, `fix/health-started-at` and
this file's branch. Deleting each is John's word, by name. The dev box still has worktrees
under `~/worktrees` and local branches for the branches merged earlier that day.

## 3. What needs John

- **The v2.5.4 train.** Everything in §2 is on `.dev` only. P39 (clyfar #30) and P40's go for
  `.com` both wait for it. **Name the release at the strip:** `dev` is `2.5.4-dev` and every
  doc says v2.5.4, but the release adds a page feature, and the manifest called it 2.6.0 until
  #615 took the number out.
- **After v2.5.4 is on basinwx.com, two goes of John's:** the ozone file to `.com` (CHPC
  drops its wrapper's pin to `.dev`), and clyfar #30.
- **Clyfar's late runs: clyfar #26,** on John's word. It covers the stalled fetch (five of the
  eight); the four that waited in the queue have no fix proposed.
- **The dev box wants a reboot** (set aside 14 Dec; John's, with sudo): kernel 6.8.0-147 runs,
  `/var/run/reboot-required` names libc6, dbus and kernels 149, 151 and 155, and it is up 52
  days. After it: `ss -ltnp 'sport = :3001'`, `ingest.ready`, and `regs-alpha` with
  `basinwx-dev` back from pm2's saved set. Prod's is done (§1).
- **`.dev`'s certificate expires on 18 Jan 2027.** It should renew on its own from about
  19 Dec; if `probe.py` still says under 30 days a week on, renew it as root.
- **#168, pruning.** P41 is answered (§4), so `--apply` on `.dev` waits only on John's OK: the
  dry run there on 18 Dec would remove 125,961 of 158,032 files, 5.2 GB. Prod after v2.5.4,
  about 16 GB (§1). Then a daily cron. Open beside it: what will be close, warm and active
  storage; until then the newer products are kept.
- **#574:** whether to hold the gzipped road-weather answer too (§1).
- **#480, four thresholds:** an age limit on a camera's verdict (a rotation is about 75
  minutes); the smoothing, which counts the current frame twice and cannot be fixed without
  that limit; the warm-pavement skip (pavement or air temperature, and from how far); the
  confidence terms. Its first two boxes are done.
- **#489, what is left:** `getConfidenceBadge`, `getConfidenceTooltip` and
  `explainConfidence` have no caller, but `docs/CONFIDENCE_TAXONOMY.md` presents them as the
  planned display: does that plan stand? Also the jobs' routine log lines, and the 258
  declarations that always lose to another rule.
- **A question from 14 Dec with no answer:** do we already hold a dataset with the readings
  Open-Meteo gives the roads cards? The HRRR surface layers are the first place to look.
- **#479's last two boxes** (one bad record fails a whole feed; "3 views per camera") and
  **#490's** (the feature page's stale lines, `CAMERA_ANALYSIS_SCHEDULER.md`, three underscore
  names; `HOW_IT_WORKS.md` still describes badges no page draws). No decision needed.
- **Carried, not rechecked:** #538's stations, #451, #552 part 3, the launch sash, the 12 Nov
  test outlook on `.com` (#253), dark mode (#355).

## 4. The producers

Every ask and its state is in `NWP-PRODUCER-HANDOFF-nov20.md` §0; P39 to P41 are §13.

- **P40, the 7-day ozone file: on `.dev`, hourly.** CHPC built it (brc-tools #111;
  brc-data-ops #25). The first file came at 02:54Z by hand; the line `42 * * * *` was
  installed at 03:39Z and sent at 03:42Z. Checked from the dev box on the 03:42Z file: 175
  consecutive hours, 11 stations, and 265 station-hours equal to `map_obs` with none
  different (the schema by hand, no validator). `.com` is John's go, after v2.5.4.
- **Synoptic's QC flag stays unapplied in that file (John, 18 Dec),** as in `map_obs`, so the
  chart and the map's dots agree. CHPC changes nothing.
- **P41, answered (CHPC):** nothing is held only on the website boxes. CHPC keeps 90 days of
  `map_obs` and every other product from its first run.
- **P39, the heatmap PNGs:** `.dev` already calls `images` unscheduled. clyfar #30 merges once
  basinwx.com has the manifest.
- **Clyfar's late runs, explained (CHPC, read only):** five of the eight are the stalled GEFS
  fetch of clyfar #26 (a member task stops, the pool waits 90 minutes, the job resubmits 30
  minutes later); four waited in the `notchpeak-shared-short` queue, up to 5 h 34 min; one had
  both. Ffion waits on Clyfar's file, so it runs late or misses with it.

## 5. The two handoffs, ready to paste

**CHPC. Start the session in `~/gits/brc-data-ops` on notchpeak1.**

> From the website, 18 Dec. Context: `git -C ~/gits/ubair-website fetch -q && git -C ~/gits/ubair-website show origin/dev:docs/NWP-PRODUCER-HANDOFF-nov20.md` (§0: P39, P40, P41, "Late Clyfar runs"; §13).
> 1. **The QC question is answered:** leave Synoptic's flag unapplied in `ozone_week`, as in
>    `map_obs`. Record it under O33; change nothing.
> 2. **The website checked your file** (the 03:42Z one: the three checks pass, and `/live_aq`
>    draws it). Manifest 2.13.1 declares `42 * * * *`; `.dev` judges it since 04:35Z.
> 3. **brc-data-ops #26:** I'll OK the merge; then pull.
> 4. **Not yet, both wait for `python3 ~/gits/ubair-website/scripts/probe.py www.basinwx.com`
>    to show manifest 2.13.1 (website v2.5.4), and then for my go:** drop the wrapper's pin to
>    `.dev` so the ozone file goes to both hosts, as O27 did; and run clyfar #30's suite in
>    the `clyfar-nov2025` env on a compute node, for me to OK its merge and your pull.
> 5. **clyfar #26, only if I say so here:** bring it up to `main`, run its suite, and tell me
>    what merging it would change in the cron run.

**The ops box. Start the session in `/var/www/ubair-website` as root.**

> Prod runs v2.5.3 (`8e9bc83`), on kernel 6.8.0-155 since the reboot at 01:34Z on 18 Dec; from
> the dev box at 03:45Z it was healthy, every product fresh. Nothing to deploy yet. Context:
> `git fetch && git show origin/dev:docs/NEXT-SESSION-HANDOFF-dec18.md`.
> 1. **v2.5.4,** when it is tagged: the deploy from `CLAUDE.md`, on my OK. After it,
>    `/api/health`'s start time should equal pm2's (#616), and `probe.py` will show manifest
>    2.13.1 and `ozone_week` as `no_data` until I give CHPC the go.
> 2. **Prune with `--apply`,** only on my OK, after `.dev` has run it (#168).

## 6. Next steps

1. **The v2.5.4 train,** when John says: strip (and the release's number), promote, tag, prod
   deploy, `main`, reopen.
2. **Then the two goes in §3:** the ozone file to `.com`, and clyfar #30.
3. **The dev box's reboot,** and a look at `.dev`'s certificate after 19 Dec.
4. **#168:** `--apply` on `.dev` on John's OK, then prod after v2.5.4.
5. **clyfar #26,** on John's word.
6. **#480's thresholds** and the rest of **#489**, on John's answers in §3.
7. **#479's and #490's last boxes:** small, no decision needed.
