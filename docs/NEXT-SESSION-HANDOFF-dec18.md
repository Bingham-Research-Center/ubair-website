# Next Session Handoff — Dec 18

Where things stood at 02:30Z on 18 Dec 2026, for John and for the next agent on either website
box: the dev box reads it from `origin/dev`, and the ops box, which has no route to the dev box,
with `git show origin/dev:docs/NEXT-SESSION-HANDOFF-dec18.md`. CHPC sessions start from
`NWP-PRODUCER-HANDOFF-nov20.md` §0 instead. Check every line against `scripts/probe.py` and
`gh pr list` before acting. Rules that last are in `CLAUDE.md`. This file holds only where
things stand, and the next `*-HANDOFF-*.md` replaces it (12 to 14 Dec are in git history, in
`NEXT-SESSION-HANDOFF-dec12.md` at `c11dedf`).

**Ten pull requests merged into `dev` on 18 Dec, each on John's OK by number, and `.dev` runs
them since 02:25:25Z.** basinwx.com is untouched on v2.5.3: nothing is released, and the v2.5.4
train has not begun. What `.dev` now has that prod does not: manifest 2.13.0 (§4), the 7-day
ozone chart waiting for its file, shorter popups on both AQ maps, slush at or below 32 °F in
red, Open-Meteo bounded to the roads page's own places with a 40-minute hold, and about 2,000
lines of dead roads code gone (#489).

## 1. Where things stand

| | Version | Commit |
|---|---|---|
| `ops` | 2.5.3, tag `v2.5.3`, GitHub release | `8e9bc83` (#599) |
| www.basinwx.com | 2.5.3, manifest 2.12.3 (`probe.py`: `release matches newest tag v2.5.3`) | `8e9bc83`; started 01:34:36Z on 18 Dec, by John's reboot (below) |
| `main` | v2.5.3, the same tree as `ops` | `cb53cd0` (#600) |
| `dev` | 2.5.4-dev, manifest 2.13.0 | `78a230d` (#612), plus this file's PR |
| www.basinwx.dev | 2.5.4-dev, manifest 2.13.0 (`probe.py`: ok) | `78a230d`, started 02:25:25Z on 18 Dec |

- **Health at 00:55Z on 18 Dec** (`probe.py`, both boxes: ok): every scheduled product fresh,
  and none of the 2,000 uploads on record refused on either box. basinwx.com's certificate has
  89 days. **`.dev`'s has 31 (it expires on 18 Jan 2027):** see that it renews; `deploy` has no
  sudo.
- **`.dev`'s deploy, 02:25Z on 18 Dec (John's OK, from the dev box):**
  - `git merge --ff-only origin/dev` from `e92ed7e` to `78a230d` and `npm install`, each exit
    0; the clean restart from `CLAUDE.md`.
  - pm2 alone on 3001, no Claude variable by name on either app, `ingest.ready`, vendor assets
    ok. The first upload was accepted at 02:25:26Z. `probe.py`: ok.
  - `ozone_week` reads `no_data` (no file yet, P40) and `images` reads `unscheduled` (P39).
  - `/`, `/live_aq`, `/roads`, `/forecast_weather`, `/forecast_air_quality`, `/aviation` and
    `/fire` answer 200. The two routes #611 removed answer 404.
  - The readings route: the summary's place answers with seven readings and no hourly
    series; London is a 404 and `40.3abc` a 400.
  - **Headless Chromium at 390 and 1366 px, no failed request, console error or sideways
    scroll:** `/roads` (30 roads, 149 cameras, 28 stations; a pressed road fills the readings
    cards; the units switch works), `/` and `/live_aq` (a popup is three rows, 129 px;
    `/live_aq` asks for the ozone file's name and shows no panel).
  - The error log's one line at each start (`fireRestrictionsService: could not load
    summaries`) is old: it is there on 9 and 12 Dec too.
- **Disk on `.dev`:** 54% of 49 GB, with 8.1 GB under `public/api/static`. Prod is at 29 of
  49 GB (61%) on 18 Dec, with 19 GB there. Nothing prunes either (#168).
- **The ops box, 02:55Z on 18 Dec** (its own session, as root; §5's block, items 1 to 4):
  - **The 13 Dec restart was needrestart.** unattended-upgrades installed `libstdc++6` and
    `libgcc-s1` at 06:57:05Z, and `/var/log/unattended-upgrades/unattended-upgrades-dpkg.log`
    has "Restarting services... systemctl restart pm2-root.service". `history.log` lists only
    the packages.
  - **John rebooted prod at 01:34Z on 18 Dec,** onto kernel 6.8.0-155 (down about 70 s); no
    reboot is pending. pm2 alone holds 3000 (`pm2-root` enabled, the old `node.service`
    disabled and inactive), no Claude variable by name, `ingest.ready`, vendor assets ok,
    nginx's config tests clean, and no upload was lost. `probe.py` at 02:52Z: ok, every
    scheduled product fresh, none of 2,000 uploads refused, 89 days on the certificate.
  - **The prune dry run** (nothing removed): v2.5.3's rules would remove 203,310 of 304,767
    files and free 7.1 GB (`map_obs` 4.4 GB, the HRRR surface layers 1.6 GB, the station
    metadata 0.8 GB). `dev`'s rules, run from a worktree with `--root`, 234,471 files and
    15.9 GB: the images are the other 8.7 GB.
  - **#574's timings on prod** are in `docs/DEPLOYMENT.md` §12, fix 3: a held answer is
    13.9 ms of CPU, about 11 of it saved by holding the gzipped bytes. The choice is John's.
- **The suite:** 2,184 tests in 138 suites on `dev` at `78a230d` (a worktree on the dev box,
  where `iconNames` cannot run; CI ran it on each PR).
- **A browser for the dev box** is now at `~/.cache/basinwx-browser` (Chromium, with its
  libraries under `libroot`), outside the scratchpad, so it outlives a session.

## 2. Pull requests

**Merged into `dev` on 18 Dec, each with an audit comment:**

| PR | Who | What | Merge |
|---|---|---|---|
| #604 | Claude | Manifest 2.13.0: `ozone_week` declared (P40); nothing expected under `images` (P39) | `3fe00f0` |
| #607 | Claude | Prune rules: images 30 days, the ozone week 2. The airport files, GEFS precipitation, Ffion's text and the aircraft files get a rule and no window (John, 18 Dec) | `9befd1b` |
| #605 | Claude | Slush at or below 32 °F is red. Closes #503 | `2f6c399` |
| #606 | Claude | Roads docs: no accuracy claims; the September audit marked as history (part of #490) | `37d117d` |
| #608 | Claude | `/live_aq`: each ozone station's last 7 days, hidden until CHPC's file arrives; popups of three rows on both maps | `154bf69` |
| #576 | Michael | Open-Meteo is asked only about the roads page's own places (fix 5 of #540) | `24367db` |
| #609 | Claude | The Open-Meteo hold is 40 minutes (John, 18 Dec), and the request asks for 7 variables, not 13 | `5e9bd19` |
| #610 | Claude | #489, scripts: 745 dead lines, `RouteConditions.js` whole | `2238b08` |
| #611 | Claude | #489, server: 407 lines, two routes no page called, config nothing read | `603a5c8` |
| #612 | Claude | #489, CSS: 820 lines, 141 rules that can match nothing | `78a230d` |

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
| this file's, `docs/handoff-dec12-dev-deploy` | Claude | This file, and the producer handoff's P39, P40 and late-Clyfar rows | Ready |
| clyfar #30 `fix/stop-heatmap-pngs` | Claude | Clyfar stops uploading its 62 heatmap PNGs a run | Draft until manifest 2.13.0 is on both boxes; its suite is to run in the `clyfar-nov2025` env |
| #451 `feat/outlook-email` | John | An outlook emailed once, after a hold | Open, set aside 8 Dec |

## 3. What needs John

- **The v2.5.4 train.** Everything in §2 is on `.dev` only. P39 (clyfar #30) and P40's go for
  `.com` both wait for manifest 2.13.0 on basinwx.com, which is that release.
- **#480, four thresholds:** an age limit on a camera's verdict (a rotation is about 75
  minutes); the smoothing, which counts the current frame twice and cannot be fixed without
  that limit; the warm-pavement skip (pavement or air temperature, and from how far); the
  confidence terms. Its first two boxes are done.
- **#489, what is left:** `getConfidenceBadge`, `getConfidenceTooltip` and
  `explainConfidence` have no caller, but `docs/CONFIDENCE_TAXONOMY.md` presents them as the
  planned display: does that plan stand? Also the jobs' routine log lines, and the 258
  declarations that always lose to another rule.
- **#168:** what will be close, warm and active storage. Until then the newer products are
  kept. `--apply` has run nowhere; the order is P41's answer, `.dev`, prod, then a daily cron.
- **The dev box wants a reboot** (set aside 14 Dec): kernel 6.8.0-147 runs, three newer wait
  with libc6 and dbus; it is up 52 days. Prod's is done (§1).
- **Clyfar is late on most runs, and Ffion with it** (§4; set aside 14 Dec, asked of CHPC as
  read-only on 18 Dec).
- **A question from 14 Dec with no answer:** do we already hold a dataset with the readings
  Open-Meteo gives the roads cards? The note to Copilot on #576 got no reply. The HRRR surface
  layers are the first place to look.
- **#479's last two boxes** (one bad record fails a whole feed; "3 views per camera") and
  **#490's** (the feature page's stale lines, `CAMERA_ANALYSIS_SCHEDULER.md`, three underscore
  names; `HOW_IT_WORKS.md` still describes badges no page draws).
- **Carried, not rechecked:** #574 (hold the gzipped road answer too), #538's stations, #451,
  #552 part 3, the launch sash, the 12 Nov test outlook on `.com` (#253), dark mode (#355).

## 4. The producers

Every ask and its state is in `NWP-PRODUCER-HANDOFF-nov20.md` §0; P39 to P41 are §13.

- **P40, the 7-day ozone file:** `.dev` has the manifest and the page, so the first file can go
  to `.dev` now. `.com` is John's go, after v2.5.4.
- **P41, what CHPC keeps:** asked, not answered. It gates `--apply` (#168).
- **P39, the heatmap PNGs:** `.dev` already calls `images` unscheduled. clyfar #30 merges once
  basinwx.com has manifest 2.13.0.
- **Clyfar was late on 8 of its last 13 runs** (the 12Z of 14 Dec to the 12Z of 17 Dec, by file
  times on `.dev`): the last three landed at 12:29Z and 18:25Z on 17 Dec and 00:29Z on 18 Dec,
  against the usual :40 past 10, 16 and 22. **Ffion's 13 slots from 22:55Z on 14 Dec: 5 on
  time, 5 late, 3 missed** (04:55Z and 22:55Z on 15 Dec, 22:55Z on 17 Dec). Only CHPC's logs
  say why.

## 5. The two handoffs, ready to paste

**CHPC. Start the session in `~/gits/brc-data-ops` on notchpeak1** (its `CLAUDE.md` has the
rules for the live trees). `clyfar-nov2025` is a conda env, not a folder.

> Four asks from the website. Read them first, without checking anything out:
> `git -C ~/gits/ubair-website fetch -q && git -C ~/gits/ubair-website show origin/dev:docs/NWP-PRODUCER-HANDOFF-nov20.md`
> (§0: P39, P40, P41 and "Late Clyfar runs"; §13).
> 1. **P41, now, no code:** say whether anything you or the team need is held only on the
>    website boxes, before they start keeping 30 days. Confirm CHPC keeps 90 days of its own
>    `map_obs` files.
> 2. **P40:** build the `ozone_week` producer in `brc-tools` (a PR there, from a worktree)
>    and its hourly wrapper and crontab line here in `brc-data-ops` (a PR here; I OK the line
>    before `bin/crontab-sync --install`). `.dev` has manifest 2.13.0 and the page since
>    02:25Z on 18 Dec, so send to `.dev` only, run §13's three checks, and report the
>    installed line. `.com` waits for my go.
> 3. **P39, not yet:** when `python3 ~/gits/ubair-website/scripts/probe.py www.basinwx.com`
>    shows manifest 2.13.0 (website v2.5.4), run clyfar #30's suite in the `clyfar-nov2025`
>    env on a compute node. I'll OK the merge; then pull the clyfar checkout that cron runs.
> 4. **Clyfar is late, read only:** 8 of its last 13 runs reached `.dev` late, the last three
>    each about 1 h 47 min. Read Clyfar's Slurm logs and `~/logs/ffion/submissions.log` and
>    say what holds it up: the queue, the GEFS fetch (clyfar #26) or something else. Change
>    nothing yet.

**The ops box. Start the session in `/var/www/ubair-website` as root.**

> Prod runs v2.5.3 (`8e9bc83`), on kernel 6.8.0-155 since the reboot at 01:34Z on 18 Dec; its
> own `probe.py` at 02:52Z was ok, every product fresh. Nothing to deploy yet. Context:
> `git fetch && git show origin/dev:docs/NEXT-SESSION-HANDOFF-dec18.md`.
> The 13 Dec restart, the reboot, the prune dry run and #574's timings were answered on
> 18 Dec (§1). What is left:
> 1. **v2.5.4,** when it is tagged: the deploy from `CLAUDE.md`, on my OK.
> 2. **Prune with `--apply`,** only on my OK, after P41's answer and `.dev` (#168).

## 6. Next steps

1. **This file's PR,** then the two handoffs in §5.
2. **The v2.5.4 train,** when John says: strip, promote, tag, prod deploy, `main`, reopen.
3. **Then P39** (clyfar #30) and, once CHPC's first file is checked on `.dev`, P40's go for
   `.com`.
4. **#480's thresholds** and the rest of **#489**, on John's answers in §3.
5. **#168:** the storage tiers, then `--apply` on `.dev` after P41.
6. **#479's and #490's last boxes:** small, no decision needed.

Branches merged on 18 Dec and still on the remote: `manifest/images-unscheduled`,
`chore/prune-images-ozone-week`, `fix/roads-freezing-slush`, `docs/roads-docs-490`,
`feat/aq-ozone-week`, `fix/open-meteo-hold-40`, the three `chore/roads-dead-*-489`, and
Michael's `fix/open-meteo-bounded`. Deleting each is John's word, by name.
