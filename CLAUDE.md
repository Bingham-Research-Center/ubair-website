# Uintah Basin Air Quality Website — Claude Context

Live air-quality observations and forecasts for the Uintah Basin. Node/Express +
Leaflet/Plotly, vanilla JS frontend.

## Start here
This file holds the rules that last. **Where things stand** (versions, open PRs, parked work,
the test count, what to do next) is in the newest `docs/NEXT-SESSION-HANDOFF-*.md`. Read it
before acting, and check it against `scripts/probe.py` and `gh pr list`.

| Where the session runs | What it can do | Read first |
|---|---|---|
| **Dev box**: `/srv/ubair-website` as `deploy` | worktrees, PRs, deploy `.dev`, previews; no sudo, no route to prod | the newest `docs/NEXT-SESSION-HANDOFF-*.md` |
| **CHPC** (notchpeak1, `brc-tools`) | build and upload producer files; no shell on either box: verify from outside (`probe.py`) and hand over the one-liner | `docs/NWP-PRODUCER-HANDOFF-nov20.md`: §0 is every ask (P1–P32) and its state |
| Prod box (root), JRL only | prod deploys ("Deploying" below). Any laptop or VM copy is for reading and drafting, never the source of truth | this file |

## The two boxes
| Role | Branch | Domain | pm2 app | Repo path | User |
|---|---|---|---|---|---|
| Production | `ops` | `www.basinwx.com` | `ubair-site` (port 3000) | `/var/www/ubair-website` | `root` |
| Rehearsal mirror | `dev` | `www.basinwx.dev` | `basinwx-dev` (port 3001) | `/srv/ubair-website` | `deploy` |

- **A fact about one box is not a fact about the other** (`docs/DEPLOYMENT.md` §1a is what is
  deployed; §1b is a target only dev matches). **`.dev` is not a toy:** it takes the same CHPC
  fan-out as `.com` and hosts stakeholder demos.
- **The app serves `public/` and `views/` off the working tree, but loads routes at start.**
  A `git checkout` or `git pull` in a live repo changes what traffic sees at once, and a new
  route 404s until the restart. Never check out a branch there (use `git worktree add`), and
  pull only as a whole deploy. To read `dev`, use `git show origin/dev:<path>`.
- **Ingest is public HTTPS from notchpeak1 to `www.` on both boxes** (no SSH tunnel): if
  uploads stop, DNS, cert, nginx body limit and the app are the whole path.
- **Before provisioning anything, read `docs/DEPLOYMENT.md`** (firewall default-Drop, certbot
  `--manual` trap, `.dev` SNI filtering, pm2 systemd unit).

## Checking a box
Start with **`scripts/probe.py [host]`** (python3 only, runs anywhere; both boxes by default):
DNS, cert, version against the newest tag, commit and start time, whether `npm install` ran,
freshness per product and, with `DATA_UPLOAD_API_KEY` set, the last upload attempts. Set it
without printing it: `DATA_UPLOAD_API_KEY="$(grep -m1 '^DATA_UPLOAD_API_KEY=' .env | cut -d= -f2-)" scripts/probe.py`.

| Endpoint | What it tells you |
|---|---|
| `GET /api/health` | version, commit, start time, `vendorAssets`, `ingest.ready`. Always 200: brc-tools asks it before every upload and skips the host only if the request itself fails. `/api/health/ingest` is the one for an uptime monitor (503 when nothing was accepted for 30 min), but observations keep it green, so it never shows one product missing a cycle |
| `GET /api/monitoring/freshness` | per product: age of the newest file against the schedule the manifest declares. `unscheduled`, `dormant` (Clyfar out of season) and `no_data` are not "late"; `undeclared` names files the manifest does not list |
| `GET /api/monitoring/uploads` | with `x-api-key`: the last 2,000 attempts (about two days) with source host, refusals also in `rejected`; kept across restarts, so compare `ts` with `startedAt` |
| `GET /api/latest/:dataType?prefix=map_obs_` | the newest file of one product (`server/uploadIndex.js`; `&ext=.pdf` for an ending other than `.json`). Pages and routes ask this, never the full `/api/filelist` or a directory listing |

