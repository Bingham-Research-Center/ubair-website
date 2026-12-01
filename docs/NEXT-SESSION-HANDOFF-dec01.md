# Next Session Handoff — Dec 01

Where things stood during the sprint of 1 Dec 2026 (00:30Z to about 07:00Z), for John and for an
agent starting cold. Written about 02:15Z, while the work was still going on: **anything marked
"in progress" may have moved**, so check every line against `scripts/probe.py`, `gh pr list`
and `gh pr list -R Bingham-Research-Center/brc-ffion` before acting. Rules that last are in
`CLAUDE.md`; this file is replaced by the next `*-HANDOFF-*.md`.

## 0. Since 06:40Z (checked at 16:55Z): v2.0.1 is on basinwx.com

Where this section and a later one disagree, this one is newer. It was written from the prod
box, in a session John opened there as root.

| | Version | Commit |
|---|---|---|
| `ops` | 2.0.1, tag `v2.0.1`, release published | `404297c` |
| www.basinwx.com | **2.0.1** (`probe.py`: `release matches newest tag v2.0.1`) | `404297c`, started 1 Dec 16:42Z |
| `dev` | 2.0.1 until #466 merges, then 2.1.0-dev | `211a950` |
| www.basinwx.dev | 2.1.0-dev, **without the sash** | `847bb3f`, started 1 Dec 06:33Z |
| `main` | v2.0.0 (`d70e852`) until #465 merges | |

- **Done, each on John's OK:** v2.0.0 deployed to prod at 06:41Z (steps 1 and 2 of §0a are
  finished: #461 is merged). Then the launch sash #462 (`86467c1`), the strip #463
  (`211a950`), the promotion #464 (`ops` `404297c`, its tree the same as `dev`'s), the tag and
  release `v2.0.1`, and the prod deploy at 16:42Z with a clean pm2 restart and no `pm2 save`.
- **Open when this was written:** #465 (`ops` into `main`, v2.0.1) and #466 (`dev` back to
  `2.1.0-dev`), both waiting on John's OK by number. Check `gh pr list`.
- **`.dev` needs a deploy on the dev box** (the prod box has no route to it), after #466:
  `cd /srv/ubair-website && git pull --ff-only origin dev && npm install`, then the clean pm2
  restart in `CLAUDE.md`. Until then `.dev` is behind prod by the sash.
- **The launch sash.** "Version 2! Newly launched Dec 2026" across the top-right corner of
  every page with the sidebar (`public/js/launchBanner.js`, `public/css/launch-banner.css`,
  loaded from `loadSidebar.js`). Hidden at 1024 px and below and in print. Left off `/live_aq`
  and `/roads`, where a control sits in that corner ("Show Study Area", the units switch).
  **When it comes down is John's call**; `launchBanner.js` lists the five things to delete.
- **Why John chose 2.0.1:** the sash goes out by itself as a patch, and 2.1.0 stays for the
  milestone of that name.
- **`loadSidebar.js` is a classic script on `/live_aq`** and a module everywhere else. An
  `import` statement in it would break the sidebar on that page only; `launchBanner.test.js`
  now fails if one is added.
- **Checking a page in a browser from the prod box** needs no install on the system:
  `playwright-core` and its `chromium-headless-shell` in a scratch directory, with the nine
  libraries it lacks fetched by `apt-get download` and unpacked with `dpkg -x` beside it
  (`LD_LIBRARY_PATH`). It was removed afterwards.
- The suite on `dev` is 1,319 tests in 87 suites.
- **Found, not fixed:** `views/forecast_data.html` has no route (`/forecast_data` is a 404) and
  no link; it is a leftover to delete or route.
