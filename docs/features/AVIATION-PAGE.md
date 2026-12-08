# Aviation Page

**What it is.** The page at `/aviation`: the wind on runway 17/35 at Vernal Regional Airport
(KVEL), as it is now and as the HRRR model has it for the next few hours. It has the weather
page's three views, chosen by tabs, and opens on **Public**.

| Part of the page | Views | Question | Where the answer comes from |
|---|---|---|---|
| **Now** | all | What is the wind on the runway this minute? | The newest KVEL observation in the site's feed |
| **Crosswind forecast** | all | How hard will it blow across the runway, and when? | The HRRR model at KVEL in 15-minute steps (`forecast_hrrr_kvel_crosswind_*`) |
| the same chart, a second panel | Industry, Forecasters | What is the wind itself doing: speed, gusts, direction? | The same file |
| **LLM forecast** (when there is one) | Forecasters | What does the runway forecast add up to, in a forecaster's words? | The producer's text for this page (`aviation.summary`, expert tier), shown only beside the HRRR run it describes |
| **Tropopause over Vernal** | Forecasters | Where has the tropopause been for three days, and are the ingredients of a tropopause fold there? | The ADS-B hub's upper-level analysis (`aircraft_tropopause_kvel_*`), with GFS beside it |
| **Reading the numbers** | all | What do the words mean? | Fixed text |

