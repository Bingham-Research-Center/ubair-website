# Aviation Page

**What it is.** The page at `/aviation`: the ceiling, visibility, flight category and runway
winds at four airports in and beside the Basin (Vernal KVEL, Roosevelt K74V, Rangely K4V0,
Duchesne KU69), as reported now and as three forecasts have them. It has the weather page's
three views, chosen by tabs, opens on **Public**, and **no part is in two views** (John,
8 Dec 2026). Above the tabs, every view shares the airport picker; below them, the glossary.

| Part of the page | Where | Question | Where the answer comes from |
|---|---|---|---|
| **Airports** | above the tabs | Which airport, and what category does each report now? | Each airport's runway diagram, from the FAA (`airports.js`); the category from the newest report |
| **Now at …** | Public | What does the airport report this minute? | The station feed (`map_obs_*`) and, when it is on the box, the airports' METARs (`airport_wx_*`) |
| **Crosswind forecast** | Public | How hard will it blow across the runway, and when? | HRRR at the airport in 15-minute steps (`forecast_hrrr_<airport>_crosswind_*`) |
| **Low cloud and poor visibility, hour by hour** | Industry | How likely is a low ceiling, or low visibility, each hour, and what is the wind doing? | The National Blend of Models' chances (`forecast_nbm_airports_*`), over the HRRR wind |
| **Three forecasts, one threshold** | Forecasters | Where do NBM, REFS and HRRR agree, and where not? | `nbm_airports`, `refs_airports` and the crosswind file's ceiling and visibility |
| **As reported** | Forecasters | What exactly did the airport report, and what does Vernal's TAF say? | `airport_wx_*` |
| **LLM forecast** (when there is one) | Forecasters | The runway forecast in a forecaster's words | Rhiannon's text (`aviation.summary`, expert tier), shown only beside KVEL's HRRR run it describes |
| **Tropopause over Vernal** | Forecasters | Where has the tropopause been for three days, and are the ingredients of a fold there? | The ADS-B hub's analysis (`aircraft_tropopause_kvel_*`), with GFS beside it |
| **Reading the page** | below the tabs | What do the words and colours mean? | Fixed text: AIM 7-1-7, 14 CFR 1.1 and 91.155 |

**Since:** the page came back to `dev` in 1.6.1 as runway winds at Vernal. 2.4.0 gave it the
three views, the hand-drawn wind chart and the tropopause. **2.5.0** (John's calls of 8 Dec
2026) added the other three airports, the runway diagrams, the flight categories, the NBM
chances, the three sources side by side, the METARs and TAF, and the "U.S. Aviation" units;
and made each view its own.

## How to read it

- **The view and the airport are in the address.** `?view=industry&airport=K74V` opens that
  view at Roosevelt; `&detail=1` makes the runway diagrams detailed. A bare link is Public at
  Vernal, plain. The units are the site's one stored choice.
- **Units: "U.S. Aviation" or "Metric"** (John, 8 Dec 2026, his one exception to the
  "U.S." wording). U.S. Aviation is knots, feet above ground and statute miles, as in METARs
  and TAFs; Metric is m/s, metres and kilometres (metres below 5 km, as ICAO reports it).
  The other amount is in brackets in a figure; a sentence carries one amount.
- **Times are given both ways** wherever a time is read out ("8:15 PM MST (0315Z)"). A
  chart's axis is Mountain time on Public and Zulu on the other two.
- **Not a weather briefing.** The page says so, and the footer says so on every load.

### The airports and their diagrams

From the FAA's NASR data, cycle of 26 Nov 2026, checked against the Chart Supplement:

| | Runways (true heading) | Weather station | At the surface | Guidance |
|---|---|---|---|---|
| KVEL Vernal Regional | 17/35, 7,000 ft (179/359) | ASOS | Class E surface area part of the day, Class G otherwise | TAF; NBM; LAMP |
| K74V Roosevelt Municipal | 07/25, 6,501 ft (083/263) | AWOS-3P | Class G | NBM |
| K4V0 Rangely, Colorado | 07/25, 6,409 ft (077/257) | AWOS-3PT | Class G | NBM; LAMP categories only |
| KU69 Duchesne Municipal | 17/35, 5,800 ft (180/360); dirt 08/26, 3,091 ft | AWOS-3 | Class G | NBM |

