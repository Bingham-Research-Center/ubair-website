# Road Weather Page

**What it is.** The page at `/roads`: a map of the Basin's highways coloured by how they are
driving, with road weather stations, traffic cameras, incidents, and a 12-hour forecast along
the main routes. It is **advisory only**: for a real travel decision, use
[udottraffic.utah.gov](https://udottraffic.utah.gov).

This page is older than the others in this folder. What follows is how it stands on
20 Nov 2026, what changed that month, and what is known to be unfinished.

## Where the colours come from

Each stretch of road is coloured from up to four sources, blended:

| Source | What it is | Weight |
|---|---|---|
| **UDOT road report** | What UDOT's crews report: dry, wet, slushy, snow covered, icy, closed, traction devices required | half |
| **HRRR forecast** | A weather model's estimate for the hour in progress, at the forecast point nearest the middle of the stretch | a quarter |
| **Cameras** | A program's guess at snow in UDOT camera images | less |
| **Road weather stations** | Sensors in and beside the pavement | least |

**The forecast is read at the hour in progress** (#484): the first hour of the newest run
whose valid time is not yet past, since an hour's precipitation is the amount up to that
time. It used to be the run's first hour, and a run arrives about 80 minutes after it began,
so that hour was always 20 to 80 minutes behind the clock. A run with no hour for now gives
the stretch no forecast. A new run is used by the next request (the file is read again when
it changes on disk; a parsed run used to be kept for an hour), and a run that began over
three hours ago, or does not say when it began, is not used. The cost is one check of the
file's time and size per request, about 4 microseconds on a laptop, and one parse per run.

| Colour | Means |
|---|---|
| Red | Dangerous: closed, icy, or (on a main route) snow covered |
| Yellow | Use caution: slush, patchy snow, wet, snow falling, traction devices |
| Green | Clear and dry |
| Grey | No data. Grey is honest: it is never filled in with a guess |

**A closed road says "Closed"** (#481). Its box reads "Closed", and any road with a UDOT
restriction shows it as UDOT wrote it ("road closed", "Traction devices required for all
vehicles"). A closure is drawn only where UDOT reports one: the closed stretch of the road
report, as a red band with a row of white squares along that stretch's own line (below), and
the line of a full-closure traffic event, drawn the same way but heavier, when UDOT gives one
(on 4 Dec 2026 it gave none for the US-191 closure). Before, the popup said "Dangerous", and
an alert that named a milepost was drawn along a straight line typed into the script.

## How a stretch is drawn

Each stretch UDOT reports on is its own piece of the map (#238), drawn in the manner of a
transit diagram but along the real road:

| Part | What it is |
|---|---|
| The band | 8 px, flat, in the colour above, with a white edge so it reads over the map |
| A ring at each end | Where one stretch of the report stops and the next starts |
| **Closed** | The red band with a row of white squares along it |
| **No data** | A hollow grey line |
| The piece to press | An unseen band 24 px wide over the line, for a finger; it darkens under a pointer |

- **Closed and no data are told apart by shape, not by colour alone.** The key in the Legend
  is drawn with the lines' own classes, so it cannot drift from the map.
- **Choosing a stretch opens its box** under the map's controls, in place of a popup: the
  name, the map's word for it, UDOT's road, weather and restriction as UDOT wrote them, and
  the source and age. The stretch chosen gets a dark edge, the summary cards under the map
  still fill for it, and the box stays open through a refresh while UDOT still reports the
  stretch. Turning the map to the HRRR forecast closes it, and Close puts the keyboard back on
  the stretch.
- **On a phone the box takes the controls' place** above the map while it is open, so it
  covers none of the map (hung below them, it covered the top 162 of 506 px at 390 px). The
  panel keeps its height, so the map does not move under the finger, and Close brings the
  controls back.
- **A stretch can be reached without a pointer:** each is a button to Tab to, named with its
  status, and Enter or Space opens it.
- **The look changed, the colours did not.** They are still the blend above, so a road can be
  one colour here and another in the corridor table, which reads UDOT's report alone.
- **The colours are the status tokens** (`public/css/roads-map.css`). Leaflet writes a path's
  stroke as attributes, which a stylesheet rule outranks, so the script holds no colour for a
  road line: it gives each part a class (`road-line is-danger`) and its width.
- **What it costs:** nothing is fetched for it. A stretch is five shapes in the map's own
  drawing where it was one, six when it is closed or has no data: 150 for the 30 stretches of
  5 Dec 2026.

## Where the lines come from

UDOT sends each stretch of its road report with a line, and some of those lines are a handful
of points. US-191 through Indian Canyon is 38 points for 67 km, so the map cut every curve.
On 5 Dec 2026 seven of the 30 stretches had a point only about every kilometre or more.

The map draws the state's surveyed centreline in their place:
`public/reference/road-lines.json`, from the Utah Roads layer of the Utah Geospatial Resource
Center (UGRC, CC BY 4.0, credited on the map).

- **26 of the 30 stretches have a centreline.** `scripts/build-road-lines.py` takes the route
  in a stretch's name, cuts it between the two ends of UDOT's line, and thins it to within
  10 m. It keeps the result only if the route passes within 300 m of both ends, is 0.95 to 1.5
  times as long as UDOT's line, and has every point UDOT sent within 300 m.
- **Four stretches keep UDOT's line.** Two on I-80 (Silver Creek to Wanship, Wanship to Echo),
  where UDOT's line runs out and back; SR-224 to Empire Pass, which ends 1.3 km off the
  numbered route; and US-6/191 Price to Green River, which starts 1.1 km off US-6 in Price.
  That last one is still 21 points for 93 km.
- **On three stretches UDOT's own line is off the road**, so its points are not held against
  the route (the ends and the length still are). North of Vernal it follows the old US-191
  past the phosphate mine: UDOT's cameras at MP 366.12 and 367.20 are 21 m and 4 m from the
  state's line, and 928 m and 227 m from UDOT's. West of Vernal the US-40 line has one stray
  point 840 m off the highway. Through Helper the US-6 line runs up to 570 m to the west. The
  script names all three, with the reason.
- **The browser draws a centreline only while the stretch still starts and ends within 300 m
  of where it was cut** (`lineFor` in `RoadWeatherMap.js`). If UDOT moves, renames or adds a
  stretch, that one goes back to UDOT's line: the map never draws a road UDOT is not
  reporting on. The same if the file does not load within 5 s.
- **The server does not read the file.** Colours, the blend, the distance from a stretch to a
  station or a camera, and the major-route box all use UDOT's line, as before.
- **What it costs:** one static file of 14 kB (9 kB compressed), fetched once per page view.
  Nothing new runs on the box.
- **To rebuild** (UDOT changes a stretch, or the state realigns a road):
  `python3 scripts/build-road-lines.py`. It needs python3 only, takes about half a minute, reads
  the stretches from basinwx.dev, and prints each one with the reason for any it skips.
  `roadLines.test.js` holds the file to the 4 Dec 2026 stretches.

## The map on the HRRR forecast

"HRRR forecast" takes the road report's lines off the map and draws the forecast for the hour
chosen: a dot at each point in the forecast file, and US-40 as a dashed line in the forecast's
colours.

- **The line is US-40's own.** The stretches UDOT reports on US-40 are put end to end as the
  map draws them (the surveyed centreline, above). Each forecast point is put where the road
  passes nearest to it, and the road between two neighbouring points takes the worse of the
  two. No two points are joined by a straight line: on the evening of 7 Dec 2026 such lines
  were 337 km long, 308 km of it more than 300 m from any road on the map.
- **The join begins with the stretch nearest the forecast's points.** The road report files
  I-80 either side of Silver Creek Junction under US-40 as well (`extractRouteNumber` reads
  "US 40" in UDOT's names for them), and a line begun there runs along I-80 and never reaches
  the Basin.
- **Only US-40 is drawn as a line** (`FORECAST_CORRIDOR_ROADS` in `HRRRForecastModel.js`). The
  file's "us191" group is Vernal, Maeser, Ouray and a point named Indian Canyon Summit. Ouray
  is 24.9 km from any road UDOT reports on and the last is 18.9 km from US-191, so joined in
  the file's order they drew a line no road follows. They are dots now, as the "Local Basin
  Roads" points always were.
- **The road before the first point and after the last has no forecast** and is not drawn:
  US-40 is coloured from Daniels Summit to the Colorado line. A point need not sit on the road:
  Strawberry is 4.5 km from it, and Dinosaur 5.1 km past the end of UDOT's line.
- **Until the road report has arrived the points stand alone.** The line is drawn when the
  map's own lines are.
- **What it costs:** nothing is fetched for it. The line is made in the browser from the
  stretches already on the page.

## What the Basin summary speaks for

The four cards above the map (road surface, visibility, precipitation, wind) summarise the
**Basin floor only**. The map draws stations and cameras from a much wider area (the passes,
the Wasatch Back, the north slope of the Uintas), and clicking one shows it in the cards. The
summary uses only those inside the box the homepage lights use (`FLOOR_BOX` in
`server/statusLights.js`); the server marks them `basinFloor` and the page does no geography
of its own. With no floor station the summary reads "Not reported": it never borrows a
reading from outside. Before 1 Dec 2026 it used everything, and one camera on SR-150 at
milepost 50 made it say "Snow" for a dry Basin, with the wind taken from Monument Peak.

## The units switch

The page's switch turns its figures between U.S. and metric units
(`public/js/roads/UnitsSystem.js`). It says "U.S." and "Metric", the words every switch on
the site uses (#552); "Imperial" was its word until 8 Dec 2026. Since #485:

- **A popup is in the units the switch is on when it opens.** A station's, a camera's and a
  pass's popup is put together at that moment, not when its marker is drawn. A click on the
  switch closes the popup that is open and asks the server for nothing.
- **A camera popup's station line follows the switch.** Its distance and pavement temperature
  were fixed in miles and °F.
- **No "-0".** 31.5 °F is -0.28 °C, which printed as "-0°C".
- **The choice is the site's, not the page's.** It is kept under the key `unitsSystem`, which
  the homepage map and `/live_aq` read and set too (`public/js/units.js`, since 2.4.0): Metric
  chosen here is Metric there. This page reads it when it loads; it does not yet follow a
  change made in another tab, as those two do.
- **The page loads where storage is blocked.** The choice is kept in `localStorage`. A browser
  that refuses it starts in U.S. units, and the switch works for the visit. `UnitsSystem.js` is
  the only roads script that touches storage, and `roadsUnits.test.js` holds it to that.
- **The experimental toggle is gone.** It was hidden on 26 Aug 2026 but still read storage, so
  a browser that had ticked it showed a per-view breakdown in camera popups with no control to
  turn it off. On 7 Dec 2026 each of the 149 cameras had one view, so the breakdown repeated
  the camera's own result. The road answer no longer carries it: 454 kB becomes 329 kB, and
  56 kB becomes 52 kB gzipped (the answer www.basinwx.dev gave that day, with and without the
  three fields). The scheduler still holds it and the blend is given the same record as
  before: only the answer sent to a browser leaves it out
  (`server/__tests__/roadCameraDetections.test.js`).
- **What it costs:** nothing is fetched for it.

## The corridor table

One row for each major Basin route UDOT reports on (US-40 and US-191, and SR-87 when UDOT sends
a report for it), and one for each group of points in the forecast file ("Local Basin Roads" is
the only one off the highways). No list of roads is written down: a road neither feed names has
no row. The fixed list it replaced had a "US-45" and put Duchesne to Price on SR-87 (#482).

- **Now** is UDOT's road report through the shared rule (`server/roadConditionRules.js`): the
  worst stretch of the route, in UDOT's own word. Worst is by kind, in the rule's order: a
  closure, then ice, then snow cover, then a traction rule, snow or slush, wet, dry. These are
  the stretches the homepage Roads tile counts and the order it ranks them in, so the two name
  the same stretch. It is not the map's blend and it reads no temperature. The server marks
  each stretch (`majorRoute`) and sends the rule's answer (`udot`); the table keeps a copy of
  the order (`KIND_ORDER`), held to the server's `ROAD_KINDS` by `corridorTable.test.js`.
- **The four forecast columns** are the model hours still ahead that fall nearest 1, 3, 6 and 12
  hours from now, each headed by its clock time. The file holds 12 hours and is served for 3,
  so the last column is the end of the run, 9 to 11 hours out.
- **The map's hour buttons are the same four**, named the same way (`forecastColumns` in
  `HRRRForecastModel.js` makes both). They used to count from the model's start, and a run
  arrives about 80 minutes after it begins, so "+1h" was always an hour already past. The hour
  in progress has no button: "Current conditions" reads it. With no hour left ahead the map's
  forecast is unavailable.
- **Incidents** reach a row by the route the server read from the event (`majorRoute`). The
  local roads row has none of its own: the advisories list under the table has them all.
- **A feed that is down reads "No data"** in its own cells only. Road reports, incidents and
  the forecast are three requests, and one failing leaves the other two on the page.
- The table asks again every five minutes while the tab is in view, with the forecast. One
  refresh is one `/api/road-weather` (44 kB compressed, 15 ms on a laptop on 5 Dec 2026) and
  one `/api/traffic-events` (0.9 kB). The map's timer is given the same road answer ("When
  the map redraws").

The code is `public/js/roads/CorridorTable.js`; the tests are
`public/js/__tests__/corridorTable.test.js` and `server/__tests__/corridorRoutes.test.js`.

## When the map redraws

The map asks the site again every five minutes (#485). Before 6 Dec 2026 it was drawn once, at
page load, while the advisories list and the corridor table beside it kept refreshing: a
plow's "4 minutes ago" never moved, and a road could stay green on the map after the table
had it red.

- **One tick redraws** the road lines, stations and cameras (`/api/road-weather`), the
  incident markers and closure lines (`/api/traffic-events/map`), the plows and the passes,
  and then the Basin summary from the same road answer. Rest areas do not change and are
  drawn once.
- **No tick reaches UDOT.** Each request reads the copy the jobs hold ("Who asks UDOT").
- **The map and the corridor table share one road answer.** Their timers fire within a second
  of each other, and a timer is given an answer under a minute old in place of a new request
  (`roadWeatherDataCache` in `public/js/roads/DataCache.js`).
- **A redraw does not close a popup the reader opened.** Making a marker again closes the
  popup on it, so while one is open the map asks for nothing, and redraws when it closes. An
  answer that arrives after a popup has opened is not drawn; it is asked for again at the
  close. The camera tour's popups are the page's own and hold nothing up: the one on show
  closes, and the tour opens the next within 8 seconds.
- **The forecast layer waits for a popup too.** The forecast panel's own timer brings a new
  run and draws the map's forecast layer again, which used to close a popup open on it. With
  one open the layer is left as it is, and is drawn from the new run when the popup closes.
- **The keyboard stays where it was,** on the same stretch's line or on the box's Close
  button, both of which are made again. A chosen stretch's box stays open, and a map showing
  the forecast stays on it.
- **A hidden tab asks for nothing.** The page has three five-minute timers: the map's, the
  advisories list's, and the forecast panel's, which also refreshes the corridor table. Each
  skips its tick while the tab is hidden, and one that came due meanwhile runs at once when
  the tab is looked at again (`everyWhileVisible` in `public/js/roads/utils.js`). Before
  6 Dec 2026 a forgotten tab asked for `/api/road-weather` every five minutes for as long as
  it stayed open.

What a tick costs for each open tab, measured against www.basinwx.dev from a laptop on the
evening of 6 Dec 2026, with no plows out and one incident:

| Request | Compressed | Took | |
|---|---|---|---|
| `/api/road-weather` | 56 kB (421 kB before) | 0.35 s | the corridor table's request, not a second one |
| `/api/traffic-events/map` | 0.8 kB | 0.11 s | new |
| `/api/road-weather/snow-plows` | 0.1 kB | 0.12 s | new |
| `/api/road-weather/mountain-passes` | 1.5 kB | 0.12 s | new |

So the map's timer adds three small reads of held copies, about 2.4 kB, every five minutes a
tab is in view, and a tab that is not in view now costs the box nothing.

The code is `startAutoRefresh`, `refreshLayers`, `holdForPopup` and `redrawRoadSegments` in
`public/js/roads/RoadWeatherMap.js`, and `renderForecast` in `HRRRRoadForecast.js`; the tests
are `roadWeatherMap.refresh.test.js` and `roadsPageTimers.test.js` in `public/js/__tests__/`.

## Who asks UDOT

The timed jobs ask UDOT, and a page request reads the copy the last run left (#479).

| Job | Runs | Feeds | Copy held |
|---|---|---|---|
| Essential | every 5 minutes | roads, cameras, weather stations | 6 minutes |
| Frequent | every 5 minutes, at :02 | plows, alerts, closures and incidents | 6 minutes |
| Infrequent | every 15 minutes, with up to a minute of jitter | rest areas, mountain passes | 17 minutes |

- **Every run is a request to UDOT** (`refresh: true`), whatever is held. Each copy is held a
  minute longer than the longest wait for its job's next run (`HELD_SECONDS` in
  `server/roadWeatherService.js`, `REFRESH_CRON` in `server/backgroundRefresh.js`; a test
  holds the two together), so while the jobs run a page request always finds a copy.
- **A page request asks UDOT only when no copy is held:** just after a start, after a missed
  run, or on a preview, which runs no jobs. Requests that arrive together share one request,
  and a feed is not asked again within a minute of the last attempt (`RETRY_SECONDS`). A UDOT
  that is down is asked once a minute, not once for every page view; until then the request
  is answered as unavailable.
- **Before #479 the jobs read the same five-minute copy the pages did.** The essential job was
  written as every minute, but four runs in five asked UDOT nothing, and whichever request
  came first after the copy lapsed was the one that asked. Plows were kept 60 seconds against
  a five-minute job and passes 5 minutes against a 15-minute one, so those two were mostly
  asked for by page views.
- **A plow's position can be five minutes old,** where a page view used to fetch one at most a
  minute old, and a pass's readings 15 minutes where they were 5. How long ago UDOT heard
  from a plow ("6 minutes ago", active, recent, idle) is worked out when the page asks, not
  when the list was fetched.
- **A failed plow, pass or rest-area request is a failure** (`success: false`), never an empty
  list: no answer is not "no plows".

The cost, counted over a simulated hour against a made-up UDOT (5 Dec 2026). These are the six
road feeds; alerts and incidents add 24 an hour to every figure.

| Page views | Before: requests an hour (set off by a page view) | Now |
|---|---|---|
| none | 45 (0) | 56 |
| one every 5 minutes | 60 (16) | 56 |
| one a minute | 70 (34) | 56 |
| one every 20 seconds | 105 (93) | 56 |

With alerts and incidents that is 80 an hour, 1.33 a minute against UDOT's limit of 10, and it
no longer moves with traffic. The status email states the same figure
(`calculateApiCallRate`). The tests are `server/__tests__/roadFeedsHeldCopy.test.js`.

## Who asks Open-Meteo

Open-Meteo is the backup weather behind the cards under the map: the wind in the Basin summary
when no floor station reports, and the temperature, wind, precipitation and visibility added
to the cards when a stretch or a camera is chosen. The page asks this box
(`/api/road-weather/openmeteo/:lat/:lon`) and the box asks Open-Meteo (fix 5 of #540).

- **Readings are given for the page's own places and no others:** the middle of each stretch
  (where its HRRR forecast is read), each camera, and the summary's point
  (`BASIN_SUMMARY_POINT`). On 8 Dec 2026 that was 30 stretches, 149 cameras and the one point:
  180 places. They are read from the road answer last built, so they follow UDOT's lists and
  nothing is kept by hand.
- **A stretch has one point, wherever it is pressed.** A click used to ask about the spot under
  the pointer, so no two readers shared an answer (37 road clicks in 13 days were 37 places).
- **The address is looked up, never passed on.** Anything but two plain numbers is a 400,
  numbers that are not one of the places a 404, and what goes to Open-Meteo is the place as
  this box holds it, to three decimals (about 100 m).
- **An answer is held 40 minutes, and so is a failure** (`OPEN_METEO_HELD_SECONDS`; John's
  call, 18 Dec 2026, from 15). Nothing runs on a clock: the hold starts when a reader asks
  about a place, and Open-Meteo's own readings step every 15 minutes, so a card's reading is
  at most about 55 minutes old. Requests for the same place that arrive together share one
  call. A place Open-Meteo refused is not
  asked again any sooner, so a refusal never raises the rate. Until then the cards keep what
  the stretch or the camera itself reports and add nothing: no reading is made up.
- **The request asks for seven current readings and no hourly series**
  (`OPEN_METEO_CURRENT`). Open-Meteo counts a request for more than 10 variables as more than
  one call (15 as 1.5). It asked for 13, four of them an hourly series no page read.
- **The fire-weather coordinate route is gone** (`/api/fire-weather/forecast/:lat/:lon`). No
  page called it, and it sent any numbers on to the NWS.

What it costs the box, measured on 8 Dec 2026 with the dev box's road answer:

| | Before | Now |
|---|---|---|
| Calls to Open-Meteo | one for each new pair of numbers, again after 5 minutes; no ceiling | at most 36 a day for each place: 6,480 a day |
| A request for anywhere else | a call to Open-Meteo | refused in under 1 µs, no call |
| A request for a place whose answer is held | not measured | 45 µs |
| Answers held | one for every pair of numbers asked in 5 minutes | at most 180, about 130 bytes each as JSON (6 kB with the hourly series, until 18 Dec) |

Open-Meteo's free allowance is under 10,000 calls a day, 5,000 an hour and 600 a minute,
counted by IP address. The day's ceiling (6,480: 180 places, 36 times each), the hour's (360:
no place more than twice) and the minute's (180, every place asked at once) are all inside it,
with room for about 97 more places. At 15 minutes the day's ceiling was 17,280. At 30 it was
8,640, or 11,232 if Open-Meteo counted the 13 variables the request then had as 1.3 calls:
its pricing page says a request over 10 variables counts as more than one call, and does not
say whether current readings are among them. `/fire` asks Open-Meteo about one point from the
same address.

The code is `readingPlaces`, `readingPlace` and `fetchOpenMeteoData` in
`server/roadWeatherService.js` and `showRoadReadings` in `public/js/roads/RoadWeatherMap.js`;
the tests are `server/__tests__/roadReadingsPlaces.test.js`.

## What changed in November 2026

- **It stopped inventing roads (#336, v1.7.2).** When UDOT's feed failed, the page used to draw
  made-up "clear" and "caution" roads. It now says the feed is unavailable and draws nothing
  it was not told.
- **Snow covering a main route is red (#403, v1.7.5).** A main route is US-40, US-191 or SR-87
  inside the Basin. John Lawson chose this so the page agrees with the homepage's "Roads now"
  tile; both use one rule, `classifyUdotRoad` in `server/roadConditionRules.js`.
- **UDOT's own report of danger now stands (#403).** A red UDOT report beside a clear forecast
  and a clear camera used to average out to yellow. What a crew saw on the road is no longer
  outvoted by estimates.

- **A road weather station must be current (#419).** UDOT's feed still lists stations that
  stopped reporting months ago (US-189 at Charleston was sending a June reading of 82.8 °F in
  December). A station whose reading is older than 45 minutes, or has no time, is left off the
  page and out of the camera snow check, which that June reading had switched off for cameras
  near Heber. The limit is `RWIS_MAX_AGE_MS`, the one the homepage lights use
  (`roadStationIsCurrent` in `server/statusLights.js`).
- **A station reporting slush or damp pavement is yellow (#483).** The rule knew ice, snow, wet
  and dry, so "Slushy" and "Damp" fell through to grey, "No Data": 5 of 32 stations on
  4 Dec 2026, US-40 at Fruitland and at Myton among them. They now read "Slushy Surface" and
  "Damp Surface", yellow at any pavement temperature, as the Road Surface card already read
  them (`getSurfaceReport` in `public/js/roads/ConditionCards.js`); a test holds the two to
  the same colour. The colour shows in the station's popup and counts in the road blend
  (0 of 31 lines changed on the 4 Dec data). A pavement temperature of 0 °F counts as a
  temperature. UDOT's precipitation field ("Yes", "0" or nothing) still does not colour a
  station: what it should do is open in #483.
- **Slush at or below 32 °F is red, "Freezing Slush" (#503; John's call, 14 Dec 2026, as
  Michael advised).** Slush already holds ice, so it is no safer than freezing wet pavement.
  Above 32 °F it stays yellow; damp pavement is yellow at any temperature. Both slushy
  stations of 4 Dec were below freezing (28.2 °F and 29.1 °F), so both turn red. The card and
  the server rule change together and the same test holds them.
- **The camera snow check no longer guesses a temperature (#419).** With no current station
  within 50 miles and no HRRR forecast, it used to take one from the month and the hour of the
  server's clock (20 °F on any winter night, 85 °F on a summer afternoon) and let that decide
  how readily a picture was called snow, or whether it was looked at. It now records the
  temperature as not known and judges the picture alone
  (`checkTemperatureConditions` in `server/snowDetectionService.js`).
- **An offline camera has no snow level (#480).** In place of a camera that is down UDOT serves
  a card (its logo and "This camera is offline") while the feed still calls the view enabled.
  The check graded it: on 4 Dec 2026, 15 of 149 cameras were the card, 14 shown "Clear" and
  one, at 19 °F, "Light Snow". The card is now known by its pixels above the corner label
  (`UDOT_OFFLINE_CARDS` in `server/snowDetectionService.js`; the cards differ only in that
  label, "Source: BDX" or "Source: ARCH") and reads "unknown", as does any response that is
  not a JPEG, PNG or GIF. A redrawn card needs its signature added. A picture skipped as too
  warm or dry is never fetched, so an offline camera can still read "Clear" from its station.
- **"Cached" means a failed request (#419).** A read of the copy held between the jobs' runs
  is a normal read and is no longer labelled. The map says "Showing cached road conditions" only when a
  request has failed and it is drawing the last roads it was sent.
- **A skipped picture says so (#480).** A camera whose nearest station reads too warm or dry
  is called "Clear" without its picture being read. Its popup now adds "Picture not read:"
  and the check's own reason ("Using road surface temp. Too warm for snow (37°F)"). The
  reason was made at the check and dropped on the way to the page.
- **The camera snow check's limits are John's (23 Dec 2026, #480).** Four changes, all in
  `server/snowDetectionService.js`:
  - **A verdict lives two hours** (`VERDICT_MAX_AGE_MS`). A full turn round the 149 cameras, one
    every 30 s, is about 75 minutes. An older verdict is not shown, so the camera reads as not
    known, and is not smoothed into the next one. A copy on disk was restored up to six hours
    old, and each restore started the cache's clock again.
  - **Too warm means air and pavement both above 36 °F.** The check took the pavement reading
    and skipped the picture above the line; warm pavement under colder air (Myton on 4 Dec:
    37 °F and 35 °F, in the storm) is now judged on the air reading and its picture is read.
    A station with one reading is judged on it, as before, and "Dry" still skips.
  - **The frame in hand is counted once.** Smoothing averaged it twice with one earlier frame.
  - **Cold does not make "no snow" surer.** The temperature term says how possible snow is and
    now backs a snow verdict only.
- **Closures and advisories are asked for every five minutes (#419).** They were kept for two
  hours: the five-minute job read its own stored copy, so UDOT was asked 12 times a day (the
  app's log, 30 Nov) and a closure could take two hours to reach this page and the homepage's
  "Roads now" tile. Every run of the job is now a request to UDOT, whatever is stored. A page
  request reads the stored list and asks UDOT itself only if that list is more than six
  minutes old, which means a run was missed (`FEED_FRESH_SECONDS` in
  `server/trafficEventsService.js`). The cost is two requests to UDOT every five minutes, 24
  an hour against its limit of 600; a run that makes both took 226 ms on the dev box. The
  advisories panel says "feed unavailable" and marks a report "cached" only when the newest
  request to UDOT failed and it is showing the last list it was sent.

## Known problems (not yet fixed)

- **`precip_1hr` in the road forecast is hourly now; it was not before 28 Nov 2026.** Until
  21 Nov it grew through each run (3 of 1,677 wet series ever fell), so "heavy precipitation"
  late in a run was overstated. Since 28 Nov it is a true hourly amount (77 of 87 wet series
  fall; checked 1 Dec), which is what the 12-hour forecast always assumed. Nothing in the code
  changed; a run from before 28 Nov, if one is ever replayed, is still a total.
- **A station that reports less often than every 45 minutes drops off the page between
  reports.** On 1 Dec that was I-80 at Tollgate Canyon (last report 189 minutes old).
- **It is a long page on a phone** (#238), and the legend is awkward there (#71).

## What is parked

Three more batches of roads work by Michael Davies are waiting to be reviewed and merged:
a flatter layout with a bigger map (#337), a corridor summary table (#338), and one combined
list of alerts and advisories (#339). They are planned for version 1.9.0. Because #403 touched
the same files, each needs `dev` merged into it first.

## For developers

| Piece | File |
|---|---|
| Server: UDOT feeds, the blend, cameras | `server/roadWeatherService.js` (`getCompleteRoadData`, `computeEnsembleCondition`) |
| The rule for one UDOT report | `server/roadConditionRules.js` |
| Background refresh (the jobs that ask UDOT; see "Who asks UDOT") | `server/backgroundRefresh.js` |
| Traffic events and alerts | `server/trafficEventsService.js` |
| The page | `views/roads.html`, `public/js/roads/` (the map is `RoadWeatherMap.js`) |
| The page's five-minute timers (see "When the map redraws") | `everyWhileVisible` in `utils.js`; the map's `startAutoRefresh`, `refreshLayers` and `holdForPopup` in `RoadWeatherMap.js`; tests `roadWeatherMap.refresh.test.js`, `roadsPageTimers.test.js` |
| How a stretch is drawn, and its box | `renderRoadSegment`, `selectRoad` and `roadBoxContent` in `RoadWeatherMap.js`; the look in `public/css/roads-map.css`; tests `roadLineLook.test.js` |
| The forecast on the map | `forecastAlongRoad` and `joinRoadLines` in `HRRRForecastModel.js`; `renderForecastMapLayer` in `HRRRRoadForecast.js`; tests `hrrrRoadForecastModel.test.js`, `roadsForecastReturn.test.js` |
| How confidence levels work | `docs/HOW_IT_WORKS.md`, `docs/CONFIDENCE_TAXONOMY.md` |
| Every fallback path and why it stays or went | `docs/ROADS-FALLBACK-AUDIT-sep29.md` |
| Tests | `server/__tests__/roadWeatherFallback.test.js`, `roadMajorRoutes.test.js`, and `public/js/__tests__/road*.test.js` |

```bash
curl -s https://www.basinwx.dev/api/road-weather | python3 -c "
import json,sys
d=json.load(sys.stdin)
print(d['status'], d['sources']['roads'])
for s in d['segments'][:8]: print(s['name'], '|', s['roadCondition'], '|', s['overallCondition']['condition'])"
```

**UDOT allows 600 requests an hour.** While the jobs run, page views never call UDOT: they
read what the background refresh fetched (`udotFeed` in `server/roadWeatherService.js`). Keep
it that way when adding anything: a new feed goes through `udotFeed` and into a job.

## Related issues

#336 honest failure · #403 the main-route rule · #337, #338, #339 parked batches · #238, #71
phone layout · #302, #303, #146 smaller fixes · `gh issue list --label area:roads`
