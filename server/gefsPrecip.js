// GEFS rain and snow for the weather page: on each day of the next two weeks, how many of the
// 31 model runs have at least a set amount, for the Basin floor (producer ask P32; the manifest's
// forecasts.products.gefs_precip).
//
// The producer (brc-tools on CHPC) sends one file a GEFS run, four times a day, about seven
// hours after the run starts:
//   forecast_gefs_precip_<stamp>.json   six-hourly and daily totals for each member, and the
//                                       share of members at or over five amounts each day
//
// The page shows three of the five amounts (John, 12 Dec 2026): any rain or snow (0.01 in of
// water or more), 1 in of snow or more, and 4 in of snow or more. 0.1 and 0.4 in of water are
// left out: the file makes snow from water at a fixed ten to one, so in winter they repeat the
// two snow rows day for day.
//
// A count of runs is never called a probability or a chance (the manifest's notes): the page
// says "9 of 31 runs".
//
// Pure: nothing here reads a file. server/routes/weatherForecast.js does the reading.

export const PRECIP_PREFIX = 'forecast_gefs_precip_';
const STAMP_RE = /^forecast_gefs_precip_(\d{8}_\d{4}Z)\.json$/;

/** John's three amounts (12 Dec 2026), in the order the page stacks them. Changed only with him. */
export const PRECIP_ROWS = Object.freeze([
    Object.freeze({ key: 'any', variable: 'precip_mm', thresholdIn: 0.01, kind: 'liquid' }),
    Object.freeze({ key: 'snow1', variable: 'snowfall_cm', thresholdIn: 1, kind: 'snow' }),
    Object.freeze({ key: 'snow4', variable: 'snowfall_cm', thresholdIn: 4, kind: 'snow' }),
]);

export const PRECIP_MESSAGES = Object.freeze({
    none: 'No GEFS rain and snow forecast has been received.',
    stale: 'The newest GEFS rain and snow forecast is too old to show.',
    future: 'The newest GEFS rain and snow forecast is dated in the future, so it is not shown.',
    unreadable: 'The GEFS rain and snow forecast could not be read.',
});

/** The time stamp in a file's name, "20261211_1800Z", or null. */
export function precipStamp(filename) {
    return STAMP_RE.exec(String(filename ?? ''))?.[1] ?? null;
}

const sameAmount = (a, b) => Number.isFinite(a) && Math.abs(a - b) < 1e-9;

/**
 * Where the area the Basin value is taken over changes, or null: the producer uses the finer
 * GEFS grid to +240 h and the coarser one after, so the floor is nine cells, then three.
 * `{ hour, before: { cells, elevationM }, after: { cells, elevationM } }`.
 */
function areaChange(grids) {
    const usable = Object.values(grids && typeof grids === 'object' ? grids : {})
        .filter((grid) => Array.isArray(grid?.forecast_hours) && Number.isFinite(grid.forecast_hours[0]) && Number.isInteger(grid.count))
        .sort((a, b) => a.forecast_hours[0] - b.forecast_hours[0]);
    if (usable.length < 2 || !Number.isFinite(usable[0].forecast_hours[1])) return null;
    const cellsOf = (grid) => ({ cells: grid.count, elevationM: Number.isFinite(grid.mean_elevation_m) ? grid.mean_elevation_m : null });
    return { hour: usable[0].forecast_hours[1], before: cellsOf(usable[0]), after: cellsOf(usable[1]) };
}

/**
 * What the page draws from one file, or null when the file carries none of it:
 *
 *   { members, missing, maxElevationM, snowRatio, areaChange,
 *     days: [{ date, start, end, windows, whole }],
 *     rows: [{ key, kind, thresholdIn, counts, of }] }
 *
 * `counts[i]` is how many runs had at least the row's amount on day `i`, and `of[i]` how many
 * runs had a value that day; both are null where the file has no number. A count is the file's
 * share times its members, which gives back the whole number the producer counted (its shares
 * keep three decimals; one run in 31 is 0.032). A row the file does not carry is left out,
 * never filled in. `whole` is false for the first day when the run starts part-way through it.
 */
export function precipCounts(doc) {
    const daily = doc?.daily;
    if (!daily || !Array.isArray(daily.dates) || !Array.isArray(daily.exceedance)) return null;
    const length = daily.dates.length;
    const listOf = (value) => (Array.isArray(value) && value.length === length ? value : null);
    const start = listOf(daily.start);
    const end = listOf(daily.end);
    if (length === 0 || !start || !end) return null;
    const windows = listOf(daily.windows) ?? Array(length).fill(null);
    const wholeDay = Number.isInteger(daily.windows_in_whole_day) ? daily.windows_in_whole_day : 4;

    const rows = [];
    for (const row of PRECIP_ROWS) {
        const entry = daily.exceedance.find((candidate) => candidate?.variable === row.variable
            && candidate.comparison === '>=' && sameAmount(candidate.threshold_in, row.thresholdIn));
        const share = listOf(entry?.share);
        const members = listOf(entry?.members);
        if (!share || !members) continue;
        const counts = share.map((value, i) => (Number.isFinite(value) && Number.isInteger(members[i]) && members[i] > 0
            ? Math.round(value * members[i]) : null));
        rows.push({ key: row.key, kind: row.kind, thresholdIn: row.thresholdIn, counts, of: counts.map((count, i) => (count === null ? null : members[i])) });
    }
    if (rows.length === 0) return null;

    return {
        members: Array.isArray(doc.members) ? doc.members.length : null,
        missing: Array.isArray(doc.members_missing) ? doc.members_missing.length : 0,
        maxElevationM: Number.isFinite(doc.area?.max_elevation_m) ? doc.area.max_elevation_m : null,
        snowRatio: Number.isFinite(doc.snow?.ratio) ? doc.snow.ratio : null,
        areaChange: areaChange(doc.area?.grids),
        days: daily.dates.map((date, i) => ({ date, start: start[i], end: end[i], windows: windows[i], whole: windows[i] === wholeDay })),
        rows,
    };
}
