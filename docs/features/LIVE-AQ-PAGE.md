# Live AQ Page

`/live_aq`: every air-quality station on one map, each marker coloured by its latest ozone
reading, and below the map each ozone station's last 7 days. This doc holds the page's rules
of John's, what each part costs, and where the code is. **John's calls are his to change.**

## What a reader sees

| Part | What it shows | Source |
|---|---|---|
| Markers | One per station ID, coloured by the EPA's 8-hour ozone bands applied to the latest hourly reading (a guide, not an AQI) | newest `map_obs_*` |
| Popup | The station's name and time, then at most three rows: ozone with its band, other pollutants on one line, weather on one line. A station on the same spot is one more row | newest `map_obs_*` |
| Trend in the popup | A 48 × 16 px line: the station's 8-hour average over the week, on its own scale. A button: it opens the chart below on that station | newest `ozone_week_*` |
| Ozone, the last 7 days | A panel docked under the map: one station at a time, ‹ and › to step, the hourly readings as dots and the 8-hour average as a line over the EPA bands, a pointer readout, and a closed table of each day's highest reading and average | newest `ozone_week_*` |

The trend and the panel do not show until an `ozone_week_*` file is on the box. CHPC sends one
an hour at :42 to basinwx.dev since 18 Dec 2026 (manifest 2.13.1); basinwx.com has none until
John's go, so the page there shows neither.

## John's calls (14 Dec 2026)

- **The 7-day series comes from CHPC** (P40, `NWP-PRODUCER-HANDOFF-nov20.md` §13), not from the
  boxes' own `map_obs` files. Those hold each station's latest reading only, and Michael's count
  on #538 found 142 to 164 of 168 hours per site. His note: send the week once, then add to it.
  So the producer keeps its own copy and sends the whole window each run. The boxes keep no state.
- **No QC flag is applied to the series** (18 Dec 2026, CHPC's question on brc-tools #111):
  Synoptic's flag is not applied to `map_obs` either, so the chart and the map's dots agree.
- **The 8-hour average is the mean of the hours with a reading among the 8 ending at each hour**,
  however many that is. EPA's rule wants 6 of the 8, so every average says how many hours it
  stands on, in the readout and in the table, and the page says the rule under the chart.
- **The EPA's 8-hour ozone bands sit behind the lines, faint**: the map's own colours
  (`--aqi-*` through `.aq-status`), at a tenth of their strength. The 8-hour average is what the
  bands are for.
- **The trimmed popup is on both maps**, homepage and Live AQ, so they stay alike. Fewer rows keep
  a popup short, so the map does not jump to make room for it.
- **The trend is on Live AQ only.** The homepage popup has none.
- **The chart is hand-built SVG** through `chartStack.js`, as on `/forecast_weather` and
  `/aviation`: a pointer reads one hour in words; no zoom, no Plotly; the table behind a
  closed disclosure.

## Layout

The page is a fixed, full-screen map with scrolling turned off, and its controls are pinned to
the window. So the chart is not in the page's flow under the map. It is a panel docked to the
bottom, above the footer:

- **Shut:** a bar. The map ends on its top edge.
- **Open:** the panel takes up to the screen less 9 rem (7 rem on a phone), and the map shrinks
  to sit on it. `liveAqWeek.js` keeps `--aq-week-h` and `--aq-footer-h` on `<body>`, and the
  map's height in `live_aq.css` subtracts both through `--aq-map-cut`. That keeps the
  `!important` count where it was.
- **What moves with it:** the legend, the logo and Leaflet's bottom controls move up by the
  panel's height. On a phone while it is open, the logo goes, the menu's arrow waits at the
  map's foot, and opening the panel from a popup closes that popup.

## What it costs

Measured 14 Dec 2026 on the dev box, with a file built from `.dev`'s own `map_obs` files (11
stations, 157 to 164 of 175 hours each):

| | |
|---|---|
| The file | 16 kB, 2.8 kB gzipped; one request for its name and one for the file per page load, again every 5 minutes with the map, and the file only when its name has changed |
| Read it (parse and check) | 0.2 ms |
| Every station's series and trend, for the popups | 1.0 ms |
| One station's week and daily table | 0.6 ms |
| The box | nothing: it serves a static file |

**Popup height, Ouray** (ozone, NOx and weather), measured in Chromium. At 1366 px: 182 px
before, 152 px trimmed, and 155 px with the trend. At 390 px: 182 px before, 152 px trimmed, and
179 px with the trend, because the trend wraps the ozone row on a narrow popup.

## Code map

| File | What |
|---|---|
| `public/js/ozoneWeek.js` | Pure: read the file, the rolling average, a station's week, the chart's top, the trend's path, the daily table, station order. Tested in `__tests__/ozoneWeek.test.js` |
| `public/js/liveAqWeek.js` | The panel: loading, drawing (`chartStack.js`), stepping, the readout, the layout variables |
| `public/js/map.js` | Live AQ's map: passes each popup its trend, opens the panel from a trend |
| `public/js/mapUtils.js` | The popup both maps build (`createStationPopup`, its `trend` option) |
| `public/css/live_aq.css`, `public/css/map.css` | The panel and chart; the popup and its trend |
| `views/live_aq.html` | The panel's markup |
| `DATA_MANIFEST.json` | `observations.products.ozone_week` (P40), from 2.13.0; hourly at :42 from 2.13.1 |
