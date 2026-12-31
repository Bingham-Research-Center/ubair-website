# Uintah Basin Air Quality Website — Claude Context

Live air-quality observations and forecasts for the Uintah Basin. Node/Express +
Leaflet/Plotly, vanilla JS frontend.

## Start here
This file holds the rules that last. **Where things stand** (versions, open PRs, parked work,
the test count, what to do next) is in the newest `docs/NEXT-SESSION-HANDOFF-*.md`. `git fetch`
and read it from the branch (`git show origin/dev:<path>`): a live checkout lags its branch
between deploys. Check it against `scripts/probe.py` and `gh pr list` before acting.

**Hold, to the end of December 2026** (John, 24 Dec): basinwx.com stays on v2.5.10, and only a
hotfix reaches `ops` ("A hotfix", under the release train). v2.5.10 was the one exception, his
of the same day: the Clyfar page's last eight forecasts and its simple tree (#668, #669), an
urgent feature to help the forecasters who write the ozone alert outlooks. Work goes to `dev`
and `.dev` under the usual OKs. Drop this paragraph when he lifts the hold.

| Where the session runs | What it can do | Read first |
|---|---|---|
| **Dev box** (as `deploy`) | worktrees, PRs, deploy `.dev`, previews, headless Chromium; no sudo, no route to prod | the newest handoff |
| **Prod box** (as root, JRL only) | prod deploys; work asked for here still goes through `dev`, from a worktree off `origin/dev`; no browser, no route to the dev box | the newest handoff; "Deploying" below |
| **CHPC** (notchpeak1, `brc-tools`) | build and upload producer files; no shell on either box: verify from outside (`probe.py`), hand over the one-liner | `docs/NWP-PRODUCER-HANDOFF-nov20.md` §0: every ask and its state |
| **ADS-B hub**: a third Linode, `brc-linode-dev` (`brc-adsb-buffer`) | build and send the `aircraft` files; no shell on either box | `aircraft` in `DATA_MANIFEST.json`; producer handoff §6 |

A laptop or VM copy is for reading and drafting, never the source of truth.

## The two boxes
| Role | Branch | Domain | pm2 app | Repo path | User |
|---|---|---|---|---|---|
| Production | `ops` | `www.basinwx.com` | `ubair-site` (port 3000) | `/var/www/ubair-website` | `root` |
| Rehearsal mirror | `dev` | `www.basinwx.dev` | `basinwx-dev` (port 3001) | `/srv/ubair-website` | `deploy` |

- **A fact about one box is not a fact about the other** (`docs/DEPLOYMENT.md` §1a is what is
  deployed; §1b a target only dev matches). **`.dev` is not a toy:** it takes the same uploads
  as `.com` and hosts stakeholder demos.
- **The app serves `public/` and `views/` off the working tree, but loads routes at start.**
  A checkout or pull in a live repo changes what traffic sees at once, and a new route 404s
  until the restart. Never check out a branch there (`git worktree add`); pull only as a
  whole deploy.
- **Ingest is public HTTPS to `www.`**, from notchpeak1 and from the hub, each to both boxes
  (no SSH tunnel): if uploads stop, DNS, cert, nginx body limit and the app are the whole path.
- **Before provisioning anything, read `docs/DEPLOYMENT.md`** (firewall default-Drop, certbot
  `--manual` trap, `.dev` SNI filtering, pm2 systemd unit).

## Checking a box
**`scripts/probe.py [host]`** first (python3 only; both boxes by default; with the key, the last
uploads too). Set the key without printing it:
`DATA_UPLOAD_API_KEY="$(grep -m1 '^DATA_UPLOAD_API_KEY=' .env | cut -d= -f2-)" scripts/probe.py`.