**Only pm2 may hold the app's port.** After any reboot check `ss -ltnp 'sport = :3000'` (3001
on dev) and `ingest.ready`: a leftover systemd unit once took prod's port, and every upload
500ed for a day while `/api/health` stayed green (`docs/DEPLOYMENT.md` §8).

## Deploying
**A deploy is John's OK of its own.** An OK to merge is not an OK to deploy, on either box, and
neither covers deleting a branch: ask for each by name.

**`npm install` is part of every deploy:** `package-lock.json` is gitignored and the roads page
serves Leaflet, markercluster and Font Awesome from `node_modules`. Skip it and those routes
404 and `/api/health` reports `vendorAssets.ok: false`.

- Prod, as root: `cd /var/www/ubair-website && git pull --ff-only origin ops && npm install`,
  then `pm2 restart ubair-site` from JRL's own shell, or the clean restart below from Claude Code.
- Dev, as deploy: `cd /srv/ubair-website && git pull --ff-only origin dev && npm install`, then
  `pm2 restart basinwx-dev` from JRL's own shell, or the clean restart below from Claude Code.
- Then `probe.py`: `release matches newest tag` on prod, the new commit on dev. On dev, also
  load the pages the change touched and list failed requests.
- Never pipe a deploy step: the pipe masks its exit code.

**Never plain `pm2 start` or `pm2 restart` from a Claude Code shell.** pm2 copies the calling
shell's environment, session token included, into the app and into `pm2 save`. Delete the app
and start it from a scrubbed shell (a few seconds of downtime: retry the health check until the
port binds):

```bash
# dev, as deploy
pm2 delete basinwx-dev && env -i HOME=/home/deploy USER=deploy LOGNAME=deploy SHELL=/bin/bash LANG=C.UTF-8 PATH=/usr/local/bin:/usr/bin:/bin bash -c 'cd /srv/ubair-website && pm2 start ecosystem.config.cjs'
# prod, as root (PM2_APP_NAME keeps the app's name, ubair-site)
pm2 delete ubair-site && env -i HOME=/root USER=root LOGNAME=root SHELL=/bin/bash LANG=C.UTF-8 PATH=/usr/local/sbin:/usr/local/bin:/usr/sbin:/usr/bin:/sbin:/bin PM2_HOME=/root/.pm2 PM2_APP_NAME=ubair-site bash -c 'cd /var/www/ubair-website && pm2 start ecosystem.config.cjs'
```

- Check for stray keys by name only (`pm2 jlist` and `pm2 env` print values):
  `pm2 jlist | python3 -c "import json,sys; [print(a['name'], [k for k in a['pm2_env'] if 'CLAUDE' in k]) for a in json.load(sys.stdin)]"`
- No `pm2 save` unless the reboot set should change: it writes every running app, previews
  included, with its environment. The saved set is `regs-alpha` + `basinwx-dev` on dev and
  `ubair-site` alone on prod.

## Branch previews (dev box)
The recipe is `docs/howto/preview-a-branch.md`. **`theme.basinwx.dev` → port 3003 is the spare
slot** (certificate and vhost in place, 502 while idle): start any branch there with no root
work, and tear it down once `.dev` carries the change. Any other name needs root (the
certificate is not a wildcard). `PREVIEW_MODE=true` in a preview's `.env` keeps its background
jobs off, so no quota is burned twice.

## Data pipeline
CHPC `brc-tools` POSTs to `/api/upload/:dataType` with `x-api-key` from an allowed host
(`UPLOAD_ALLOWED_HOSTS`, CHPC by default), fanned out to every URL in `BASINWX_API_URLS` (first
primary, the rest best-effort mirrors); files are served at `/api/static/*`. The producer code
is public (`brc-tools`, `clyfar`; the cron wrappers are in `brc-data-ops`): read it before
asking CHPC what it does.

- Accepted dataTypes (`server/uploadPolicy.js`; any other name is a 400): `observations |
  metadata | outlooks | llm_outlooks | images | forecasts | road-forecast | llm_forecasts |
  aircraft`. Two are checked at upload and refused with every reason listed: `llm_forecasts`
  (`public/js/llmForecast.js`) and an ozone outlook, any `.md` sent to `outlooks`
  (`public/js/outlookTemplate.js`, the template `scripts/new-outlook.cjs` drafts from).
