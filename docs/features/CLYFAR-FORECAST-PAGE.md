# Clyfar Forecast Page

**What it is.** The page at `/forecast_air_quality`: Clyfar's ozone forecast for the Basin,
about two weeks ahead, drawn by the site from the numbers Clyfar sends. It has three operational views,
chosen by the same tabs as the weather page, and opens on **Public**.
The table covers those views. On basinwx.dev only, the rightmost
[Experimental](#experimental-on-dev) tab compares a matched pair.

| Part of the page | Views | Question | Where the answer comes from |
|---|---|---|---|
| **Clyfar AI** (top pane) | all | Which run is this, and how old? | The run's start time, from its files |
| **Ffion AI Outlook** (a link in the top pane, when there is one) | all | Is there a written outlook to download? | The newest `LLM-OUTLOOK-…pdf` in `llm_outlooks`, with the day it is for |
| **LLM forecast** (when there is one) | all | What does it add up to, in words? | The producer's text for this page (`clyfar.summary`), in the wording written for the view |
| **Ozone over the next two weeks** | all | How possible is each level of ozone, day by day? | All 31 runs at once: the mean of their possibilities |
| **What the four levels mean** | Industry, Forecasters | What is "moderate" in ppb? | Clyfar version 1's definition of its four levels |
| **Scenarios** | Industry, Forecasters | What different stories do the runs tell, and how many runs tell each? | Clyfar's own grouping of its runs, each group drawn from one run |
| **Runs over 50, 60 and 75 ppb** | Industry, Forecasters | What share of the runs go over a level? | Clyfar's exceedance file |
| **Run by run** | Forecasters | What does one run say, in categories and in ppb? | Any of the 31 runs: its possibilities and its 10th, 50th and 90th percentile ozone |
| **Daily ozone discussion** (a link above "Run by run", when there is one) | Forecasters | Is there a forecaster's discussion for today's 12Z run? | The newest `LLM-DISCUSSION-…_1200Z.pdf` in `llm_outlooks`, asked for only when the reader reaches the runs |

**Since:** the page showed one of Clyfar's PNG figures at a time until it was redrawn from
JSON, after v2.1.1.

## Experimental on dev

[Open the comparison](https://www.basinwx.dev/forecast_air_quality?view=experimental)
after the dev deployment. The page reuses the Forecasters charts for
the experimental run. The timestamp labels it as an archive. The four
possibility levels stay unchanged. Only the background contribution
to ppb moves. The definition diagram keeps the v1 reference ranges.
No operational outlook, discussion or Ffion text accompanies the trial.

- Each bar shows the median of paired changes in the daily peak p50,
  experimental minus archived operational, in ppb. The dashed line on
  each member chart is its original p50. A day with no rule support
  has no ppb value for that member.
- The detail table reports paired counts, both medians, the seasonal
  center, calendar window and changes in threshold shares in percentage
  points. A difference of medians can differ from a median of differences.
  A higher value by itself says nothing about accuracy.
- The [CHPC pilot](https://github.com/Bingham-Research-Center/clyfar/blob/exp/background/dev-pilot/docs/BACKGROUND-PILOT.md)
  sends one file, `experiment_clyfar_background_YYYYMMDD_HHMMZ.json`,
  to the dev forecasts bucket. Both sides travel together. No recurring
  schedule, operational prefix, Ffion input or production upload is involved.
- `GET /api/clyfar-forecast/experimental` requires the dev hostname and
  development environment. It reads only that prefix, validates provenance,
  init, 31 members, dates, support and category parity, and returns the
  matched comparison or an unavailable state. The route returns 404
  elsewhere. A new live run never changes the reference. Never substitute
  the operational response for a missing pair.

## How to read it

- **A possibility is not a chance.** Clyfar is a fuzzy-logic model. For each day it says how
  possible each of four levels of ozone is, from 0 (not possible) to 1 (fully possible). The
  four values for a day **need not add up to 1**: a day can be fully possible as "background"
  and 0.8 possible as "moderate" at once. The page never turns a possibility into a
  percentage, and never says "chance" or "probability" of one.
- **The four levels overlap.** "Moderate" is not "50 to 70 ppb". Each level is a range of the
  day's peak ozone that is fully possible across its middle and less so toward its ends, and
  the ranges overlap: a day near 55 ppb is fully "moderate" and half "elevated". The Industry
  and Forecasters views draw the four ranges. They are **not** the EPA's AQI categories, and
  are coloured differently on purpose.
- **Shade is how possible; no colour is "not possible".** Any possibility above zero gets a
  shade that can be seen. A day the run has no value for is a dash, not an empty cell.
- **The first grid shows all 31 runs at once.** Its shade is the **mean** of the runs'
  possibilities, and pointing at a day also says how many runs find each level possible at
  all. Both are worked out by this site, and the page says so. JRL chose the mean (5 Dec 2026)
  over the share of runs, the highest run, or no all-runs grid.
- **A scenario is Clyfar's own grouping.** Clyfar sorts its runs into one to three groups and a
  "background only" group, and names one run as nearest the middle of each. The page draws that
  run and says how many runs the group holds. Scenarios are numbered by size.
- **The shares are percentages of runs**, from Clyfar's file: the part of the 31 runs whose own
  middle estimate (50th percentile) of the day's peak ozone is over 50, 60 or 75 ppb. The file
  also has 30 ppb, which every run is over; it is in the table and not the grid.
- **The dashed line marks the model's coarser grid.** After its 240th hour the GEFS weather
  model that drives Clyfar runs on a grid twice as coarse. The line sits before the first day
  that lies wholly after that hour, as on Clyfar's own figures.
- **Days gone by are not shown.** A run reaches the site about 14 hours after it starts, so its
  first date is usually yesterday and has no value. The grid starts today (Mountain time).
- **Out of season there is no forecast.** Clyfar runs in the winter ozone season. A run more
  than three days old is not shown: the page says when the last run was and draws nothing.
- **The view is in the address.** `?view=industry` or `?view=forecasters` opens that view.

## What it costs the box

Measured on the dev box on 5 Dec 2026, with the 06Z run.

| | Before (PNG) | Now (JSON) |
|---|---|---|
| Finding the run | the whole image list, 279 kB (16 kB compressed), on every view | none: the server looks it up in its upload index |
| The forecast itself | one PNG, about 115 kB, and another for each run or cluster chosen | 3.4 kB (0.8 kB compressed) for every view; 11.7 kB (1.2 kB compressed) more on Forecasters |
| A chart library | Plotly from a CDN, 1.1 MB compressed, loaded and never used | none: 43 kB of the site's own scripts |
| Work on the server | none | reads 64 small files (102 kB) once per run, in about 7 ms, and keeps the two answers in memory until the next run |

Nothing is asked of the producer: every number the page shows is in files Clyfar already
sends. A run still sends 62 heatmap PNGs (8 MB with the meteograms) that no page reads once
this is released on both boxes; asking CHPC to stop them is a separate step.

## The colours

The four levels have their own tokens in `public/css/theme/tokens.css`,
`--clyfar-level-background` to `--clyfar-level-extreme`, and the shares use `--clyfar-share`
(ink). The hues were checked pairwise for colour-blind readers (protan, deutan, tritan) and
for separation in full colour. The gold is under 3:1 against white, so it is never the only
cue: every row is named, and every grid has a table behind "Show the numbers".

## Code map

| What | Where |
|---|---|
| The two answers: which run, whether it may be shown, the members folded together, the mean and the counts | `server/clyfarForecast.js` (pure), `server/routes/clyfarForecast.js` (`GET /api/clyfar-forecast`, `/api/clyfar-forecast/members`) |
| The wording, the days shown, the coarser-grid day, the levels' definition (`CLYFAR_SETS`) | `public/js/clyfarModel.js` |
| A grid of days by rows, with its pointer | `public/js/clyfarGrid.js` |
| Fetching, filling the page, the run picker, the ppb chart (on `chartStack.js`) | `public/js/forecast_air_quality.js` |
| The views and the LLM text | `public/js/weatherViews.js`, `public/js/llmText.js` (placement `clyfar.summary` in `llmForecast.js`) |
| The two PDF links | `loadFfionLink` in `public/js/forecast_air_quality.js`: one `GET /api/latest/llm_outlooks?prefix=…&ext=.pdf` each, never the folder's list (`ffionDownloads.test.js`) |
| Styles | `public/css/clyfar-forecast.css`, with the weather page's `weather-views.css`, `weather-panes.css` and `weather-charts.css` |
| Tests | `server/__tests__/clyfarForecast.test.js`, `public/js/__tests__/clyfarModel.test.js` |
| The files' contract | `DATA_MANIFEST.json`: `possibility_heatmap`, `percentile_scenarios`, `exceedance_probabilities`, `clustering_summary` |

## Traps

- **The run's stamp is its GEFS cycle.** The page publishes it as `data-chart-gefs`, so LLM text
  that describes an older cycle than the grid is hidden (`llmForecast.js`, `fileState`).
- **`weatherViews.js` finds the tabs by id** (`weather-view-tabs`, `weather-view-panel`): this
  page uses the same ids. Do not load `gefsCharts.js` here: on a change of view it clears
  `data-chart-gefs` when it has no chart of its own on show.
- **A run is whole only when all 64 files have landed.** An answer built while they were still
  arriving is kept for a minute, then built again.
- **The clustering file's `init` is a stamp** (`20261205_0600Z`), not an ISO time like the
  others; a summary from another run is not used.
- **`CLYFAR_SETS` is a copy** of the model's definition (`fis/v0p9.py` in the `clyfar` repo). It
  draws the diagram and nothing else. If a later Clyfar changes its sets, change the constant
  and the manifest note with it.