| Endpoint | What it tells you |
|---|---|
| `GET /api/health` | version, commit, start time, `vendorAssets`, `ingest.ready`. Always 200. An uptime monitor wants `/api/health/ingest` (503 after 30 min with no upload accepted) |
| `GET /api/monitoring/freshness` | each product's newest run, by when it first came (a re-send does not count), against its manifest schedule. `unscheduled`, `dormant`, `no_data` and `elsewhere` (a product whose manifest `hosts` names the other box only) are not "late"; `undeclared` is a file the manifest does not list. Stale only after two intervals |
| `GET /api/monitoring/uploads` | with `x-api-key`: the last 2,000 attempts with source host, refusals in `rejected`. Kept across restarts: compare `ts` with `startedAt` |
| `GET /api/latest/:dataType?prefix=…` | the newest file of one product (`&ext=.pdf` for another ending); none is a 200 with `filename: null`, so no console 404. Pages and routes ask this, never `/api/filelist` or a directory listing |
| `POST /api/upload/<a made-up dataType>` | with the key and `x-client-hostname: <name>`: 400 = that host is allowed, 403 = it is not, 401 = wrong key. Leaves one refused line in the log |

**Only pm2 may hold the app's port.** After a reboot, or a restart nobody ran (usually
needrestart after a libc upgrade), check `ss -ltnp 'sport = :3000'` (3001 on dev) and
`ingest.ready`: a stray systemd unit once held prod's port and every upload 500ed while
`/api/health` stayed green. How to tell which, and what a new kernel needs: `docs/DEPLOYMENT.md` §8.

## Deploying
**A deploy is John's OK of its own.** An OK to merge is not an OK to deploy, on either box, and
neither covers deleting a branch: ask for each by name.

1. Prod, as root: `cd /var/www/ubair-website && git pull --ff-only origin ops && npm install`.
   Dev, as deploy: `cd /srv/ubair-website && git pull --ff-only origin dev && npm install`.
   **`npm install` every time:** the lockfile is gitignored and `/roads` serves its libraries
   from `node_modules` (skipped: 404s, and `vendorAssets.ok: false`). Never pipe a deploy
   step: the pipe masks its exit code.
2. Restart: `pm2 restart <app>` from JRL's own shell, or from Claude Code the clean restart:

   ```bash
   # dev, as deploy
   pm2 delete basinwx-dev && env -i HOME=/home/deploy USER=deploy LOGNAME=deploy SHELL=/bin/bash LANG=C.UTF-8 PATH=/usr/local/bin:/usr/bin:/bin bash -c 'cd /srv/ubair-website && pm2 start ecosystem.config.cjs'
   # prod, as root (PM2_APP_NAME keeps the app's name, ubair-site)
   pm2 delete ubair-site && env -i HOME=/root USER=root LOGNAME=root SHELL=/bin/bash LANG=C.UTF-8 PATH=/usr/local/sbin:/usr/local/bin:/usr/sbin:/usr/bin:/sbin:/bin PM2_HOME=/root/.pm2 PM2_APP_NAME=ubair-site bash -c 'cd /var/www/ubair-website && pm2 start ecosystem.config.cjs'
   ```
3. `probe.py`: `release matches newest tag` on prod, the new commit on dev. Load the pages the
   change touched and list failed requests (prod has no browser: load it from the dev box).

- **Never plain `pm2 start` or `pm2 restart` from a Claude Code shell:** pm2 copies the
  shell's environment, session token included, into the app and into `pm2 save`. Check by
  name only (`pm2 jlist` and `pm2 env` print values):
  `pm2 jlist | python3 -c "import json,sys; [print(a['name'], [k for k in a['pm2_env'] if 'CLAUDE' in k]) for a in json.load(sys.stdin)]"`
- No `pm2 save` unless the reboot set should change (it writes every running app, previews
  included, with its environment). The set: `regs-alpha` + `basinwx-dev` on dev, `ubair-site`
  on prod.

**Branch previews** (dev box): `docs/howto/preview-a-branch.md`. The spare slot,
`theme.basinwx.dev` → 3003, needs no root; tear it down once `.dev` carries the change.

## Data pipeline
CHPC `brc-tools` POSTs to `/api/upload/:dataType` with `x-api-key`, fanned out to every URL
in `BASINWX_API_URLS` (first primary, the rest best-effort mirrors); files are served at
`/api/static/*`. The hub posts `aircraft` after each analysis (four a day) to `.dev`, then
`.com`; its host list is in its code (`src/adsb_buffer/ops/website.py`), not an env var. **Read a
producer's code before asking what it does:** `brc-tools` and `clyfar` are public, the cron
wrappers are in `brc-data-ops`, and `gh` reads the private `brc-adsb-buffer`.