- **Runway numbers are the FAA's,** from the magnetic heading. Up to 2.4.0 the page worked
  them out from the true heading (floor of heading / 10), right at Vernal by chance; it would
  have named Roosevelt's runway 08/26 and Duchesne's 18/36. A forecast file's headings are
  matched to the table within 5°; a heading that is no runway of the airport is not drawn
  under a runway's name.
- **A diagram is north up, every airport at one scale,** each number at its own threshold,
  a paved runway solid, a dirt one thin and dashed. **Detailed** adds the wind now (an arrow
  the way the air moves), marks the end it favours (most headwind, across all runways), and
  a north mark.

### Flight categories and "now"

- **AIM 7-1-7, set by the worse of ceiling and visibility:** VFR above 3,000 ft and above
  5 SM; MVFR 1,000 to 3,000 ft and/or 3 to 5 SM, both ends included; IFR 500 to below
  1,000 ft and/or 1 to below 3 SM; LIFR below 500 ft and/or below 1 SM. The page works it
  out itself (a standard rule), and calls it a summary, not a legal minimum.
- **A ceiling is a number, "none", or not known** (John, 8 Dec 2026: missing is grey, a
  clear sky is hollow). The station feed sends a ceiling only when there is one, so with no
  ceiling row it is **not known**: a feed cannot tell a clear sky from a missing report. Only
  a METAR (`airport_wx`) can say "none". With one half not known the category is bounded when
  it can be ("IFR or worse" from a visibility of 2 SM) and not known when the known half is
  VFR.
- **A report over 90 minutes old is delayed** (`REPORT_DELAYED_MINUTES`): the page says so
  and gives no category. The newest METAR is used when it is not delayed; else the feed.
- **VFR is a green ring, never a block; MVFR, IFR and LIFR a filled dot; grey not known.**
- **One figure per quantity,** six to a row on a wide screen and two on a phone. Each runway
  has its crosswind, and its headwind only when there is one (`runwayFigures`): calm, or a
  wind straight across, has none to give.

### Crosswind forecast (Public)

- **One line chart per runway, no table.** The solid line is the crosswind in the sustained
  wind, over a faint fill; a dashed line rises from it wherever the gust would push the
  crosswind higher, to the knot. Duchesne has two panels, the main runway first.
- **A dot is the newest observation,** when it is under 90 minutes old.
- **Point at the chart, or tap it,** and one line reads that step: the crosswind and the
  side it comes from.
- **Steps already past are not drawn.** **No limit is drawn and no step is graded:** what is
  too much crosswind depends on the aircraft and the pilot.
- An airport with no crosswind file on the box has no crosswind part. A run with no steps
  left says so in one line, with no empty chart under it.

### Low cloud and poor visibility (Industry)

- **NBM's calibrated chances,** for the ceiling and the visibility apart: their combined
  chance is not published, and the page never adds or multiplies them.
- **Six rows, where MVFR, IFR and LIFR begin:** ceiling at or below 3,000 ft, below 1,000,
  below 500; visibility at or below 5 SM, below 3, below 1. A cell's colour is the category
  its row starts; the darker, the likelier (0.14 at 1% to full at 100%, as on the Clyfar
  grid). 0% is no fill; a blank in the bulletin is grey, never 0.
- **Next 25 hours or next 3 days.** Past 25 hours NBM gives only the IFR rows (NBS), so the
  3-day span has two rows, 3-hourly after hour 25. **Nothing beyond 3 days** (John, 8 Dec
  2026): no NOAA product gives a calibrated ceiling or visibility chance further out, and
  GEFS at 25 km cannot see cold-pool stratus.
- **Before "now", what the airport reported,** hour by hour (the worst report of each hour),
  from `airport_wx`'s last 12 hours.
- **Night is shaded:** from the end of evening civil twilight to the start of morning civil
  twilight (14 CFR 1.1), from the sun's position (USNO's approximate formula).
- **Under it, the wind and gusts** from the airport's HRRR file, with arrows; the pointer's
  sentence adds the crosswind and headwind on the runway by name. Not on the 3-day span.
