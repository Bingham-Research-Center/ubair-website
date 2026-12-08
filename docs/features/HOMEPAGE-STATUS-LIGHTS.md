# Homepage Status Lights

**What it is.** Five small tiles at the top of the homepage that answer, at a glance, "is
anything going on in the Basin, now or in the next few hours?" Four are lights (red, amber,
quiet, green or grey) and one is a short forecast:

| Tile | Question it answers | Where the answer comes from |
|---|---|---|
| **Weather now** | Is there a weather alert where people live? | National Weather Service alerts, plus wind measured at stations on the Basin floor |
| **Tonight** (the name changes with the clock) | Is strong wind, new snow or hard cold forecast for the next part of the day? | The HRRR weather model, at points along the highways |
| **Ozone** | What do the forecasters expect for ozone over the next ten days? | The forecasters' own ozone outlook, and nothing else |
| **Roads now** | Are the main highways in trouble? | Utah Department of Transportation (UDOT) road reports |
| **Precip next 6 h** | Will it rain or snow, and how high up? | The HRRR weather model, at points along the highways |

Under them sits one line of text: the air temperature now in eight Basin towns. On the map
below, each station carries its temperature, an arrow shows where the wind is up, and the
ground a red or amber Weather or Roads light speaks for is drawn in.

**Since:** version 1.7.5 (issue #403); the forecast tile since 1.7.7; the quiet level, the town
temperatures and the map layers since 2.4.0 (7 Dec 2026). **Live at:** the homepage, `/`.

## How to read a tile

- **The words matter more than the colour.** Each tile says what it found ("Snow covered:
  US-191 north of Vernal"). The colour repeats it for a glance from across the room.
- **No colour means "checked, nothing found".** Weather now, the forecast tile and Ozone watch
  for something uncommon, so their ordinary answer ("No alerts", "Nothing notable", "Low
  risk") is drawn **quiet**: an outlined square and no tab on the tile. That leaves colour for
  what needs a look. John's call, 7 Dec 2026: with three tiles green most days, green said
  nothing.
- **Green is Roads now alone.** It is the one tile whose ordinary answer is a measured state
  that changes by the day: "every main route dry" is a finding, not the absence of one.
- **Grey means "we do not know".** A source is down, late or missing: a filled grey square,
  a grey tab and muted words. Grey is never a quiet day in disguise: a tile is quiet or green
  only when its sources answered and found nothing.
- **"Why" opens the reason:** what the tile is based on and when that was checked.
- **Click the line** to go to the page with the detail (weather, outlooks or roads).

## What turns each light each colour

These thresholds were agreed with John Lawson on 20 Nov 2026. To change one, change the
constant named in the last column and its test.

### Weather now

| Colour | When | In the code (`server/statusLights.js`) |
|---|---|---|
| Red | The NWS has a **warning** out for the Basin floor | `weatherLight` |
| Amber | Any other NWS alert for the floor (watch, advisory, statement), **or** a floor station gusting 40 mph, **or** a floor station with a steady wind of 30 mph | `GUST_MPH`, `SUSTAINED_MPH` |
| Quiet | None of those, the NWS answered, and our observations are under 30 minutes old | `OBS_MAX_AGE_MS` |
| Grey | The NWS could not be asked, or our observations are old, and nothing above is known | |

- **"The floor" means where people live.** For NWS alerts it is the two valley zones (Eastern
  and Western Uinta Basin) and the two counties. Alerts for the Uinta Mountains and the passes
  do **not** colour this light: the roads light covers the high ground.
- **Wind can turn it amber on its own**, with no NWS alert, so a local windstorm still shows.
  The tile then says the wind was observed and that the NWS has no wind alert out.
- **A wind reading must be fresh and believable:** under 30 minutes old from our own feed
  (45 from UDOT's road stations, which report less often), and not an impossible number.
- Our own observation feed carries no gusts yet, which is why UDOT's road stations are used
  for gusts and our feed for steady wind.

### The forecast tile ("Tonight", "Tomorrow morning")

**Its name is the part of the day it covers**, in Mountain time, and the name follows the clock
(`forecastPeriod`). John asked for the words people use, not "next 12 hours":

| When you look | The tile is named | And covers |
|---|---|---|
| Midnight to 6 AM | **This morning** | now until noon |
| 6 AM to noon | **This afternoon** | now until 6 PM |
| Noon to 6 PM | **Tonight** | now until midnight |
| 6 PM to midnight | **Overnight** | now until 6 AM |
| Late evening, once the newest run reaches 3 hours into the morning (about 9:30 PM on) | **Tomorrow morning** | now until noon tomorrow |

The model run it reads reaches about 11 hours ahead, so one part of the day fits. "Tomorrow"
as a whole day needs the 48-hour point forecast (producer ask P13).

| Colour | When | In the code (`server/statusLights.js`) |
|---|---|---|
| Red | Gusts of **58 mph**, **4 inches** of new snow on the floor, or a wind chill of **−20 °F** | `FORECAST_GUST_RED_MPH`, `NEW_SNOW_RED_IN`, `COLD_RED_F` |
| Amber | Gusts of **40 mph**, **1 inch** of new snow on the floor, or a wind chill of **0 °F** | `FORECAST_GUST_AMBER_MPH`, `NEW_SNOW_AMBER_IN`, `COLD_AMBER_F` |
| Quiet | None of those in the forecast hours from now to the end of the named part of the day | `forecastLight` |
| Grey | No forecast; the newest run has fewer than 3 hours inside the named part of the day; or the file lacks the gusts, temperatures or snow depth needed to say that nothing is coming | `FORECAST_MIN_HOURS` |

- **Gusts and cold are read below 7,500 ft, new snow below 5,900 ft.** Higher ground is the
  roads light's job.
- **New snow is the rise in the model's snow depth**, not its precipitation amount. That
  amount was a total since the run began until 21 Nov 2026 and has been hourly since (producer
  ask P9); the rule was written before then and still reads the depth. Snow already on the
  ground does not count, and neither does melting.
- **Cold is the wind chill** (the National Weather Service formula), or the air temperature
  itself when the wind is under 3 mph: a still night in a cold pool is cold with no wind
  chill at all, and the tile then says "Temperature", not "Wind chill".
- **Fog is left out on purpose.** The model's visibility fell under a mile at a floor point in
  347 of 720 runs in the month before this was built, and our observation feed has no
  visibility to check it against. John's call: save fog for the aviation page.
- **The number in the words never crosses a threshold the colour did not.** Values are rounded
  for reading, but 3.8 inches of snow is amber and reads "3.5 in", not "4 in", and a quiet tile
  never names a gust of "40 mph".
- **Quiet is a claim that three things were looked at.** If the file cannot be read for one of
  them, the tile is grey and says which, unless something it *can* read is already amber or red.
- It is a model forecast for points along the highways, and "Why" says so, with the run's time
  and the hours it covers. It is not a warning: the National Weather Service issues those.

### Ozone

| Colour | When |
|---|---|
| Red | The outlook says **HIGH** risk for days 1–5 or days 6–10 |
| Amber | **SOME** or **MODERATE** |
| Quiet | **NO** or **LOW** |
| Grey | No outlook from this season in the last 5 days, or the outlook has no risk line |

- It reads only the two risk lines the forecasters write under "Day 1–5" and "Day 6–10". It
  never reads a model, Clyfar, or any generated text.
- An outlook lights the tile for **5 days** (`OUTLOOK_CURRENT_DAYS`), then the tile goes grey
  until the next outlook.
- The outlook pages show five risk colours; this tile folds them into red, amber and quiet so
  that all the lights speak one colour language.

### Roads now

Only the Basin's main routes count: **US-40** from Heber to Colorado, **US-191** from Helper to
Wyoming, and **SR-87**. Roads on the Wasatch Back or in Carbon County are on the roads page,
not here.

| Colour | When |
|---|---|
| Red | A main route is **closed**, **icy**, or **snow covered** |
| Amber | Slush, patchy snow, wet, snow falling, or traction devices required |
| Green | Every main route that is reporting is dry |
| Grey | UDOT's feed is down, or no main route has a report |

- **The roads page uses the same rule.** Both call `classifyUdotRoad` in
  `server/roadConditionRules.js`, so the homepage and `/roads` never disagree about a road.
- The light reads **UDOT's reports only**. The roads page also blends in a forecast and
  camera estimates; an estimate is not "now".
- **One closure is counted once** (#481). UDOT sends a closure as a traffic event and again on
  the road report of the closed stretch. An event on the same route, within about 5 km of
  that stretch (`SAME_CLOSURE_DEG`), is the same closure and is left out. On 4 Dec 2026 the
  tile said "Closed: US-191, and 1 more" for the one Indian Canyon closure.
- On the roads page, a UDOT report of a closure, ice, or snow covering a main route now stays
  red. Before 1.7.5 a forecast and a camera could average it down to "use caution".

### Precip next 6 h

Three rows, highest ground first:

| Row | Height | Example places |
|---|---|---|
| Passes | above 7,500 ft | Daniels Summit, Strawberry, Indian Canyon |
| Benches | 5,900 to 7,500 ft | Fruitland |
| Floor | below 5,900 ft | Vernal, Roosevelt, Duchesne, Myton |

Each row says **Snow**, **Rain**, **Mix** (rain and snow) or **Dry**, with "at times" when it is
only a small part of the six hours. The snowflake and rain-cloud symbols are the only icons
on the homepage, because here the symbol is the data.

- It is a **forecast**, from the HRRR model's precipitation type at 17 points along the
  highways, and "Why" says so. It is not a measurement.
- It shows the **kind** of precipitation, not how much. The amount in that file was a total
  since the model run began until 21 Nov 2026 and has been hourly since. Showing an amount is
  new work that needs thresholds from John, not a fix.
- If the newest forecast is too old to cover the next six hours, the tile says the forecast is
  unavailable.

## Temperature now, town by town

One line under the tiles: **Duchesne, Bluebell, Myton, Roosevelt, Fort Duchesne, Vernal, Ouray,
Rangely**, west to east, each with its air temperature in °F. It replaced three tiles for
Vernal airport alone (7 Dec 2026), which told a reader in Roosevelt nothing about where they
stood, and it is a third of their height.

- **Each town names the stations that can speak for it** (`HOME_TOWNS` in
  `public/js/config.js`), the one that reports most often first: an airport or a road sensor
  every few minutes, a DEQ or tribal monitor once an hour and about an hour late. The first
  with a current reading is shown; hover a town to see which station and when.
- **A reading older than 3 hours is not shown**, the same rule as the map. A town with no
  current reading is left out: no dash, and no stand-in from the next town.
- **The stamp gives the oldest and newest time on show** ("observed 12:12 to 1:12 PM MST"),
  because the stations do not report at the same minute.
- Humidity and wind left the header with the Vernal tiles. Each station's are in its popup on
  the map.

## What the map adds

The homepage map still shows ozone as coloured discs. Three things are laid over and under
them, kept apart from the ozone colours by shape: **a disc is ozone, a line or hatching is a
hazard, figures are ink.**

| On the map | What it is | Rule |
|---|---|---|
| A small number beside a station | Its air temperature, in the unit of the map's Metric / U.S. switch. The switch sets the site's one units choice (`public/js/units.js`), so it opens as the reader left it on `/roads` or `/live_aq`; a station's popup gives snow depth as one amount, in that unit | Every station on the map with a reading under 3 hours old. Labels never overlap a marker or each other: one with no free side is left off (`placeLabels`) |
| An arrow and a number | Wind speed, the arrow pointing the way the air is moving | Only from **10 mph** sustained (`MAP_WIND_MIN_MPH` in `public/js/homeMapLayers.js`): below that the map stays a map of temperature |
| A red or amber line along a road | A stretch UDOT reports as not dry, in the Roads light's colour | One line per stretch the Roads light lists, along the surveyed centreline (`public/reference/road-lines.json`) |
| A hatched area with a dashed edge | Where a National Weather Service alert applies, in the Weather light's colour | The alert's own polygon when the NWS drew one; otherwise the forecast zones and counties it names (`public/reference/nws-zones.json`, rebuilt by `scripts/build-nws-zones.py`) |

- **Only two lights have a place on the ground.** The ozone outlook is for the whole Basin and
  the forecast tile reads points along the highways: shading an area for either would be
  inventing one, so neither is drawn.
- **Wind that turned the Weather light amber by itself is not an area.** It was measured at
  one station, and that station's arrow shows it.
- **The map is framed on the Basin floor and cannot be moved**, so a hazard on Daniels Summit
  or Indian Canyon is mostly off its edge. The tile names it; `/roads` draws it.
- **A failed refresh takes the shapes down**, as it turns the tiles grey: the map does not
  keep a hazard it can no longer vouch for.
- The key under the map lists only what is drawn at the moment.

**What it costs.** No new request to anyone outside: the labels come from the observation file
the map already loads, and the shapes ride in the `/api/status-lights` answer the page already
fetches every 5 minutes. On 7 Dec 2026, with three stretches of US-191 red, that answer was
8.3 kB (2.8 kB gzipped) against 2.0 kB (0.9 kB) before; on a dry day with no alert it is
unchanged. The zone outlines are a 9 kB static file (2.7 kB gzipped), fetched only while an
alert that names a zone is out. The server reads the centreline file once, at the first request.

## For developers

**The split:** the server decides, the browser draws.

| Piece | File | Job |
|---|---|---|
| Rules | `server/statusLights.js` | Pure functions: data in, `{ level, line, detail }` out, plus `areas` on a red or amber Weather or Roads light. Every threshold is a named constant here; `LEVELS` is the five things a tile can say |
| Where | `server/hazardShapes.js` | Turns a road report or an alert into a shape for the map: `roadAreas`, `alertAreas`. Decides no colour |
| Road rule | `server/roadConditionRules.js` | `classifyUdotRoad`, `isMajorBasinRoute`; shared with `server/roadWeatherService.js` |
| Gathering | `server/routes/statusLights.js` | `GET /api/status-lights`. Reads each source on its own, so one failure greys one tile. Answer cached 60 s. The forecast tile's key is `ahead`; its `label` is the part of the day |
| NWS alerts | `server/nwsAlerts.js` | `ok` with a list, or `unavailable` with `alerts: null`; never an empty list on failure |
| Drawing | `public/js/homepage-lights.js` | Fetches the endpoint every 5 minutes; holds no thresholds; text goes in as text. `onStatusLights` hands each answer to the map |
| Town temperatures | `public/js/homepage-current.js`, `HOME_TOWNS` in `public/js/config.js` | Reads the newest observation file every 10 minutes |
| Map layers | `public/js/homeMapLayers.js` (rules), `public/js/index_map.js` (drawing), `public/css/home-map.css` | Labels, wind arrows, hazard shapes and the key. The level of a shape is the server's |
| Markup, styles | `views/index.html`, `public/css/status-lights.css` | Tiles start `data-level="grey"`. Colours are the `--status-*` tokens; quiet is `--status-quiet` (no fill) and `--status-quiet-line`. The forecast tile says "Coming up" until the server names it; the precipitation tile spans the row under the four lights. "Why" shares the last line of a light's words |

**Try it:**

```bash
curl -s https://www.basinwx.dev/api/status-lights | python3 -m json.tool
npm test -- --runInBand statusLights homepage roadMajorRoutes hazardShapes homeMapLayers
```

**Tests** (`npm test`):

- `server/__tests__/statusLights.test.js`: every light, every colour, grey included. The road
  and forecast fixtures in `server/__tests__/fixtures/` are real, from the first snow of the
  2026–27 season.
- `server/__tests__/statusLightsRoute.test.js`: one broken source greys one tile.
- `server/__tests__/roadMajorRoutes.test.js`: the roads page matches the light.
- `server/__tests__/homepage.test.js` and `public/js/__tests__/homepageLights.test.js`: the
  page starts grey, the browser adds no rule of its own, and the only icons are the
  precipitation types.
- `server/__tests__/hazardShapes.test.js`: where each light applies, and that the zone file
  holds exactly the codes that can colour the Weather light.
- `public/js/__tests__/homeMapLayers.test.js` and `homepageCurrent.test.js`: the labels, their
  placement, the wind threshold, what is drawn from an answer, and the town temperatures.

**To add a light:** write a pure rule in `server/statusLights.js` that returns grey when its
source is missing, add its tests first, add it to `buildStatusLights`, then add a tile to
`views/index.html`.

## Related issues

- #403 the status lights (this feature) · #404 the NWS alerts helper it reads
- #413 next-3-days and inversion lights (waiting on producer data). The forecast tile is the
  first step of the first: it covers hours, not days, until the 48-hour forecast flows
- #336 the roads work that made UDOT failures honest
- Producer asks that would improve it: gusts in our own observation feed (P8), and an hourly
  precipitation amount in the road forecast (`docs/NWP-PRODUCER-HANDOFF-nov20.md`)