**Uploads**
- **Who may upload is `UPLOAD_ALLOWED_HOSTS` in each box's `.env`** (both:
  `.chpc.utah.edu,brc-adsb-hub`), matched against the sender's `x-client-hostname`, or failing
  that its reverse DNS. Setting it replaces the default (`.chpc.utah.edu`), and the app reads
  it at start. A filter against mistakes; the key keeps strangers out.
- dataTypes (`server/uploadPolicy.js`; any other is a 400): `observations | metadata |
  outlooks | llm_outlooks | images | forecasts | road-forecast | llm_forecasts | aircraft`.
  Checked at upload, refused with every reason: `llm_forecasts` (`public/js/llmForecast.js`)
  and any `.md` to `outlooks` (`public/js/outlookTemplate.js`).
- **Upload checks run while every other request waits:** keep them linear in the file's size.
  **A file over 10 MB is refused** (multer, `server/routes/dataUpload.js`): size a new product
  under it.
- **`DATA_MANIFEST.json` is the contract, and nothing enforces it.** A new field or file is
  declared there before the producer sends it, with an entry in `docs/MANIFEST-CHANGELOG.md`.
- **The website moves first.** A file or field an older site would misread is sent only once
  the release that reads it is on **both** boxes.
- **A new hub product starts on `.dev` alone; `.com` is JRL's decision each time**, never a
  side effect of a release.

**Observations**
- **Raw SI, and they stay that way** (°C, m/s, Pa). `public/js/api.js` does not convert; each
  page converts at its display layer, from the units the feed states, with
  `public/js/met.js`. Only `roads/UnitsSystem.js` has its own converters (`met.test.js` fails
  if another script grows one). Miss this and a page prints Celsius labelled °F.
- **Keyed by station ID, never by display name.** `public/js/config.js` places the stations
  the AQ maps show. A reading older than 3 h is not shown (co-op snow depth: 30 h).
- **The maps read only the newest `map_obs_*` file:** a second producer merges into CHPC's
  file or agrees its own prefix first (P24).