- **A run over 3 hours old is delayed** (`NBM_DELAYED_HOURS`): not drawn, and the stamp says
  which run it was. With no run to draw (no NBM file, or a delayed run) the part is the
  airport's reports and then the wind, on one axis that runs on to the wind's last step and a
  pointer that reads the wind's whole hours (`chartSpan`); with no reports either, the wind
  alone, titled so; with nothing for the airport the part is its heading and "This site has no
  forecast for … yet", and nothing else.
- **A key or a note only for what is drawn** (`riskKeys`): the NBM scale, "Not given" and the
  NBM note with the chances; "Reported VFR" with the reports; night where rows are shaded;
  "The wind is the HRRR model's" with the wind.

### Three forecasts, one threshold (Forecasters)

- **One threshold, every source, one hourly axis** (John, 8 Dec 2026: side by side, no blend
  until each is scored at these airports). Rows: **Reported** (met filled, not met a ring),
  **NBM** (a chance, shaded), **REFS** (members of members, shaded by the share), **HRRR**
  (one run's yes or no).
- **Each is worded as what it is:** "37% chance", "9 of 14 members", "yes (2,400 ft)". A
  REFS count is never called a chance or a probability; REFS is not calibrated and the NWS
  says it overdoes IFR and LIFR. REFS's MVFR thresholds are strict (below 3,000 ft, below
  5 SM), and the stamp says so when an MVFR threshold is chosen.
- **Delayed sources keep a grey row named "(delayed)"**: NBM over 3 h, REFS over 15 h,
  HRRR over 5 h (`flightGuidance.js`). A source with no file has no row; with none of the
  three the part is not shown.
- **The key names only the sources drawn** (`sourceKeys`): "HRRR: met" when HRRR is the
  only yes-or-no row, NBM's or REFS's shading only when that row is there. **Night is shaded
  behind each row's own hours,** never across a row with nothing in it, where it would read as
  something there.
- **As reported:** the newest METAR as written, and Vernal's TAF (`tafLine`). The other
  three airports are issued no TAF and get no TAF line; a missing Vernal TAF reads "No current
  TAF for Vernal Regional on this site". Plain text, never HTML.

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

Measured on 8 Dec 2026 in headless Chromium at 1366 px, the branch's page and scripts over
basinwx.dev's real files (no NBM, REFS or airport file exists yet), and again with made-up
ones that never left the browser.

| | 2.4.0 | 2.5.0 |
|---|---|---|
| The page's own scripts | `aviation.js` 25.1 kB (8.5 kB compressed), `tropopause.js` 7.8 kB compressed | `aviation.js` 32.7 kB (10.4 kB compressed) and eight new modules, 64.4 kB (22.1 kB compressed); with `tropopause.js` and the shared chart modules about 48 kB compressed in all |
| Requests for data, Public | four: about 6.7 kB on the wire | five: the airport file's lookup is new; 6.7 kB until that file exists |
| Requests for data, Industry | four | six (adds the NBM lookup and file): 7.0 kB today, about 11 kB once NBM arrives (the file is about 10 kB, 2.5 kB compressed) |
| Requests for data, Forecasters | six | ten (adds REFS): 12.1 kB today, the tropopause and the LLM text included |
| What is drawn | one wind chart | the four diagrams are about 10 SVG elements each; the risk chart a rect a cell, about 190 at 25 hours with the night columns; a full redraw on changing airport, units or view takes about 7 ms |
| Work on the server | none beyond serving files | none: there is no new route |
| Disk, once the producers send | | NBM 24 files a day at about 10 kB; REFS 4 at about 12 kB; three more crosswind files at about 15 kB each an hour (18 h); the airport file about 10 kB every 10 minutes: about 3 MB a day in all |

- **Every view fetches the station feed and the airport file** (the picker needs them), and
  the airport's crosswind file. NBM is fetched only when Industry or Forecasters is first
  opened, REFS only for Forecasters, each once (`aviationData.js` shares a file between them).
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

