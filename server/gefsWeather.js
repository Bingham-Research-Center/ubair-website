// The GEFS ensemble for the weather page: which run to show, whether it is fresh enough to
// show at all, and the 31 member files folded into one answer.
//
// The producer (Clyfar, on CHPC) sends, four times a day while its ozone job runs:
//   forecast_gefs_weather_percentiles_<stamp>.json    p10, p50 and p90 of five variables
//   forecast_gefs_weather_clyfarNNN_<stamp>.json      one file per member, NNN = 000 to 030
// for one Basin-representative point, 16 days ahead. A run reaches the box about 11 hours
// after it starts.
//
// Pure: nothing here reads a file. server/routes/weatherForecast.js does the reading.

/** A run older than this is not shown: the page says the charts are unavailable instead. */
export const GEFS_STALE_AFTER_HOURS = 30;
export const GEFS_MEMBER_COUNT = 31;
export const PERCENTILES_PREFIX = 'forecast_gefs_weather_percentiles_';

const HOUR = 60 * 60 * 1000;
// A clock a little ahead of ours is not a run from the future.
const FUTURE_SLACK_MS = HOUR;
const STAMP_RE = /^forecast_gefs_weather_percentiles_(\d{8}_\d{4}Z)\.json$/;

export const GEFS_MESSAGES = Object.freeze({
    none: 'No GEFS ensemble forecast has been received.',
    stale: 'The newest GEFS ensemble forecast is too old to show.',
    future: 'The newest GEFS ensemble forecast is dated in the future, so it is not shown.',
    unreadable: 'The GEFS ensemble forecast could not be read.',
});

/** The time stamp in a percentiles file's name, "20261204_0600Z", or null. */
export function runStamp(filename) {
    return STAMP_RE.exec(String(filename ?? ''))?.[1] ?? null;
}

/**
 * Whether a run that started at `initMs` may be shown at `now`:
 * `{ status: 'ok' }` or `{ status: 'unavailable', reason: 'none' | 'stale' | 'future' }`.
 *
 * Normal age is 11 to 17 hours (a run arrives about 11 hours in, and the next six hours
 * later). Thirty hours rides out two missed cycles; past that the chart would be showing days
 * that have largely gone by, as if they were a forecast.
 */
export function gefsState(initMs, now) {
    if (!Number.isFinite(initMs)) return { status: 'unavailable', reason: 'none' };
    if (initMs > now + FUTURE_SLACK_MS) return { status: 'unavailable', reason: 'future' };
    if (now - initMs > GEFS_STALE_AFTER_HOURS * HOUR) return { status: 'unavailable', reason: 'stale' };
    return { status: 'ok' };
}

/** The member files of the run stamped `stamp`: clyfar000 to clyfar030. */
export function memberNames(stamp, count = GEFS_MEMBER_COUNT) {
    return Array.from({ length: count }, (_, i) => `forecast_gefs_weather_clyfar${String(i).padStart(3, '0')}_${stamp}.json`);
}

const sameTimes = (a, b) => Array.isArray(a) && Array.isArray(b) && a.length === b.length && a.every((time, i) => time === b[i]);

/**
 * The member files of one run as one answer:
 * `{ times, variables, members, series: { <variable>: [[...], ...] } }`, one list per member
 * in the order of `members`, or null when no file can be used.
 *
 * `docs` is one parsed file per member, or null for a file that is missing or unreadable. A
 * member is left out, never patched, when its file is absent, is from another run than
 * `init`, or does not share the first member's times. A value a member lacks stays null.
 */
export function bundleMembers(docs, init) {
    const usable = (Array.isArray(docs) ? docs : []).filter((doc) => doc?.metadata?.init_datetime === init
        && typeof doc.metadata.member === 'string' && Array.isArray(doc.forecast_times) && doc.weather && typeof doc.weather === 'object');
    if (usable.length === 0) return null;
    const times = usable[0].forecast_times;
    const kept = usable.filter((doc) => sameTimes(doc.forecast_times, times));
    const variables = usable[0].metadata.variables && typeof usable[0].metadata.variables === 'object' ? usable[0].metadata.variables : {};
    const series = {};
    for (const variable of Object.keys(variables)) {
        series[variable] = kept.map((doc) => {
            const values = Array.isArray(doc.weather[variable]) ? doc.weather[variable] : [];
            return times.map((_, i) => (Number.isFinite(values[i]) ? values[i] : null));
        });
    }
    const answer = { times, variables, members: kept.map((doc) => doc.metadata.member), series };
    const grid = kept[0].solar_3h?.forecast_times;
    if (Array.isArray(grid) && kept.every(({ solar_3h: sun }) => sun?.method === 'paired_3h_v1'
        && sun.units === 'W/m²' && sameTimes(grid, sun.forecast_times)
        && Array.isArray(sun.values) && sun.values.length === grid.length)) {
        answer.solar3h = { times: grid, values: kept.map((doc) => doc.solar_3h.values) };
    }
    return answer;
}