- **No page uses the site's own Synoptic token:** everything comes from CHPC's files (they
  carry `K4V0`, `DNOC2` and `SURC2`; keyless sources for the edges are not wired, by JRL's choice).
- **Check the payload, not the manifest.** No file has `relative_humidity`
  (derive it with `met.js`). `visibility` is in statute miles. A `wind_gust` row can be hours
  older than the station's others: read its `date_time`.

**Forecast files** (all of it: producer handoff §0; `docs/features/WEATHER-FORECAST-PAGE.md`)
- **Running totals:** HRRR `snowfall_1h_mm` since the run began (`runningTotalForHour` in
  `public/js/hrrrFields.js`); `rainfall_1h_mm` is hourly. `road-forecast` `precip_1hr` is
  hourly since 21 Nov 2026, a running total before: never sum or threshold across that date.
- **Wind:** HRRR `wind_u/v` and waypoint directions are relative to true north; older runs,
  to the model grid (about 7.5° off), and no file says which. A field with no GRIB message is
  left out of that run.
- **Three HRRR point files, never blended:** waypoints (US-40 towns, hourly, 18 h),
  `points48` (to 48 h; only adds hours after the hourly run's last, and the page marks the
  join) and `road-forecast` (17 points, 12 h; `/roads`, the snow line, the homepage tiles).
  No code assumes how many stations a file has.
- **HRRR's 23Z run is never sent:** NOAA posts it about two hours late, after the 00Z run
  (producer handoff §0). Not a bug.
- **RRFS** (`.dev` only, JRL 22 Dec 2026): a run in the Forecasters map's picker, named on the
  map, one model at a time, never blended with HRRR; its 00/06/12/18Z runs go to hour 84.
- A precipitation amount on the homepage tile or the elevation table is new work with JRL's
  thresholds.

**What a request may do** (#540 tracks what still breaks these; `docs/DEPLOYMENT.md` §12)
- **A page view never sets the pace of an outside service.** UDOT is asked only by timed
  jobs, NWS once per 5 min for everyone. A request that can reach out joins one already on
  its way, under a key from a bounded set, never raw coordinates from the address.
- **No request rereads or rewrites a file that grows with traffic.** Counters live in memory,
  bounded, written on a timer (`VisitorStore`).

**What a page may show**
- **Never invent data.** A failed or missing fetch shows nothing or says unavailable, never a
  plausible value. That includes "none": a failed alerts fetch is `unavailable`, not empty.
- **Text from a file is never trusted as HTML:** markdown with raw HTML off, LLM text as plain
  text.
- **Derive in the browser only by a standard formula, from fields whose units the file
  states**, and say so on the page. Anything needing a field we are not sent belongs at CHPC.
- **JRL asks what a feature costs the box:** measure, and put the numbers in its feature doc.

## How amounts are shown
- **Inches first, metric after in brackets** ("4.6 in (11.7 cm)"): snow to one decimal at
  most, liquid to hundredths ("0.05 in (1.3 mm)"), by `snowLabel` and `liquidLabel` in
  `public/js/met.js`. Files stay metric. Both amounts by default; one, in the switch's unit,
  on a map that carries the switch, on a chart's axis (its readout gives both) and in a
  sentence that would hold two or more bracketed amounts.
- **A units switch says "U.S." and "Metric"**, never "Imperial" or "°C / °F": U.S. by default,
  one choice for the site (`public/js/units.js`, in browser storage, never in the address;
  #552), and on Metric the order turns round. `/aviation` alone says "U.S. Aviation" (knots,
  feet above ground, statute miles), on the same choice.
- **Wind on Metric:** km/h only for road things (`/roads` and the road tiles), m/s for weather
  (the AQ maps, `/forecast_weather`, the homepage map). U.S. is mph everywhere.
- **No switch yet on the homepage tiles** (U.S. first). **`/forecast_weather`'s Forecasters
  view stays U.S.** (`weatherUnits.js`), and on Metric that page's map has bands of its own
  (`METRIC_SCALES`), never the U.S. edges converted.

## Pages
Each page with rules of JRL's has a doc in `docs/features/`: each part, its cost, the code
map and **his calls, which are his to change**. Read it before changing the page:
`HOMEPAGE-STATUS-LIGHTS.md`, `ROAD-WEATHER-PAGE.md` (`/roads`), `WEATHER-FORECAST-PAGE.md`,
`CLYFAR-FORECAST-PAGE.md` (`/forecast_air_quality`), `AVIATION-PAGE.md`, `LIVE-AQ-PAGE.md`.

- **The server decides, the browser draws.** Each light is a pure function with a named
  threshold in `server/statusLights.js`, changed only with JRL, in the constant and its test.
  A broken source greys one tile only.
- **Grey means "not known":** a failed, missing or stale source is never quiet or green.
  Quiet (no colour) is "checked, nothing found"; only Roads answers in green.
- **The roads page and the roads light share `server/roadConditionRules.js`.** A UDOT report
  of a closure, ice or snow cover is not averaged down by the forecast.
- **No threshold, colour band or graded sentence that JRL has not set.** A page holds none of
  a producer's rules.
- **Weather, Clyfar and aviation share three views** (Public, Industry, Forecasters;
  `public/js/weatherViews.js`; in the address, nothing stored) **and hand-built SVG charts**
  (`svgKit.js`, `chartStack.js`): a pointer reads one time in words; no zoom, no Plotly; any
  table behind a closed disclosure. A hidden section never loads its data (`whenNear.js`).
- **Clyfar: a possibility is never a probability, a chance or a percentage**, and a level has
  no hard ppb range. Clyfar is frozen: the page asks CHPC for nothing, with two exceptions of
  JRL's (a third is a new decision): the Experimental tab, on `.dev` alone (#618; since #675 the
  three-day peak comparison and nothing else, no LLM text or day notes), and on both boxes Clyfar
  1.2.0's optional fields (#634): the tree of runs (`scenario_tree`) in Forecasters, as four
  groups at most with the background-only runs one of them (JRL, 24 Dec 2026), and the three-hour
  sunshine (`solar_3h`) on the weather page, each hidden while a file lacks it. The full drawing
  of the tree is gone and does not come back (JRL, 29 Dec 2026).
- **Clyfar's last eight forecasts** (JRL, 24 Dec 2026): every view steps back through them,
  from files already on both boxes. **A run is never compared with the run of the same number
  in another forecast:** GEFS perturbs every cycle anew, so run 003 of one is not run 003 of
  the next. Only what all the runs say about the same date is compared, and a step puts "Run
  by run" back on its first run. Beside an earlier forecast, Industry and Forecasters get the
  LLM text written about it: the one place old LLM text is shown.
- **Aviation:** no part is in two views. NBM is a chance, REFS a count of members, HRRR a yes
  or no: never blended or called by each other's names. Runways come from the FAA table in
  `airports.js`; a ceiling the feed does not send is not known, never "none".
- **Sports calendar** (`docs/features/SPORTS-GAMES-CALENDAR.md`; no page reads it yet): for it
  the Basin's edge takes in Manila and Rangely (JRL, 30 Dec 2026). No script reads MaxPreps,
  the Deseret News or ArbiterLive (their terms), and nothing of theirs goes in the files. A
  game's home side comes from a school's own calendar or a person, never from UHSAA's order;
  `inBasin: null` is "not known"; a day is "none listed" only inside the file's `coverage`.
- **Nothing unfinished on `dev`:** no "Coming Soon", badges, disabled links or placeholder
  text; an unready page lives on a branch, and a part that waits for data stays hidden until
  it arrives. Agriculture and water are parked at tag `parked/pre-cleanup-2026-11-11`.

## Styling
Read `docs/STYLE-TOKEN-GUIDE.md` before touching CSS.
- **Raw colours, radii, shadows, gradients and fonts live only in
  `public/css/theme/tokens.css`**; everything else uses `var(--…)`, and a page restyles itself
  by setting knobs such as `--page-accent`. `styleRatchet.test.js` holds a per-file ceiling
  that may fall but not rise (it reads a hash and three digits in a script comment as a
  colour: write "issue 552").
- **Ink + Teal:** flat square surfaces, cards as `.pane`, hover changes colour and never
  moves, fonts and icons served locally. The UI is scaled to 85% by `--root-font-size`:
  lengths in `rem`, never CSS `zoom`. Dark mode is a draft, not switched on (#355).
- **A colour that carries meaning has its own token** (status, AQI, confidence, fire
  restriction, map scale, precipitation), never a page's decorative palette. A script reads
  it through `public/js/themeColours.js` (a single token: `themeTokens.js`, which imports
  nothing); no script holds a hex.

## Protected branches
**Never push directly to `dev`, `ops` or `main`.** Every change goes through a PR: merges,
reverts and version bumps included. If a direct push seems warranted, confirm with JRL, then
ask a **second time**.

- Every merge is `gh pr merge <N> --admin` (the rulesets want a review; self-approval is
  impossible). Claude runs it only with JRL's OK for **that PR, by number**: never a batch,
  never inferred from an earlier OK. Without one, stage the PRs and end the message with
  their numbers in merge order. The other box's session may act on the same PRs: read a PR's
  state, events and comments before merging it.
- Each merge is its own command, with `--match-head-commit` (the full SHA read from `gh`,
  never typed) and both of us as `Co-Authored-By`; then a terse PR comment on what was
  verified (CI, `merge-tree`, tests). A post made as JRL ends "*Drafted with Claude.*"
- Run the merge with `-R <owner>/<repo>` from outside a live repo, and never with
  `--delete-branch`: with it `gh` once moved prod's checkout from `ops` to `main`, and
  basinwx.com rolled back while `/api/health` still gave the new version.
- `gh pr edit` fails (Projects classic): `gh api -X PATCH repos/<owner>/<repo>/pulls/<N> -F body=@<file>`.
- A PR that describes what is not yet true (a producer still to send, a box still to deploy)
  stays a draft, and its body lists what must hold before the merge.
- **Copilot's review:** look about five minutes after the last push and do not wait on it.
  Run each claim before acting on it: its confidence does not track its accuracy.
- Another repo has its own rules: read its `AGENTS.md` before pushing there
  (`brc-adsb-buffer` wants JRL's word first).

## Versioning & release train
`dev` carries the next version as `X.Y.Z-dev`; `ops` ships clean `X.Y.Z` with a lightweight
`vX.Y.Z` tag on its tip, so the two boxes never report the same version
(`docs/DEPLOYMENT.md` §7a).

1. Strip-`-dev` PR into `dev` (squash).
2. Promotion PR: head `dev`, base `ops`, merge commit `Merge dev into ops: vX.Y.Z`.
3. Tag `ops`; `gh release create vX.Y.Z`.
4. JRL deploys prod. Until then `probe.py` says `deploy pending`.
5. `Merge ops into main: vX.Y.Z release` (merge commit), only after the deploy.
6. Reopen PR: `dev` at the next `-dev` (squash). Then `.dev` is deployed, on its own OK.

- **The promotion PR's head is `dev` itself:** whatever merges into `dev` while it is open
  ships with it. Re-read `git log origin/ops..origin/dev` before the merge. Between the strip
  and the reopen `.dev` is not deployed and nothing else merges into `dev`.
- **A hotfix while `dev` holds work that is not to ship** never uses the promotion PR. Branch
  from `ops`; PR into `ops` at `X.Y.Z+1` (squash); then steps 3 to 5. Then a PR that merges
  `ops` into `dev` as a merge commit, with `dev` at the next `-dev` above it: taken as a squash
  or a cherry-pick, the next promotion conflicts on `package.json`. Tried locally only (24 Dec
  2026): go through each step with JRL.
- **Stacking trap.** Branch from `dev`, never from another PR's head: the strip and reopen
  land as squashes, so a stacked branch conflicts. Work that builds on an open PR stays local
  until it merges, then `git checkout -B <branch> origin/dev && git cherry-pick <sha>`.
- Check cleanliness by the *exit code* of `git merge-tree --write-tree HEAD origin/dev`
  (never grep for conflict markers: docs quote them), pairwise when several PRs are open.

## Testing
- `npm test` (Jest). **The suite on `dev` is green; any failure is new breakage.** Rule out
  staleness first: run the same suite on `dev`.
- **Each box has 2 GB and one CPU: one heavy job at a time**, Jest or Chromium; JRL runs
  several sessions on the dev box, so look for theirs first. In a worktree, borrow the live
  packages:
  `NODE_OPTIONS=--experimental-vm-modules flock /tmp/basinwx-jest.lock node /srv/ubair-website/node_modules/jest/bin/jest.js --modulePaths=/srv/ubair-website/node_modules --runInBand`
  (the lock queues the other sessions' runs; on prod, `/var/www/ubair-website` in both paths
  and `nice -n 19` before `node`). Only `iconNames.test.js` and the outlook-email script tests
  (no `dotenv`) then fail; `iconNames` needs a temporary `node_modules` symlink: never
  `git add -A` with it present. A name pattern matches the whole path, the worktree's folder
  included.
- **A page change is checked in a browser** at 390 px and 1366 px: failed requests, console
  errors, sideways scroll. A feature that waits for a producer's file is checked with a
  made-up answer, and the PR says so.
- `npm run dev`: nodemon server. `npm run test-api`: loopback POST against the upload route.

## Housekeeping
- **Uploads are pruned by `scripts/prune-static.js`** (#168; the windows are its `RULES`,
  changed by PR): daily on `.dev` by `deploy`'s cron; on prod nothing runs yet, and `--apply`
  there is JRL's OK. With no flag it is a dry run, free on either box (`docs/DEPLOYMENT.md` §5).
- **Secrets** are in `.env` (gitignored); required: `DATA_UPLOAD_API_KEY`, `UDOT_API_KEY`.
  The app does not read `SYNOPTIC_API_TOKEN`. Never commit them, never echo a value to logs
  or chat; share by password manager.
- **Doc names** (LLM-written markdown): ALL-CAPS, 3–4 hyphenated words, never a sentence; a
  temporary or handoff doc ends `-mmmDD` (`NEXT-SESSION-HANDOFF-dec08.md`).
- **Where else to look:** `docs/AGENT-INDEX.md` maps `docs/`. Issue #253 (pinned) holds ops
  follow-ups that need a box, an account or a decision. Outstanding work is GitHub Issues on
  the open milestone; unmilestoned ideas go in Discussions #342, not new issues.
