# Next Session Handoff — Dec 18

Where things stood at 08:55Z on 18 Dec 2026 (the v2.5.5 train, at its reopen; the parts not
about it are as they stood at 06:15Z), for John and for the next agent on either website
box: the dev box reads it from `origin/dev`, and the ops box, which has no route to the dev box,
with `git show origin/dev:docs/NEXT-SESSION-HANDOFF-dec18.md`. CHPC sessions start from
`NWP-PRODUCER-HANDOFF-nov20.md` §0 instead. Check every line against `scripts/probe.py` and
`gh pr list` before acting. Rules that last are in `CLAUDE.md`. This file holds only where
things stand, and the next `*-HANDOFF-*.md` replaces it (12 to 14 Dec are in git history, in
`NEXT-SESSION-HANDOFF-dec12.md` at `c11dedf`).

**Update from the ops box, 08:10Z on 20 Dec 2026: v2.5.6 is released and basinwx.com runs it
since 08:04:27Z** (§1: the table and its first bullet; nothing else in this file was rechecked).
It carries three pull requests merged after v2.5.5: the ozone outlook email's renderer and its
mailer, which is off on both boxes (#451, `docs/features/OZONE-OUTLOOK-EMAIL.md`); `probe.py`
checking the feed's variables and units against the manifest (#632); and both Clyfar chart
answers refreshed when a run is reissued under the same name (#633). Left of the train: #637
(`ops` into `main`, merged at 08:13Z on John's OK), then this reopen, then `.dev`'s deploy of it, each on John's OK.

**From the dev box, 08:15Z on 20 Dec 2026** (what the ops box could not see, and what moved
here since 18 Dec; §5's CHPC note is new):
- **`.dev` runs `d1549a3` since 07:35:15Z on 20 Dec** (John's OK): `merge --ff-only` from
  `e849624` (the first try met `index.lock`; the retry passed), `npm install` (6 packages
  added), the clean restart. pm2 alone on 3001, no Claude variable by name, `ingest.ready`, an
  upload accepted at 07:35:35Z, `/api/monitoring/outlook-email` `enabled: false`. Headless
  Chromium at 390 and 1366 px, no failed request, console error or sideways scroll: `/`,
  `/forecast_outlooks`, `/forecast_air_quality` in its four views, `/live_aq`,
  `/forecast_weather`, `/roads`, `/aviation`.
- **basinwx.com in a browser, after its 08:04Z restart:** the same pages, clean at both widths;
  the Clyfar page has three tabs, `?view=experimental` included (comment on #637).
- **`.dev` pruned (#168), on John's OK:** `node scripts/prune-static.js --apply` at 07:53Z
  removed 127,462 of 160,466 files, 5,308 MB; `public/api/static` went from 8.3 to 2.7 GB and the
  disk from 51% to 39%. No restart was needed. Prod is not pruned.
- **Done since 18 Dec:** the dev box rebooted at 06:25Z on 18 Dec onto kernel 6.8.0-155 (no
  reboot pending; `regs-alpha` and `basinwx-dev` came back from the saved set). `.dev`'s
  certificate renewed: it expires on 20 Mar 2027. Both apps restarted at 21:54Z on 18 Dec with
  no code change (`.dev` by a plain `pm2 restart`, by pm2's log; prod 20 s later), which fits
  clearing the stale Clyfar 1.0.9 answers that #633 describes.
- **Merged on 20 Dec, each on John's OK by number:** #632 (`2c656ca`); #451 (`d1549a3`, after
  `dev` was merged into it as `d333ff8`: CI ran 2,323 tests in 143 suites on that tree); #635
  (`958da61`); #636 (`aa061bd`), then the tag and the release. Deleted on his word: the remote
  branches `feat/probe-feed-variables`, `feat/outlook-email` and `fix/clyfar-reissue-cache`,
  and on the dev box 12 old worktrees and 19 merged local branches.
- **Open: #634** (Codex, CHPC; opened 07:36Z on 20 Dec): a dendrogram and solar windows on the
  Clyfar page. It waits for this reopen. Before its merge: a review (it changes
  `DATA_MANIFEST.json` with no `MANIFEST-CHANGELOG.md` entry, and `server/clyfarForecast.js`
  and `server/gefsWeather.js`, though its body says no server changes), the suite on the tree it
  joins, and `.dev`.
- **John's calls, 20 Dec:** markdown-it 13.0.1 ships in v2.5.6 (5 Dependabot alerts, all
  quadratic-time parsing; the server imports it only to render an email); a PR after this
  reopen moves the pages and the server to 14.x together. **P42 is a go** (§5). 18 Dec's
  critical `cross-spawn` advisory is under Jest alone, a dev dependency.
- **Health:** both boxes ok. `llm_outlooks` is stale on both: no outlook PDF for the 19 Dec 12Z
  or 18Z runs, though Clyfar's JSON for both landed on time (22:38Z and 04:37Z); the 12Z
  discussion PDF last came for 17 Dec. Asked of CHPC (§5). `map_obs` missed 41 and 57 minutes
  between 18:30Z and 20:13Z on 18 Dec and 22 minutes at 01:00Z on 19 Dec; one hourly HRRR run
  was missed, about 21Z on 19 Dec.
- **Left:** this reopen and `.dev`'s deploy of it (#637 merged at 08:13Z); then deleting
  `chore/strip-dev-2.5.6` and `chore/reopen-dev-2.5.7` (John's word, given); prod's prune (`--apply` as root, on his OK); #574,
  #480 and #489 (§3).

**Fifteen pull requests merged into `dev` on 18 Dec, each on John's OK by number, and `.dev`
runs all of them since 04:35:12Z.** **v2.5.4 released them: basinwx.com runs it since
05:28:47Z on 18 Dec (§1).** What the release brought to prod: manifest 2.13.1 (§4), the
7-day ozone chart drawing CHPC's hourly file, shorter popups on both AQ maps, slush at or
below 32 °F in red, Open-Meteo bounded to the roads page's own places with a 40-minute hold,
about 2,000 lines of dead roads code gone (#489), and a true start time on `/api/health`.

**Six more merged after it, and v2.5.5 releases them (§1, §2):** the Clyfar page's five shades
(#624), numbers on its grids (#625) and the LLM forecast's day notes (#626); manifest 2.14.0
to 2.16.0; the observation variable list as the feed sends it (#627, closing #241); and
Clyfar's archived background comparison, a fourth tab on `.dev` alone (#618). `.dev` runs
them since 08:27:11Z, and **basinwx.com since 08:46:34Z, by John's pull and restart on the ops
box** (`probe.py`: `release matches newest tag v2.5.5`).

## 1. Where things stand

| | Version | Commit |
|---|---|---|
| `ops` | 2.5.6, tag `v2.5.6`, GitHub release | `aa061bd` (#635, then #636, the promotion) |
| www.basinwx.com | 2.5.6, manifest 2.16.0 (`probe.py`: `release matches newest tag v2.5.6`) | `aa061bd`, started 08:04:27Z on 20 Dec (below) |
| `main` | v2.5.6, the same tree as `ops` | `1496849` (#637, merged 08:13Z on 20 Dec) |
| `dev` | 2.5.7-dev, manifest 2.16.0 | this reopen, on `958da61` (#635) |
| www.basinwx.dev | 2.5.6-dev, manifest 2.16.0 (`/api/health`, read from the ops box at 08:06Z on 20 Dec) | `d1549a3` (#451), started 07:35:15Z on 20 Dec; the reopen's deploy follows its merge, on John's OK |

- **Prod's deploy of v2.5.6, 08:04Z on 20 Dec (John's pull and `npm install` at 08:00Z, the
  clean restart on his OK, from the ops box):**
  - `probe.py`: ok, `0114ff6` to `aa061bd`, manifest 2.16.0, `release matches newest tag
    v2.5.6`. `map_obs` was accepted at 08:05:32Z, after the restart; nothing refused.
  - pm2 alone on 3000, no Claude variable in its environment, no `pm2 save`.
  - `/api/monitoring/outlook-email` answers 401 without the key and `enabled: false`,
    `reason: disabled` with it: no `OUTLOOK_EMAIL_*` setting is in prod's `.env`.
  - `/api/clyfar-forecast` carries `X-Clyfar-Revision`.
  - `/`, `/roads`, `/forecast_weather`, `/forecast_outlooks`, `/forecast_air_quality` and
    `/aviation` answer 200. **Not loaded in a browser** (prod has none): that check is the dev
    box's to make.
  - Two WARN lines on prod's probe: `llm_outlooks` stale (896 min old against a 360-minute
    schedule), and `clyfar_background_experiment no_data`, as before.
- **Prod's deploy of v2.5.5, 08:46Z on 18 Dec (John's pull, `npm install` and restart on the
  ops box), seen from the dev box:**
  - `probe.py`: ok, `a2cf8b3` to `0114ff6`, manifest 2.16.0, every scheduled product fresh.
    `airport_wx` was accepted at 08:50:14Z, after the restart; nothing refused.
  - `/api/clyfar-forecast/experimental` answers 404 there.
  - **Headless Chromium at 390 and 1366 px, no failed request, console error or sideways
    scroll:** `/forecast_air_quality` (Public, Industry, Forecasters, and `?view=experimental`,
    which opens Public: three tabs each time and no request to the experimental route), `/`,
    `/forecast_weather`, `/aviation`, `/live_aq` and `/roads`.
  - **A new WARN line on prod's probe:** `clyfar_background_experiment no_data`. The manifest
    declares #618's file and basinwx.com is never sent it. `RESULT` stays ok (§3).
  - Not seen from here: pm2's own view (one process on 3000, no Claude variable by name).
- **`.dev`'s deploy of the six, 08:27Z on 18 Dec (John's OK, from the dev box):**
  - `git merge --ff-only origin/dev` from `a6a4e61` to `2f9e465` and `npm install`, each exit
    0; the clean restart from `CLAUDE.md`. pm2 alone on 3001, no Claude variable by name on
    either app, `ingest.ready`, vendor assets ok. Uploads accepted at 08:30:31Z and 08:31:07Z.
  - `probe.py`: ok, manifest 2.16.0. `clyfar_background_experiment` reads `unscheduled`. The
    one file then still not in the manifest, the hand-run RRFS draft of 21 Nov and its index,
    was deleted from `.dev` at 08:51Z on John's word; nothing read it.
  - `/api/clyfar-forecast/experimental` answers with the 17 Dec 18Z pair and 31 runs on
    `.dev`, and 404 on basinwx.com.
  - **Headless Chromium at 390 and 1366 px, no failed request, console error or sideways
    scroll:** `/forecast_air_quality` in its four views (Experimental: 17 days, 30 paired runs
    on 2 Jan, the dashed operational line, no LLM text or day note), `/forecast_weather`
    (Public and Forecasters), `/aviation`, `/`, `/live_aq` and `/roads`.
  - `npm install` reports 23 advisories, one critical: `cross-spawn` 7.0.0 to 7.1.0, command
    injection on Windows, not a direct dependency. Not looked into further.
- **Health, from the dev box** (`probe.py`: ok for prod at 03:43Z and for `.dev` at 04:37Z):
  every scheduled product fresh, and none of the 2,000 uploads on record refused on either box.
  basinwx.com's certificate has 89 days. **`.dev`'s has 31 (it expires on 18 Jan 2027):** see
  that it renews; `deploy` has no sudo.
- **Prod after John's updates and reboot, seen from outside at 03:45Z:** `/`, `/live_aq`,
  `/roads`, `/forecast_weather`, `/forecast_air_quality`, `/aviation` and `/fire` answer 200,
  as do `/api/health/ingest` and `/api/road-weather`. No upload was lost across the reboot:
  `map_obs` was accepted at 01:30:42Z and at 01:35:35Z.
- **Prod's deploy of v2.5.4, 05:28Z on 18 Dec (John's pull and `npm install`, then the clean
  restart on his OK, from the ops box):** `8e9bc83` to `a2cf8b3`. pm2 alone on 3000, no Claude
  variable by name, `ingest.ready`, vendor assets ok, and `/api/health`'s start time equals
  pm2's (#616). `probe.py`: ok, every scheduled product fresh; `ozone_week` was `no_data` there
  until CHPC's 05:42Z run (§4). The six pages and their assets answer 200 by curl.
- **Prod from the dev box after the deploy:** uploads accepted at 05:30:15Z and 05:30:35Z.
  `/`, `/live_aq` and `/roads` in headless Chromium at 390 and 1366 px: no failed request,
  console error or sideways scroll. From CHPC's 05:42Z `ozone_week` file on (the same bytes as
  `.dev`'s): a trend in each of the 11 ozone popups on `/live_aq`, and a pressed trend opens
  the 7-day chart on its station.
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
- **The suite:** 2,258 tests in 141 suites at #618's head, the same tree as `2f9e465` (a
  worktree on the dev box with the live packages linked in, so `iconNames` ran too; CI ran
  it on each PR).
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

**Merged after the 06:15Z update, each on John's OK by number:**

| PR | Who | What | Merge |
|---|---|---|---|
| #623 | Claude | `CLAUDE.md` and the README trimmed; the handoff after clyfar #30 | `b25ed60` |
| #624 | Claude | Clyfar page: five shades at 0.05, 0.1, 0.2 and 0.5 on every grid | `e205fdb` |
| #625 | Claude | Clyfar page: numbers on the grids, a switch in the Forecasters view | `094c937` |
| #626 | Claude | Clyfar page: the LLM forecast's numbered day notes, checked at upload (manifest 2.14.0; P42) | `ad632d4` |
| #627 | Claude | Manifest 2.15.0: `wind_gust` and `visibility` declared; `relative_humidity` and `precip_accum`, never sent, removed. Closed #241 | `e4c01ef` |
| #618 | Codex, CHPC | The archived Clyfar comparison, a fourth tab on `.dev` alone (manifest 2.16.0). John's one exception to "three views" and "Clyfar is frozen", now in `CLAUDE.md` | `2f9e465` |
| #628 | Claude | The strip for v2.5.5 | `7ff36a1` |
| #629 | Claude | `dev` into `ops`: v2.5.5, tagged and released | `0114ff6` |
| #630 | Claude | `ops` into `main`, after prod's deploy | `8dc56fe` |
| #631 | Claude | This reopen: `dev` at 2.5.6-dev, and this file | the squash that carries it |

- **#618 met #626:** a Ffion file whose notes describe the archived run drew them on the
  Experimental tab, where no LLM text is shown. Seen with a made-up file, fixed on the branch
  before the merge (`0719941`). A PR is tested on the tree it will join, not only its own head.
- **Left in #618 as it came:** the route accepts only candidate `1.1.0-rc.1`, so a later
  candidate reads "unavailable"; the host list is in two modules.

**Open:**

| PR | Who | What | State |
|---|---|---|---|
| #451 `feat/outlook-email` | John | An outlook emailed once, after a hold | Open, set aside 8 Dec |

**Merged by the CHPC session on 18 Dec:** clyfar #26 as Clyfar 1.0.9 (05:01Z, pulled 05:02Z);
brc-data-ops #26 (04:18Z), #27 and #28 (Ffion's third try, and that it was not enough), #29
(docs), #30 (the ozone file to both hosts, 05:33Z) and #31 (Clyfar's job on `lawson-np`, 05:52Z).
See §3 and §4. **Merged by John:** clyfar #30 at 06:02Z (`7da7ae7`, Clyfar stops sending its 62
heatmap PNGs a run), before its suite ran in the `clyfar-nov2025` env; CHPC's checkout has not
pulled it.

**Branches.** The remote holds `dev`, `ops`, `main`, `feat/outlook-email`,
`feat/road-surface-study`, `parked/unfinished-pages`, `quinten-changes` and this reopen's
`chore/reopen-dev-2.5.6`, which goes after its merge. Seven merged on 18 Dec were deleted at
08:51Z on John's word (`docs/trim-claude-readme-dec18`, `feat/clyfar-shade-bands`,
`feat/clyfar-grid-numbers`, `feat/clyfar-day-notes`, `manifest/obs-variables-241`,
`feat/clyfar-experimental`, `chore/strip-dev-2.5.5`). The five merged after the ops box's clean-up
(`manifest/ozone-week-hourly`, `fix/health-started-at`, `docs/handoff-dec18-closeout`,
`chore/strip-dev-2.5.4`, `chore/reopen-dev-2.5.5`) were deleted at 06:09Z on John's word. The
dev box still has worktrees under `~/worktrees` and local branches for branches merged that day.

## 3. What needs John

- **The v2.5.5 train is closed** on John's OKs by number: #628, #629 with the tag and the
  release, his deploy of prod, #630, then #631, this reopen. Left: `.dev`'s deploy of the
  reopen, which he has OK'd.
- **P42, Ffion's day notes:** v2.5.5 is on both boxes, so the `brc-ffion` work waits only on
  John's go (§4, and the note to CHPC in §5).
- **The Clyfar comparison on `.dev` (#618):** one archived pair, John's one exception. A second
  comparison or a later candidate is a new decision of his, and needs a website change first
  (the route accepts only `1.1.0-rc.1`).
- **Prod's probe warns about a file it is never sent** (`clyfar_background_experiment
  no_data`, §1). Quieting it needs a way to say "this product is for one box", which the
  manifest does not have: John's call whether it is worth one.
- **`npm install` reports 23 advisories on `.dev`, one critical** (18 Dec): `cross-spawn`
  7.0.0 to 7.1.0, command injection when spawning batch files on Windows; not a direct
  dependency, and neither box is Windows. `npm audit` says a fix is available. The lockfile is
  per box, so it is `npm update` on each, then the suite: not done, on John's word.
- **`probe.py` now checks the feed's variables against the manifest** (its `feed` line; #241
  was found by hand, twice). It reads the newest `map_obs` file on each box and warns for a
  variable the checkout's manifest does not list, or a unit it does not give. A declared
  variable missing from that one file is only listed: one file cannot say "never sent".
- **clyfar #30 is merged (06:02Z); CHPC's clyfar checkout is to pull it and run the suite in
  `clyfar-nov2025`,** best after the 10:15Z run has landed, so that run judges Clyfar 1.0.9 and
  `lawson-np` (brc-data-ops #31) on their own. The ozone file goes to both hosts since
  brc-data-ops #30; its crontab comment changed (the only change to the crontab copy since the
  03:39Z install), so `bin/crontab-sync` shows a one-line diff until it is installed, on John's OK.
- **Clyfar 1.0.9 (clyfar #26) is live since 05:02Z; its first cron run is 10:15Z.** A run with
  a missing lead hour now retries in place and lands about 55 min late, instead of publishing
  with the gap. Ffion gives up after about 115 min, so watch that run and Ffion's slot. The
  four runs that waited in the queue have no fix proposed.
- **Ffion's checks rejected all three tries at 04:55Z** (brc-data-ops #28): each try writes all
  six texts again. The fix (write again only the rejected text) belongs in `brc-ffion`; none
  is proposed.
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

- **P40, the 7-day ozone file: on both hosts, hourly.** CHPC built it (brc-tools #111;
  brc-data-ops #25). The first file came at 02:54Z by hand; the line `42 * * * *` was
  installed at 03:39Z and sent at 03:42Z. Checked from the dev box on the 03:42Z file: 175
  consecutive hours, 11 stations, and 265 station-hours equal to `map_obs` with none
  different (the schema by hand, no validator). **On both hosts since brc-data-ops #30:**
  basinwx.com accepted its first file at 05:42:07Z, the same bytes as `.dev`'s.
- **Synoptic's QC flag stays unapplied in that file (John, 18 Dec),** as in `map_obs`, so the
  chart and the map's dots agree. CHPC changes nothing.
- **P41, answered (CHPC):** nothing is held only on the website boxes. CHPC keeps 90 days of
  `map_obs` and every other product from its first run.
- **P39, the heatmap PNGs:** both boxes call `images` unscheduled (manifest 2.13.1). clyfar #30
  merged at 06:02Z; the PNGs stop once CHPC's checkout pulls it.
- **Clyfar's late runs, explained (CHPC, read only):** five of the eight are the stalled GEFS
  fetch of clyfar #26 (a member task stops, the pool waits 90 minutes, the job resubmits 30
  minutes later); four waited in the `notchpeak-shared-short` queue, up to 5 h 34 min; one had
  both. Ffion waits on Clyfar's file, so it runs late or misses with it.
- **The Clyfar comparison file is declared** (manifest 2.16.0, #618):
  `experiment_clyfar_background_20261217_1800Z.json` on `.dev`, from clyfar's
  `exp/background/dev-pilot`, ad hoc, never sent to basinwx.com. It was sent before any
  manifest declared it; the next new file is declared first.
- **P42, Ffion's day notes: the website half is on both boxes** (#626, v2.5.5; basinwx.com
  since 08:46Z). The field is checked at upload and drawn on the first grid. On John's go,
  `brc-ffion` mirrors the field, feeds the digest and prompts for the notes (the ask's row in
  `NWP-PRODUCER-HANDOFF-nov20.md` §0 has the steps). Nothing is sent before that.
- **The observation variable list matches the feed** (manifest 2.15.0, #627): the 17 variables
  both boxes carried at 08:06Z on 18 Dec. CHPC changes nothing. `obs_map_vrbls` in brc-tools
  asks Synoptic for more than those 17, so another can arrive undeclared; nothing checks.

## 5. The two handoffs, ready to paste

**CHPC. Start the session in `~/gits/brc-data-ops` on notchpeak1.**

> From the website, 20 Dec, 08:15Z. Context: `git -C ~/gits/ubair-website fetch -q && git -C ~/gits/ubair-website show origin/dev:docs/NWP-PRODUCER-HANDOFF-nov20.md` (§0: P42, "Missed Clyfar cycles").
> 1. **The LLM outlook PDFs stopped after the 19 Dec 06Z run,** on both hosts. Clyfar's JSON for
>    the 12Z and 18Z runs landed on time (22:38Z and 04:37Z), but no `LLM-OUTLOOK-20261219_1200Z`
>    or `_1800Z` came, and the 12Z discussion PDF last came for 17 Dec. Find in the Slurm logs
>    which stage failed, and whether Clyfar 1.0.11 is involved; propose the fix, for my word.
> 2. **P42 is a go (20 Dec):** the `brc-ffion` change for day notes, as §0's P42 row lists it;
>    the contract is `docs/WEBSITE-BRCTOOLS-CONTRACT.md` §5d, rule 4. Send the first file with
>    `day_notes` to `.dev` only and tell me; `.com` follows once I have seen it on the page.
> 3. **The outlook email can render:** website v2.5.6 (`ops` at `aa061bd`) carries #451, so
>    `bin/issue-outlook` finds the renderer at its default ref. Do a dry run on the 15 Dec
>    Official Outlook, send nothing, and tell me how it looks.
> 4. **Gaps, if your logs explain them:** `map_obs` 18:30Z to 20:13Z on 18 Dec and 01:00Z to
>    01:23Z on 19 Dec; the hourly HRRR run of about 21Z on 19 Dec.
> 5. **Asks from 18 Dec:** the clyfar #30 suite result (no PNG has come since 04:39Z on 18 Dec),
>    whether `bin/crontab-sync` is still pending, and the fix for Ffion's rejected texts.
> 6. **clyfar's four open PRs** (#17, #18, #25, draft #29): say which are superseded and propose
>    closing them. Close nothing without my word.

**The ops box. Start the session in `/var/www/ubair-website` as root.**

> Prod runs v2.5.6 (`aa061bd`) since 08:04:27Z on 20 Dec; from outside, `probe.py` was ok then,
> and the pages are clean in a browser (#637). Nothing to deploy. Context: `git fetch && git show origin/dev:docs/NEXT-SESSION-HANDOFF-dec18.md`.
> 1. **Confirm what the dev box cannot see:** pm2 alone on 3000, and no Claude variable by name
>    in the app (`CLAUDE.md`, "Deploying").
> 2. **Prune with `--apply`,** only on my OK (#168). `.dev` ran it at 07:53Z on 20 Dec: 127,462 files,
>    5.3 GB, no restart needed.

## 6. Next steps

1. **`.dev`'s deploy of this reopen** (John's OK given), then the `probe.py` variable check as
   its own PR.
2. **P42:** John's go to CHPC for Ffion's day notes; the website is ready on both boxes.
3. **Clyfar 1.0.9's 10:15Z run** and Ffion's slot after it; then CHPC's pull of **clyfar #30**
   and its suite.
4. **The dev box's reboot,** and a look at `.dev`'s certificate after 19 Dec.
5. **#168:** `--apply` on `.dev` on John's OK, then prod.
6. **Ffion's rejected texts:** the `brc-ffion` fix, on John's word.
7. **#480's thresholds** and the rest of **#489**, on John's answers in §3.
8. **#479's and #490's last boxes:** small, no decision needed.