- `--flight-vfr` `#1da90f`, `--flight-mvfr` `#265adf`, `--flight-ifr` `#c5031b`,
  `--flight-lifr` `#9d068b`: the usual aviation hues (no agency sets values), moved until the
  four pass the data-viz validator with every pair compared: worst OKLab difference 18.6
  for full colour vision, 10.7 under simulated protan, deutan and tritan vision (target 8).
  Each is at least 10 from the site colour it could be taken for (VFR from the teal accent,
  `--status-good` and EPA green; MVFR from Clyfar's ozone blue; IFR from the fold lamp).
  LIFR is the darkest, so worse reads darker. VFR is a ring, never a block, so green never
  sits as a block beside red. `--flight-unknown` is grey; `--flight-night` the night columns.
- `--tropopause-1` to `-5`: the hexes, the cold scale's five blues. `--tropopause-nodata` is
  grey, which is not on that scale, so "no data" cannot be read as "unlikely".
- `--tropopause-model`: GFS's lines, red. `--fold-lamp`: a lit lamp, a lit meter segment and
  the lit hexes' outline, orange.
- The wind charts, the wind arrow and the favoured runway end use `--color-accent`, as the
  weather page's forecast line does.

## For developers

| What | Where |
|---|---|
| The FAA table, the address, runway ends by heading | `public/js/airports.js` (pure, tested) |
| Categories, thresholds, what the airports report, the hourly reports, night | `public/js/flightCategory.js` (pure, tested) |
| Reading NBM, REFS and HRRR; delays; shading | `public/js/flightGuidance.js` (pure, tested) |
| The runway diagrams | `public/js/runwayDiagram.js`: `airportPlan`, `diagramLayout` (pure, tested) and `drawRunwayDiagram` |
| The picker, the units and detailed switches, Now, the crosswind chart, runway arithmetic | `public/js/aviation.js` (the pure part tested in `aviation.test.js` and `flightViews.test.js`) |
| Industry: the chances over the wind | `public/js/flightRisk.js`: `riskColumns`, `chartSpan`, `riskKeys`, `columnSentence` (pure, tested) and the drawing |
| Forecasters: the three sources, the METAR and TAF | `public/js/flightSources.js`: `sourceRows`, `sourceTimes`, `sourcesSentence`, `sourceKeys`, `tafLine` (pure, tested) and the drawing |
| The chosen airport, units, detail; one fetch per file | `public/js/aviationState.js` (event `aviationchange`), `public/js/aviationData.js` |
| Converters and labels for knots, feet, statute miles | `public/js/met.js`: `toKnots`, `toFeet`, `heightLabel`, `visibilityLabel`, `knotsLabel` |
| The tropopause | `public/js/tropopause.js` |
| Panels on one time axis with one pointer | `public/js/chartStack.js`, `public/js/svgKit.js` (the weather page's) |
| The LLM summary | `public/js/llmText.js` (`mountLlmBlocks`), with the matching rule in `placementText` (`public/js/llmForecast.js`) |
| The three views | `public/js/weatherViews.js`, with the weather page's ids |
| Styles | `public/css/aviation.css` (tokens only), with `weather-charts.css` and `weather-views.css` |
| Tests | `public/js/__tests__/airports.test.js`, `flightCategory.test.js`, `flightGuidance.test.js` (on NOAA's real 18Z NBM bulletins of 8 Dec 2026), `runwayDiagram.test.js`, `flightViews.test.js`, `aviation.test.js`, `tropopause.test.js`; `server/__tests__/aviationPage.test.js` |
| The files' contract | `DATA_MANIFEST.json` 2.12.0: `forecasts.products.hrrr_{kvel,k74v,k4v0,ku69}_crosswind`, `nbm_airports`, `refs_airports`; `observations.products.airport_wx`; `aircraft.products.tropopause_kvel` |
| The producers | `brc-tools` (the crosswind, NBM, REFS and airport files; the microtasks are in its `WISHLIST-TASKS.md`), `brc-data-ops` (their cron lines); `brc-adsb-buffer` (the tropopause) |

**Try it:**

```bash
curl -s "https://www.basinwx.dev/api/latest/forecasts?prefix=forecast_nbm_airports_"
curl -s "https://www.basinwx.dev/api/latest/observations?prefix=airport_wx_"
npm test -- --runInBand airports flightCategory flightGuidance runwayDiagram flightViews aviation tropopause aviationPage
```

## Things to know before changing it

John's calls of 8 Dec 2026, his to change:

- **No part is in two views.** The picker and the glossary are the page's, outside the tabs;
  `aviationPage.test.js` fails if any `data-views` names two views.
- **The three sources are never blended** until each has been scored at these four airports:
  the geometric mean fails on HRRR's yes-or-no and REFS's frequent 0, and an arithmetic one
  counts HRRR two or three times (it is inside REFS and feeds NBM's first 36 h). A blend, when
  there is one, is computed at CHPC from weights set by those scores, and worded as an index.
- **NBM is a chance, REFS a count of members, HRRR a yes or no.** No possibility anywhere:
  that is Clyfar's word. `aviationPage.test.js` fails if a REFS line says chance or probability.
- **Nothing beyond 3 days,** and no GEFS flight category.
- **Missing or delayed is grey and says so; a reported clear sky is a ring.** The delay limits
  (90 minutes for a report, 3 h NBM, 15 h REFS, 5 h HRRR) are first guesses.
- **Nothing empty takes room** (John, 9 Dec 2026): a part, key, note, line or figure with
  nothing to show is not shown. A chart box is never hidden (its width is what it is drawn
  at); empty, it has no height. One line says why a part is empty when the whole part is.
- **Show each source as soon as it arrives,** labelled experimental, the more experimental in
  Forecasters. A part that misbehaves on `.com` can be taken back to `.dev` alone.
- **The colours are the aviation hues, moved for colour-blind readers:** pilots read them at
  once, and they are not Clyfar's.
- **"U.S. Aviation" and "Metric"** on this page alone; the rest of the site says "U.S.".
- **Runway numbers, lengths and positions come from the FAA.** Update `airports.js` and its
  `NASR_CYCLE` when a runway is renumbered or rebuilt (Vernal's 16/34 became 17/35 on
  7 Dec 2017).
- **The tropopause is sent to both boxes** (John, 8 Dec 2026; to basinwx.dev alone on his
  call of 7 Dec, until then). The hub sends each analysis to `.dev` and then to `.com`, four
  times a day, and tries each whatever the other answered (`brc-adsb-buffer` #3; manifest
  2.11.3). It took three things to reach `.com`, none of them a side effect of a release:
  v2.4.0 on the box, `brc-adsb-hub` in prod's `UPLOAD_ALLOWED_HOSTS`, and the hub's second
  host. LADD is no obstacle: the file names no aircraft and holds no position (John, 8 Dec
  2026). A box with no file, or none newer than 13 hours, shows no tropopause part.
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
- **Rhiannon writes every three hours** (John, 9 Dec 2026). Her `aviation.summary` shows
  only beside the KVEL run its `describes.hrrr` names, and that run changes every hour, so
  the text shows about one hour in three. John accepted that gap when he chose the cadence.
- **A gust is "to the knot".** The gust line and "gusting 9" appear only where the gust
  rounds above the sustained wind, the rule the table used. HRRR's sub-hourly gust sometimes
  comes out below the wind; it is floored at the wind.
- **Every other row of hexes is shifted by half a column,** so a time is the centre of one
  set of rows and the shared edge of the other. The pointer reads the likeliest hex among
  both (`likeliestAt`).


## Not here yet

- **The producers' files.** No NBM, REFS, airport or extra crosswind file is sent yet: each
  part stays hidden, or says the site has no forecast, until its file arrives. The asks are
  P33 to P38 in `docs/NWP-PRODUCER-HANDOFF-nov20.md` §0, and the microtasks in brc-tools'
  `WISHLIST-TASKS.md`.
- **Scores.** How each source has done at each airport, which a blend would need. CHPC has
  the reports and the runs; a product for it is declared here first.
- **LAMP.** Calibrated hourly to 38 h, but only at Vernal (and categories alone at Rangely):
  NBM covers all four, and its first 36 h is built from LAMP's grid anyway.
- **The few or scattered layer below 3,000 ft under a VFR ceiling** (aviationweather.gov's
  ring round a green dot): the airport file carries the sky groups, so it can be drawn.
- **Winds aloft and the freezing level over Vernal; density altitude** (P19, asks 4 and 5).
- **Gusts in "Now".** The live feed carries none for KVEL.
- **The LLM summary's file.** The Forecasters block for `aviation.summary` waits for
  Rhiannon's first file; it describes KVEL's run alone, so it shows only at Vernal.