- Unchanged from §0a: step 3 (the CHPC tabs file to both boxes, and the three calls on
  brc-ffion #1), #451, #401 and the #419 note.

## 0a. From 05:40Z to 06:40Z: v2.0.0 on `ops`, waiting for the prod deploy

| | Version | Commit |
|---|---|---|
| `ops` | 2.0.0, tag `v2.0.0`, release published | `2a0629d` |
| www.basinwx.com | **1.8.1 still** (`probe.py`: `deploy pending`) | `e181086`, started 25 Nov 05:33Z |
| `dev` → www.basinwx.dev | 2.1.0-dev | `847bb3f`, started 1 Dec 06:33:05Z |
| `main` | v1.8.1 | `55730e3` |

- **Merged on 1 Dec after 05:40Z, each on John's OK by number:** #455 (`984d3e0`), #456
  (`7b1879a`), the strip #457 (`d762307`), the promotion #459 (`ops` `2a0629d`, its tree the
  same as `dev`'s), the reopen #460 (`847bb3f`), and this PR.
- **What needs John next, in order:**
  1. **Prod box, as root:**
     `cd /var/www/ubair-website && git pull --ff-only origin ops && npm install && pm2 restart ubair-site`,
     then `python3 scripts/probe.py www.basinwx.com` should say
     `release matches newest tag v2.0.0`. No new package and no new `.env` key.
  2. **#461** (`ops` into `main`, merge commit `Merge ops into main: v2.0.0 release`), on his OK
     by number, after step 1.
  3. **CHPC:** the tabs file to both boxes (basinwx.com has accepted `llm_forecasts` since
     1.8.1, so it shows there at once), and the three calls on brc-ffion #1 (§7).
- **`.dev` was checked after each deploy** (06:13Z at `7b1879a`, 06:33Z at `847bb3f`): `probe.py`
  ok; ten pages and the `/kiosk` redirect at 1366 px and 390 px with no failed request, console
  error or overflow; `/api/traffic-events` and `/api/alerts` answer `available`; the log shows
  UDOT asked at 06:13Z, 06:17Z and 06:22Z. The suite on `dev` is 1,315 tests in 86 suites.
- **Found and fixed (#455): closures and advisories were up to two hours late.** The
  five-minute job read its own stored copy, so UDOT was asked 12 times a day. The homepage's
  "Roads now" tile reads the same list. **Production has this fault until step 1.**
- **Decided by John on 1 Dec:**
  - #456 as built: with no temperature, the camera snow check judges the picture on its own.
  - The two outlook upload rules from #448 stay: a name stamped more than a day ahead is
    refused, and the `Issued:` line must say the same minute as the filename.
  - The 12 Nov test outlook stays on basinwx.com as well as on `.dev`.
- **Left on #419 for v2.1.0: where the snow check gets a temperature.** The scheduler that
  checks one camera every 30 seconds passes no forecast (`server/cameraAnalysisScheduler.js`),
  so its only source is the nearest current station within 50 miles. If UDOT's stations go
  quiet for more than 45 minutes, every camera is judged from the picture alone; in summer a
  washed-out picture could then read as light snow. On 1 Dec it reached none of 149 cameras.
  The two ways out are to pass the road forecast to the scheduler, or to give no verdict
  without a temperature. The forecast is used only when `/api/road-weather` runs the batch
  itself: there a run more than three hours old is refused (`loadHRRRForecast`), but the
  nearest point is taken at any distance, and its first hour whatever that hour is.
- **The promotion was checked against production's own files.** basinwx.com holds 11 outlooks
  from 2025–26 that `.dev` does not: none has raw HTML, and all pass the new upload check. The
  two 2024 samples fail it only on the known "text says 2025"; files already on a box are not
  re-checked.
- **Not done, and why:** the email PR #451 still waits on SMTP values. #401 is untouched. The
  "fallback for the markdown script" in §8 is one of five libraries on eight pages that load
  from a CDN (Leaflet, Plotly, markdown-it, PapaParse, lodash); serving them from the box means
  new packages, so it stays in v2.1.0. The browser still has a "showing cached reports" branch
  the server no longer triggers. The merged branches are not deleted: that is asked by name.

## 0b. From 02:15Z to 05:40Z

- **The hold is lifted** (John, 1 Dec, about 05:30Z), and #406 and #408 are closed. The
  release train in §6 can start once this PR is in: step 1 is otherwise done.
- **By 05:40Z `dev` was at `a1de493`: #448, #449, #450, #452 and #453 are merged**, each on
  John's OK by number. **`.dev` served it**, deployed on his OK with a clean pm2 restart, started
  05:33:06Z. Checked after: `probe.py` ok (manifest 2.6.0); all ten pages at 1366 px and 390 px
  with no failed request, console error or overflow; `/kiosk` redirects to `/`; `/roads` reads
  "Basin summary · 6 floor stations" from 34 current stations and no longer says "Cached road
  data". This PR is docs and one ignore rule: after it merges, a pull brings `.dev` level and
  no restart is needed.
- **The gate's two conditions (§1) are met.** `llm_forecast_ffion_20261201_0247Z.json` came
  from notchpeak1 at 02:49:53Z, accepted first time, to `.dev` only (the upload log; `.com` has
  no `llm_forecasts` directory). `probe.py` showed `llm_forecasts` fresh on `.dev`. In a
  browser, the homepage and `/forecast_weather` each showed the three-tab block, and Public,
  Industry and Expert each showed that file's text, at 1366 px and 390 px, with no failed
  request, console error or overflow.
- **What #448 became.** Copilot reviewed every push, and each finding was reproduced before
  it was fixed: raw HTML that hid behind a quoted bracket (both outlook renderers ran it, and
  now have raw HTML off); the list rebuilt out of order and in place; short prose refused as a
  label; `--validate` passing a file the route refuses; three patterns that took seconds on a
  long line or on repeated headings (one of them new in the first fix); a code fence; unquoted
  paths in the script's output. Two rules
  in it are still John's to confirm: a name stamped more than a day ahead is refused, and the
  `Issued:` line must say the same minute as the filename.
- **The roads fixes, #452 and #453, are in.** Both PRs' tables reproduced on the live payload
  before the merge. On the 45-minute limit: UDOT's stations update every 10 minutes and arrive
  about 20 minutes behind, so a healthy reading is 20 to 30 minutes old (sampled every 200 s
  from 04:16Z to 04:53Z: 33 or 34 of 38 stations moved together each time). 45 minutes allows
  one missed cycle and drops a station on the second. The four it drops today are 5 hours to
  159 days old. **Still open on #419:** with no current station within 50 miles the camera
  snow check **invents a temperature from the month and the hour**
  (`checkTemperatureConditions` in `server/snowDetectionService.js`), by the box's UTC clock,
  which breaks "never invent data"; and the advisories panel still calls a healthy cache read
  "cached" (`server/trafficEventsService.js`).
- **The email PR is draft #451**, waiting on SMTP values; it merges cleanly with `dev`. The
  suite on `dev` after the roads fixes is 1,301 tests in 86 suites.
- **The corrected 30 Nov 12Z LLM outlook** (Markdown and PDF) reached `.dev` from notchpeak1 at
  02:45Z.
- **The 12 Nov test outlook stays on `.dev`** (John, 1 Dec, as the brc-ffion agent's note on
  #448 records it). Nothing was decided there about the copy on `.com`.
- **brc-ffion:** #1 has run on CHPC (Sonnet, effort medium; its number check refused the
  first attempt for two snow depths it could not support, and passed the second). The prompt
  bundle is PR #2. From its agent, not checked here: Clyfar exports the local-day maximum of
  its forecast values and takes no rolling eight-hour average, so the agent recommends the text
  stop comparing them with the 70 ppb eight-hour standard and that the sensitive-groups trigger
  be decided as science, not wording; the four AQI bands it quotes agree with EPA's table.
- **The README's "New here?" table is gone** (folded into "What's here" on 1 Dec), so the
  strip PR in §6 only sets the version. `CLAUDE.md` gained four rules that day: a deploy is its
  own OK; upload checks stay linear; text from a file is never HTML; read Copilot's newest
  review before a merge.

## 1. The gate

**v2.0.0 is held until a real Ffion tabs file renders on basinwx.dev** (John, 1 Dec). "Real"
means made on CHPC by `brc-ffion` and uploaded as `llm_forecasts`; a file made on the dev box
does not count. The gate is met when:

- `python3 scripts/probe.py` shows `llm_forecasts` fresh on `.dev`, and
- the homepage and `/forecast_weather` on `.dev` show the three-tab block from that file.

Nothing is promoted to `ops` before that. If it is not met, everything below stays staged.

## 2. Where things stand

| | Version | Commit |
|---|---|---|
| `dev` → www.basinwx.dev | 1.8.2-dev | `ecd857b`, started 25 Nov 05:38Z |
| `ops` → www.basinwx.com | v1.8.1 | `e181086`, started 25 Nov 05:33Z |
| `main` | v1.8.1 | `55730e3` |

- The suite on `dev` is 1,235 tests in 83 suites, green.
- No preview is running; `theme.basinwx.dev` (:3003) is free.
- Local-only branches kept on purpose: `preview/theme` (the look switcher, #355) and
  `rebased/feature/braxton-sports`.

## 3. Open on 1 Dec

| Where | PR or branch | What | State at 02:15Z |
|---|---|---|---|
| ubair-website | #448 `feat/outlook-contract` | One outlook template, one validator, a malformed outlook refused at upload, the list rebuilt at once; manifest 2.6.0 | Open, tests green, waits on John's OK |
| ubair-website | #449 `chore/remove-noop-leftovers` | `/kiosk*` redirects to `/`; three unloaded scripts and a dead chart call removed | Open, tests green, waits on John's OK |
| ubair-website | `feat/outlook-email` | An outlook is emailed once, ten minutes after it is published, in the site's colours | **In progress**; no PR yet |
| ubair-website | this PR, `docs/v2-roadmap-tidy` | One list of producer asks; four stale docs deleted | Open |
| ubair-website | `fix/roads-current-readings`, `fix/roads-basin-summary` (#419) | Old road-station readings hidden; the Basin summary from Basin-floor stations only | **Not started**; the first things to slip |
| ubair-website | #401 `quinten-changes` | Quinten's draft | Untouched. It conflicts with `dev`; the rebase target the last handoff named (`rebased/quinten-changes`) does not exist |
| brc-ffion | #1 `feat/tabs-run` | The tabs run that makes the gate file: a digest, shared guardrails, a number check, a token log | Open, 57 tests green; **not yet run on CHPC** |
| brc-ffion | prompt bundle 1.2.0 | The 2-page PDF outlook each cycle and the long discussion once a day | **In progress**; no PR yet |

## 4. What John decided on 1 Dec

| Question | Decision |
|---|---|
| What v2.0.0 waits for | §1. No promotion before it |
| Keeping rough features off `ops` | No flag system. Fix or hide the known rough edges only. After the release `dev` is `2.1.0-dev` (#317) |
| Ffion's repo | `brc-ffion`, pushed to GitHub from CHPC on 1 Dec (private) |
| How Ffion gets data | Site tabs: a digest built in Python, one model call, no tools. PDF products: the digest first, then a fenced call that may open only that run's files |
| The PDF outlook | Two pages every cycle, and the long discussion once a day |
| Where the first tabs run happens | On CHPC, by John |
| brc-ffion's parity rule | Narrowed: bundle 1.1.4 stays byte-locked; new behaviour ships as a new bundle |
| Outlook email account | An SMTP login John already has, put in the dev box's `.env` by him |
| How an outlook is published | Pushed through the upload route to both boxes (from CHPC now, perhaps a Linode later) |

## 5. Where outstanding work lives

Three places, and no others:

- **GitHub milestones.** `v2.0.0 Ozone season open` holds only what the release waits for:
  #253 (the test outlook), #317 (the release), #406 and #408 (the tabs on the homepage and the
  weather page; close them when the gate file renders), plus tonight's PRs. `v2.1.0` holds the
  eighteen issues moved on 1 Dec: #71, #144, #168, #238, #241, #291, #301, #302, #303, #306,
  #311, #355, #409, #410, #411, #412, #413, #419.
- **Asks to the producers:** [`NWP-PRODUCER-HANDOFF-nov20.md`](NWP-PRODUCER-HANDOFF-nov20.md)
  §0, every ask with its state on 1 Dec.
- **Ideas:** Discussion #342.

## 6. The release train, once the gate is met

Each merge is its own `gh pr merge <N> --admin`, on John's OK for that number, with an audit
comment after it.

1. Tonight's PRs merged into `dev`; `.dev` redeployed (`git pull --ff-only origin dev`,
   `npm install`, the clean pm2 restart in `CLAUDE.md`); the suite green; `probe.py` ok.
2. Strip PR into `dev`: `package.json` to `2.0.0`. Squash.
3. Promotion PR, head `dev`, base `ops`, merge commit `Merge dev into ops: v2.0.0`.
4. Tag `ops` `v2.0.0`; `gh release create v2.0.0`.
5. John deploys prod; `probe.py` says `release matches newest tag v2.0.0`.
6. `Merge ops into main: v2.0.0 release`.
7. Reopen `dev` at `2.1.0-dev`.

#317's press assets and Seth's sign-off are John's and do not hold the code train.

## 7. What needs John

- **The CHPC run** (the gate). From the `brc-ffion` branch, no merge needed:

  ```bash
  cd <brc-ffion> && git fetch && git checkout feat/tabs-run
  python -m ffion tabs --source https://www.basinwx.com --out ~/ffion-out --dry-run   # digest only
  python -m ffion tabs --source https://www.basinwx.com --out ~/ffion-out \
    && F=$(ls -t ~/ffion-out/llm_forecast_ffion_*.json | head -1) \
    && BASINWX_API_URLS=https://www.basinwx.dev python -c "import sys; from brc_tools.download.push_data import load_config_urls, send_json_to_all; k, u = load_config_urls(); send_json_to_all(u, sys.argv[1], 'llm_forecasts', k)" "$F"
  ```

  The last three lines are one command joined by `&&`: if the run fails, nothing is sent.
  Unjoined, a failed run would send the newest file an earlier run left in `~/ffion-out`.
  **Send the first file to `.dev` only**, as the last line does: production has the page code
  too, so a file sent to both shows on basinwx.com at once.
- **SMTP values** in `/srv/ubair-website/.env` once the email PR is up (the `OUTLOOK_EMAIL_*`
  names will be in that PR and in `.env.example`).
- **Each merge by number**, each clean restart of `.dev`, and the prod deploy.
- **The 12 Nov test outlook (#253).** It stays on `.dev` (§0a). On `.com` it is still there by
  the outlook age in the probe, and is his to keep or remove:
  `rm public/api/static/outlooks/outlook_20261112_0337.md` under `/var/www/ubair-website`
  (root). The ozone tile already reads grey, "No current outlook", with the file in place.
- **Three calls in brc-ffion #1:** the sensitive-groups threshold, whether Clyfar's ppb values
  are 8-hour averages, and the AQI ozone bands. Then the model (Sonnet by default).
- Still his from before: Rangely on the homepage map (`home: true` on `K4V0`); #311 in the
  GitHub UI (the ruleset API answers 422); the keep-window (#168); dark mode (#355); the
  funders list (#291); the colour proposal on #337; Derek's name on #317 and #291.

## 8. Not built

- **Rhiannon.** No repo and no spec. Same layout as Ffion, expert tier only, on the ADS-B
  Linode (`brc-linode-dev`), because aircraft data never reaches CHPC. That Linode cannot
  upload yet: its hostname prints `localhost` and both boxes accept `.chpc.utah.edu` only. It
  needs a hostname and `UPLOAD_ALLOWED_HOSTS=.chpc.utah.edu,<name>` in each box's `.env` (prod:
  John, as root). The same change would let John publish outlooks from it.
- **Aviation tokens** (John's research repo, advice only). The PDFs cost nothing (Typst). The
  spend is about seven Opus runs a day at effort xhigh or max, two of which read every figure
  as an image (30 and 18 PNGs) and load 40 to 55 KB of instructions. In order: effort max to
  high; one contact-sheet image per report; fewer briefs; `--output-format json` so that usage
  is logged.
- **The roads fixes (#419)**, if they slipped (§3). Both faults are on prod today: road stations
  35 to 159 days old shown as current, and "Snow" in the Basin summary from a camera on SR-150
  outside the Basin.
- **Left for v2.1.0:** `/api/latest` for non-JSON products (it answers `filename: null` for
  outlooks); the two 2024 sample outlooks whose text says 2025; a fallback for the markdown
  script the outlook page loads from a CDN.

## 9. Found on 1 Dec

- **Colorado is in the feed.** `K4V0`, `DNOC2` and `SURC2` have reported in `map_obs_*` since
  26 Nov, so Synoptic now serves Colorado to CHPC's token. The maps needed no change.
- **`road-forecast` `precip_1hr` is hourly** in runs since 21 Nov (wet runs of 28 Nov to 1 Dec
  fall as well as rise). `server/statusLights.js` and two feature pages still call it a
  running total: correct them with the roads fixes.
- **Point forecasts land sooner:** waypoints 111 minutes after the run, the KVEL crosswind 116
  (they were 171 and 177).
- **Surface layers still come three runs at a time every six hours**, though the manifest
  declares them hourly: one crontab line on CHPC (`brc-data-ops` O2).
- **`llm_outlooks` skipped 7 of 40 cycles** between 20 and 30 Nov; the reason is in CHPC's
  Slurm logs.
- **No token use was logged anywhere** before brc-ffion #1. A tabs call measured about 6,300
  input and 4,200 output tokens on Sonnet. The live outlook run reads about 400 KB of JSON
  through tools and its output grew from about 2,000 to about 5,900 words in ten days.
