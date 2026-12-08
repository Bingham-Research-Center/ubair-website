# Uintah Basin Air Quality Website

Real-time weather and air-quality visualisation for the Uintah Basin, built for residents,
researchers, and policymakers.

> **Live site:** [basinwx.com](https://basinwx.com) (mirror: [basinwx.dev](https://www.basinwx.dev))
>
> The project is still developmental and not yet purged of AI slop — treat with caution. All
> products are experimental; do not use them for critical decisions. Feedback to
> [john.lawson@usu.edu](mailto:john.lawson@usu.edu).

## Picking the work up
- **State of play** (versions, open PRs, what is parked, what comes next): the newest
  `docs/NEXT-SESSION-HANDOFF-*.md`. The date is in the name; each one replaces the last.
- **On CHPC** (producer work in `brc-tools`, `brc-ffion` and the ADS-B hub):
  [`docs/NWP-PRODUCER-HANDOFF-nov20.md`](docs/NWP-PRODUCER-HANDOFF-nov20.md): every ask and
  its state in §0, and how to check an upload landed.
- Rules for AI agents: `CLAUDE.md`.

## What's here
Each feature page opens in plain language (what it is, how to read it) and ends with where the
code and tests are. Words you do not know are in the
[glossary](docs/features/PLAIN-WORDS-GLOSSARY.md).

| Feature | In one line | Read more |
|---|---|---|
| **Air-quality maps** | Live readings on the homepage and Live AQ maps: each station shows its own (never a neighbour's), and is grey when it has nothing recent | `public/js/config.js` (the station list) |
| **Homepage status lights** | Five tiles: weather alerts, the forecast for the next part of the day, ozone risk, road trouble, and rain or snow by elevation | [HOMEPAGE-STATUS-LIGHTS](docs/features/HOMEPAGE-STATUS-LIGHTS.md) |
| **Ozone outlooks** | Human-written wintertime ozone forecasts, checked against one template when they are sent | [SOP-outlook-upload](docs/SOP-outlook-upload.md) |
| **Clyfar** | In-house ensemble model (Welsh "wise") that gives the outlooks their guidance. Its page shows how possible each level of ozone is, day by day, for two weeks | [CLYFAR-FORECAST-PAGE](docs/features/CLYFAR-FORECAST-PAGE.md) |
| **Weather forecast page** | Alerts; a forecast for your town hour by hour, checked against its weather station; the Basin in profile; where rain turns to snow; a map with a time slider | [WEATHER-FORECAST-PAGE](docs/features/WEATHER-FORECAST-PAGE.md) |
| **Aviation page** | The wind across the runway at Vernal, now and for the next hours; for forecasters, where aircraft place the tropopause | [AVIATION-PAGE](docs/features/AVIATION-PAGE.md) |
| **NWS weather alerts** | One honest source of official alerts for every page: a failed check never reads as "no alerts" | [NWS-WEATHER-ALERTS](docs/features/NWS-WEATHER-ALERTS.md) |
| **Road weather page** | UDOT conditions, cameras and stations with a 12-hour forecast. Advisory only: go to [udottraffic.utah.gov](https://udottraffic.utah.gov) for real decisions | [ROAD-WEATHER-PAGE](docs/features/ROAD-WEATHER-PAGE.md) |
| **LLM forecast text** | Forecast text in three versions (Public, Industry, Expert), written by a language model and labelled as such | [LLM-FORECAST-TEXT](docs/features/LLM-FORECAST-TEXT.md) |
| **Data upload path** | Who may send data to the site, what they may send, and what is refused | [DATA-UPLOAD-PATH](docs/features/DATA-UPLOAD-PATH.md) |

What each site runs right now: `python3 scripts/probe.py`. What is planned or waiting on the
computers that make the data: the open milestones and
[`docs/NWP-PRODUCER-HANDOFF-nov20.md`](docs/NWP-PRODUCER-HANDOFF-nov20.md).

## Architecture (one paragraph)
CHPC compute (`brc-tools`, Python) fetches Synoptic + HRRR data, processes via polars/pandas,
POSTs JSON to `/api/upload/:dataType` on **two Linode boxes** (`www.basinwx.com` ops and
`www.basinwx.dev` rehearsal mirror — fan-out from CHPC, not pull). The Node/Express + Leaflet/Plotly
frontend reads from `/api/static/*`. Forecast schemas are pinned in `DATA_MANIFEST.json`.

## Look and feel (theme)
The look is **Ink + Teal**: near-black ink, one teal accent, IBM Plex Sans, flat square
surfaces and a greyed basemap. Every colour, corner radius, shadow and font is defined once,
in `public/css/theme/tokens.css`; page stylesheets read those tokens with `var(--…)` and add
no raw values of their own, so changing the site's look is an edit to that one file. `npm test`
holds the line (`styleRatchet`, `themeContrast`). Before touching CSS:
[`docs/STYLE-TOKEN-GUIDE.md`](docs/STYLE-TOKEN-GUIDE.md).

## Branch previews (dev box only)
Any branch or PR can run beside the dev site at its own `<name>.basinwx.dev`, with the dev
site's live data. One slot, `theme.basinwx.dev`, is already wired and needs no root. The
recipe: [`docs/howto/preview-a-branch.md`](docs/howto/preview-a-branch.md).

## Documentation
| Audience | Start here |
|---|---|
| **New to the project** | The table under "What's here" above, then [`docs/features/PLAIN-WORDS-GLOSSARY.md`](docs/features/PLAIN-WORDS-GLOSSARY.md) |
| **Picking up the last session** | "Picking the work up" at the top |
| **Human devs** | [Project wiki](https://github.com/Bingham-Research-Center/ubair-website/wiki) — one page: what to work on and how a change gets merged |
| **AI agents** | `CLAUDE.md` (root, auto-loaded) → `docs/AGENT-INDEX.md` |
| **Operators** | `docs/DEPLOYMENT.md` (bring-up, certs, firewall, gotchas) |
| **Styling** | `docs/STYLE-TOKEN-GUIDE.md` (tokens, the style ratchet) |
| **Data pipeline** | `docs/DATA-PIPELINE-OVERVIEW.md` + `DATA_MANIFEST.json`; producer side in [brc-tools](https://github.com/Bingham-Research-Center/brc-tools) |
| **Per-feature guides** | `docs/features/*.md`: one page per feature, plain language first, code map after |
| **Per-feature SOPs** | `docs/SOP-*.md`, `docs/howto/*.md` |

Outstanding work is tracked in [GitHub Issues](https://github.com/Bingham-Research-Center/ubair-website/issues)
on the open milestones, not in docs files.
Unscheduled ideas live in one thread, [Ideas parking lot](https://github.com/Bingham-Research-Center/ubair-website/discussions/342).

## Contributing
Three audiences: human devs (architecture, setup, workflow), end users (plain-language guides),
and AI agents (`CLAUDE.md`, schemas, system context). This codebase moves fast and repo bloat
is a known problem: keep docs terse, current and audience-appropriate, prune outdated content,
merge overlapping files. PRs go into `dev`.

- **Tests:** TDD where practical (`npm test`)
- **AI authorship:** AI-assisted work is welcome and **must** be transparent: every commit
  involving an AI agent lists it as a co-author
- **Branches:** never push directly to `dev`/`ops`/`main` — see `CLAUDE.md` and the wiki

## Quick health checks
```bash
scripts/probe.py                                    # both boxes: cert, version/commit, ingest, freshness
curl -s https://www.basinwx.com/api/health/ingest   # 200 = uploads landing; 503 + reasons otherwise
curl -s https://www.basinwx.com/api/live-observations | jq '.totalObservations'
pm2 logs ubair-site --lines 50 --nostream           # on prod, as root
pm2 logs basinwx-dev --lines 50 --nostream          # on dev, as deploy
```

A green `/api/health` only says the box answers; `/api/health/ingest` says uploads can land.
After a reboot, check that pm2 holds the port (`docs/DEPLOYMENT.md` §6.2a, §8).

If the site appears down: check from a phone hotspot first. `.dev` TLDs trip some campus/ISP
networks (HSTS-preload + SNI filtering); cellular working but wifi not = not the server. Full
triage in `docs/DEPLOYMENT.md`.

## Server resources
**Resources recommended as of: December 2026.** John R. Lawson and Claude (Opus 5.5), coauthors.

- **Keep prod's box** (Linode, 1 vCPU, 2 GB). Today it runs under 1% CPU. With the nginx change
  and the analytics fix below it carries a Basin-wide storm day (about 10,000 `/roads` views).
  Resize to 2 vCPU only for statewide-news traffic (50,000+ views a day), and only after the
  code fixes.
- **First, nginx on prod:** HTTP/2 (as `.dev` has), `worker_connections 4096` with
  `worker_rlimit_nofile 8192`, `keepalive_timeout 20s`. As configured, visitors are refused from
  about 1.5 first `/roads` views a second.
- **Then the code:** keep the day's analytics summary in memory (every request rewrites it
  whole, and on a statewide-news day that alone would need about three cores); hold
  `/api/road-weather`'s answer between refreshes (83 ms of CPU per request today); snap and
  hold the Open-Meteo lookups longer (camera clicks use most of a free 10,000 a day, spent at
  about 25,000 views). #533 (in v2.3.1) stops hidden tabs asking.
- **Hostile traffic:** nginx has no per-address limits and long timeouts today; add them with
  the nginx change. Linode's free network protection stops floods, not abusive requests.
- **UDOT is safe at any traffic:** only timed jobs call it, 80 calls an hour a box. Give each
  box its own key at the next rotation.
- **Map tiles** come from openstreetmap.org, which may block heavy use without notice: have a
  second source ready before a big event.
- **Disk:** uploads add about 90 MB a day to 20 GB free, about seven months: the keep-window
  (#168) is due by mid-2027.

Measurements and scenarios: `docs/DEPLOYMENT.md` §12.

## Data sources
- **Synoptic** — real-time meteorological observations (EPA, DAQ, Union Pacific, etc.)
- **UBAIR sensors** — research-grade monitoring maintained by Trevor O'Neil and Seth Lyman at the Bingham Research Center (no data on Synoptic since late 2025; the maps show them as "not reporting since")
- **NOAA models** — federal data freely available at the [NCEP product portal](https://www.nco.ncep.noaa.gov/pmb/products/gens/)
- **UDoT** — road conditions under fair-use limits (advisory only)

## Team
[Team page](https://jrl.ac/team). Primary developers:
- Dr. John R. Lawson (lead)
- Michael Davies (undergraduate RA)
- Derek Meanea (UX/UI, video)
- Quinten Baldwin, Braxton Wilcken-Pond (sports & viz contributors)
- Luke Neilson (high-school RA, onboarding)
- Elspeth Montague (former high-school RA)

## Acknowledgments
- Funding: **Uintah County Special Service District 1** and the **Utah Legislature**
- University of Utah CHPC (compute)
- Synoptic Weather (data access)
- Brian Blaylock, Alex Jacques, John Horel, and many other academic collaborators

## Contact
- [john.lawson@usu.edu](mailto:john.lawson@usu.edu) — JRL direct
- [Team blog](https://jrl.ac/blog) — plain-language posts
- [GitHub Issues](https://github.com/Bingham-Research-Center/ubair-website/issues) — bugs and feature requests
- Ozone Alert subscription — email outlooks during elevated risk periods
