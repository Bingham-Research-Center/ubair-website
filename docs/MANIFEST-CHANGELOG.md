# Data Manifest Change Log

## Version 2.21.0 (2026-12-29)

The dev peak comparison accepts an optional `candidate` version alongside
the issuing `operational` version. The trigger follows the four UTC Clyfar
submissions. Delivery is conditional on a successful export and eligible
data. The monitor reports the file's age without a freshness deadline.
The original unversioned comparison remains readable.

## Version 2.20.0 (2026-12-29)

The dev ozone page reads one ad hoc file from the new
`forecasts.clyfar_peak_experiment` product. The file pairs three daily peak
comparisons with three prior station summaries. Its prefix is separate
from the seasonal pilot and every scheduled forecast. Only the dev host
receives it. Existing producers need no change.

## Version 2.19.1 (2026-12-29)

### Type: Patch - GEFS precipitation's late 18Z run, and freshness counts from a run's first arrival

No file, field or `frequency` changes, and nothing for a producer to do.
- **`gefs_precip`'s schedule says when its run is really ready.** It said the last file was on
  AWS 6 h 31 to 45 min after the run starts. That holds for the 00, 06 and 12Z runs (median
  6 h 31 min). The 18Z run's median is 7 h 03 min and its latest 8 h 07 min, and it was not
  complete at its 01:05Z slot on 41 of the 89 days from 1 Oct to 28 Dec 2026 (AWS's own file
  times, all 31 members' hour 384 with its index).
- **What that did:** at 11 of the 23 slots from 6 to 28 Dec the job sent the 12Z run again, and
  the 18Z run never came. The second send replaced the 12Z file's time on both boxes, so the
  19:05Z slots of 21 to 23 Dec looked empty. They were not: `.dev`'s log has the 12Z run at
  19:18Z, 19:18Z and 19:17Z.
- **brc-data-ops #41 (merged at 03:01Z on 29 Dec) makes the job wait** up to 75 min for its own
  run. Once CHPC's live tree has it, the 18Z file can come as late as about 02:35Z. The
  description holds before and after.
- **`/api/monitoring/freshness` counts from when a product's newest run first came,** not from
  when any file last came. `latestFile`, `ageMinutes` and `lastUpdate` are about that run. If
  something has come since that is not a newer run, `sentSince` gives its name and time.
- **Not the age of the run's stamp.** A run is hours old when it arrives, so against twice the
  interval the hourly HRRR products and Clyfar's would read stale most of the time, and CHPC's
  `cron/freshness_alert.py` would mail it.
- **One missed run still does not read stale,** by design (twice the interval). What this adds
  is a source that has stopped behind a job that has not.
- **After a restart** the first arrival is not known, and the newest file's time on disk stands
  in for it: a stuck product can then read stale later than it should, never sooner.

Checked by replaying `.dev`'s upload log from 10 to 29 Dec, minute by minute, through the old
code and the new (28 products). Two verdicts change: `nbm_airports` is stale for 59 minutes on
17 Dec, when the 00Z run was sent at three slots running, and `gefs_precip` for 5 minutes in
all, on 11, 13 and 24 Dec.

## Version 2.19.0 (2026-12-23)

### Type: Minor - a product can name the boxes it is sent to (`hosts`)

No file changes, and nothing for a producer to do. One new optional field on a product, and
one list beside it.
- **`monitoring.hosts` is `["basinwx.com", "basinwx.dev"]`:** the boxes this manifest describes.
- **`hosts` on a product names the boxes it is sent to.** A product without it is sent to
  both. Two have it, each `["basinwx.dev"]`: `clyfar_background_experiment` and
  `rrfs_surface_layers`.
- **On a box a product is not sent to, `/api/monitoring/freshness` says `elsewhere`**
  ("Sent to basinwx.dev only"), where it said `no_data`. `elsewhere` is not late:
  `scripts/probe.py` prints it as ok. A stray file of the product on that box has its age
  reported and is never judged.
- **The box is known by the name the request came by,** without `www.`. A request by any
  other name (loopback, a preview), and the status email, are judged as before.
- **On the box a product is sent to, nothing changes:** no file is still `no_data`, and a
  late one is still `stale`.
- **CHPC's `cron/freshness_alert.py` mails on `stale`, `no_data`, `missing` and `error`,** so
  it is quiet for `elsewhere`. When basinwx.com takes the release that carries this, it reads
  `clyfar_background_experiment` there as recovered, once.
- **Sending one of these to basinwx.com is still JRL's decision,** and now starts here: add
  the box to the product's `hosts`, then send.

Why: basinwx.com said `no_data` for the Clyfar experiment on every probe, and would have for
RRFS from its next release. A warning that is always on is not read.

## Version 2.18.1 (2026-12-22)

### Type: Patch - RRFS's surface layers take CHPC's installed schedule (P43)

No file or field changes. CHPC installed its two RRFS lines at 21:11Z on 22 Dec 2026
(brc-data-ops #35, with brc-tools #112), so `rrfs_surface_layers` is no longer `ad-hoc`.
- **`frequency` is `30 2,5,8,11,14,17,20,23 * * *` (UTC):** each 00/03/.../21Z run to hour 18,
  2 h 30 min after it starts. Freshness judges a 3-hour interval, so the product reads stale
  after 6 hours with no file.
- **The second line is in the schedule's description, not its frequency:**
  `45 3,9,15,21 * * *` sends the 00/06/12/18Z runs again to hour 84, under the same name. One
  cron expression cannot hold both lines, and the long runs fall between the first line's slots.
- **The job is `cron/run_rrfs_surface_submit.sh`,** which submits a Slurm job. 2.18.0 named
  `run_rrfs_surface_push.sh`, which was never scheduled and is gone.
- **The index lists three runs,** one of them always a long run, where HRRR's lists one.
- **Every surface-layers file is compact JSON now, HRRR's too.** From HRRR's 20Z run of 22 Dec
  (sent at 21:46Z) a run is 1.1 MB where it was 2.8 MB, with the same content. An RRFS run to
  hour 84 is 4.8 MB, and 0.78 MB gzipped on its way to a reader.
- **basinwx.dev only.** basinwx.com reports `no_data` for the product once its release carries
  this manifest, which is not "late". Sending there is JRL's decision.

The first files reached basinwx.dev on 22 Dec: the 18Z run to hour 84 at 21:49Z (4,779,301
bytes) and the 21Z run to hour 18 at 23:31Z (1,093,987 bytes), each with nine fields and no
nulls. The index then listed those two runs. In a browser at 390 and 1366 px the Forecasters
picker offered both, the long one as "to 84 h", and drew every layer of each to its last hour.

## Version 2.18.0 (2026-12-22)

### Type: Minor - RRFS's surface layers, for the weather map's Forecasters view on basinwx.dev (P43)

One new product, `rrfs_surface_layers` (`forecast_rrfs_surface_layers_YYYYMMDD_HHMMZ.json`, with
its index `forecast_rrfs_surface_layers_index.json`).
- **The file is the HRRR surface layers' file from RRFS v1:** the same fields, names, units and
  grid. RRFS's CONUS 3 km grid is HRRR's. brc-tools' exporter writes it with `--model rrfs`.
- **The accumulations mean what HRRR's do.** `snowfall_1h_mm` is a running total since the run
  began, written as 0 at hour 0, where RRFS sends no ASNOW. `rainfall_1h_mm` is hourly. This was
  checked against the GRIB index of the 2026-12-20 21Z run.
- **One run every 3 hours:** RRFS publishes hourly files only for its 00/03/.../21Z runs. The
  00/06/12/18Z runs come again to hour 84, under the same name (JRL, 2026-12-22), so
  `forecast_hours` goes to 84 here, against HRRR's 18. A long run is 4.8 MB as compact JSON;
  indented, as the exporter writes today, it is 12.2 MB, over the upload's 10 MB limit (P43).
- **Only the Forecasters view uses it,** through the map's run picker, labelled RRFS. It shows
  one model at a time and is never blended with HRRR. The picker asks for RRFS only in that
  view, and shows none until a file is on the box.
- **The schedule is `ad-hoc` until CHPC installs its job,** `run_rrfs_surface_push.sh`, which is
  pinned to basinwx.dev. The frequency then becomes the installed line. basinwx.com is JRL's
  decision.
- **Both boxes report `no_data` for the product until a file arrives.** basinwx.com keeps
  reporting it while nothing is sent there, as `clyfar_background_experiment` does. That is
  not "late".

The hand-run draft of 2026-11-21, which nothing read and which was deleted on 2026-12-18, had
the same name and shape.

## Version 2.17.0 (2026-12-20)

### Type: Minor - optional fields from Clyfar 1.2.0 for the run tree and three-hour sunshine (#634)

Four optional fields, all from Clyfar 1.2.0. A file without them reads as before, and the page
draws what it drew before. JRL opened the Forecasters view to them on both boxes on 20 Dec 2026
(`CLAUDE.md`, Pages).

| Product | Field | What it carries |
|---|---|---|
| `exceedance_probabilities` | `reporting_members` | How many members have a finite peak median on each forecast date |
| `clustering_summary` | `scenario_tree` | Two date-aligned trees of the runs (by category support and by peak ppb), with optional cuts into two to five branches beyond group 0. The existing cluster assignments are unchanged |
| `gefs_weather_percentiles` | `solar_3h` | Three-hour sunshine means on their own time grid (`p10`, `p50`, `p90`), estimated beyond hour 240 from each member's earlier daily pattern |
| `gefs_weather_members` (each member file) | `solar_3h` | The same three-hour grid for one member (`values`) |

The site checks each before use (`readTree` in `server/clyfarForecast.js`; `bundleMembers` in
`server/gefsWeather.js`; `gefsView` in `public/js/gefsCharts.js`) and ignores a field that
fails: wrong method or units, dates or times that do not match the run, or members that do not
add up. The website moves first: Clyfar sends these only once the release that reads them is on
both boxes.

## Version 2.16.0 (2026-12-18)

### Type: Minor - one ad hoc file for the Clyfar comparison on basinwx.dev (#618)

The [Clyfar comparison](features/CLYFAR-FORECAST-PAGE.md) adds one ad hoc
dev-only file under forecasts. Its prefix is `experiment_clyfar_background_`.
One file carries both sides so another live initialization cannot change
the reference. Operational products and schedules stay unchanged.

Numbered 2.16.0 at the merge: #626 took 2.14.0 and #627 took 2.15.0 first. basinwx.com
is sent no such file, so it reports nothing for the product, which is not "late".

## Version 2.15.0 (2026-12-18)

### Type: Minor - the observation feed's variable list matches what is sent (issue 241)

**Summary:** The manifest's list of observation variables had drifted from the feed in both
directions. Measured on basinwx.dev on 18 Dec 2026, over every twelfth `map_obs` file on disk
(5,580 files, 24 Apr to 18 Dec 2026):

| Variable | Units in the feed | Manifest before | In the feed |
|---|---|---|---|
| `wind_gust` | `m/s` | not declared | every file since `map_obs_20261121_0446Z.json` (29 stations in the 07:50Z file of 18 Dec) |
| `visibility` | `Statute miles` | not declared | every file since the same one (27 stations) |
| `relative_humidity` | none | declared, `%` | never |
| `precip_accum` | none | declared, `Millimeters` | never |

The other 15 declared variables were all in the feed, in the declared units.

### Changes Made

| Where | What |
|---|---|
| `observations.schema` `variable.enum` | `wind_gust` and `visibility` added; `relative_humidity` and `precip_accum` removed |
| `observations.validation.unitMapping` | `wind_gust`: `m/s`; `visibility`: `Statute miles`; the two removed |
| `observations.products.map_obs.notes` | new: since when the two are sent, that a gust row keeps its own `date_time`, and where relative humidity comes from |
| `docs/DATA-SCHEMA.md`, `docs/DATA-PIPELINE-OVERVIEW.md` | the variable names as the feed spells them (`PM_25_concentration`, not `pm25_concentration`), without `relative_humidity` |
| `CLAUDE.md` | "No file has the declared `relative_humidity`" loses "the declared" |

### Removed: two variables never sent

`relative_humidity` and `precip_accum` leave the list. CHPC's variable list (`obs_map_vrbls`
in brc-tools `brc_tools/utils/lookups.py`, read at `d3a1fef`) asks Synoptic for neither, and
neither was in any file measured. A page that coded against the manifest got a branch that
never ran (the sports page's heat index, issue 241). Relative humidity is derived in the
browser from `air_temp` and `dew_point_temperature` (`relativeHumidityFromDewPoint` in `public/js/met.js`).
No page reads `precip_accum`.

### Why MINOR

Two variables join a list and two that never arrived leave it, as `timeseries` left in 2.1.0.
Nothing a producer sends changes, and the app does not read the list: no upload is checked
against it (`CLAUDE.md`: "nothing enforces it"). The old `scripts/chpc_uploader.py` reads
`unitMapping` and only warns when a listed variable's units differ.

### For the producers

- **Nothing to do.** The feed already matches.
- **If either comes back:** add it here first, with its units, then send it (`CLAUDE.md`: a
  field is declared before the producer sends it).
- `obs_map_vrbls` asks Synoptic for more variables than the 17 that arrive (`snow_accum`,
  `PM_10_concentration`, `snow_water_equiv` and others). None was in any file measured. One
  that starts to arrive would be undeclared, as these two were for four weeks.

## Version 2.14.0 (2026-12-18)

### Type: Minor - Ffion's day notes on the Clyfar grid (`day_notes`, P42)

**Summary:** John wants the days the LLM forecast is concerned about marked on the Clyfar
page's all-runs grid (18 Dec 2026): that day's cell of that level framed in ink, a number
beside it, and a short note. `llm_forecast/1` gets an optional top-level field, `day_notes`,
which only `clyfar.summary` takes and only Ffion writes: up to three notes, each a day of the
Clyfar run named in `describes.clyfar`, one of the four levels, and one line of 25 words at most.

### Changes Made

| Where | What |
|---|---|
| `dataTypes.llm_forecasts.schema.properties.day_notes` | new, optional: `{ "clyfar.summary": [{ "date", "level", "note" }] }`, 1 to 3 notes |
| `dataTypes.llm_forecasts.notes` | the rules the upload checks beyond the schema |
| `version` | 2.13.1 → 2.14.0 |

### Why MINOR

A new optional field; a file without it is read as before. A site before 2.14.0 stores a file
that has it and ignores the field (its check does not look at unknown top-level fields), so no
older site misreads one. The usual order still holds: the release that checks and draws the
notes is on both boxes before Ffion sends any.

### What the upload checks

Beyond the schema, a file is refused whole, text included, when its day notes:

- belong to a placement that takes none (only `clyfar.summary`), or come from a persona other
  than the placement's (Ffion);
- number none or more than three, or come without `describes.clyfar`;
- give a `date` that is not a real day of the run: from the day before the UTC date of
  `describes.clyfar` (a run's first day is in Mountain time) to 16 days after;
- give a `level` other than `background`, `moderate`, `elevated` or `extreme`, or the same
  day and level twice;
- give a `note` that is empty, longer than one line, 200 characters or 25 words, or that calls
  a possibility a probability, a chance or a percentage (`probab`, `likel`, `chance`,
  `percent`, `%`), or any field beyond the three.

### What the site does with them

The Clyfar page frames each noted cell on its all-runs grid, numbers the notes in date order
(within a day, from the highest level), lists them under the grid as "LLM forecast" with the
disclaimer, and adds a day's notes to the pointer's sentence. It shows them only beside the
run they describe, and only while the file's text may be shown (`valid_until`, 12 h). A day
the grid no longer shows takes no number.

### For the producers (`brc-ffion`)

- Mirror the field and its checks in `contract/llm_forecast_1.json` and `ffion/checks.py`.
- Put each day's run count and mean possibility per level in the digest; a note names only
  facts the digest holds.
- **Ffion chooses the days** (John, 18 Dec 2026): up to three, or none, with no rule. The rule
  kept in reserve: `docs/features/CLYFAR-DAY-NOTES-FALLBACK.md`.
- Send nothing until this release is on both boxes.

## Version 2.13.1 (2026-12-18)

### Type: Patch - the 7-day ozone file has its schedule (P40)

**Summary:** CHPC built the `ozone_week` producer (brc-tools #111) and its wrapper and line
(brc-data-ops #25, backlog O33). The line was installed at 03:39Z on 18 Dec 2026 and its
first cron run reached basinwx.dev at 03:42Z; a run by hand had sent the first file at 02:54Z.
So `frequency` changes from `ad-hoc` to the installed line and the freshness check judges
the file, as 2.12.1 did for the aviation files.

### Changes Made

| Where | What |
|---|---|
| `observations.products.ozone_week.schedule.frequency` | `ad-hoc` → `42 * * * *` (UTC; CHPC's line is the same minute) |
| its description | where the line comes from; why :42 (the observation and airport jobs start at :40, the HRRR surface job at :45); `.dev` alone for now |
| the product's description | "from website 2.6.0" → "from the website release after v2.5.3": no release has that number yet |
| `lastUpdated` | 2026-12-18 (it had stayed at 9 Dec through 2.13.0) |

### Why PATCH

No field or file changes. An older site reads every product as before.

### For the producers

- `ozone_week` reads `stale` after two intervals: 2 hours with no file. A failed Synoptic
  request, or an answer with no reading at all, sends nothing.
- **basinwx.com gets no file yet.** CHPC's wrapper is pinned to `.dev`; the pin ends on John's
  go, once the release that reads the file is on basinwx.com. Until then that box reports
  `no_data` for the product, which is not "late".
- **Synoptic's QC flag stays unapplied (John, 18 Dec 2026),** as in `map_obs`, so the chart
  and the map's dots agree. brc-tools #111 asked; nothing changes at CHPC.

## Version 2.13.0 (2026-12-14)

### Type: Minor - a new file: each station's ozone for the last 7 days (P40)

**Summary:** John wants a 7-day ozone chart on /live_aq: a small trend in each ozone station's
popup, and below the map the hourly readings with the rolling 8-hour average. He chose CHPC as
the source (14 Dec 2026), not a series built on the boxes from `map_obs` files. Those files hold
each station's latest reading only, and Michael's count on #538 found 142 to 164 of 168 hours
per site. Synoptic's time series holds every hour it has. John's note: send the week once,
then add to it. So the producer keeps its own copy, asks Synoptic only for the last few hours
each run, and sends the whole window every time. The boxes keep no state.

### Changes Made

| Where | What |
|---|---|
| `dataTypes.observations.products.ozone_week` | new: `ozone_week_YYYYMMDD_HHMMZ.json`, one complete file a run, schedule `ad-hoc` until CHPC's line is installed |
| its schema | `product`, `generated_at`, `units.ozone` = `ppb`, `hours` (175 UTC hours, oldest first, none skipped), `stations[]` with `stid`, optional `name`, and `ozone` (one value per hour, or null) |

### Why MINOR

A new file. No field of an existing file changes. Until the page that reads it is on a box,
the file sits there unread. The schedule is `ad-hoc` so no box calls it late before it flows.
It turns into a cron expression when CHPC reports its installed line, as the aviation files
did (2.12.1).

**Order:** this manifest is on both boxes before CHPC sends to `.com`. The first files go to
`.dev` alone, as for every new product.

### Also in 2.13.0: nothing is expected under `images` (P39)

**Summary:** John retired Clyfar's ozone heatmap PNGs on 14 Dec 2026 (producer ask P39): 62 a
run (`heatmap_UB-dailymax_ozone_*` and `heatmap_UB-poss_ozone_*`, one each per member), about
19 MB a day to each box, and read by no page since 2.2.0, which draws the heatmaps from the
`possibility_heatmap` JSON. The meteograms stopped on 5 Dec (P20), so once Clyfar stops the
heatmaps nothing sends an image. `images` kept a six-hourly seasonal schedule: from 12 h after
the last PNG until the seven-day dormant rule, both boxes would have called it stale, and
CHPC's availability check (O14) would have mailed.

#### Changes Made

| Where | Before | After |
|---|---|---|
| `dataTypes.images.schedule` | `0 */6 * * *`, seasonal | `ad-hoc`, `automation: none`: freshness reports `unscheduled` at any age, as for `outlooks` |
| `dataTypes.images.description` | "Visualization images (maps, charts, satellite)" | says nothing is asked for, what stopped and when, and that no page reads them |
| `monitoring.expectedDataFlow.images` | every 6 hours, GEFS meteograms | nothing expected (P20, P39) |

#### Why this alone would be a patch

No field or file a page reads changes. The upload route still takes a PNG, and the old files
stay until the keep-window (#168). **Order:** this manifest is on both boxes before CHPC pulls
the clyfar change that stops the PNGs, so neither box calls `images` stale meanwhile.

## Version 2.12.4 (2026-12-12)

### Type: Patch - two descriptions brought in line with the producer and the site

**Summary:** `forecasts.products.nbm_airports` said NBS covers "6 to 72 h" and that the
producer sends "FHR 27 to 72". NBS's forecast hours follow the run hour, because its columns
are valid at 00, 03, ... UTC: FHR 06 to 72 for the 18Z run, 04 to 70 for the 23Z run
(brc-tools `brc_tools/nwp/nbm_text.py`, `parse_nbs(after_fhr=25)`). The exporter reads the
`FHR` row and sends the steps after NBH's last hour (f25) to the bulletin's end. Found in the
contract check of brc-tools #107 and #108 (handoff §4). And `road-forecast` said the site
reads only the first step of each station's series, which has not been true since the
forecast columns on `/roads` (#490 lists it).

### Changes Made

| Where | Before | After |
|---|---|---|
| `nbm_airports.description` | "the 3-hourly NBS (6 to 72 h, ...)" | "the hours after those, to 70 or 72 h" |
| `nbm_airports.notes[0]` | "send its FHR 27 to 72" | the forecast hours follow the run hour (two examples); read the `FHR` row; send the steps after f25 to the bulletin's end |
| `road-forecast` `stations[].forecasts.description` | "Website currently reads index 0 only" | the website reads the whole series: `/roads` (the steps nearest 1, 3, 6 and 12 h, `HRRRForecastModel.js`), the snow line and the homepage's road tile (issue 490) |

### Why PATCH

Wording only. No field, file or schedule changes, and the producers already send what the
new text says. `public/js/flightGuidance.js` reads `three_hourly.valid_times` as sent and
assumes no hours.

## Version 2.12.3 (2026-12-12)

### Type: Patch - a page reads GEFS precipitation

**Summary:** The weather page's Industry view now draws `forecasts.products.gefs_precip`
(producer ask P32): for each day, how many of the 31 runs have any rain or snow (0.01 in of
water or more), 1 in of snow or more and 4 in of snow or more, John's three of the file's five
amounts (12 Dec 2026). The product's description said nothing read it; it now says what does.

### Changes Made

| Where | Before | After |
|---|---|---|
| `forecasts.products.gefs_precip.description` | "Nothing on the website reads it yet" | names the page, the three amounts and that they are counts of runs |

### Why PATCH

No field, file or schedule changes. The page reads `daily.exceedance` (`variable`,
`comparison`, `threshold_in`, `share`, `members`), `daily.dates`, `start`, `end`, `windows` and
`windows_in_whole_day`, `area.max_elevation_m`, `area.grids` and `snow.ratio`, all already
declared. A producer that renames any of them breaks the chart: that would be a MAJOR.

## Version 2.12.2 (2026-12-09)

### Type: Patch - Clyfar's schedules in UTC

**Summary:** CHPC moved Clyfar's crontab line behind a wrapper (backlog O8): one line fires
at both Mountain hours and the wrapper submits only at 04, 10, 16 and 22 UTC. So Clyfar runs
at 04:15, 10:15, 16:15 and 22:15 UTC all year, and no longer an hour early from 14 March
under MDT. The eight schedules that named the Mountain-time line now state it in UTC.

### Changes Made

| Schedule | `frequency` | `timezone` |
|---|---|---|
| `llm_outlooks`, `forecasts` (the fallback), and the products `possibility_heatmap`, `exceedance_probabilities`, `percentile_scenarios`, `clustering_summary`, `gefs_weather_percentiles`, `gefs_weather_members` | `15 3,9,15,21 * * *` → `15 4,10,16,22 * * *` | `America/Denver` → `UTC` |

Each description now names the UTC times. Under MST these are the same instants as before.

### Why PATCH

No field or file changes, and the interval the freshness check uses stays at 360 minutes.

## Version 2.12.1 (2026-12-09)

### Type: Patch - the aviation files and GEFS precipitation have their schedules

**Summary:** CHPC's lines for the six aviation families are installed (producer asks P33 to
P37; CHPC backlog O22 to O27) and every one goes to both boxes since O27 went live at 14:41Z
on 9 Dec 2026. The GEFS precipitation job has run on its line since 6 Dec (P32). This is
P38: each product's `frequency` changes from `ad-hoc` to CHPC's installed line, in UTC, so
the freshness check judges it instead of reporting it `unscheduled`.

### Changes Made

| Product | `frequency` (UTC) | CHPC's line (Mountain) |
|---|---|---|
| `observations.products.airport_wx` | `*/10 * * * *` | `*/10 * * * *` |
| `forecasts.products.hrrr_k74v_crosswind`, `hrrr_k4v0_crosswind`, `hrrr_ku69_crosswind` | `55 * * * *` | `55 * * * *`, the KVEL job: one fetch, KVEL sent first |
| `forecasts.products.nbm_airports` | `25 * * * *` | `25 * * * *` |
| `forecasts.products.refs_airports` | `10 4,10,16,22 * * *` | `10 3,4,9,10,15,16,21,22 * * *`; the wrapper submits only at 04, 10, 16 and 22 UTC, so MST and MDT alike |
| `forecasts.products.gefs_precip` | `5 1,7,13,19 * * *` | `5 0,6,12,18 * * *` under MST (CHPC moves it an hour with the clocks, backlog O5) |

Each gains `"timezone": "UTC"` where it had none, and a description of where its line comes
from. The three crosswind files went to basinwx.dev only from 06:05Z by a separate job at
`5 * * * *`; that job and its line are gone since O27.

### Why PATCH

No field or file changes. An older site reads the products as before.

### For the producers

- A product reads `stale` after two intervals: 20 minutes for `airport_wx` (a failed or empty
  answer from the Aviation Weather Center sends nothing), 2 hours for the hourly files, 12
  hours for REFS and GEFS precipitation.
- The tests that pinned these products as `ad-hoc` or `unscheduled`
  (`server/__tests__/dataMonitorFreshness.test.js`) now expect each interval.

## Version 2.12.0 (2026-12-08)

### Type: Minor - four airports, flight categories and three forecasts for /aviation

**Summary:** John's calls of 8 Dec 2026 for the aviation page (website 2.5.0): four airports
(Vernal KVEL, Roosevelt K74V, Rangely K4V0, Duchesne KU69), the flight category each
reports, and the chance of a low ceiling or low visibility from three forecasts shown side by
side, never blended. Everything here is declared before any producer sends it.

### Changes Made

- **Added:** `forecasts.products.hrrr_k74v_crosswind`, `hrrr_k4v0_crosswind`,
  `hrrr_ku69_crosswind`: the KVEL crosswind file for the other three airports, same schema.
  Duchesne has four runway ends (17/35 and the dirt 08/26), north written as 360.
- **Added:** optional series `ceiling_ft_agl` and `visibility_sm` in every crosswind file:
  HRRR's ceiling above ground (feet; the string `"none"` for no ceiling, null for no number)
  and visibility (statute miles). Runs may reach 18 h.
- **Added:** `forecasts.products.nbm_airports` (`forecast_nbm_airports_YYYYMMDD_HHMMZ.json`):
  NBM's calibrated chances at the four airports from the NBH (hourly to 25 h, six thresholds)
  and NBS (3-hourly to 72 h, the IFR thresholds) station bulletins, in whole percent.
- **Added:** `forecasts.products.refs_airports` (`forecast_refs_airports_YYYYMMDD_HHMMZ.json`):
  how many REFS members of how many meet each threshold, four runs a day, f01 to f60 (14
  members to f42, 13 to f48, 12 to f53, 6 to f60). A count, never a chance. REFS packs its
  percentages to 0.5%, so a count is rounded to the nearest member when within 0.05 of it.
- **Changed:** `hrrr_kvel_crosswind`'s schema serves all four airports: `airport` takes the
  four ids, `runway_headings_deg` up to four ends, and only `wind_speed_kt` and `wind_dir_deg`
  are required by name (each heading's head and cross keys follow its pattern).
- **Added:** `observations.products`, with `map_obs` (the station feed, unchanged) and
  `airport_wx` (`airport_wx_YYYYMMDD_HHMMZ.json`): the four airports' newest METAR as
  written, its sky groups and a ceiling that can say `"none"`, a visibility that can say "10
  or more" or "less than" (M1/4SM), 12 hours of ceiling and visibility, and KVEL's TAF, from
  the Aviation Weather Center's keyless Data API.

### Checked against the real files first (8 Dec 2026)

HRRR `subh` has `HGT:cloud ceiling`, `HGT:surface` and `VIS:surface` at every 15-minute step
to f18, and leaves a point with no ceiling out of the message (a bitmap, never a fill value).
REFS `prob` has exactly the six thresholds, ceilings above ground. The NBH and NBS bulletins
hold all four airports and mark a missing value `-99`, with no version anywhere. AWC's METAR
JSON gives `obsTime` in Unix seconds, `visib` as a number or `"10+"`, and `clouds` in feet
above ground. The evidence is `docs/AVIATION-FEEDS-FINDINGS-dec08.md`.

### Why MINOR

New files and new optional fields; nothing an older site reads changes. An older site ignores
the new series and never asks for the new files.

### The thresholds, one set for every source

`cig_mvfr` ceiling at or below 3,000 ft, `cig_ifr` below 1,000, `cig_lifr` below 500;
`vis_mvfr` visibility at or below 5 SM, `vis_ifr` below 3, `vis_lifr` below 1 (AIM 7-1-7).
NBM's MVC, IFC, LIC, MVV, IFV and LIV are exactly these. REFS's MVFR pair is strict (below
3,000 ft, below 5 mi), and the page says so.

### "none" is not null

A ceiling of `"none"` is a reported or modelled sky with no broken, overcast or obscured
layer; `null` is no number. The page draws the first as no ceiling and the second as not known
(grey). The station feed has no way to say "none", which is why `airport_wx` exists.

### The order it is done in (the website moves first)

1. Website 2.5.0, which reads every file here, on basinwx.dev.
2. The producers send to basinwx.dev only (brc-tools `WISHLIST-TASKS.md`, the aviation
   section; cron lines in brc-data-ops). Each part of the page appears as its file arrives.
3. Website 2.5.0 on basinwx.com; then the producers add basinwx.com. Until then `.com` lists
   the files as undeclared and draws nothing from them.
4. Each product's `frequency` here, once its cron line is sent back.

## Version 2.11.3 (2026-12-08)

### Type: Patch - the tropopause file goes to basinwx.com too

**Summary:** John decided on 8 Dec 2026 that basinwx.com takes
`aircraft_tropopause_kvel_*` as well as basinwx.dev. The file, its schema and its schedule do
not change; the manifest's notes on who sends it, and where, do.

### Changes Made

- **Changed:** `aircraft.producers`: `UPLOAD_ALLOWED_HOSTS` lists `brc-adsb-hub` on both
  boxes, not on basinwx.dev alone.
- **Changed:** `aircraft.products.tropopause_kvel.schedule.description`: each analysis goes
  to basinwx.dev and then to basinwx.com (`brc-adsb-buffer` #3).

### Why PATCH

No field or file changes.

### The order it was done in (the website moves first)

1. basinwx.com runs v2.4.0, the release whose `/aviation` reads the file. An older release
   accepts the file and shows nothing.
2. Prod's `.env` gets `UPLOAD_ALLOWED_HOSTS=.chpc.utah.edu,brc-adsb-hub`, as root, read at the
   restart of that deploy. Without it the hub is refused with a 403.
3. The hub pulls `brc-adsb-buffer` #3: its sender posts to `www.basinwx.dev`, then
   `www.basinwx.com`, and tries each whatever the other answered.

### For the producers

- Nothing changes in the file. The hub's log has one line a host for each analysis.
- **This decision is for this product.** A further `aircraft` product is declared here first,
  starts on basinwx.dev alone, and reaches basinwx.com on John's decision.

## Version 2.11.2 (2026-12-08)

### Type: Patch - the tropopause file has a schedule

**Summary:** the ADS-B hub sent its first `aircraft_tropopause_kvel_*` file to basinwx.dev
at 05:00Z on 8 Dec 2026 (the 00Z analysis, by hand), and its cron now sends each analysis
once `upper.sh` has succeeded (`brc-adsb-buffer` #2). The product's `frequency` changes from
`ad-hoc` to a six-hourly cron expression, so the freshness check judges it.

### Changes Made

- **Changed:** `aircraft.products.tropopause_kvel.schedule.frequency`: `ad-hoc` →
  `30 0,6,12,18 * * *`. The hub's own lines are `0 1`, `25 6`, `30 12` and `30 18` (UTC),
  which no single expression holds. This one has the same six-hour interval, and the interval
  is all the freshness check reads. The schedule's description gives the four real times.
- **Changed:** `aircraft.producers`: the hub sends `x-client-hostname: brc-adsb-hub`, which
  `UPLOAD_ALLOWED_HOSTS` lists on basinwx.dev only.

### Why PATCH

No field or file changes. An older site reads the product as `unscheduled`, as before.

### For the producers

- Nothing changes for the hub. A product reads `stale` only after two intervals (12 hours),
  so one missed analysis still reads `fresh`. Checking each expected analysis by name would
  change the monitor for every six-hourly product, not this one alone; it is not done here.
- Sending to basinwx.com is John's decision. Prod's `.env` does not list `brc-adsb-hub`, so it
  also needs a change there as root and a restart.

## Version 2.11.1 (2026-12-08)

### Type: Patch - when Rhiannon's aviation summary is shown

**Summary:** the Forecasters view of `/aviation` gets a block for the expert tier of
`aviation.summary`, which Rhiannon writes. The page shows it only beside the runway run it
describes. No field is new: `describes.hrrr` was already allowed. What is new is that the
site reads it.

### Changes Made

- **Changed:** the description of `llm_forecasts` `describes`: the `rhiannon` tier of
  `aviation.summary` is shown only while `describes.hrrr` is the `init_time` of the
  `forecast_hrrr_kvel_crosswind_*` run the page is drawing. A text with no `hrrr`, or with
  another run's, is not shown there.

### Why PATCH

A rule about display, for a tier no file has yet filled. Every file sent before is still
valid, and Ffion's tiers are judged as before.

### For the producers

- **Rhiannon:** set `describes.hrrr` to the `init_time` of the crosswind file the text was
  written from, as that file gives it (`2026-12-08T02:00:00Z`; `2026-12-08T02:00Z` reads the
  same). The runway run changes every hour, so a text is on show for about an hour unless a
  new one follows each run.
- **Not before the release that reads it is on basinwx.dev,** and the first file goes to
  `.dev` only. An older site ignores the tier: it has no block for it.
- Nothing changes for Ffion.

## Version 2.11.0 (2026-12-08)

### Type: Minor - the daily ozone discussion, a second PDF in `llm_outlooks`

**Summary:** `llm_outlooks` gets a second file: `LLM-DISCUSSION-YYYYMMDD_1200Z.pdf`, Ffion's
daily ozone discussion for the 12Z run. `/forecast_air_quality` links the newest one in its
Forecasters view only; the outlook link every view has is unchanged. The page no longer lists
the folder to find either file: it asks `GET /api/latest/llm_outlooks?prefix=<name>&ext=.pdf`,
which now takes an ending (`.json` when none is given).

### Changes Made

- **Added:** `llm_outlooks.filename.discussion`: the pattern, an example and the rule that
  only a name ending `_1200Z.pdf` is linked.
- **Changed:** the description and notes of `llm_outlooks`, which described the old way of
  choosing the link (list the folder, sort every `.pdf` name, take the last).
- **Noted:** the `.md` sent beside each outlook PDF is read by no page.

### Why MINOR

A new file in a dataType the server already accepts. No file sent before is affected.

### For the producers

- **Not before v2.4.0 is on basinwx.dev; basinwx.com can follow at any time.** An older site
  is safe: it links the last `.pdf` name in text order, and "LLM-DISCUSSION" sorts before
  "LLM-OUTLOOK", so the discussion cannot take the outlook's link. It is simply not linked
  there until that box has the release.
- One file a day, stamped `_1200Z`, sent to `/api/upload/llm_outlooks` as the outlook is. A
  discussion stamped with another hour is linked nowhere and hides the link while it is the
  newest.
- Nothing changes for the outlook.

## Version 2.10.0 (2026-12-07)

### Type: Minor - the first aircraft product: the tropopause over Vernal

**Summary:** `aircraft` gets its first product, `tropopause_kvel`: the hexes of the ADS-B
hub's tropopause figure as numbers, with GFS's tropopause beside them and, for each six-hourly
analysis, which of six measured ingredients of a tropopause fold were present. The Forecasters
view of `/aviation` draws it in the browser (`public/js/tropopause.js`,
`docs/features/AVIATION-PAGE.md`). The schema is written from a real file, the analysis of
2026-12-07 18Z, made by `adsb_buffer/ops/website.py` in `brc-adsb-buffer`; that file is the
test fixture.

### Changes Made

- **Added:** `aircraft.products.tropopause_kvel`:
  `aircraft_tropopause_kvel_YYYYMMDD_HHMMZ.json`, one file an analysis (00, 06, 12 and 18Z),
  about 6.4 KB. Its notes carry what a reader must know: a hex's value is the probability
  that the tropopause is there, not the probability of a fold; null is no data, never zero;
  the two outer rows are not heights; heights are pressure altitude.
- **The file carries no grade and no sentence about a fold,** on purpose (John, 7 Dec 2026).
  It lists which ingredients were present and, in `lit`, the hexes the producer's own rule
  lights. The website holds no threshold and writes no "low", "moderate" or "high".
- **Its `frequency` is `ad-hoc`,** as `gefs_precip`'s was: no job sends it yet. With a cron
  line, a file sent by hand would read "stale" from its first missed cycle.
- **Changed:** `aircraft`'s description, schedule note and notes, which said no page read the
  dataType and no schema was pinned.

### Why MINOR

A new product in a dataType the server already accepts. No file sent before is affected, and
an older site ignores the file.

### For the producers

- **The website moves first, and this file goes to basinwx.dev only.** The hub sends it once
  the release that reads it is on `.dev`, and to `.com` only if John says so: with no file
  there, that part of the page is not shown.
- The hub's hostname (its `x-client-hostname`) must be in `UPLOAD_ALLOWED_HOSTS` in the dev
  box's `.env`, and the hub needs the dev box's upload key.
- When the hub's job has a cron line, send it to the website: a patch sets the product's
  `frequency`, and the freshness check then judges it.

## Version 2.9.0 (2026-12-05)

### Type: Minor - Clyfar's ozone files as they arrive, now that a page reads them

**Summary:** `/forecast_air_quality` draws Clyfar's forecast from its JSON in place of its
PNGs. The page reads three products the manifest already declared, so their schemas are
brought in line with the files as sent (the 06Z run of 2026-12-05, Clyfar v1.0.7). No
producer changes anything.

### Changes Made

- **Changed:** `possibility_heatmap`, `percentile_scenarios` and `exceedance_probabilities`:
  a value may be `null`. Every file has a first date with no value: the day before the run,
  of which the run holds too few hours for a daily maximum.
- **Added:** `possibility_heatmap.metadata.num_missing` and `missing_dates`, as delivered. The
  site reads the nulls, not these fields.
- **Added:** notes on `possibility_heatmap`: a possibility is not a probability (a day's four
  values need not add to 1); null is not zero; and the four categories are Clyfar v1's fuzzy
  sets of the day's peak ozone, which no file carries. The site holds a copy (`CLYFAR_SETS` in
  `public/js/clyfarModel.js`) to draw its legend diagram.

### Why MINOR

New optional fields and a wider value type. Every file sent before is still valid.

### For the producers

Nothing to do. Clyfar is frozen and the page uses only what is already sent. Once the release
that carries the new page is on **both** boxes, the 31 `heatmap_UB-dailymax_ozone_*` PNGs a
run sends are read by no page (the 31 `heatmap_UB-poss_ozone_*` never were): stopping them is
a new ask, to be made then and not before.

## Version 2.8.0 (2026-12-05)

### Type: Minor - GEFS precipitation for the Basin floor declared; the towns and the 48-hour file as they now arrive

**Summary:** one new product, `gefs_precip`: precipitation and snowfall from each of the 31
GEFS members, with the share of members at or over a few amounts each day (ask P32). It is
declared from the one real file on basinwx.dev. Nothing reads it yet. The rest records what
the producers did on 5 Dec once website 2.1.0 was on both boxes.

### Changes Made

- **Added:** `forecasts.products.gefs_precip`: `forecast_gefs_precip_YYYYMMDD_HHMMZ.json`, one
  file a GEFS run, about 36 KB. The schema is written from
  `forecast_gefs_precip_20261204_1800Z.json` (brc-tools PR #101 at `9c2c6cf`), and that file
  passes it. The notes carry what a reader must know: a valid time is the end of its six-hour
  window; a day runs 06 to 06 UTC and the first day is a part day; a share is a count of
  members, not a calibrated probability; the run is often one ahead of Clyfar's GEFS files.
- **Its `frequency` is `ad-hoc`,** on purpose: no job sends it. With a cron line, the hand-sent
  file on `.dev` would read "stale" from its first missed cycle. It reads `unscheduled` on
  `.dev` and `no_data` on `.com` until the job runs.
- **Changed:** `hrrr_waypoints` description and notes: the four off-highway towns are in the
  file from the 17Z run of 2026-12-05, on both boxes (ask P31).
- **Changed:** `hrrr_points48` schedule description: scheduled by the producer on 2026-12-05.
  The first file, the 18Z run, reached both boxes at 20:12Z and the page drew it (ask P13).

### Why MINOR

One new product. Every file sent before it is still valid and reads as it did.

### For the producers

`forecast_gefs_precip_*` can be scheduled, to both hosts, once basinwx.dev reports manifest
2.8.0 at `/api/health`. No release has to be on either box first: no page reads the file, and
a site without this entry accepts it and lists it as "not in the manifest", which is not a
fault. basinwx.com has the entry with website 2.1.1.

Nothing in the file needs to change. When the job has a cron line, send it to the website: a
patch puts it in `frequency`, and only then does the freshness check call a missed run
late. A change to a key, a unit, a threshold or the day's hours is declared here first.

## Version 2.7.1 (2026-12-05)

### Type: Patch - The 48-hour point file is read; no schema change

**Summary:** website 2.1.0 reads `hrrr_points48`. Nothing about the file changes.

### Changes Made

- **Changed:** `forecasts.products.hrrr_points48.description` and notes: `GET
  /api/weather-forecast/towns` serves the newest hourly run and, after its last hour, this
  run's later hours (`server/pointRuns.js`). The page marks the join and names both runs. A
  run older than 15 hours is not used.
- **Added, as a note:** the join is by station id and by variable, so a station missing from
  this file, or a unit spelled differently from the hourly file's, is a gap on the chart.

### Why PATCH

Descriptions only.

### For the producers

The 48-hour file can be scheduled once a site that reads it is deployed. A box that does not
have the reader yet ignores the file: nothing breaks if it arrives early.

## Version 2.7.0 (2026-12-05)

### Type: Minor - A `route` on each town-forecast point; the 48-hour point file declared; what the map file now carries

**Summary:** the town forecast file may mark each point with the route it is on, so towns off
US-40 can be sent without being drawn into the side view's line along the highway. The rest
records what the producers changed on 5 Dec: hourly map runs, four more map fields, and
"Jensen" by name.

### Changes Made

- **Added:** `forecasts.products.hrrr_waypoints` stations may carry `route`: `us40` or
  `off_highway`. A station with none is read as `us40`. The website offers an off-highway
  town in the place picker and draws its chart; the side view "Across the Basin" leaves it
  out (`public/js/weatherPlaces.js`, `basinProfile.js`, `routeStrip.js`).
- **Added:** `forecasts.products.hrrr_points48`:
  `forecast_hrrr_points48_us40_dense_YYYYMMDD_HHMMZ.json`, the town forecast out to 48 hours
  from the 00, 06, 12 and 18Z runs, in the hourly file's own schema (ask P13). **Declared, not
  yet read:** no page changes until a reader ships, and the producer has not scheduled it.
- **Changed:** `reference_stid` may be null for a point with no station near it, as it already
  could by type; the description now says what the page does then.
- **Changed:** `optionalFields.fields.wind_gust_10m_ms.meaning`: the gust at the valid time
  (HRRR `GUST:surface`), not the strongest of the hour before. The producer sends the former;
  the map's note says the same.
- **Changed:** the `hrrr_surface_layers` schedule and notes: one run an hour since the send of
  2026-12-05 02:45Z (ask P11), each with `wind_gust_10m_ms`, `snow_depth_mm`,
  `cloud_cover_pct` and `rh_2m_pct` (ask P12), 2.8 MB a run.
- **Changed:** `hrrr_waypoints` notes: `split_mountain` is named "Jensen" at source (ask P30);
  `little_red_fox` is to leave the file; `elevation_m` of an off-highway point is the place's
  own height.

### Why MINOR

One new optional field and one new product. Every file sent before them is still valid and
reads as it did.

### For the producers

The off-highway towns can go into the `us40_dense` file once a release that reads `route` is
on **both** boxes: a box without it draws every station in the file into the line along
US-40. `scripts/probe.py` says which version each box serves; the reader is in website 2.1.0.

The 48-hour file can be built to this entry now. Do not schedule it until the website says
its reader is live: until then nothing reads it, and the freshness check will list the
product as `no_data`, which is not "late".

## Version 2.6.1 (2026-12-04)

### Type: Patch - The GEFS percentiles and members are read by a page; no schema change

**Summary:** `/forecast_weather` draws the GEFS ensemble itself from website 2.1.0, so the two
GEFS weather products are no longer "sent but unread". Nothing a producer sends changes.

### Changes Made

- **Changed:** `forecasts.products.gefs_weather_percentiles.description` says what reads it
  (`public/js/gefsCharts.js`, through `GET /api/weather-forecast/gefs`) and that a run older
  than 30 hours is not shown.
- **Changed:** `forecasts.products.gefs_weather_members`: `sentButUnread` is removed and
  `fieldsRead` added. The Forecasters view draws each member as a line behind the band.
- **Not changed:** the `images` meteogram PNGs are still declared. The website stops reading
  them in 2.1.0; the producers can stop sending them once that release is on basinwx.com
  (producer ask P20).

### Why PATCH

Descriptions only. No name, field, unit or schedule changes, and no producer has to act.

## Version 2.6.0 (2026-12-01)

### Type: Minor - An ozone outlook is checked against its template at upload; no outlook issued last season is refused

**Summary:** `outlooks` now describes the template the forecasters have written to since
December 2025, in place of a two-line template nobody used, and the upload route enforces it
(website 2.0.0, `public/js/outlookTemplate.js`). It is the second dataType checked at upload,
after `llm_forecasts`.

### Changes Made

- **Changed:** `dataTypes.outlooks.description`, `filename` and `validation` state the rules
  the route applies to a `.md` sent to `outlooks`: the name `outlook_YYYYMMDD_HHMM.md` in
  Mountain time, an `Issued:` line that says the same minute, the three `### Day a–b`
  headings, one risk line and one confidence line under each, no leftover `[PLACEHOLDER]`, no
  raw HTML and no code fence. A file that breaks one is answered 400 with every reason listed, and brc-tools
  prints that answer.
- **Changed:** `dataTypes.outlooks.template` points at the one template
  (`buildOutlookDraft()` in `public/js/outlookTemplate.js`, written out by
  `scripts/new-outlook.cjs`). The old value, `# Uintah Basin Air Quality Outlook\n## Valid:
  {date}`, matched no outlook ever issued.
- **Changed:** `schedule.timezone` to `America/Denver`: the filename's stamp is Mountain time
  (website 1.6.x, `public/js/outlookSeasons.js`).
- **Removed from the repo:** `public/api/static/outlooks/template-2024-2025.md` and
  `template-2025-2026.md`, two older copies of the template that disagreed with the script.

### Why MINOR

Nothing a forecaster sends today is refused: the check was run over the eleven outlooks issued
since 1 December 2025 (the ten of the 2025–26 season and the 12 November 2026 test), as
published on basinwx.com, and all pass. What is refused now was never meant to go live: a
draft, a half-filled template, a name that is not an outlook's, or a name whose stamp
disagrees with the outlook's own `Issued:` line.

### What it costs

- **A push from CHPC that used to succeed quietly can now fail loudly**, with the reasons in
  the answer. `--skip-validation` in brc-tools' `push_outlook.py` skips only brc-tools' own
  warnings; the site's check cannot be skipped.
- **Until `ops` carries website 2.0.0, only `.dev` checks.** `.com` is the primary in
  `BASINWX_API_URLS`, so a malformed outlook would still land there and be refused by the
  mirror. Check with `node scripts/new-outlook.cjs --validate` before pushing, as the SOP says.

## Version 2.5.0 (2026-11-21)

### Type: Minor - The wind frame and a producer stamp may be sent; the surface layers are hourly; Clyfar's three undeclared families are declared

**Summary:** Answers the three asks in CHPC's reply of 21 Nov (website #430; since folded into
`docs/NWP-PRODUCER-HANDOFF-nov20.md` §10): P26,
P11 and P28. Every key added is optional, and no file the producers send today is refused or
read differently.

### Changes Made

- **Added (P26):** `forecasts.products.hrrr_surface_layers.schema.properties.variables` now
  describes its entries. `wind_u_10m_ms` and `wind_v_10m_ms` may carry `"frame": "earth"`, with
  the labels CHPC proposed, "Eastward wind (10 m, earth-relative)" and "Northward wind (10 m,
  earth-relative)". The map reads only `units`, which stays `m/s`. A file without `frame` was
  made before this and says nothing.
- **Added (P26):** a top-level `provenance` block. A JSON product whose file is an object may
  carry `"producer": {"repo", "commit", "ops"}`; `ops` is `"brc-data-ops@<sha>"` for a crontab
  run and `null` for a hand run. **Not in `observations` or `metadata`:** their files are bare
  lists, and giving them a top-level key would be a MAJOR change. The crontab log and
  `push_receipts.jsonl` already date those uploads.
- **Changed (P11):** `hrrr_surface_layers` to `45 * * * *`, one run an hour, the newest only,
  with its index (`filesPerProduct` 4 → 2). The minute is the producer's to choose; only the
  interval is judged.
- **Added (P28):** three products in `forecasts`, on Clyfar's schedule and `seasonal`:
  `clustering_summary` (read by the air-quality forecast page; `fieldsRead` lists what it
  uses), `gefs_weather_percentiles` (read by nothing yet; P4 will) and `gefs_weather_members`
  (`sentButUnread: true`). The members are matched by `forecast_gefs_weather_clyfar{NNN}_`, so
  that they never claim the percentiles file. `totalFilesPerRun` 64 → 96, as counted on `.dev`.
  Checked against the 20 Nov 18Z and 21 Nov 00Z files on `.dev`: no file breaks its schema.

### Why MINOR

Every new key is optional, and nothing reads `frame` or `producer` yet. The new products
describe files that already arrive. The schedule change makes nothing a producer sends today
invalid.

### Order of the change, and what it costs

- **Before the crontab moves:** until brc-data-ops changes its surface line (O2), bundles still
  come every six hours. A box running 2.5.0 (`.dev`) then reads `hrrr_surface_layers` stale for
  about four hours in every six. That is a monitoring line only: no page or status light reads
  it. It ends with the crontab change.
- **Disk and traffic:** one run is 1.47 MB (mean of 84 runs since 14 Nov). An hour's run instead
  of three every six hours is 24 a day against 12: about 34 MB a day per box instead of 17, or
  1 GB a month. `scripts/prune-static.js` keeps 30 days of `forecast_hrrr_*` once its `--apply`
  is scheduled (#168). It means 48 uploads a day against 16, and an upload is milliseconds since
  website 1.7.9.
- **The page:** the index lists one run, and the weather page's run selector offers that one.

### Still not declared

`forecast_rrfs_surface_layers_*`, the hand-run RRFS draft on `.dev`: a product entry comes with
the page that draws it.

## Version 2.4.0 (2026-11-21)

### Type: Minor - Cadences corrected to the crontab, a schedule for every product; nothing a producer sends changes

**Summary:** The declared schedules now say what the crontab on notchpeak1 does (read there on
2026-11-21, brc-tools' reply to open ask A4), and each product in `forecasts` has its own, so
that website 1.7.9 can judge freshness product by product. Answers A4 and A11.

### Changes Made

- **Changed:** `observations` to `*/5 * * * *` (was `*/10`; the cron has always been every 5).
- **Changed:** `road-forecast` to `20 * * * *` (was `ad-hoc (proof-of-concept)`, which the
  monitor read as hourly by accident). A11.
- **Changed:** `forecasts.products.hrrr_surface_layers` to `45 0,6,12,18 * * *` (was
  `0 * * * *`, which it never was).
- **Changed:** `forecasts` and `llm_outlooks` to Clyfar's line, `15 3,9,15,21 * * *`
  (`forecasts` said `30 3,9,15,21`; `llm_outlooks` said `ad-hoc`).
- **Added:** a `schedule` on `possibility_heatmap`, `exceedance_probabilities` and
  `percentile_scenarios`, which had none.
- **Added:** `schedule.seasonal: true` on everything the Clyfar job sends (`images`,
  `llm_outlooks`, the three Clyfar products). A seasonal product that has sent nothing for
  7 days reads `dormant`, not `stale`.
- **Added:** `monitoring.freshness`, which states the rules: twice the interval; `ad-hoc` is
  never judged; products are judged one by one; the crontab runs in Mountain time.
- **Changed:** `metadata` description (on change, at least every 6 hours, since brc-tools #76)
  and the surface-layers `notes`: the snowfall total no longer drops to zero (#77) and the wind
  components are relative to true north (#78), both checked against the files.

### Why MINOR

Nothing a producer sends changes. `seasonal` is a new optional key that only the website's
freshness check reads. A schedule here is a description of the crontab, and the crontab is
unchanged.

### Still not declared

Three families arrive in `forecasts` with no product entry: `forecast_gefs_weather_clyfar*`,
`forecast_gefs_weather_percentiles_*` and `forecast_clustering_summary_*` (the last is read by
the air-quality forecast page). `/api/monitoring/freshness` lists them under `undeclared`.

## Version 2.3.0 (2026-11-20)

### Type: Minor - One product documented, optional fields named; nothing a producer sends changes

**Summary:** Gives the HRRR waypoints product the entry it never had, and names the fields the
weather map will draw when the surface layers carry them. Website 1.7.7 is the first version
that reads them.

### Changes Made

- **Added:** `forecasts.products.hrrr_waypoints`. The town table has read
  `forecast_hrrr_waypoints_us40_dense_*` since website 1.7.6 with no entry here. The schema is
  what the website reads; `variablesRead` gives each variable's unit, and
  `variablesSentButUnread` lists the two it ignores.
- **Added:** `forecasts.products.hrrr_surface_layers.optionalFields`: `wind_gust_10m_ms`,
  `snow_depth_mm`, `cloud_cover_pct` and `rh_2m_pct`, each with its unit. The map draws one as
  soon as a run carries it (`public/js/mapLayers.js`). `namesReserved` holds five more names
  agreed for later.
- **Added:** `notes` on the surface layers: the snowfall field is a running total (P10), the
  runs arrive three at a time every six hours rather than hourly, and the direction the wind
  components are measured from is not stated (P17).

### Why MINOR

Additive. No existing field, unit, filename or schedule changes, and CHPC needs no change to
keep uploading. The new fields are optional: a run without them validates as before.

### Declared cadence is still wrong for two products

The surface layers' schedule says hourly and the waypoints entry gives the measured time, but
`/api/monitoring/freshness` reads only the dataType's own schedule (`forecasts`, four times a
day), so neither affects the monitor. The surface-layers schedule is left as declared until
the producer moves it to hourly (handoff ask P11); the note says what happens today.

## Version 2.2.0 (2026-11-20)

### Type: Minor - Two new dataTypes, no change to an existing one

**Summary:** Adds `llm_forecasts` (tiered LLM forecast text, schema `llm_forecast/1`) and
`aircraft` (products from the ADS-B hub), and rewrites `globalValidation.originValidation` to
describe a host allowlist instead of a hard-coded CHPC suffix. Website 1.7.3 is the first
version that accepts and checks them (issue #402).

### Changes Made

- **Added:** `dataTypes.llm_forecasts`: a JSON Schema, the placement table (which persona
  writes which tier, and to what word budget), the personas' cadence and stale times, and the
  filename rule. `public/js/llmForecast.js` holds the same rules as code, and
  `public/js/__tests__/llmForecast.test.js` fails if the two disagree.
- **Added:** `dataTypes.aircraft`, with no schema yet. No page reads it; each product gets a
  schema here before one does.
- **Changed:** `globalValidation.originValidation` now describes `UPLOAD_ALLOWED_HOSTS`
  (`.chpc.utah.edu` by default) and says plainly that the hostname is a filter and the API
  key is the authentication.
- **Added:** `monitoring.expectedDataFlow` lines for both.
- **Server:** the upload route now answers 400 for a dataType that is not in the manifest's
  list. It used to store anything under the name it was given (noted under 2.1.0 below).

### Why MINOR

Additive: no existing dataType, field, unit or filename changes, and CHPC needs no change to
keep uploading. `/api/monitoring/freshness` will list both new dataTypes as `missing` until
their producers start, which is true.

### Server-side validation is new, and only for `llm_forecasts`

The manifest has never been enforced by the server (`CLAUDE.md`). `llm_forecasts` is the
exception: it is prose shown to the public on both boxes, so a file that breaks the contract
is refused with every reason listed. Three of those rules cannot be written in JSON Schema
and are listed in the entry's `notes`.

## Version 2.1.1 (2026-09-28)

### Type: Patch - Monitoring cadence correction, no schema change

**Summary:** `dataTypes.images.schedule` said every 30 minutes (`*/30 * * * *`). What
actually lands is one batch of five GEFS meteograms (wind, temp, solar, snow, MSLP) per
6-hourly cycle, about 9.5 h after 00/06/12/18Z. The monitor flags stale at twice the
declared interval, so the box reported `images` stale 73 minutes after a normal upload,
on every cycle, and the alert carried no information.

### Changes Made

- **Changed:** `dataTypes.images.schedule.frequency` `*/30 * * * *` -> `0 */6 * * *`, with a
  description that names the product and the lag.
- **Changed:** `monitoring.expectedDataFlow.images` to match.
- **Added:** a test in `server/__tests__/dataMonitorFreshness.test.js` that loads the real
  manifest and checks a 7 h gap reads fresh and a 13 h gap reads stale.
- **Docs:** the "every 30 min" line in `docs/DATA-PIPELINE-OVERVIEW.md` and in the two CHPC
  deployment guides since deleted from the tree (2026-09-28; last present at `b6dbddf`).

### Why the interval is 6 h and not 6 h + 9.5 h

Freshness is the newest file's age, and stale means older than 2x the interval. With 6 h
that is 12 h: exactly one missed cycle. Folding the 9.5 h upload lag into the interval
would push the threshold past 30 h and hide four missed cycles in a row, which is what
happened 2026-09-26 to 09-27 (Clyfar's `submit_gefs_plots.sh` hung on a Herbie download
with no timeout; 19 of 114 runs since 08-31 failed the same way, fixed on the Clyfar side).

### What is still wrong in `dataTypes.images`

`filename.pattern`, `filename.example` and `validation.imageTypes` still describe
satellite/radar imagery. The files are `meteogram_UB-repr_<var>_<YYYYMMDD-HHMM>_GEFS.png`.
Left for the producer side (brc-tools/Clyfar) to correct as the contract-holder.

## Version 2.1.0 (2026-08-27)

### Type: Minor - Removal of a never-implemented declaration

**Summary:** Removes `dataTypes.timeseries`. It was declared with an hourly schedule
(`0 * * * *`) from the manifest's first version and **has never been uploaded to either
host, once, ever** — so `/api/monitoring/freshness` carried a permanently false
"missing" for it.

### Changes Made

- **Removed:** `dataTypes.timeseries` (endpoint `/api/upload/timeseries`, schema for
  `{station_id, variable, units, data[]}`).
- **Removed:** `monitoring.expectedDataFlow.timeseries`.
- **Removed:** `'timeseries'` from `dataTypeMap` in `server/routes/dataUpload.js`.
- **Corrected:** `forecasts.products.hrrr_kvel_crosswind.schedule.description` no longer
  says "cron pending install on CHPC" — it was installed on notchpeak1 on 2026-08-27,
  and the first file landed on both hosts the same day.

### Why MINOR rather than MAJOR

`docs/MANIFEST-GUIDE.md` reserves MAJOR for changes that break a producer or consumer.
Nothing can break here:

- **No producer has ever targeted it.** Every brc-tools exporter uses
  `DEFAULT_UPLOAD_BUCKET = "forecasts"`, including the waypoint and KVEL crosswind
  exporters. There is no code path anywhere that posts to `/api/upload/timeseries`.
- **No consumer reads it.** The frontend takes station time series live from Synoptic
  via `/api/synoptic/timeseries` (`public/js/api.js`, `server/routes/synopticAPI.js`),
  which is unaffected. `WEBSITE-BRCTOOLS-HANDOFF-aug13.md` recorded this at the time:
  *"not needed — frontend uses live /api/synoptic/timeseries"*.

The upload route still accepts an unknown `:dataType` (`dataTypeMap[dataType] || dataType`),
so even a stray post would be stored rather than rejected. Removing the declaration only
stops the monitor expecting data that was never coming.

### If it comes back

Re-add under a MINOR bump, with a producer landing in the same release. A declared
dataType with no producer is a standing false alarm, which is what this removes.

---
## Version 2.0.0 (2026-08-14)

### Type: Major - Contract Correction

**Summary:** First declaration of `dataTypes.forecasts.products.hrrr_kvel_crosswind` —
the HRRR sub-hourly runway head/crosswind forecast for KVEL (Vernal Regional) — under
the corrected KVEL 17/35 contract (FAA redesignation: true headings 179/359, series keys
`headwind_kt_179`/`crosswind_kt_179` and `headwind_kt_359`/`crosswind_kt_359`).

### Changes Made

- **Added:** `dataTypes.forecasts.products.hrrr_kvel_crosswind` — filename pattern
  `forecast_hrrr_kvel_crosswind_YYYYMMDD_HHMMZ.json`, hourly schedule (`55 * * * *`),
  full payload schema keyed off the top-level `runway_headings_deg` array. Rides the
  existing `forecasts` endpoint; no upload-route change.
- **Counters:** `validation.filesPerProduct` gains `"hrrr_kvel_crosswind": 1`;
  `totalFilesPerRun` 63 → 64.

### Why MAJOR

The previously *documented* (never published) contract — `WEBSITE-BRCTOOLS-HANDOFF-apr27.md`
§DATATYPE 2, since deleted — used `*_kt_160`/`*_kt_340` series keys, so the field-name rule
in `docs/MANIFEST-GUIDE.md` applies. 2.0.0 is also the coordination signal promised in
brc-tools PR #59 / tag v0.1.1 (the producer, which released first on 2026-08-13). Zero
KVEL files have ever been uploaded to `.com` or `.dev`, so no data migration is needed.

---

## Version 1.2.0 (2026-08-13)

### Type: Minor - Additive

**Summary:** Documented the `llm_outlooks` dataType, which the upload route has accepted
since launch and which is live on basinwx.com (462 PDFs), but which the manifest never
declared.

### Changes Made

- **Added:** `dataTypes.llm_outlooks` — endpoint `/api/upload/llm_outlooks`, format `pdf`,
  filename pattern `LLM-OUTLOOK-YYYYMMDD_HHMMZ.pdf`, ad-hoc schedule.
- **Effect:** `scripts/chpc_uploader.py` can now push this dataType (it validates
  `--data-type` against the manifest), and `server/monitoring/dataMonitor.js` now reports
  its freshness.

**Backwards compatible.** No existing dataType changed; no producer needs updating.

### Not logged at the time

`1.1.0` added `dataTypes["road-forecast"]` (PR #190, 2026-04-28) without a changelog entry.
Recorded here for the audit trail.

---

## Version 1.0.1 (2025-11-04)

### Type: Patch - Production Alignment

**Summary:** Updated manifest to match actual production data format.

### Changes Made

#### Variable Names Updated
- **Changed:** `"ozone"` → `"ozone_concentration"`
- **Changed:** `"pm25"` → `"PM_25_concentration"`

#### Variables Added (from production data)
- `soil_temp` - Soil temperature (19 occurrences in production)
- `sea_level_pressure` - Sea level pressure (17 occurrences)
- `altimeter` - Altimeter setting (17 occurrences)
- `NOx_concentration` - Nitrogen oxide concentration (1 occurrence)
- `ceiling` - Cloud ceiling height (2 occurrences)
- `outgoing_radiation_sw` - Outgoing shortwave radiation (2 occurrences)

#### Unit Mappings Updated (ASCII format)
- **Changed:** `"ozone": "ppb"` → `"ozone_concentration": "ppb"`
- **Changed:** `"pm25": "µg/m³"` → `"PM_25_concentration": "ug/m3"` (ASCII)
- **Changed:** `"solar_radiation": "W/m²"` → `"solar_radiation": "W/m**2"` (ASCII)
- **Changed:** `"pressure": "mb"` → `"pressure": "Pascals"`
- **Added:** `"soil_temp": "Celsius"`
- **Added:** `"sea_level_pressure": "Pascals"`
- **Added:** `"altimeter": "Pascals"`
- **Added:** `"NOx_concentration": "ppb"`
- **Added:** `"ceiling": "Meters"`
- **Added:** `"outgoing_radiation_sw": "W/m**2"`

### Impact

**Frontend:** No changes required - frontend already works with this format.

**CHPC Scripts:** No changes required - production data already uses these variable names.

**Server Validation:** Now correctly validates production data without warnings.

### Testing

Validated against production files:
- ✓ `map_obs_20250731_0228Z.json` - 295 observations across 46 stations
- ✓ `map_obs_meta_20250731_0228Z.json` - 46 station metadata records

### Migration Notes

**None required** - This update aligns the manifest with existing production behavior. No code changes needed.

### Notes

- Variables `relative_humidity` and `precip_accum` remain in manifest but do not appear in current production data
- Station `CLN` missing required variables (`wind_direction`, `wind_speed`) but only generates warning, not error

---

## Version 1.0.0 (2025-11-03)

### Type: Initial Release

**Summary:** Initial manifest-driven data pipeline implementation.

### Features
- Defined 5 data types: observations, metadata, timeseries, outlooks, images
- JSON Schema validation for all data types
- Transfer schedules and frequency specifications
- Authentication and security rules
- Monitoring and alerting thresholds
- Change management processes

### Components
- `DATA_MANIFEST.json` - Manifest file
- `scripts/chpc_uploader.py` - CHPC upload script with validation
- `server/routes/dataUpload.js` - Enhanced server-side validation
- `server/monitoring/dataMonitor.js` - Monitoring service
- Comprehensive documentation suite

---

**Semantic Versioning:**
- **MAJOR.MINOR.PATCH** format
- **MAJOR:** Breaking changes requiring code updates
- **MINOR:** New features, backward compatible
- **PATCH:** Bug fixes, documentation updates, alignment changes
