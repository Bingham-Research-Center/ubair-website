# Clyfar Forecast Page

**What it is.** The page at `/forecast_air_quality`: Clyfar's ozone forecast for the Basin,
about two weeks ahead, drawn by the site from the numbers Clyfar sends. It has three operational views,
chosen by the same tabs as the weather page, and opens on **Public**.
The table covers those views. On basinwx.dev only, the rightmost
[Experimental](#experimental-on-dev) tab compares a matched pair.

| Part of the page | Views | Question | Where the answer comes from |
|---|---|---|---|
| **The run line** (top pane: one row, with a link to About) | all | Which run is this, and how old? | The run's start time, from its files |
| **Earlier and Later** (a bar under the top pane that stays at the top of the window) | all | What did the forecast before this one say? | The newest run and the seven before it, each from its own files: [the last eight forecasts](#the-last-eight-forecasts) |
| **LLM forecast written for this earlier forecast** (on an earlier forecast, when there is one) | Industry, Forecasters | What was written about that forecast at the time? | The producer's `clyfar.summary` file that names that run, in the wording for the view |
| **Ffion AI Outlook** (a link in the top pane, on basinwx.dev only, when there is one) | all | Is there a written outlook to download? | The newest `LLM-OUTLOOK-…pdf` in `llm_outlooks`, with the day it is for |
| **LLM forecast** (when there is one) | all | What does it add up to, in words? | The producer's text for this page (`clyfar.summary`), in the wording written for the view |
| **Ozone over the next two weeks** | all | How possible is each level of ozone, day by day? | All 31 runs at once: the mean of their possibilities |
| **What the four levels mean** | Industry, Forecasters | What is "moderate" in ppb? | Clyfar version 1's definition of its four levels |
| **Scenarios** | Industry, Forecasters | What different stories do the runs tell, and how many runs tell each? | Clyfar's own grouping of its runs, each group drawn from one run |
| **Runs over 50, 60 and 75 ppb** | Industry, Forecasters | What share of the runs go over a level? | Clyfar's exceedance file |
| **Change from forecast to forecast** | Forecasters | How has the forecast for a day moved over the last eight forecasts? | Clyfar's exceedance file from each of the eight, lined up by calendar day |
| **Run by run** | Forecasters | What does one run say, in categories and in ppb? | Any of the 31 runs: its possibilities and its 10th, 50th and 90th percentile ozone |
| **Daily ozone discussion** (a link above "Run by run", when there is one) | Forecasters | Is there a forecaster's discussion for today's 12Z run? | The newest `LLM-DISCUSSION-…_1200Z.pdf` in `llm_outlooks`, asked for only when the reader reaches the runs |

**Since:** the page showed one of Clyfar's PNG figures at a time until it was redrawn from
JSON, after v2.1.1.

**Ffion's outlook PDF is linked on basinwx.dev alone (John, 24 Dec 2026).** On any other host
the page shows no link and asks for no file name (`onDevHost` in `weatherViews.js`). The
PDFs are still sent to both boxes, and one stays reachable at its own address. The top pane
is one row, the run line and "About": the "Clyfar AI" heading it had repeated the page's title.

## The last eight forecasts

**JRL's calls, 24 Dec 2026.** Every view can step back from the newest forecast through the
seven before it, the same eight that the LLM outlook compares in its "Run-to-run consistency
(dRisk/dt)" section. Built for both boxes; nothing of it is in the Experimental tab.

- **Earlier and Later**, or the `[` and `]` keys. The bar says which forecast is on show in
  both clocks and how far behind the newest it is ("Tue 5 PM (00Z), 30 hours before the
  newest"), and the run line begins "An earlier forecast, not the newest." A cycle that sent no
  run is not in the list. The choice is not in the address and is not stored: a bare address
  opens on the newest.
- **An earlier forecast is drawn on the newest forecast's days**, so a step changes the cells
  and leaves each day where it was. A day the earlier forecast stops short of is a dash, and
  days gone by are still not shown. The page also puts the pane being read back where it was
  in the window after a step.
- **The LLM text.** On an earlier forecast the current text and its day notes are not shown.
  Industry and Forecasters get the text that was written about that forecast, under the label
  "LLM forecast written for this earlier forecast", with when it was issued. Public gets none.
  This is the one place the site shows old LLM text (`LLM-FORECAST-TEXT.md`). No link to the
  long outlook PDF is added (his call of the same day keeps that PDF off basinwx.com).
- **Change from forecast to forecast (Forecasters).** One row for each forecast, newest at the
  top, one column for each calendar day: Clyfar's own share of runs over 50, 60 or 75 ppb, in
  the page's five shades, with a table behind "Show the numbers". The site works nothing out:
  it lines the eight files up by date, never by how many days ahead a date was. Where the
  eight were made by more than one version of Clyfar, the line under the grid says so.
- **A run's number does not carry over, and neither does a scenario's.** GEFS draws 31 new
  perturbations every cycle, so run 003 of one forecast is not run 003 of the next, and a
  change in "run 003" between forecasts means nothing physical. The page says so in "Run by
  run", puts that picker back on the forecast's first run after every step (`runToShow`), and
  compares nothing between forecasts but what all the runs say about the same date. Each
  forecast is also grouped afresh, with its scenarios numbered by size, and "Scenarios" says so.
- **The newest run decides whether there is a forecast at all.** When it is more than three
  days old the page says so and offers none of the eight.

## Optional forecast tree in Forecasters

**On both boxes (JRL, 20 Dec 2026):** a second exception to "Clyfar is frozen" (`CLAUDE.md`).
Support cells take the page's five shades; peak-ppb cells carry their number alone, with no
shade, until JRL sets one.

**Four scenarios at most, and a simple tree (JRL, 24 Dec 2026).** The page shows no more than
four groups of runs at once, the runs that stay at background (group 0) being one of them, so
three branches beyond those. What a reader sees first is the simple tree:

- **Each group is a large button.** It says how many of the runs it holds, the name its
  example run earns (its strongest higher level and when: "Moderate support late only") and
  what tells that run from another group's (the dates, and the most support). The rule down
  its side is that level's colour. Choosing a group shows its example run in the charts below
  and lists its runs, each a button of its own.
- **It opens on Clyfar's own split.** Clyfar recommends a split only when it holds with any
  one run taken away. Most days it recommends none: the tree then opens as one group beside
  the background-only runs, and says so. A split of more than three is shown at three, cut
  where the runs separate most, and the page says that too.
- **Split in two** opens a group into the two sides of its last join and says how far apart
  they are in the tree's own measure (support, or ppb in the day's peak). **Join back** undoes
  it. With four groups on show nothing more splits. A split a reader makes is their own look
  at the tree, which the page says; it changes no number anywhere else.
- **By category support** and **By peak ppb** are Clyfar's two trees. **Start again** returns
  to Clyfar's own split.
- **The full drawing is in the Experimental tab, so on basinwx.dev alone** (his call of the
  same day): every run against the joins with its daily values, the counts over a level, and
  the split picker, which stops at three branches. Forecasters keeps the simple tree alone.

Clyfar 1.2.0 can supply a `scenario_tree` inside the clustering file.
The existing member endpoint checks the cycle, dates, counts, member set,
child references and example membership. Older runs and incomplete trees
retain the ordinary picker. The tree does not change the Public or Industry
views, the established scenario list or the seasonal comparison.

In the full drawing (Experimental) the grid places group 0 first. Each folded row shows one real member.
Choose **Show every run** to see isolated runs and all dates, **+** to
open a single branch or a fork to fold its leaves. Choosing an example
also updates the individual charts below. Counts use every reporting
member and the selected branch separately. Changing the threshold or
heatmap layer leaves the membership fixed. The grouping selector switches
between the producer's category and peak-ppb trees. Both have the same
dates. Clyfar's automatic cuts test two through five branches beyond group 0.
The split selector offers those of two and three. The dashed line
marks the comparison height. Singletons count as branches. The captions
identify the example's strongest higher category, give its dates and peak support
and count how many members show that category in the same time windows
on dates shared by the tree. See Clyfar's `docs/SCENARIOS.md`.

On the weather page, a `solar_3h` object in the GEFS percentiles file
carries its own time axis. Only solar uses it. Overlay lines require
matching member estimates on exactly the same grid. If this object is
absent, show the original mixed-window forecast.

## Experimental on dev

[Open the comparison](https://www.basinwx.dev/forecast_air_quality?view=experimental)
after the dev deployment. The page reuses the Forecasters charts for
the experimental run. The timestamp labels it as an archive. The four
possibility levels stay unchanged. Only the background contribution
to ppb moves. The definition diagram keeps the v1 reference ranges.
No operational outlook, discussion or Ffion text accompanies the trial,
nor any of Ffion's day notes.

**The full drawing of the tree of runs is at the foot of this tab (JRL, 24 Dec 2026).** It is
the one part of the tab that is not about the archived pair: it draws the newest forecast's
`scenario_tree` (the members answer, asked for when the reader reaches it) and says which
forecast that is. A run picked in it is marked in the drawing and shown nowhere else, because
the tab's other charts are another forecast's, where the same number names another run.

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
- **Shade is how possible, in five steps; no colour is "not possible".** Any value above zero
  takes one of five shades, which start at 0.05, 0.1, 0.2 and 0.5 (JRL, 18 Dec 2026; "The
  shades" below). The same steps shade every grid on the page, the shares too (5, 10, 20 and 50%
  of the runs). A day the run has no value for is a dash, not an empty cell.
- **The first grid shows all 31 runs at once.** Its shade is the **mean** of the runs'
  possibilities, and pointing at a day also says how many runs find each level possible at
  all. Both are worked out by this site, and the page says so. JRL chose the mean (5 Dec 2026)
  over the share of runs, the highest run, or no all-runs grid.
- **Numbered days are the LLM forecast's.** When Ffion's current file has day notes about the
  run on the page (`day_notes`, manifest 2.14.0), the first grid frames each noted cell in ink
  with its number in a tab, the notes are listed under the grid as "LLM forecast" with its
  disclaimer, and pointing at a day adds its notes to the sentence. Up to three, numbered in date
  order. Which days is Ffion's own choice, with no rule (John, 18 Dec 2026; the rule kept in
  reserve: `CLYFAR-DAY-NOTES-FALLBACK.md`), never this site's. With no current
  file, or one about another run, there are no frames and no list. The code: `clyfarNotes.js`;
  the contract: `DAY_NOTES` and `placementDayNotes` in `llmForecast.js`.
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
- **Numbers on the grids (Forecasters).** A switch beside the first grid's title, "Numbers on the
  grids", prints each cell's number in it, on every grid of the view: a possibility as the tables
  print it ("0.38"), a share as a percentage of the runs ("13%"); an empty cell prints nothing. It
  starts off and is not stored. It is offered only in the Forecasters view, and only where a
  day's column is at least 34 px wide: not on a phone, where the sentence under each grid and the
  tables give the same numbers. Each number is in dark or light ink, whichever has more contrast
  with its cell in the theme's own colours (`themeTokens.js`): at least 3.5:1 on any shade, under
  the 4.5:1 asked of small text on the middle shades. Every grid holds its numbers hidden, up to
  68 text elements each; nothing more is fetched. The code: `possibilityText`, `shareText` and
  `drawGrid`'s `numberText` and `toneInkOnDark` in `clyfarGrid.js`.

## What it costs the box

Measured on the dev box on 5 Dec 2026, with the 06Z run.

| | Before (PNG) | Now (JSON) |
|---|---|---|
| Finding the run | the whole image list, 279 kB (16 kB compressed), on every view | none: the server looks it up in its upload index |
| The forecast itself | one PNG, about 115 kB, and another for each run or cluster chosen | 3.4 kB (0.8 kB compressed) for every view; 11.7 kB (1.2 kB compressed) more on Forecasters |
| A chart library | Plotly from a CDN, 1.1 MB compressed, loaded and never used | none: 43 kB of the site's own scripts |
| Work on the server | none | reads 64 small files (102 kB) in about 7 ms and keeps both answers until a new run or a correction arrives |

**The last eight forecasts** (measured on the dev box on 24 Dec 2026, with the runs from 12Z on
22 Dec to 06Z on 24 Dec):

| | Size (compressed) | Work on the server |
|---|---|---|
| The newest forecast, every view | 3.7 kB (0.9 kB): 0.3 kB more than before, for the list of forecasts | as before; eight file checks for each new run, to see which cycles sent one |
| An earlier forecast, when stepped to | 3.9 to 4.0 kB (0.9 kB) | its 64 files read once, 12 to 23 ms, then kept: about 1 ms |
| Its runs, in Forecasters | 21 to 22 kB (2.9 to 3.5 kB) | none more: built with the answer above |
| The eight forecasts' shares, when a Forecasters reader reaches the grid | 4.4 kB (0.4 kB) | eight files of under 2 kB, read once for each new run or correction: 6 ms, then 1 ms |
| The text about an earlier forecast, Industry and Forecasters | 2.1 kB (1.0 kB) | the folder of LLM files listed once for each new file (82 names today) and the files issued since the oldest of the eight read (about ten, 7 kB each): 4 ms, then 1 ms |

Keeping all eight forecasts' answers takes 1.7 MB of memory. A step is one request (two with
the runs open), never a request per forecast, and a reader who does not step asks for nothing new.

## Correcting a published run

An accepted upload replacing any of the 64 inputs invalidates both chart
answers. The server discards a read overtaken by an upload. While the
member and exceedance files carry mixed producer versions the charts say
unavailable. Uploads are individual files, so check the completed set.

The server hashes both answers once per build and sends the same
`X-Clyfar-Revision` header on both. A member correction can leave the
summary body unchanged. An open page checks the header on its usual
ten-minute refresh and redraws changed data. It requests members again
only if the reader has reached that section. A member response from
another revision stays hidden until the next matching refresh.

A correction to an earlier run rebuilds that run's answers alone, and the
eight forecasts' shares; the newest run's revision does not move.

After a correction, check the two headers, the source, all 31 members
and the shares against the producer files on each host. Check the Ffion
issue and PDF separately. The chart revision covers neither product.

## The colours

The four levels have their own tokens in `public/css/theme/tokens.css`,
`--clyfar-level-background` to `--clyfar-level-extreme`, and the shares use `--clyfar-share`
(ink). The hues were checked pairwise for colour-blind readers (protan, deutan, tritan) and
for separation in full colour. The gold is under 3:1 against white, so it is never the only
cue: every row is named, and every grid has a table behind "Show the numbers".

### The shades

**JRL's call, 18 Dec 2026:** a value is drawn in one of five shades, by the band it falls in:
above 0 and under 0.05, then from 0.05, from 0.1, from 0.2 and from 0.5 up to 1. An edge
starts its band. Zero has no colour. The edges are `SHADE_EDGES` and the shades
`SHADE_OPACITY` (0.2, 0.4, 0.6, 0.8 and 1, the level colour's opacity), both in
`public/js/clyfarModel.js` and pinned by its test; the two ledes on the page quote the edges,
and a test holds them to the constant.

**Why.** Until then the shade rose evenly with the value (opacity 0.14 + 0.86 × value). Across
the 561 complete runs on basinwx.com (2 Jan 2025 to 17 Dec 2026), the values the all-runs grid
draws sit at the bottom of that ramp:

| Row of the all-runs grid | Of the days above zero, under 0.05 | under 0.1 | under 0.2 |
|---|---|---|---|
| Moderate (3,028 days) | 50% | 71% | 88% |
| Elevated (1,811 days) | 79% | 92% | 99% |
| Extreme (129 days) | 100% | 100% | 100% |

Background's mean is 0.9 or more on 94% of days. The shares over 50 and 60 ppb were the same:
88% and 99% of those above zero are under 0.2. So nearly every coloured cell was drawn between
opacity 0.14 and 0.31, and a level one run in 31 finds possible looked much like one that six
do. The edges are spaced about evenly on a log scale (1, 2, 5) so that those small values get
most of the shades.

**What it costs.** One run's own grid (Scenarios, Run by run) spreads across the whole range,
and there 0.5 and 1 now share a shade. The number is in the pointer's sentence and in each
grid's table. Within a band, values look the same (0.11 and 0.19); across an edge, close values
look different (0.099 and 0.1).

**The shares are rounded.** Clyfar sends a share to hundredths, so three runs of 31 (0.097)
arrive as 0.1 and take the shade of four to six. In runs: one; two; three to six; seven to
fifteen; sixteen or more.

**The shades are told apart** by colour difference (CIEDE2000, over white): neighbouring shades
differ by at least 8.3 on the blue, red, purple and ink rows, and by at least 5.9 on the gold,
whose darkest shade is the lightest of the four.

## Code map

| What | Where |
|---|---|
| The two answers: which run, whether it may be shown, the members folded together, the mean and the counts | `server/clyfarForecast.js` (pure), `server/routes/clyfarForecast.js` (`GET /api/clyfar-forecast`, `/api/clyfar-forecast/members`) |
| The last eight forecasts: which there are (`recentStamps`, `recentClyfarStamps`), one of them by `?run=<stamp>`, and their shares (`historyRow`, `GET /api/clyfar-forecast/history`) | the same two files |
| The text written about an earlier forecast | `server/routes/llmForecasts.js` (`GET /api/llm-forecasts/clyfar/<stamp>`), `earlierClyfarText` in `public/js/llmForecast.js`, `earlierBlockModel` in `public/js/llmText.js` |
| The selector's words, an earlier forecast's days, the grid of forecasts and its sentence, which run to show after a step | `forecastPlace`, `forecastPlaceText`, `daysOnAxis`, `historyRows`, `historySentence`, `runToShow` in `public/js/clyfarModel.js` |
| The wording, the days shown, the coarser-grid day, the levels' definition (`CLYFAR_SETS`), the shades (`SHADE_EDGES`, `SHADE_OPACITY`) | `public/js/clyfarModel.js` |
| A grid of days by rows, with its pointer | `public/js/clyfarGrid.js` |
| The tree of runs: the simple tree (`MAX_BRANCHES`, `startBranches`, `splitBranch`, `joinBranches`, `exampleNote`) and the full drawing behind its disclosure | `public/js/clyfarTree.js`, tested in `public/js/__tests__/clyfarTree.test.js` |
| Fetching, filling the page, the run picker, the ppb chart (on `chartStack.js`) | `public/js/forecast_air_quality.js` |
| The views and the LLM text | `public/js/weatherViews.js`, `public/js/llmText.js` (placement `clyfar.summary` in `llmForecast.js`) |
| The two PDF links | `loadFfionLink` in `public/js/forecast_air_quality.js`: one `GET /api/latest/llm_outlooks?prefix=…&ext=.pdf` each, never the folder's list; the outlook's only on the dev host (`ffionDownloads.test.js`) |
| Styles | `public/css/clyfar-forecast.css`, with the weather page's `weather-views.css`, `weather-panes.css` and `weather-charts.css` |
| Tests | `server/__tests__/clyfarForecast.test.js`, `server/__tests__/llmForecastsRoute.test.js`, `public/js/__tests__/clyfarModel.test.js`, `public/js/__tests__/llmText.test.js` |
| The files' contract | `DATA_MANIFEST.json`: `possibility_heatmap`, `percentile_scenarios`, `exceedance_probabilities`, `clustering_summary` |

## Traps

- **A run is asked for only by one of the eight stamps the server offers.** Any other `?run=`
  gets the newest, and the text route answers "none": no address reaches another file.
- **The eight forecasts need their files.** `scripts/prune-static.js` keeps Clyfar's JSON and
  the LLM files for good. A window for either must leave at least three days, or the earlier
  forecasts and their text go.
- **An earlier forecast's text is found by `describes.clyfar`**, not by the file's name, which
  is when it was issued. Two files about one run: the one issued later is shown.
- **The run's stamp is its GEFS cycle.** The page publishes it as `data-chart-clyfar`, so LLM text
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
