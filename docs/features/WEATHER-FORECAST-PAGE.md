# Weather Forecast Page

**What it is.** The page at `/forecast_weather`. A hazards pane sits at the top for everyone;
under it the page has three views, chosen by tabs, each written for a different reader. It
opens on **Public**.

| Part of the page | Views | Question | Where the answer comes from |
|---|---|---|---|
| **Hazards** | all | Is there an official weather alert? Will it rain or snow, and how high up? | National Weather Service alerts; the HRRR model's precipitation type along the highways |
| **Town forecasts** | Public, Industry | What will it be like in my town over the next 15 hours or so? Has the forecast been right so far? | The HRRR model at towns and passes along US-40; the town's paired weather station |
| **LLM forecast** (when there is one) | all | What does it add up to, in words? | The producer's text, in the wording written for the view |
| **Across the Basin** | Industry, Forecasters | How does it differ from the passes to the floor? | The run's 14 places, drawn in profile along US-40 |
| **Snow level, hour by hour** | Industry, Forecasters | At what height does it turn to snow, hour by hour? | The HRRR model's precipitation type at 15 points along the highways |
| **The next two weeks** | Industry | How cold, and how much snow on the ground, over two weeks? How sure is that? On which days do many runs have rain or snow? | The GEFS ensemble's range for one point that represents the Basin; how many of its 31 runs have rain or snow each day on the Basin floor |
| **Forecast map** | Industry, Forecasters | What does the whole Basin look like at a given hour? | The HRRR model on a grid |
| **GEFS ensemble** | Forecasters | What do all 31 ensemble runs say for two weeks? | Every GEFS variable, each run drawn as a line |