- **Upload checks run while every other request waits.** Keep them linear in the file's size:
  a pattern that retries a long run of spaces once took 4 s on a 40 KB outlook.
- `DATA_MANIFEST.json` pins the forecast schemas and is the canonical contract, but nothing
  enforces it: a `manifestVersion` bump never blocks an upload. **A new field or file is
  declared there before the producer sends it**, with an entry in `docs/MANIFEST-CHANGELOG.md`.
- **The website moves first.** A file or field an older site would misread is sent only once
  the release that reads it is on **both** boxes; the changelog entry says so.
- **Observations arrive as raw SI and stay that way:** °C, m/s, Pa. `public/js/api.js` does
  not convert, on purpose; each page converts at its display layer from the units the feed
  states, with `public/js/met.js` (null for a unit it does not know; RH from dew point). Only
  the roads unit switch (`roads/UnitsSystem.js`) has its own converters, and `met.test.js`
  fails if another script grows one. A page that misses this prints Celsius labelled °F.
- **Observations are keyed by station ID, never by display name** (merging by name once lent
  one station's reading to another's marker). `public/js/config.js` places the stations the AQ
  maps show; a reading older than 3 h is not shown, except co-op snow depth (30 h; `mapShared.js`).
- **The maps read only the newest `map_obs_*` file.** A second observations producer must merge
  into CHPC's file or agree its own prefix first, or the two take turns on the map (ask P24).
- **No page uses the site's own Synoptic token**: everything shown comes from CHPC's files,
  which carry Rangely `K4V0` and Colorado's `DNOC2` and `SURC2`; Wyoming is not requested.
  Keyless sources for the edges (producer handoff §9) are not wired, by JRL's choice.
