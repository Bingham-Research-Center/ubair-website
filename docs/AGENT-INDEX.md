# Agent Index — ubair-website

Entry point for AI agents working in this repo. **Last refreshed:** 2026-12-01.

This file lists what's in `docs/` so you can pick the right reference without grepping the
whole tree. Read on demand; do not auto-load. Humans start at the
[project wiki](https://github.com/Bingham-Research-Center/ubair-website/wiki) instead.

## Always-on context (already in your prompt)
- `CLAUDE.md` (repo root) — topology, pipeline, dataTypes, protected branches + release train, secrets policy, naming convention
- `MEMORY.md` (per-user, if present) — durable user-specific facts

## Read first when…
| Goal | File |
|---|---|
| **Pick up outstanding work** | `gh issue list --label student-ready` (sized, verifiable) or `gh issue list --label copilot-ok` (chores with tests). Every open issue sits on one of two milestones: `v2.0.0 Ozone season open` (what the release waits for) or `v2.1.0` (everything else) |
| Deploy a fresh box / chase a cert problem | `docs/DEPLOYMENT.md` |
| What a surge of visitors or a hostile flood costs a box, and where it gives way (nginx, CPU, analytics, Open-Meteo, tiles, UDOT) | `docs/DEPLOYMENT.md` §12 (measured 7 Dec 2026); the recommendation is the README's "Server resources" |
| **Check both live boxes from outside, no shell needed** | `scripts/probe.py` (python3 only; see `docs/DEPLOYMENT.md` §6 step 0) |
| Change the site icon (favicon) or the BasinWx wordmark | `docs/FAVICON-INSTALL-STEPS.md` + `scripts/make_favicon.py`, `scripts/make_wordmark.py` |
| Understand the data pipeline end-to-end | `docs/DATA-PIPELINE-OVERVIEW.md` + `DATA_MANIFEST.json` |
| Work the CHPC/producer side | The [brc-tools](https://github.com/Bingham-Research-Center/brc-tools) repo: `docs/CHPC-REFERENCE.md` (cron, env, pitfalls), `docs/WEBSITE-INTEGRATION.md` (upload contract), `docs/walkthroughs/upload.md` |
| Author a new ozone outlook | `docs/SOP-outlook-upload.md` |
| Add a per-user preview branch | `docs/howto/preview-a-branch.md` |
| Onboard a new RA | Wiki [Home](https://github.com/Bingham-Research-Center/ubair-website/wiki/Home) (the wiki's only page); then `docs/howto/preview-a-branch.md` |
| **Pick up where the last session stopped** | `docs/NEXT-SESSION-HANDOFF-dec24.md`: versions on each box, the open PRs, what needs John, microtasks by box, and the notes to paste. Rules that outlast a release stay in `CLAUDE.md` |
| **Build the producer side of the NWP dashboard** (LLM forecast text, aircraft products) | `docs/NWP-PRODUCER-HANDOFF-nov20.md` — **the one list of asks to the producers.** §0: every ask (P1–P32, R1–R4, the old A-ledger) with its state on 1 Dec 2026 (P30–P32 added 4 Dec) and where it is tracked; then the asks by repo (brc-tools, clyfar, brc-ffion, the hub), the `llm_forecast/1` file with a worked example, how a send fails and how to check one from CHPC (§10). Rules as code: `public/js/llmForecast.js`; permanent contract: `docs/WEBSITE-BRCTOOLS-CONTRACT.md` §5d–5e |
| **Explain a feature to someone new** (or find its code map) | `docs/features/`: one page per feature, plain language first. Index table in `README.md` ("What's here"); terms in `docs/features/PLAIN-WORDS-GLOSSARY.md` |
| **Understand or change the homepage status lights** (colours, thresholds, a new light) | `docs/features/HOMEPAGE-STATUS-LIGHTS.md` — plain-language rules first, then the code map (the town temperatures and the homepage map's weather and hazard layers are there too). Rules: `server/statusLights.js`; where a light applies: `server/hazardShapes.js`; road rule shared with the roads page: `server/roadConditionRules.js` |
| Show National Weather Service alerts anywhere on the site | `server/nwsAlerts.js` (`getNwsAlertsService().getBasinAlerts()`, the Basin zone list, floor vs nearby) and `GET /api/weather-alerts`. It answers `ok` with a list or `unavailable` with `alerts: null`; never treat a failure as an empty list |
| Change who may upload, or add a dataType | `server/uploadPolicy.js` (the dataType list, per-dataType file types, host allowlist rules) + `UPLOAD_ALLOWED_HOSTS` in `.env.example` |
| Build the aviation feeds (four airports, NBM, REFS, METARs) | `docs/NWP-PRODUCER-HANDOFF-nov20.md` §12 (P33–P38), `docs/AVIATION-FEEDS-FINDINGS-dec08.md` (what the real feeds hold, F1–F18), and brc-tools `WISHLIST-TASKS.md` (tasks A1–A11); the page is `docs/features/AVIATION-PAGE.md` |
| Plumb a new forecast dataType from brc-tools | `docs/WEBSITE-BRCTOOLS-CONTRACT.md` — endpoint, schemas, unit traps (permanent); then `docs/NWP-PRODUCER-HANDOFF-nov20.md` §0 for what is still open and where it is tracked |
| Add or change a frontend page | `docs/JAVASCRIPT-PATTERNS.md` |
| Touch the camera scheduler | `docs/CAMERA_ANALYSIS_SCHEDULER.md` + `docs/CONFIDENCE_TAXONOMY.md` |
| **Understand or change the weather forecast page** (the three views, hazards, the place picker, the town chart and its measured dots, the Basin in profile, the snow level, the map, the GEFS charts) | `docs/features/WEATHER-FORECAST-PAGE.md` — what each part shows and why, what it costs the box, then the code map and the traps (two precipitation fields are running totals; the model grid is turned from north). Views: `public/js/weatherViews.js` (`data-views` on a section); places and their shown names: `weatherPlaces.js`, `routeStrip.js`; any chart of panels on one time axis: `chartStack.js`; GEFS: `server/gefsWeather.js`, `public/js/gefsCharts.js`; lazy loading: `whenNear.js` |
| Change the weather-forecast maps (HRRR surface layers), or add a map layer | `public/js/mapLayers.js` (scales, layers, the grid fit, the raster), `public/js/forecast_weather.js` (the Leaflet side), `public/js/hrrrFields.js` + `DATA_MANIFEST.json` `forecasts` (`optionalFields` names the fields the map draws on arrival); the old cold-start handoff is in History |
| Convert observation units or derive RH | `public/js/met.js` (pure; null for an unknown unit); the feed is raw SI by design (`CLAUDE.md` §Data pipeline) |
| Restyle a page, cards, the UI scale | `docs/STYLE-TOKEN-GUIDE.md` §Panes and §Scale; `public/css/theme/panes.css` |
| **Understand or change the Clyfar ozone forecast page** (the three views, the all-runs grid, scenarios, shares, run by run, the levels' colours) | `docs/features/CLYFAR-FORECAST-PAGE.md` — how to read a possibility, what each part shows, what it costs the box, then the code map and the traps. Answers: `server/clyfarForecast.js`, `server/routes/clyfarForecast.js`; wording and the levels' definition: `public/js/clyfarModel.js`; the grid: `public/js/clyfarGrid.js`; the LLM's day notes and the rule kept in reserve: `docs/features/CLYFAR-DAY-NOTES-FALLBACK.md` |
| Build on the NWP dashboard, LLM forecast text or homepage status lights | The feature pages in `docs/features/` (what is built), issues #406 and #408–#413 (what is left), `docs/NWP-PRODUCER-HANDOFF-nov20.md` (what the producers owe); `docs/WEATHER-PAGE-CONTENDERS-nov13.md` for measurements and contender pros/cons. The 20 Nov plan itself is in History |
| **Understand or change the aviation page** (four airports, flight categories, NBM, REFS and HRRR in three views, the tropopause hexes and fold lamps for forecasters) | `docs/features/AVIATION-PAGE.md` — what each part shows, what it costs the box, then the code map and the traps. Wind: `public/js/aviation.js` + `docs/WEBSITE-BRCTOOLS-CONTRACT.md` §5c; tropopause: `public/js/tropopause.js` + §5e, file made by `brc-adsb-buffer` (`adsb_buffer/ops/website.py`) and sent to `.dev` only |
| **Add, check or refresh a game in the sports calendar** (schedules, venues, who is at home) | `docs/features/SPORTS-GAMES-CALENDAR.md` — what is in it and from where, what it will not say, how to read each source again. Files: `public/reference/sports-{calendar-2027,venues,sources}.json`; script: `scripts/sports-calendar.js` (`uhsaa`, `uhsaa-calendar`, `ical`, `homes`, `tidy`, `check`). No script reads MaxPreps, the Deseret News, ArbiterLive or a social network: `socialPages` in the sources file lists the pages a person reads |
| Take screenshots on the dev box | no browser is installed and there is no sudo; Playwright's Chromium runs once its missing libraries are unpacked from `apt-get download` into `LD_LIBRARY_PATH` |
| Count visitors / change a bot-vs-human rule | `server/middleware/visitorCounts.js` (definitions in its header and `TIERS`); bump `DEFINITIONS_VERSION`, then replay old logs with `node scripts/count-visitors.js` |
| A road line on the `/roads` map cuts corners, or UDOT changed a stretch | `docs/features/ROAD-WEATHER-PAGE.md`, "Where the lines come from"; rebuild with `python3 scripts/build-road-lines.py` |
| **Understand or change the roads page, or fix a road weather bug** (`/roads`: the colours, stations, cameras and the snow check, the corridor table, who asks UDOT) | `docs/features/ROAD-WEATHER-PAGE.md` — what each part shows, what is known to be broken, then the code map. Open bugs: `gh issue list --label area:roads` (the former `ROADS_AUDIT.md` findings live there). The snow check's confidence levels: `docs/CONFIDENCE_TAXONOMY.md` |
| Touch roads missing-data / feed-outage behaviour | `docs/features/ROAD-WEATHER-PAGE.md` for how it stands now, plus the local UDOT failure harness `scripts/dev-road-fallback.js`. History: `docs/ROADS-FALLBACK-AUDIT-sep29.md`, Michael's audit of every fallback path on a September 2026 branch; most of its rows changed in #452, #455 and #456 |

## Reference docs (cite, don't reread)
| Topic | File | Notes |
|---|---|---|
| Forecast JSON schemas | `DATA_MANIFEST.json` | canonical contract; brc-tools is contract-holder |
| Manifest evolution | `docs/MANIFEST-CHANGELOG.md` + `docs/MANIFEST-GUIDE.md` | append-only changelog + how-to |
| On-the-wire JSON formats | `docs/DATA-SCHEMA.md` | |
| API rate budget | `docs/API_RATE_CALCULATIONS_HYBRID.md` | matches the shipped staggered schedule |
| API key + auth | `docs/API-KEY-SETUP.md` | sole doc for `scripts/generate-api-key.js`; systemd-era paths partially stale — refresh at next key rotation |
| Secret sharing | `docs/SECRET-SHARING-GUIDE.md` | password-manager workflow |
| Styling, theme, colours, fonts | `docs/STYLE-TOKEN-GUIDE.md` | raw values live only in `public/css/theme/tokens.css`; ratchet test enforces it |
| Branching (day-to-day) | `CLAUDE.md` §Protected branches + wiki [Home](https://github.com/Bingham-Research-Center/ubair-website/wiki/Home) | the release train itself: `CLAUDE.md` + `DEPLOYMENT.md` §7a |
| PR review template | `docs/PR-REVIEW-PROMPT-TEMPLATE.md` | use with `/code-review` |
| Winter ozone science | `docs/WINTER-OZONE-SCIENCE.md` | why the site exists |

## Outstanding-work indices
Outstanding work lives in **three places and no others**: GitHub Issues on two milestones
(`v2.0.0 Ozone season open`: what the release waits for; `v2.1.0`: everything else), the asks
to the producers in `docs/NWP-PRODUCER-HANDOFF-nov20.md` §0, and one thread for ideas. The
backlog was cut to 32 issues on 2026-11-09: no epics, no per-area Ideas threads, no UX-review
workflow.
`student-ready` = ≤ 8 h with success criteria a reviewer can verify; `copilot-ok` = chores
with tests an agent may take unprompted. Wishlists go to one thread, Discussions #342 ("Ideas
parking lot"), and become issues only when milestoned; issues closed with the `swept` label
were parked, not rejected. The former `IMPROVEMENTS.md`, `AGENT-WORK-QUEUE-aug26.md`,
`ROADS_AUDIT.md` and `SPORTS-PAGE-ROADMAP.md` were converted and deleted (see History).

## Howto/ subdir
| File | When |
|---|---|
| `docs/howto/preview-a-branch.md` | spinning up `<name>.basinwx.dev` |
| `docs/howto/avoiding-dev-domain-block.md` | when `.dev` is SNI-filtered on a network |

## History
Deleted from the tree on 2026-09-28: `docs/archive/` (49 session handoffs and superseded
plans), `chpc-deployment/` (superseded by brc-tools), `references/`. Last commit containing
them: `b6dbddf` — `git show b6dbddf:docs/archive/<file>`.

Deleted on 2026-11-12: `docs/HRRR-NWP-HANDOFF-apr16.md`, the cold-start handoff for the HRRR
weather-map integration; its commit `b051513` has long been on `dev`. Read it with
`git show c798a46:docs/HRRR-NWP-HANDOFF-apr16.md`.

Deleted on 2026-12-01, after their open parts were folded into
`docs/NWP-PRODUCER-HANDOFF-nov20.md` (§0 and §10) and the issues: `docs/CHPC-INGEST-HANDOFF-nov21.md`,
`docs/CHPC-INGEST-REPLY-nov21.md`, `WEBSITE-BRCTOOLS-OPEN-ASKS.md` (root; the ledger of asks
A1–A11) and `docs/NWP-DASHBOARD-PLAN-nov20.md` (decisions and slices S0–S12 for the NWP
dashboard). Read any of them with `git show ecd857b:<path>`.

## Doc-naming convention (also in `CLAUDE.md`)
- LLM-produced markdown: ALL-CAPS, 3–4 hyphen-separated words.
- Temporary/handoff docs: append `-mmmDD` before the extension (e.g. `-aug13`).
- Markdown only — Python and other code follow the language's convention.

## Known gaps (as of 2026-09-28)
- `docs/API-KEY-SETUP.md` predates pm2 (systemd drop-in bits stale); refresh when the key rotates.
- `public/api/static/metadata/map_obs_meta_20250731_0228Z.json` is the de-facto local-dev
  metadata seed — `api.js`/`fireWeatherService.js` prefix-match `map_obs_meta_`, so it cannot
  take a `test_*` name without widening that match.