**Since:** version 1.7.6 (issue #407; the phone-width overflow in #101 was fixed with it). The
banded map, its slider and derived layers, and the three drawn views came in 1.7.7. The three
views, the place picker, the three-panel town chart, the snow-level chart and the site's own
GEFS charts (in place of the producer's images) came in 2.1.0.

## How to read it

- **The view is in the address.** `?view=industry` or `?view=forecasters` opens that view, and
  `?place=roosevelt` opens on that place, so a link can be sent to someone. A bare link is
  always Public and Vernal. The one thing remembered on the device is the units choice (below).
- **Everything except the alerts is a model forecast, not a measurement.** Each part says which
  model run it shows and how old that run is. HRRR is a weather model that is re-run every
  hour; a run reaches this page two to six hours after it starts.
- **Times are Mountain time.** A model run is also labelled with its UTC hour, "Thu 8 PM (03Z)",
  for readers who think in model time.
- **A switch beside the view tabs says "U.S." and "Metric"** (issue #552, part 2). U.S. is the
  default: °F, mph, inches and feet. Metric is °C, m/s for wind (John, 9 Dec 2026: km/h is for
  road things only), millimetres of rain, centimetres of snow and metres of height. The choice
  is the site's one choice, kept in the browser (`public/js/units.js`): Metric chosen on
  `/roads` or the homepage map is Metric here, and the other way round. **The Forecasters view
  stays in U.S. units and has no switch** (John, 7 and 8 Dec 2026); a reader who changes to it
  sees U.S. units, and Metric again on changing back.
- **A rain or snow amount gives both units, the chosen one first**: "4.6 in (11.7 cm)", or
  "11.7 cm (4.6 in)" on Metric, in sentences, tables, the pointer readouts and the map's
  legends. Snow is never given to more than one decimal place. Liquid keeps hundredths of an
  inch, as the Weather Service reports it, because at one decimal nearly every hourly amount
  would read 0.0. A chart's axis is in the chosen unit alone; its readout gives both.
  Temperature, wind and height are given in the chosen unit alone.
- **If a part cannot load, it says so.** It never shows a stand-in number, and a failed alerts
  check reads "could not be checked", never "no alerts".

### Hazards

- **Alerts** are grouped: the **Basin floor** first (where people live), then **Nearby high
  ground** (the Uinta Mountains, the passes, the Tavaputs). Each alert is one line: what it is,
  where, and until when. A warning has a red rule, anything else amber. **Show NWS text**, one
  control for all of them, opens the forecasters' own wording.
- **Rain or snow, by elevation** is a small table: one row each for the passes (above 7,500
  ft), the benches and the floor (below 5,900 ft), one column per hour. A snowflake is snow, a
  rain cloud is rain, both together is a mix, a dash is dry. It is the same forecast as the
  "Precip next 6 h" tile on the homepage, hour by hour.

### Town forecasts

- **Pick a place on the strip:** nine towns and passes along US-40 as dots on a small sketch
  of the road, west to east, each at its own height. Tap a dot, or step **West** or **East**.
  Vernal shows first. The point at Jensen was named Split Mountain in the file until 5 Dec
  2026, after the weather station beside it; it is called Jensen here whatever the file says.
- **Towns off US-40** get a row of buttons under the strip ("Off US-40"), one for each town
  the file marks with `route: "off_highway"`. The row is hidden while the file carries none,
  as it does today. Such a town has its chart and its table like any other, but it is never
  drawn into the side view, which is a line along the highway.
- The sentence under the strip sums the hours up: the low and high, the strongest wind, and
  how many hours have precipitation.
- **The chart is three panels on one time axis:** temperature, wind and precipitation. Point
  at it, or tap it, and one line through all three reads that hour in words. There is no zoom:
  it always shows the whole run.
  - **Two runs, one chart.** The newest run reaches 18 hours. Four runs a day reach 48, and
    when one is in hand its later hours carry the chart on, after a dotted line labelled with
    the run they are from ("from the 5 PM run"). That run is some hours older, so the pointer
    says so for any hour past the line, and the note under the chart names both runs. Nothing
    is blended: every hour the newest run covers comes from the newest run. The side view's
    slider reaches the same hours and says the same. From when a 48-hour file lands until the
    next hourly file does (about 40 minutes), the two are the same run: the chart then has no
    line, and the note names that one run once.
  - **Temperature** is the model's line, with a dot for each reading the town's paired weather
    station has made since the model run began. A run reaches the page about three hours after
    it starts, so its first hours can already be checked. The sentence under the chart says how
    the run has done so far and how many hours that rests on.
  - **Wind** is the sustained speed, with an arrow every few hours pointing the way the air is
    moving.
  - **Precipitation** is liquid equivalent: what the snow or rain would measure as water. An
    inch of water is very roughly ten inches of snow. This file does not say rain or snow.
- **Show the numbers** opens the same hours as a table, and the hours already past beside what
  was measured. A value the model file does not carry shows as `--`.
  - Most places have a station in our feed. One that does not (the towns off US-40 among
    them) shows the line and says there is nothing to hold it against. No dot is ever made up.
  - Vernal is held against Vernal Regional Airport, the station the homepage shows.
  - Dinosaur's model point is in Colorado, 0.4 km from the climate station `DNOC2`. Our feed
    does not carry that station yet (Synoptic refuses the token Colorado), so the town is held
    against the monitor at the Monument's quarry, 35 km away and 1,250 ft lower. The page
    changes over by itself in the first run `DNOC2` reports in (`PREFERRED_WHEN_REPORTING` in
    `server/observedSeries.js`).

### Across the Basin

US-40 seen from the side, west to east, from Daniels Summit to Dinosaur: each place sits at
its own height and is coloured by its forecast temperature. Move the slider to step through
the hours. The place chosen on the strip is ringed.

- The sentence under the drawing names the coldest and the warmest place at that hour. It
  draws no conclusion from them: the page does not speak of inversions (`/about` explains
  what one is).
- Three slanted strokes over a dot mean precipitation in that hour. This file does not say
  rain or snow; the next part of the page does.
- **The ground is a sketch:** the places' own heights joined by straight lines. It is
  not a survey of the road, and the page says so.
- Not every place has room for its name. Point at a dot, or tap it, for any of them.

### Snow level, hour by hour

A chart of height against time: height up the side, the hours ahead across. In each hour a
mark sits at the height of every forecast point where the model has snow (blue), rain (green)
or a mix (orange), on a pale fill of the same colour from the lowest such point to the highest.

- **The grey band is where rain turns to snow** in that hour. It is always a range between
  two forecast points ("snow from about 6,700 ft up; rain at 5,750 ft and below"), never a
  single height: fifteen points cannot say more than that.
- Often snow reaches lower at one end of the Basin than rain does at the other. The fills then
  overlap, the band covers the overlap, and the page says both fall between two heights.
- **An hour with no precipitation is left blank.** A column that stops part-way down means the
  points below it are dry in that hour, not that they are unknown.
- Point at the chart, or tap it, for one hour in words. On a wide screen the better-known
  points are named down the right-hand side.
- **Show every forecast point** opens the same answer as a table, highest point first.
- Until 2.1.0 this was a table titled "Where rain turns to snow" with grey bars down its left
  edge to suggest a hillside. The bars carried nothing the printed height did not, and the
  title did not say whether "where" meant a place or a time.

### Forecast map

- The map opens on **the current hour**, not on the run's first hour (which is already hours
  in the past when the run arrives).
- **The colours are bands, like a contour map:** every 5 °F for temperature, with a thin line
  along each band edge. Blue is colder than freezing, red is warmer, and the pale grey band
  holds 32 °F. The model's points are about 6 km apart, so nothing narrower than that shows.
- **On Metric the map has bands of its own**, at round metric numbers, not the U.S. edges
  converted: temperature every 3 °C with the grey band from −1 to 2 °C holding freezing; wind
  at 2, 4, 6, 8, 10, 12, 16, 20 and 25 m/s; rain in the hour at 0.2, 1, 2.5, 6 and 12 mm; a
  rain total at 0.2, 2.5, 6, 12, 25 and 50 mm; snow since the run began at 0.2, 1, 2.5, 7.5, 15
  and 30 cm; snow on the ground at 2.5, 7.5, 15, 30, 60 and 120 cm. Cloud and humidity are the
  same in both. **These edges were proposed in #552's PR for John to set** (`METRIC_SCALES` in
  `mapLayers.js`); the side view's dots take the same temperature bands.
- **The buttons are what the run can show:** Temperature, Wind, Rain, Snow and Sky. Most
  have a second row for their kinds: temperature now, feels like (wind chill), below freezing,
  the coldest and the warmest hour between now and the end of the run; sustained wind and
  gusts (the gust at that time, not the strongest of the hour before); rain in the hour and a
  total; snow since the run began and snow on the ground; cloud cover and humidity. The note under the buttons says how each is worked out. All of it is worked out in
  your browser from the one file already downloaded.
- **The Forecasters view adds a "Model run" picker.** It offers the runs HRRR's index lists:
  since 5 Dec 2026 (P11) that is the newest alone, where it was three. On Industry the map
  always shows the newest.
- **RRFS beside HRRR, in that picker, on `.dev` (John's calls, 22 Dec 2026: the picker, and the
  00/06/12/18Z runs to hour 84 as well; manifest 2.18.0, ask P43).**
  - **What it is.** RRFS v1 is NOAA's successor to HRRR, operational since 3 Nov 2026.
  - **Where it shows.** Once an RRFS file is on the box, the Forecasters picker lists RRFS's
    runs in a group of their own ("RRFS Thu 8 PM (03Z)"), after HRRR's; a long run says so
    ("RRFS Tue 5 AM (12Z), to 84 h"). Choosing one draws it with the same layers, bands and
    readout, and the slider runs to its last hour. The title on the map says "(RRFS)", and the
    line under it names the model and its cadence: a run every 3 hours, each about 2½ hours
    after it starts, and the 00, 06, 12 and 18Z runs again to 84 hours about 4 hours after.
  - **Never blended.** The map shows one model at a time, and leaving Forecasters goes back to
    HRRR's newest.
  - **When it is asked for.** Nothing asks for RRFS in Public or Industry, and in Forecasters
    the page asks only for the newest file's name (one small request) until a reader chooses
    an RRFS run. With no RRFS file on the box, the picker is as before.
- **Drag the slider or press Play** to step through the hours. The arrows are wind. A layer
  that covers the whole run (coldest, warmest, rain total) does not move with the slider, so
  the slider is switched off while one is showing.
- **Point at the map, or tap it,** to read the value there.
- **Snow is a total since the run began**, in inches, not a rate. (See "Things to know" below.)
- "Across the map at this hour" notes what stands out, as a count or a peak over the map. The
  page no longer shows a "Basin average": an average over a grid that runs from the valley
  floor to the crest of the Uintas describes nowhere.
- The line under the map says which run it is and how old. There is no "next update" time: a
  run can come late or not at all (HRRR's 23Z run never does: NOAA posts it late), so a
  promised time would mislead. HRRR sends a run every hour, about 1¾ hours after it starts.

### The next two weeks, and the GEFS ensemble

GEFS is a weather model run 31 times with slightly different starts, about 16 days ahead.
Where the runs agree the forecast is firm; where they spread it is not.

- **The shaded band holds 8 in 10 of the runs** (the 10th to the 90th percentile); **the line
  is the middle run** (the median). A narrow band is a confident forecast, a wide one is not.
- **It is one point that represents the Basin, not a town**, and not the place chosen on the
  strip. The page says so beside the chart.
- **Industry** shows temperature and snow on the ground. **Forecasters** shows all five
  variables (temperature, snow on the ground, wind speed, sea-level pressure, sunshine), with
  each of the 31 runs as a faint line behind the band.
- Point at a chart, or tap it, for one time in words. There is no zoom.
- °F, inches, mph, hPa and W/m², in Mountain time, with a tick at each midnight. Values come
  every 3 hours for 10 days and every 6 after. On Metric the Industry view's two charts are in
  °C and centimetres; the Forecasters view's stay in U.S. units.
- **When there is no fresh run the charts say so and draw nothing.** The producer sends these
  files only while its winter ozone job runs, so there are none for much of the year (producer
  ask P4 would make them year-round). A run more than 30 hours old is not shown either: a run
  normally reaches the page 11 hours after it starts and is replaced 6 hours later.
- Until 2.1.0 these were five images made by the producer, in °C and UTC, in a drawer at the
  foot of the page. The site no longer reads them.

### Rain and snow, day by day

Under the two GEFS charts on the Industry view: for each day of the next two weeks, how many of
the 31 GEFS runs have at least an amount of rain or snow on the Basin floor. It reads CHPC's
`forecast_gefs_precip_*` file (producer ask P32), one a run, four a day.

- **Three amounts, a small panel each, a bar a day** (John, 12 Dec 2026): any rain or snow
  (0.01 in of water or more), 1 in of snow or more, and 4 in of snow or more. The file carries
  two more, 0.1 and 0.4 in of water. They are left out: the file makes snow from water at a
  fixed ten to one, so in winter they repeat the snow rows day for day (92 days against 93 over
  the 17 runs of 6 to 11 Dec). The amounts are John's: `PRECIP_ROWS` in `server/gefsPrecip.js`
  and its test, changed only with him.
- **A count of runs, never a chance** (John, 12 Dec; the manifest's note on `gefs_precip`): "9
  of 31 runs". A bar's height is that count; the panel runs from none to all of the day's runs.
  No colour band and no "likely" line: neither is set.
- **Industry only** (John, 12 Dec). Public has no GEFS, and the Forecasters view's ensemble does
  not show it.
- **One value for the Basin floor:** the mean of the GEFS grid cells whose model terrain is
  below 1,850 m (6,070 ft), nine of them to +240 h and three coarser ones after (John's choice
  of place, 5 Dec). A line marked "coarser grid after" shows where the cells change. This is not
  the whole-grid "Basin average" the page dropped in 1.7.6, which ran up to the crest of the Uintas.
- **A day runs 06 to 06 UTC:** 11 PM to 11 PM under MST, midnight to midnight under MDT. The
  line under the chart says which, read from the file, and the pointer and the table give each
  day's hours. The first column is what is left of the day the run starts in, and a day is
  dropped once it has ended.
- **Snow is the model's water at a fixed ten to one,** counted where the model has snow in at
  least half of a six-hour window. The line under the chart says so.
- Pointing reads one day in words: "Sat 12 (Fri 11 PM to Sat 11 PM): rain or snow in 23 of 31
  runs; 1 in of snow or more in 0 of 31 runs; 4 in of snow or more in 0 of 31 runs." "Show the
  numbers" opens the same counts as a table. On Metric the amounts turn round ("Snow, 2.5 cm
  (1 in) or more"); the counts do not change.
- With no run, or one more than 30 hours old (as for the other GEFS charts), it says so and
  draws nothing.

## For developers

| Piece | File | Job |
|---|---|---|
| The units | `public/js/weatherUnits.js` | `unitsForView` (pure, tested): Forecasters is always U.S. `pageUnits()` is what the page draws in now; each drawing registers with `onUnitsChange` and redraws from the data it already holds. The numbers stay in U.S. units until written or drawn: `inUnits`, `fromUnits` and the labels in `met.js`. A chart is still drawn in U.S. units, with its ticks placed at round metric numbers on Metric |
| The three views | `public/js/weatherViews.js` | `viewFromSearch`, `searchWith`, `sectionVisible` (pure, tested); shows the sections whose `data-views` names the view, keeps `?view=` and `?place=` in the address, and tells the LLM block which tier to show |
| Place names and routes | `public/js/weatherPlaces.js` | What a point is called here (`DISPLAY_NAMES`), which route it is on (`routeOf`, `onHighway`) and which points the strip offers (`STRIP_ROWS`). Pure, tested |
| Place picker | `public/js/routeStrip.js` | `stripPlaces`, `stripLayout`, `stepPlace`, `offHighwayPlaces` (pure, tested), the SVG and the row of off-highway buttons |
| Hazards pane | `public/js/weatherHazards.js` | `alertsView`, `alertTexts`, `precipTable` (pure, tested) and the drawing |
| Town forecasts | `public/js/townForecast.js` | `townList`, `chosenPlace`, `townHours`, `townSummary` (pure, tested) and the drawing. Converts with `public/js/met.js`. Hands the run it loaded to the three drawings below |
| Town chart | `public/js/townChart.js` | `chartSeries`, `stackHours`, `stackSentence`, `comparisonRows`, `verdictSentence` (pure, tested) and the three panels |
| Stacked panels | `public/js/chartStack.js` | `stackLayout`, `labelEvery`, `nearestIndex`, `hourTicks` (pure, tested) and `drawStack`: panels on one time axis with one pointer |
| Across the Basin | `public/js/basinProfile.js` | `profilePoints`, `profileHour`, `profileSummary`, `chooseLabels` (pure, tested), `setProfileHighlight` and the SVG |
| Snow level | `public/js/snowLine.js` | `snowLevelView`, `chooseHeightLabels`, `hillsideView`, `snowLineSentence` (pure, tested), the chart (through `chartStack.js`) and the table behind it. The range itself is the server's: `snowLineAt` in `server/statusLights.js` |
| The map's layers | `public/js/mapLayers.js` | The scales, the layer list, `fitGrid` (where the model grid sits on the map) and `rasterise` (the banded picture). Pure, tested |
| The map | `public/js/forecast_weather.js` | The Leaflet map and its overlay, the layer buttons, the slider and Play |
| The map's models | `public/js/mapRuns.js` | `MAP_MODELS` (HRRR, RRFS: each one's index and file prefix), `indexRuns`, `latestRun`, `pickerRuns`, `runModel`, `modelName` (pure, tested) |
| GEFS charts | `public/js/gefsCharts.js` | `gefsView`, `gefsNotice`, `memberLines`, `finiteRuns`, `dayTicks`, `stepSentence` (pure, tested) and the charts, through `chartStack.js` |
| Loading when reached | `public/js/whenNear.js` | Runs something once, when an element comes near the viewport. A hidden element is never near |
| Colours from tokens | `public/js/themeColours.js` (one token alone: `themeTokens.js`) | Reads `--scale-*` from the theme for drawings a stylesheet cannot colour |
| SVG helpers | `public/js/svgKit.js` | A dozen lines: elements, a linear scale, round ticks, redraw on resize |
| Reading the map file | `public/js/hrrrFields.js` | `sliceFieldForHour`, `runningTotalForHour` (pure, tested) |
| Mountain time | `public/js/mountainTime.js` | Shared with the server's status lights |
| Two runs joined | `server/pointRuns.js`, `public/js/runSeam.js` | `joinRuns`: the newest hourly run, then the later hours of the newest 48-hour run, with where the join is (pure, tested). `runSeam`, `fromOlderRun`, `olderRunName`: the same join for the browser's line and wording |
| Town data | `server/routes/weatherForecast.js` | `GET /api/weather-forecast/towns` (newest waypoints run, joined to the newest 48-hour run when there is one), `GET /api/weather-forecast/precip` (bands, places and the snow line), `GET /api/weather-forecast/observed` (station readings since the run began) |
| GEFS rain and snow | `public/js/gefsPrecip.js` | `precipView`, `precipNotice`, `rowTitle`, `rowName`, `daySpan`, `countLabel`, `daySentence`, `dayLabels`, `precipSource` (pure, tested), the bar panels (through `chartStack.js`) and the table |
| GEFS rain and snow data | `server/gefsPrecip.js`, `server/routes/weatherForecast.js` | `PRECIP_ROWS` (John's three amounts) and `precipCounts` (pure, tested): the whole count of runs per day for each amount out of the file's shares. `GET /api/weather-forecast/gefs/precip`: the newest file's counts if fresh, worked out once per file |
| GEFS data | `server/gefsWeather.js`, `server/routes/weatherForecast.js` | `GET /api/weather-forecast/gefs` (the newest percentiles file, if fresh) and `GET /api/weather-forecast/gefs/members` (its 31 member files as one answer). `gefsState`, `memberNames`, `bundleMembers` are pure and tested. The newest run is found in the upload index, never by listing the directory |
| Station readings | `server/observedSeries.js` | Which station goes with which town, and its readings out of the ten-minute files. Pure, tested |
| Alerts | `server/nwsAlerts.js` | `GET /api/weather-alerts` |
| Styles | `public/css/weather-views.css`, `weather-panes.css`, `weather-map.css`, `weather-charts.css` (tokens only), `public/css/forecast_weather.css` (older) | |

**What it costs.** John asked before agreeing to any of it, so the numbers are here.

- **The server does no more than before for the map.** Every layer, the banded picture and the
  value under the pointer are worked out in the browser from the run it already fetched. That
  run is 1.1 MB on disk and about 190 kB on the wire since it became compact JSON on 22 Dec
  2026 (it was 2.8 MB and 245 kB from 5 Dec, when it gained four fields, and 1.5 MB and 145 kB
  before); gzipping the 2.8 MB file took about 115 ms of CPU on a first load, and a repeat
  visit revalidates and is sent nothing.
- **Disk:** a run arrives every hour, so the map files add about 26 MB a day to each box
  (24 runs of 1.1 MB) since 22 Dec 2026; from 5 Dec until then, about 66 MB (24 runs of
  2.8 MB). Nothing prunes them: the keep-window is issue #168.
- **RRFS on `.dev`** (P43), scheduled since 21:11Z on 22 Dec 2026 (manifest 2.18.1). The first
  file, the 18Z run to hour 84, is 4,779,301 bytes as compact JSON; indented it would be
  12.1 MB, which the 10 MB upload limit refuses. So since that day brc-tools writes every
  surface-layers file compact (its #112), and HRRR's run fell from 2.76 to 1.1 MB on both boxes
  (190 kB on the wire, where it was 235 kB): about 26 MB a day for each box, where it was 66 MB.
  - Disk: the 4 short runs and 4 long runs add about 24 MB a day to `.dev` alone (a
    long run replaces its own 18-hour file). `prune-static.js` already keeps
    `forecast_rrfs_*` for 30 days, as HRRR.
  - Browser: a short run downloads as an HRRR run does; a long run is 0.78 MB gzipped
    (measured on the first file), fetched only when chosen, and parses in about 40 ms (Node,
    on the dev box).
  - Server: gzipping a long run on its way out costs about 0.3 s of CPU (zlib, off the main
    thread) per reader who chooses it; the upload's JSON check about 40 ms.
  - Server: no new work. The Forecasters view's one extra request is `/api/latest`, a name
    looked up in memory.
- **In the browser** (measured on the dev box, 20 Nov 2026): parsing the run 16 ms; every
  derived layer for all 19 hours 26 ms; one picture of the field about 30 ms. That is lighter
  than the 1,368 markers the map drew before 1.7.7.
- **The readings route** (`/observed`) is the one new piece of server work. Its answer is kept
  for five minutes, and a rebuild reads only the observation files that have arrived since the
  last one (about 160 ms for a cold start over six hours of files). The answer is 2 to 3 kB.
- **The drawn views fetch nothing of their own.** The picker, the chart and the side view take
  the town run; the snow level takes the precipitation answer the hazards pane already asked for.
- **The three views cost the server nothing and save it work** (measured on the dev box,
  4 Dec 2026). The Public view makes five small requests (alerts, precipitation, the town run,
  the readings, the LLM text) and **never fetches the map's run**: its section is hidden, and
  a hidden section is never "near". Before 2.1.0 every visitor who scrolled to the bottom
  fetched it. Changing view or place asks the server for nothing.
- **The GEFS charts are much lighter than the images they replace** (measured on the dev box,
  4 Dec 2026, on the 06Z run):

  | | Before: the producer's images | Now: drawn by the site |
  |---|---|---|
  | Finding the run | the `images` file list: 264 kB, 15 kB gzipped | the upload index: no request, no directory listing |
  | The data | 172 to 384 kB an image, 1.41 MB for the five | percentiles 9.9 kB (2.6 kB gzipped); members 72 kB (16.7 kB gzipped) |
  | Server work | none | percentiles: one small file, kept in memory for its run. Members: 31 files read and parsed in 6 to 10 ms, folded together in 1 to 2 ms, gzipped in 4 ms, then kept in memory for the run |

  The percentiles are asked for when the reader reaches a GEFS chart (Industry or
  Forecasters); the members only on Forecasters. Public asks for neither. The five-panel chart
  with its 155 member lines is about 250 SVG elements and redraws in about 50 ms, two
  animation frames included.
- **Rain and snow, day by day, costs the server one small read a run** (measured on the prod
  box, 12 Dec 2026, on the 18Z run of 11 Dec). The newest file (35 kB) is parsed and its counts
  kept once per run: 0.3 ms. The answer is 2.4 kB, 521 bytes gzipped, asked for once the
  reader reaches it on Industry, then every 30 minutes while the page is open. Public and
  Forecasters never ask. The chart is at most 48 bars.
- **The units switch costs the server nothing** (#552, part 2; measured on the dev box, 9 Dec
  2026). The choice is read and kept in the browser, and changing it asks the server for
  nothing: every part redraws from what it already holds. A flip on the Industry view, with
  the map loaded, took 92 ms at 390 px and 155 ms at 1366 px in headless Chromium, the map's
  picture most of it. The precipitation answer grows by two numbers a band, about 60 bytes.
- **The 48-hour run costs the box little.** It is found in the upload index and parsed once
  per file (0.2 ms for a 25 kB stand-in; the producer's file is to be about 110 kB), then
  joined on each request in 0.4 ms. The towns answer grows from 12.5 kB to about 23 kB, and
  from 3.8 kB to about 4.5 kB gzipped. Measured on the dev box on 5 Dec 2026 with a stand-in
  long run, since no real one had been sent.
- **In the browser:** the three-panel chart draws in about 3.5 ms (some 55 SVG elements) and
  the picker in 1 to 2 ms, at phone and desktop widths alike. The five new files are 28 kB,
  under 9 kB gzipped.

**Adding a map layer.** Add one entry to `MAP_LAYERS` in `mapLayers.js`: the fields it needs
(each with the `met.js` converter that must know its unit), a scale, and a `values` function.
A layer appears only when the run carries its fields, so an entry for a field CHPC has not
sent yet is safe. Gusts, snow on the ground, cloud cover and humidity were written that way,
under the names pinned in `DATA_MANIFEST.json`, and showed with no release the day the fields
arrived (5 Dec 2026). A new
colour ramp is five `--scale-<name>-N` tokens in `theme/tokens.css`, lightest first.

**A derived layer must use a standard formula and say so** in its `note`, which the page shows
under the picker. Wind chill is the National Weather Service's and returns nothing outside its
range; a total is a plain sum of amounts that are truly hourly. Nothing is derived from the
snow field, which is a running total with gaps.

**Nothing loads before it is wanted.** The map's model run is 1.1 MB (about 190 kB gzipped): it is fetched when the reader scrolls near the map (`whenNear`, an
`IntersectionObserver`), which can only happen on the Industry and Forecasters views. The
GEFS charts ask for their data the same way.

**Putting a section on a view.** Give it `data-views="industry forecasters"` (any of `public`,
`industry`, `forecasters`), and `hidden` unless it includes `public`: the page source is the
Public view. A section on two views is one element. Do not put `data-views` on an element
whose own script also sets `hidden`; wrap it instead.

**Adding a place to the picker.** For a place on US-40, add its id to `STRIP_ROWS` in
`weatherPlaces.js`; it shows once the town file carries a station with that id. A town off
the highway needs no change here: the picker offers every station whose `route` is not
`us40` (`offHighwayPlaces` in `routeStrip.js`), and `profilePoints` in `basinProfile.js`
keeps it out of the side view. A station with no `route` is read as on the highway.

**For a wall screen,** `?kiosk=1` on the address opens the Industry view (where the map is) and
starts the map playing by itself, one hour every five seconds, once it has been scrolled to.
The separate kiosk panel went in 1.7.7: Play does its job.

**Try it:**

```bash
curl -s https://www.basinwx.dev/api/weather-forecast/towns | python3 -c "import json,sys; d=json.load(sys.stdin); print(d['filename'], [s['name'] for s in d['forecast']['stations']])"
curl -s https://www.basinwx.dev/api/weather-forecast/precip | python3 -m json.tool | head -30
curl -s https://www.basinwx.dev/api/weather-forecast/gefs | python3 -c "import json,sys; d=json.load(sys.stdin); print(d['status'], d.get('run'), d.get('reason'))"
curl -s https://www.basinwx.dev/api/weather-forecast/gefs/members | python3 -c "import json,sys; d=json.load(sys.stdin); print(d['status'], len(d.get('members', [])))"
curl -s https://www.basinwx.dev/api/weather-forecast/gefs/precip | python3 -c "import json,sys; d=json.load(sys.stdin); print(d['status'], d.get('run'), [(r['key'], r['counts'][:4]) for r in d.get('counts', {}).get('rows', [])])"
curl -s https://www.basinwx.dev/api/weather-forecast/observed | python3 -c "import json,sys; d=json.load(sys.stdin); print({k: (v['stid'], len(v['air_temp']['points']) if v['air_temp'] else None) for k, v in d['towns'].items()})"
npm test -- --runInBand weatherPage weatherViews weatherPlaces routeStrip chartStack townForecast weatherHazards hrrrFields weatherForecast mapLayers basinProfile townChart snowLine observedSeries gefsWeather gefsCharts gefsPrecip met
```

## Things to know before changing it

- **Check the file, not its field names.** Two precipitation fields are not what they are
  called. In the map file, `snowfall_1h_mm` is a running total since the run began that drops
  to zero in some hours; `runningTotalForHour` repairs that and the page shows it as a total.
  In the road forecast, `precip_1hr` was also a running total until 21 Nov 2026 and has been a
  true hourly amount since 28 Nov (checked 1 Dec: 77 of 87 wet series fall back, against 3 of
  1,677 before). The elevation table was built on the precipitation **type** only and still
  shows no amount. The snow field is with the producers as P10
  (`docs/NWP-PRODUCER-HANDOFF-nov20.md`). `rainfall_1h_mm` in both the map file and the town
  file is a true hourly amount.
- **The town file ends 18 hours after its run starts**, and arrives about three hours in, so
  the table has about 15 hours. Producer ask P13 would extend it to 48.
- **The model grid is turned about 8° from north**, so the map's picture is a parallelogram,
  not an upright rectangle. `fitGrid` places it from the file's own coordinates and
  `mapLayers.test.js` holds the fit to 3 km on a real grid. Whether the wind components are
  measured from north or from the grid is not stated in the file (producer ask P17).
- **Two HRRR point files overlap.** The town views read the waypoints file; the snow level and
  the homepage tiles read the road forecast. They name different stations and heights for the
  same towns, and are not blended on purpose: John's call is to keep them apart until CHPC
  sends one point product (P13).
- **Colours for the map and the drawings are tokens** (`--scale-*`, `--precip-*`). No script
  holds a hex value, and `weatherPage.test.js` fails if one appears.
- **A GEFS unit must be one `met.js` knows.** The GEFS files write `°C` where the observation
  feed writes `Celsius`; `met.js` learned the symbol in 2.1.0. A variable in a unit it does not
  know is left off the chart, not drawn wrong.
- **The GEFS staleness limit is 30 hours** (`GEFS_STALE_AFTER_HOURS` in `server/gefsWeather.js`).
  It is John's number: change it with him.
- **No Basin averages, no invented times.** `server/__tests__/weatherPage.test.js` fails if
  either comes back.
- The tables scroll inside their own box. That box must stay `position: relative`, or the
  screen-reader labels in its cells widen the whole page on a phone (this was #101).

## Not here yet

- **LLM forecast discussion** (#408): drawn whenever the producer's file is current, in the
  wording for the view. The first file arrived on 1 Dec 2026; it is not yet sent on a schedule.
- **GEFS charts outside the winter** wait on P4. The rain and snow counts come from a job of
  their own and need no ozone season.
- **Precipitation amounts from the ensemble** (each run's daily total, or the middle run's): in
  the file, not drawn. Which to show, and where, is John's.
- **Towns off US-40** (Altamont, Neola, Tabiona, Bonanza): the page reads them (the `route`
  field). The producers send them once this release is on both boxes.
- **Colour for the worse hours on the charts:** not decided. No chart carries a threshold.
- **Precipitation type on the map:** needs the field and a layer.
- **"Tomorrow"** in the town views: the page reads the 48-hour point file
  (`forecast_hrrr_points48_us40_dense_*`, P13) and shows it the day the producers schedule it.
  Until then the chart ends where the hourly run does.

## Related issues

#407 this rework · #101 phone overflow · #404 the alerts helper · #403 the homepage tiles that
share the precipitation bands · #408 the LLM text · #409 the GEFS charts drawn by the site
