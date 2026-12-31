# Uintah Basin Air Quality Website

Live weather and air quality for the Uintah Basin, for residents, researchers and
policymakers. Node/Express server, plain JavaScript in the browser.

> **Live site:** [basinwx.com](https://www.basinwx.com). The rehearsal copy,
> [basinwx.dev](https://www.basinwx.dev), runs the next release with the same live data.
>
> All products are experimental: do not use them for critical decisions. Feedback to
> [john.lawson@usu.edu](mailto:john.lawson@usu.edu).

The dev ozone page also has a [Clyfar Experimental tab](docs/features/CLYFAR-FORECAST-PAGE.md#experimental-on-dev)
for a single archived comparison with the same 31 operational members.

## Run it on your computer
You need Node 22 or newer and git.

```bash
git clone https://github.com/Bingham-Research-Center/ubair-website.git
cd ubair-website
npm install
cp .env.example .env     # then edit .env: see below
npm run dev              # http://localhost:3000, restarts when a file changes
npm test                 # the whole test suite; it must be green before a PR
```

- **`.env` holds secrets and is never committed.** Set `DATA_UPLOAD_API_KEY` to any long
  string for local work. Ask John for the UDOT key if you work on `/roads` (it is shared by
  password manager, never by chat or email).
- **Add `PREVIEW_MODE=true` to your `.env`.** It keeps the background jobs off, so your copy
  does not spend the project's UDOT quota.
- **A fresh copy has no data.** The data files are sent to the two servers by other
  computers, so most pages will say "unavailable" on your machine. That is correct: the site
  never shows a made-up number. To see a branch with live data, ask for a preview (below).

## Make a change
1. Pick an issue from the open milestone on
   [GitHub Issues](https://github.com/Bingham-Research-Center/ubair-website/issues). New
   ideas go in the [ideas thread](https://github.com/Bingham-Research-Center/ubair-website/discussions/342).
2. Start a branch from `dev`: `git checkout dev && git pull && git checkout -b fix/short-name`.
3. Read the feature's page (table below) before you change it. It lists John's decisions
   for that page; those are his to change.
4. Write or update a test, run `npm test`, and look at the page in a browser at phone width
   (390 px) and laptop width (1366 px).
5. Open a pull request **into `dev`**. Never push to `dev`, `ops` or `main` directly. John
   merges.
6. If an AI tool helped, say so: it is listed as a co-author on the commit.

The [project wiki](https://github.com/Bingham-Research-Center/ubair-website/wiki) has the
same steps with more detail.

## Where things are
| Folder | What is in it |
|---|---|
| `views/` | One HTML file per page |
| `public/js/`, `public/css/` | What the browser runs. Tests sit beside the code in `__tests__/` |
| `public/css/theme/tokens.css` | Every colour, font, corner and shadow. Other stylesheets use these with `var(--…)` and add no raw values ([style guide](docs/STYLE-TOKEN-GUIDE.md)) |
| `server/` | The Express server: routes, the upload checks, the homepage lights |
| `DATA_MANIFEST.json` | What each data file must look like |
| `docs/features/` | One page per feature: plain language first, then where the code is |
| `scripts/` | Tools. `scripts/probe.py` says what each server is running |

## How the data gets here
Computers at the University of Utah (CHPC) fetch observations and weather-model output and
send JSON files to both servers every few minutes. A third machine sends aircraft-derived
files. The pages read those files; the server asks UDOT and the National Weather Service
on a timer, not once for each visitor. More: [DATA-PIPELINE-OVERVIEW](docs/DATA-PIPELINE-OVERVIEW.md).

Two branches matter. `dev` is the next release and runs on basinwx.dev. `ops` is what
basinwx.com runs. A release moves `dev` into `ops`; John does it.

## Features
Words you do not know are in the [glossary](docs/features/PLAIN-WORDS-GLOSSARY.md).

| Feature | In one line | Read more |
|---|---|---|
| **Homepage** | Five status tiles (weather now, the forecast, ozone, roads, rain or snow), a hazard map and the temperature in eight towns | [HOMEPAGE-STATUS-LIGHTS](docs/features/HOMEPAGE-STATUS-LIGHTS.md) |
| **Air-quality maps** | Live readings: each station shows its own, and is grey when it has nothing recent | [LIVE-AQ-PAGE](docs/features/LIVE-AQ-PAGE.md); the station list is `public/js/config.js` |
| **Weather forecast** | Your town hour by hour, the Basin in profile, where rain turns to snow, a map with a time slider | [WEATHER-FORECAST-PAGE](docs/features/WEATHER-FORECAST-PAGE.md) |
| **Road weather** | UDOT conditions, cameras and stations with a 12-hour forecast. Advisory only | [ROAD-WEATHER-PAGE](docs/features/ROAD-WEATHER-PAGE.md) |
| **Clyfar** | Our ozone model: how possible each level of ozone is, day by day, for two weeks, in the newest forecast or any of the seven before it | [CLYFAR-FORECAST-PAGE](docs/features/CLYFAR-FORECAST-PAGE.md) |
| **Ozone outlooks** | Wintertime ozone forecasts written by people, checked against a template when sent | [SOP-outlook-upload](docs/SOP-outlook-upload.md) |
| **Aviation** | Four airports: what each reports now, its crosswind, and the chance of low cloud or poor visibility; for forecasters, three forecasts side by side and the tropopause | [AVIATION-PAGE](docs/features/AVIATION-PAGE.md) |
| **Weather alerts** | Official NWS alerts for every page. A failed check never reads as "no alerts" | [NWS-WEATHER-ALERTS](docs/features/NWS-WEATHER-ALERTS.md) |
| **LLM forecast text** | Forecast text written by a language model, in three versions, labelled as such | [LLM-FORECAST-TEXT](docs/features/LLM-FORECAST-TEXT.md) |
| **Data upload** | Who may send data to the site, what they may send, and what is refused | [DATA-UPLOAD-PATH](docs/features/DATA-UPLOAD-PATH.md) |
| **Sports calendar** | The games and smaller sports events in the Basin in 2027, each with its source: three files and a script. No page shows it yet | [SPORTS-GAMES-CALENDAR](docs/features/SPORTS-GAMES-CALENDAR.md) |

Three pages (weather, Clyfar, aviation) come in three views: Public, Industry and
Forecasters. Every units switch says "U.S." and "Metric" ("U.S. Aviation" on the aviation page).

## Is the site working?
```bash
python3 scripts/probe.py                            # both servers: version, uploads, how fresh each product is
curl -s https://www.basinwx.com/api/health/ingest   # 200 = data is arriving
```

If basinwx.dev will not load, try a phone hotspot first: some campus networks block `.dev`
addresses, and that is not the server ([how to get round it](docs/howto/avoiding-dev-domain-block.md)).

**Previews.** A branch can run at `theme.basinwx.dev` with live data before it merges. Ask
John, or see [preview-a-branch](docs/howto/preview-a-branch.md).

## More to read
| If you are | Start here |
|---|---|
| New | "Features" above, then the [glossary](docs/features/PLAIN-WORDS-GLOSSARY.md) |
| Picking up where the last session stopped | the newest `docs/NEXT-SESSION-HANDOFF-*.md` |
| Changing CSS | [STYLE-TOKEN-GUIDE](docs/STYLE-TOKEN-GUIDE.md) |
| Working on the data producers (CHPC, the aircraft hub) | [NWP-PRODUCER-HANDOFF](docs/NWP-PRODUCER-HANDOFF-nov20.md); the producer code is in [brc-tools](https://github.com/Bingham-Research-Center/brc-tools) |
| Running the servers | [DEPLOYMENT](docs/DEPLOYMENT.md) |
| An AI agent | `CLAUDE.md`, then `docs/AGENT-INDEX.md` |

Keep docs short and current: update the page you change, and delete what is no longer true.

## Server resources
**Recommended, December 2026** (John R. Lawson and Claude (Opus 5.5), coauthors). Keep prod's Linode
(1 vCPU, 2 GB): it runs under 1% CPU. Tune nginx first (HTTP/2, more connections,
per-address limits), then finish the code fixes in
[#540](https://github.com/Bingham-Research-Center/ubair-website/issues/540). Resize to 2 vCPU
only for statewide-news traffic (50,000+ views a day), and only after those. Prod takes about
115 MB of uploads a day, so old files need pruning by June 2027 (#168). Measurements and steps:
[DEPLOYMENT §5 and §12](docs/DEPLOYMENT.md).

## Data sources
- **Synoptic**: live weather observations (EPA, Utah DAQ, Union Pacific and others)
- **UBAIR sensors**: research monitors run by Trevor O'Neil and Seth Lyman at the Bingham
  Research Center (not on Synoptic since late 2025; the maps say "not reporting since")
- **NOAA models**: HRRR, GEFS, the National Blend of Models and the RRFS ensemble (REFS), free from the [NCEP product portal](https://www.nco.ncep.noaa.gov/pmb/products/gens/)
- **Aviation Weather Center**: the airports' METARs and Vernal's TAF, as written
- **UDOT**: road conditions and cameras, under fair-use limits (advisory only)
- **ADS-B aircraft reports**: the tropopause over Vernal, on the aviation page
- **Game schedules**: UHSAA's scoreboard and calendar, the schools' own calendars, Vernal's community calendar, Uintah Recreation, Colorado Northwestern Community College and the organisers of a dozen smaller events (each event names its source; no social network is read by a script)
- **OpenStreetMap** (© OpenStreetMap contributors, ODbL): where each sports venue is

## Team
[Team page](https://jrl.ac/team). Primary developers:
- Dr. John R. Lawson (lead)
- Michael Davies (undergraduate RA)
- Derek Meanea (UX/UI, video)
- Quinten Baldwin (sports & viz); Braxton Wilcken-Pond started the sports page (April 2026)
- Luke Neilson (high-school RA, onboarding)
- Elspeth Montague (former high-school RA)

## Acknowledgments
- Funding: **Uintah County Special Service District 1** and the **Utah Legislature**
- University of Utah CHPC (compute)
- Synoptic Weather (data access)
- Brian Blaylock, Alex Jacques, John Horel, and many other academic collaborators

## Contact
- [john.lawson@usu.edu](mailto:john.lawson@usu.edu): John directly
- [Team blog](https://jrl.ac/blog): plain-language posts
- [GitHub Issues](https://github.com/Bingham-Research-Center/ubair-website/issues): bugs and feature requests