**Since:** the page came back to `dev` in 1.6.1 as runway winds with a Plotly chart and a table
of every step. In the release after 2.3.0 (John's calls, 7 Dec 2026) the table went, the chart was redrawn in
the weather page's style, the three views came in, and the Forecasters view gained the
tropopause, drawn in the browser from numbers instead of shown as the hub's PNG.

## How to read it

- **The view is in the address.** `?view=industry` or `?view=forecasters` opens that view. A
  bare link is always Public: nothing is remembered on the device.
- **Knots and degrees true,** as in METARs and TAFs. Times are given both ways wherever a
  time is read out ("8:15 PM MST (0315Z)"). The chart's axis is Mountain time on Public and
  Zulu on the other two.
- **Not a weather briefing.** The page says so, and the footer says so on every load.

### Crosswind forecast

- **One line chart, no table.** The solid line is the crosswind in the sustained wind, over a
  faint fill. A dashed line rises from it wherever the gust would push the crosswind higher,
  to the knot; where there is no gust nothing is drawn over the line.
- **A dot is the newest observation,** when it is under 90 minutes old. It sits just left of
  the first step.
- **Point at the chart, or tap it,** and one line under it reads that step in words. On
  Public: the crosswind and the side it comes from. On Industry and Forecasters: the wind,
  the crosswind, and the headwind with the runway end to use. That sentence holds everything
  a row of the old table did.
- **Industry and Forecasters add a second panel:** the wind speed and its gusts, with an
  arrow at each labelled hour pointing the way the air is moving.
- **Steps already past are not drawn.** A run reaches the page a few hours after it starts.
- **No limit is drawn and no step is graded.** The chart carries no threshold: what is too
  much crosswind depends on the aircraft and the pilot.

### Tropopause over Vernal (Forecasters)

Experimental, and labelled so. Four times a day the ADS-B hub works out where the tropopause
is from the heights of pressure surfaces that airliners report, and draws three days of it
as a figure of hexes. This part of the page draws the same hexes from the numbers.

- **On a phone the hexes are not drawn** (John, 7 Dec 2026): each would be under five pixels
  wide. A phone gets the lamps and the meters, with words written for them, and pointing at a
  meter names the ingredients that analysis counted. A tablet or a desktop gets everything
  below. The line is the chart's own width, 480 px (`HEXES_FROM_PX`), not the window's.
- **A phone can still open the chart,** under "The tropopause chart", a closed disclosure
  below the meters. It fills the screen and is drawn sideways while the phone is upright, so
  the chart is as wide as the screen is tall; with the phone turned it is the right way up.
  It is a picture with its key: pointing at it reads nothing. Turning the phone also puts the
  chart on the page itself, since the page is then wide enough.
- **A hex is an hour and a half wide and 500 m deep.** The darker it is, the more likely the
  tropopause was at that height then. A probability under 2 in 100 is left unshaded.
- **Grey is no data,** never zero: too few aircraft, or a height they did not reach.
- **The top row and the bottom row are not heights.** They hold a tropopause above what the
  aircraft reached ("over") or below it ("under").
- **A dashed outline is a break:** a kink in the temperature with no stratosphere above it.
  It is not the tropopause, which is then higher.
- **The two red lines are GFS,** NOAA's model, at Vernal: its thermal tropopause (solid) and
  its 2-PVU surface (dashed). They are drawn to compare and are no part of the hexes. A line
  that leaves the chart is cut at its edge.
- **The lamps count ingredients; they do not forecast a fold.** The hub measures six things
  that go with a tropopause fold (a strong jet, wind changing with height through it, a low
  or falling or broken tropopause, heights falling under north-west flow, turbulence near
  the tropopause, stable layers in single climbs and descents). The box above the chart
  lights a lamp for each one present in the newest analysis and gives the count, "2 of 6".
  A lamp with a dashed ring could not be measured that time.
- **Under the hexes, a meter for each six-hourly analysis** shows the same count over the
  three days, on the hexes' own time axis.
- **When the hub's rule is met, hexes light up** in orange in the newest column, from the
  lowest stable layer up to the tropopause, and the count's box fills with the same colour.
- **There is no sentence that grades a fold** ("low", "moderate", "likely"). That is John's
  call: this is an experimental product, and a count of what was measured is all it claims.
- **Heights are pressure altitude,** so a flight level is the same height in feet, and the
  readout gives both: "8.5 km (FL280)".
- **An analysis more than 13 hours old is not drawn.** The page says which one it has and
  that it is out of date. With no file at all on a box, this part is not on the page.

## What it costs the box

Measured on 7 Dec 2026 on a local copy of the site fed the real files (the 18Z crosswind run
and observations from basinwx.dev, and the hub's 18Z analysis sent through the upload route),
in headless Chromium.

| | Before (2.3.0) | Now |
|---|---|---|
| A chart library | Plotly from a CDN: 1.09 MB compressed, on every visit | none |
| The page's own scripts | `aviation.js`, 18.9 kB | `aviation.js` 25.1 kB (8.5 kB compressed); `tropopause.js` 22.9 kB (7.8 kB); with `chartStack.js`, `svgKit.js`, `mountainTime.js` and `weatherViews.js`, which the weather page already uses, 66.8 kB (23.4 kB compressed) |
| What is drawn | a Plotly chart, and a table of up to 25 rows | the wind chart is about 21 SVG elements on Public and about 37 with its second panel; the hex chart is about 48, and on a phone, where only the meters are drawn, about 14 |
| Requests for data, Public and Industry | four (two `latest` lookups, the run, the observations) | the same four: about 6.7 kB on the wire |
| Requests for data, Forecasters | not there | two more: a `latest` lookup (0.4 kB) and the analysis (6.4 kB, 2.0 kB on the wire) |
| Work on the server | none beyond serving files | none beyond serving files: there is no new route |
| Disk | | four analyses a day at 6.4 kB: 26 kB a day |

- **Public and Industry never fetch the tropopause.** `tropopause.js` asks for it the first
  time the Forecasters view is opened, and once only.
- **The honeycomb is a handful of paths, not 744 polygons.** Every hex of one shade is one
  `<path>`, so 16 rows of 46 or 47 hexes cost five shade paths, one for no data, one outline
  and two lines. A whole redraw takes about 5 ms, layout included; changing view redraws
  the wind chart in about 6 ms.
- **Public and Industry never ask for the LLM text.** `llmText.js` asks
  `/api/llm-forecasts/latest` only while a block is on show: when the Forecasters view is
  opened, then every five minutes while it stays open. The text is shown only while its
  `describes.hrrr` is the init time of the run the chart is drawing (the page publishes that
  as `data-chart-runway-hrrr`), so a summary of an older run goes when a new run lands.
- **The server does no work for it.** The newest file is found in the upload index
  (`/api/latest/aircraft?prefix=aircraft_tropopause_kvel_`) and served as a static file.

## The colours

All in `public/css/theme/tokens.css`; no script holds a colour (`aviationPage.test.js`).

- `--tropopause-1` to `-5`: the hexes, the cold scale's five blues. `--tropopause-nodata` is
  grey, which is not on that scale, so "no data" cannot be read as "unlikely".
- `--tropopause-model`: GFS's lines, red. `--fold-lamp`: a lit lamp, a lit meter segment and
  the lit hexes' outline, orange. Blue, red and orange stay apart for colour-blind readers,
  and none of the three is the only cue: the lamps are named, the lines are in the key, and
  the count is a number.
- The wind chart uses the forecast line's colour (`--color-accent`), as the weather page does.

## For developers

| What | Where |
|---|---|
| Runway arithmetic, the steps, the sentence, the wind chart | `public/js/aviation.js`: `windComponents`, `summariseRunway`, `crosswindSteps`, `stepSentence`, `stepTicks`, `gustRuns` (pure, tested) and the drawing |
| The tropopause: reading the file, shades, the sentences, the hex chart, the lamps | `public/js/tropopause.js`: `tropopauseView`, `tropopauseNotice`, `shadeOf`, `likeliestAt`, `slotSentence`, `analysisSentence`, `synopticTicks`, `hexPath` (pure, tested) and the drawing |
| Panels on one time axis with one pointer | `public/js/chartStack.js`, `public/js/svgKit.js` (the weather page's) |
| The LLM summary | `public/js/llmText.js` (`mountLlmBlocks`), with the matching rule in `placementText` (`public/js/llmForecast.js`); `llmText.test.js` |
| The three views | `public/js/weatherViews.js`, with the weather page's ids (`weather-view-tabs`, `weather-view-panel`) |
| Styles | `public/css/aviation.css` (tokens only), with `weather-charts.css` and `weather-views.css` |
| Tests | `public/js/__tests__/aviation.test.js`, `public/js/__tests__/tropopause.test.js` (on a real file from the hub), `server/__tests__/aviationPage.test.js` |
| The files' contract | `DATA_MANIFEST.json`: `forecasts.products.hrrr_kvel_crosswind`, `aircraft.products.tropopause_kvel` |
| The producer of the tropopause file | `brc-adsb-buffer`: `src/adsb_buffer/ops/website.py` writes and sends it; `science/upper.py` (`tropopause_hexes`) lays the hexes out for its own PNG and for this file alike |

**Try it:**

```bash
curl -s "https://www.basinwx.dev/api/latest/aircraft?prefix=aircraft_tropopause_kvel_"
npm test -- --runInBand aviation tropopause aviationPage
```

## Things to know before changing it

- **The tropopause is sent to basinwx.dev only** (John, 7 Dec 2026). The code is the same on
  both boxes; basinwx.com has no file, so the part is not on the page there. Sending the file
  to `.com` is John's decision, not a side effect of a release; prod's `.env` would also need
  `brc-adsb-hub` in `UPLOAD_ALLOWED_HOSTS`. LADD is no obstacle: the file names no aircraft
  and holds no position (John, 8 Dec 2026). The hub has sent it to `.dev` since 05:00Z on
  8 Dec, four times a day after each analysis (manifest 2.11.2).
- **The page holds no rule about folds.** Which ingredients count and at what thresholds, and
  when hexes are lit (`lit` in the file), are the hub's. `tropopause.test.js` fails if the
  script compares the count with a number, and if any sentence it can write grades a fold.
- **A hex's shade is the chance the tropopause is there. It is not the chance of a fold.**
  Do not let a heading or a key say otherwise.
- **The full-screen chart is a `<dialog>`, turned by the stylesheet** (`.trop-full-stage`
  under `@media (orientation: portrait)`), and drawn by `drawFull` to the height the screen
  leaves. It takes no pointer on purpose: `chartStack.js` finds the time under a finger from
  its horizontal position, which is wrong on a chart turned a quarter-turn. No CSS `zoom`.
- **Two layouts, one section.** `tropopause.js` sets `data-layout` on the section (`compact`
  on a phone, `full` otherwise) each time it draws, and the stylesheet shows the words marked
  `trop-full-only` or `trop-compact-only` to match. Words that speak of hexes belong to the
  full layout: `aviationPage.test.js` fails if the phone's words mention one.
- **`data-views` and `hidden` on one element do not mix.** The Forecasters wrapper carries
  `data-views`; the section inside it is shown by `tropopause.js`. `aviationPage.test.js`
  holds the two apart.
- **The 13-hour limit** (`STALE_AFTER_HOURS`) is a first guess, two missed analyses. It is
  John's number to change.
- **A gust is "to the knot".** The gust line and "gusting 9" appear only where the gust
  rounds above the sustained wind, the rule the table used. HRRR's sub-hourly gust sometimes
  comes out below the wind; it is floored at the wind.
- **Every other row of hexes is shifted by half a column,** so a time is the centre of one
  set of rows and the shared edge of the other. The pointer reads the likeliest hex among
  both (`likeliestAt`).

## Not here yet

- **The hub's job that sends the file.** The exporter is written and tested on a branch of
  `brc-adsb-buffer`; it needs a line in the hub's schedule, the upload key, and the hub's
  hostname in `UPLOAD_ALLOWED_HOSTS` on the dev box. Until then `.dev` shows only a file sent
  by hand, and the product's `frequency` in the manifest is `ad-hoc`.
- **Gusts in "Now".** The live feed carries none for KVEL.
- **The LLM summary's file.** The Forecasters view has a block for `aviation.summary`
  (expert tier, Rhiannon's), but no producer sends a Rhiannon file yet, so the block is not
  shown on either box. Public and Industry have no block: Ffion's tiers of that placement
  are shown nowhere.