- **A page view never sets the pace of an outside service.** UDOT is asked only by the timed
  jobs (#524), NWS once per 5 min for every visitor. A request that can reach out joins one
  already on its way and is held under a key from a bounded set, never raw coordinates from the
  address. Two routes still break this: `/api/road-weather/openmeteo/:lat/:lon` (one Open-Meteo
  call per road click; `docs/DEPLOYMENT.md` §12) and `/api/fire-weather/forecast/:lat/:lon`
  (NWS, any coordinates, called by no page).
- **No request rereads or rewrites a file that grows with traffic.** Counters live in memory,
  bounded (a cap, then "other"), and are written on a timer, as `VisitorStore` does. The daily
  analytics summary still breaks this: each page and API request rewrites it whole, so its cost
  rises with the day's visitors and paths (`docs/DEPLOYMENT.md` §12).
- **Check the payload, not the manifest, before relying on a variable.** The manifest declares
  `relative_humidity`, yet no observation file has it: derive it with `met.js`. As delivered
  (checked 21 Nov, 1 Dec and 5 Dec 2026; `docs/NWP-PRODUCER-HANDOFF-nov20.md` §0):
  - `visibility` is **in statute miles**, the one variable not in SI. A `wind_gust` row can be
    hours older than the station's other rows (sent only while gusting): read its `date_time`.
  - HRRR `wind_u/v` and the waypoint directions are relative to true north. Older runs are
    relative to the model grid, about 7.5° off, and no file says which.
  - Surface layers (hourly, one run a send): `snowfall_1h_mm` is a running total of snow depth
    since the run began (`runningTotalForHour` in `public/js/hrrrFields.js` guards older runs);
    `rainfall_1h_mm` is hourly; `wind_gust_10m_ms` is the gust at the valid time, not the
    hour's strongest. An optional field with no GRIB message is left out of that run.
  - `road-forecast` `precip_1hr` is hourly in runs since 21 Nov 2026 and a running total in
    every older file: never sum or threshold it across that date. The homepage precip tile and
    the weather page's elevation table show `precip_type` only; an amount there is new work
    with thresholds from JRL, not a fix.
  - **Unconfirmed in the delivered files:** the KVEL crosswind rotation (no windy run yet).
- **Derive in the browser only by a standard formula, from fields whose units the file
  states**, and say so on the page (`public/js/mapLayers.js`: wind chill, totals, extremes).
  Anything that needs a field we are not sent belongs at CHPC. JRL asks what a feature costs
  the box before agreeing to it: measure, and put the numbers in the feature page.
- **Three HRRR point files, none blended with another:**
  - waypoints (towns along US-40, hourly, 18 h) feed the town views. A waypoint may carry
    `route`: only `us40`, or none, is drawn into the side view's line along the highway
    (`public/js/weatherPlaces.js`). No code assumes how many stations the file has.
  - `points48` (the same places to 48 h, four runs a day) only adds hours after the hourly
    run's last one (`server/pointRuns.js`); the page marks the join and names both runs.
  - `road-forecast` (17 points, 12 h) feeds `/roads`, the snow line and the homepage tiles.
    Nine towns are in it and the waypoints, with different heights (ask P13).
- **Never invent data.** A failed or missing fetch shows nothing, or says it is unavailable; it
  never falls back to a plausible value. That includes "none": a failed alerts fetch is
  `unavailable`, not an empty list.
- **Text from a file is never trusted as HTML.** Markdown is rendered with raw HTML off, and
  LLM text is shown as plain text: both go into pages every visitor loads.

## How amounts are shown
JRL's rule for every page (5 Dec 2026): **inches first, the metric amount after it in
brackets**, as in "4.6 in (11.7 cm)", and **never more than one decimal place for snow**.
Liquid keeps hundredths of an inch ("0.05 in (1.3 mm)"). The formatters are `snowLabel` and
`liquidLabel` in `public/js/met.js`; files stay metric. A chart's axis is in inches alone and
its readout gives both. `/roads` keeps its own unit switch.

## Homepage status lights
Five tiles (Weather now, a forecast tile named for the part of the day it covers, Ozone, Roads
now, Precip next 6 h): `docs/features/HOMEPAGE-STATUS-LIGHTS.md`.
- **The server decides, the browser draws.** Every rule is a pure function with a named
  threshold in `server/statusLights.js`; the browser holds none, and a broken source greys one
  tile only. **Grey means "not known":** a failed, missing or stale source is never quiet or green.
- **Quiet is "checked, nothing found", drawn with no colour** (JRL, 7 Dec 2026): the ordinary
  answer of Weather now, the forecast tile and Ozone. **Only Roads now answers in green.** A
  new light is quiet when clear unless its clear state is itself a measured, changing thing.
- **The homepage map draws where, never what.** A red or amber Weather or Roads light sends
  `areas` (`server/hazardShapes.js`): a road stretch as a line, an NWS alert as hatching. The
  ozone outlook and the forecast tile have no area and get none. On that map a disc is ozone,
  a line or hatching is a hazard, and figures (temperature, wind from 10 mph) are ink.
- **Under the tiles is one line of town temperatures** (`HOME_TOWNS` in `public/js/config.js`),
  not a tile for one town.
- **The roads page and the roads light share `server/roadConditionRules.js`**, so they cannot
  disagree. Snow covering a major Basin route (US-40, US-191, SR-87) is red on both, and a UDOT
  report of a closure, ice or snow cover is not averaged down by the forecast blend.
- **The forecast tile is titled by the clock** ("Tonight", "Tomorrow morning": JRL dislikes
  "next 12 h"). Fog is left out on purpose: the model's visibility cries wolf.
- The thresholds are JRL's. Change one only with him, in the constant and its test.

## Weather forecast page
`/forecast_weather`: `docs/features/WEATHER-FORECAST-PAGE.md` has each part, its cost and the
code map. JRL's calls (4 and 5 Dec 2026):
- **Three views, Public, Industry and Forecasters,** set by `data-views` on a section
  (`public/js/weatherViews.js`); the view and the place are in the address, nothing is stored.
  A hidden section never loads its data (`whenNear.js`), so Public never fetches the map's run.
- **Charts are hand-built SVG** (`svgKit.js`, `chartStack.js`) with a pointer that reads one
  time in words: no zoom, no Plotly. A table sits behind a closed disclosure.
- **No mention of inversions on this page** (About explains them), and **no colour bands for
  "worse" hours or new thresholds** on its charts: both are JRL's to open.

## Clyfar forecast page
`/forecast_air_quality`: `docs/features/CLYFAR-FORECAST-PAGE.md` has each part, its cost and the
code map. It is drawn from Clyfar's JSON (`/api/clyfar-forecast`), with the weather page's three
views and chart style. JRL's calls (5 Dec 2026):
- **A possibility is never called a probability, a chance or a percentage.** A day's four
  values need not add to 1. Only the share of runs over a ppb level is a percentage.
- **No hard ppb range for a level.** The levels are Clyfar's overlapping fuzzy sets; the legend
  is a shade scale, and Industry and Forecasters get the sets drawn (`CLYFAR_SETS` in
  `public/js/clyfarModel.js`, a copy of the model's definition that no file carries).
- **All 31 runs at once is the mean of their possibilities**, with the count of runs above
  zero in the readout, both said on the page as the site's own sums. Public sees that grid
  alone; Industry adds Clyfar's scenarios and the shares; Forecasters adds each run.
- Clyfar is frozen: the page uses the files already sent and asks CHPC for nothing.

## Aviation page
`/aviation`: `docs/features/AVIATION-PAGE.md` has each part, its cost and the code map. It has
the weather page's three views and chart style. JRL's calls (7 Dec 2026):
- **The wind is a line chart and there is no table.** The line under the chart reads one step
  in words; no limit is drawn and no step is graded.
- **Forecasters get the tropopause over Vernal, drawn in the browser** from the ADS-B hub's
  numbers (`aircraft_tropopause_kvel_*`, made by `brc-adsb-buffer`), never the hub's PNG.
- **On a phone the hexes are not drawn on the page:** the lamps and the meters alone (a chart
  under 480 px). "The tropopause chart", a closed disclosure, opens it full screen, sideways,
  as a picture.
- **No sentence grades a fold.** A lamp for each measured ingredient and a count ("2 of 6") are
  all the page says; the rules for both are the hub's, and the page holds no threshold. A hex's
  shade is the chance the tropopause is there, never the chance of a fold.
- **The tropopause file goes to `.dev` only.** `.com` has no file, so the part is not shown
  there; sending it to `.com` is his decision, not a side effect of a release.

## Styling
Read `docs/STYLE-TOKEN-GUIDE.md` before touching CSS.
- **Raw colours, radii, shadows, gradients and fonts live only in
  `public/css/theme/tokens.css`.** Everything else uses `var(--…)` semantic tokens; a page
  restyles itself by setting knobs such as `--page-accent`, not by adding rules.
  `styleRatchet.test.js` holds a per-file ceiling of raw values that may fall but not rise.
- The look is **Ink + Teal**: flat square surfaces, cards as `.pane`, hover that changes
  colour and never moves, fonts and icons served locally (no CDN). The UI is scaled to 85% by
  `--root-font-size`: write lengths in `rem`, never CSS `zoom` (it breaks map and chart
  pointers). Dark mode is a draft in the tokens, not switched on (#355).
- **A colour that carries meaning never rides on a page's decorative palette.** Status, AQI,
  confidence, fire-restriction, map-scale and precipitation colours have their own tokens. A
  script that must draw in one reads it through `public/js/themeColours.js`; no script holds
  a hex.
- **Nothing unfinished on `dev`:** no "Coming Soon" overlays, badges, disabled links or
  placeholder text (`removedPages.test.js`, `homepage.test.js`); a page that is not ready lives
  on a branch. A part that waits for data stays hidden until the data arrives. Agriculture and
  water are parked at tag `parked/pre-cleanup-2026-11-11`.

## Protected branches
**Never push directly to `dev`, `ops`, or `main`.** All changes go through PRs. If a
direct push seems warranted, confirm with the user — then ask a **second time** before
proceeding. Applies to merges, reverts, version bumps, every commit.

GitHub rulesets on all three branches require one approving review; self-approval is
impossible, so every merge is `gh pr merge <N> --admin`. Claude **may** run these, but only
with JRL confirming **each merge individually**, by number, before it happens — never as a
batch, and never inferred from earlier approval. Absent that, stage the PRs and hand over the
one-liners; end a staging message with the numbers in merge order so his reply can name them.
Merge commits carry both of us as `Co-Authored-By` trailers, and each admin merge
gets a terse PR comment saying what was verified (CI, `merge-tree`, tests). Run each merge as
its own command, and post the comment after it.

**Read Copilot's review when there is one.** It is set to review every push, but posted
nothing on any PR of 4 and 5 Dec 2026: look about five minutes after the last push, and do
not wait on it. Run each of its claims before acting on one: its confidence does not track
its accuracy, and it also catches real faults in the fix itself.

## Versioning & release train
`dev` always carries the next version as `X.Y.Z-dev`; `ops` ships clean `X.Y.Z` with a
lightweight `vX.Y.Z` tag on its tip, so the two boxes never report the same version.
Release order: strip-`-dev` PR into `dev` → promotion PR (head `dev`, base `ops`, merge
commit `Merge dev into ops: vX.Y.Z`) → tag `ops`, `gh release create vX.Y.Z` → deploy prod →
`Merge ops into main: vX.Y.Z release` → reopen `dev` at the next `-dev`
(`docs/DEPLOYMENT.md` §7a). Prod deploys need root, so `ops` can run ahead of what prod serves:
`probe.py` says `deploy pending`, and the `main` merge waits for the deploy.

**The promotion PR's head is `dev` itself.** Whatever merges into `dev` while it is open
ships with it, teammates' PRs included: re-read `git log origin/ops..origin/dev` before the
merge. `.dev` is not deployed between the strip and the reopen.

**Stacking trap.** Branch from `dev`, never from another PR's head: the strip and reopen PRs
land as *squashes* (everything else as merge commits), so a stacked branch conflicts once the
PR below merges. Work that builds on an open PR stays local until that PR merges, then is
rebased with `git checkout -B <branch> origin/dev && git cherry-pick <sha>`.
Check cleanliness by the *exit code* of `git merge-tree --write-tree HEAD origin/dev` (docs
quote conflict markers, so never grep for them), pairwise when several PRs are open.

## Secrets
Loaded from `.env` (gitignored). Required: `DATA_UPLOAD_API_KEY`, `UDOT_API_KEY`. The app does
not read `SYNOPTIC_API_TOKEN`; CHPC's token is the one that feeds the site. Never commit, never
echo values to logs or chat. Share via password manager.

## Doc naming (LLM-produced markdown)
ALL-CAPS, 3–4 hyphen-separated words (`DEPLOYMENT-RUNBOOK.md`), never a sentence. Temporary or
handoff docs append `-mmmDD` (`WEBSITE-BRCTOOLS-HANDOFF-apr27.md`) so their expiry is visible.
Markdown only; code files follow their language's convention.

## Reference (read on demand)
- `docs/AGENT-INDEX.md` — map of everything in `docs/`
- `docs/DEPLOYMENT.md` — bring-up runbook and chronic gotchas; §12 is what a surge of visitors
  costs and where prod gives way (measured 7 Dec 2026), the README's "Server resources" the advice
- Issue #253 (pinned) — ops follow-ups that need a box, an account or a decision
- Outstanding work: GitHub Issues on the open release milestone; unmilestoned ideas go in
  Discussions #342, not new issues

## Testing
- `npm test` — Jest. **The suite on `dev` is green; any failure is new breakage.** Never
  tolerate a red suite. First rule out staleness: run the same suite on `dev` before blaming a
  change.
- **On the dev box** (2 GB, one CPU): one heavy job at a time, Jest with `--runInBand`. In a
  worktree, borrow the live packages without creating anything:
  `NODE_OPTIONS=--experimental-vm-modules node /srv/ubair-website/node_modules/jest/bin/jest.js --modulePaths=/srv/ubair-website/node_modules --runInBand`.
  Only `iconNames.test.js` then fails; it needs a temporary `node_modules` symlink, removed
  after (never `git add -A` with it present).
- **A page change is checked in a browser,** at 390 px and 1366 px, listing failed requests,
  console errors and sideways scroll. Headless Chromium runs on the dev box with no root; a
  feature that waits for a producer's file is checked with a made-up answer, and the PR says so.
- `npm run dev` — nodemon server. `npm run test-api` — loopback POST against the upload route.
