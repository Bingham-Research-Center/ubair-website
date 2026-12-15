// Joining two HRRR point runs for the weather page's town views.
//
// The town forecast file arrives every hour and reaches 18 hours ahead. Four runs a day (00,
// 06, 12 and 18Z) reach 48 hours, and the producer sends those as a second file in the same
// schema (`forecast_hrrr_points48_us40_dense_*`, producer ask P13). The page draws one chart:
// the newest hourly run for as far as it goes, then the long run's later hours after it.
//
// The newest run always wins: no hour the hourly run covers is taken from the long one. The
// answer says where the join is and which run the later hours come from (`extended`), so the
// page can mark it. Nothing is averaged, shifted or filled in.
//
// Pure: nothing here reads a file.

export const LONG_RUN_PREFIX = 'forecast_hrrr_points48_us40_dense_';

// A long run older than this is left off, and the chart ends where the hourly run does. A
// long run normally lands about 2 h after it starts and is replaced 6 h later, so it is at
// most about 8 h old when read; 15 h rides out one missed cycle. John's number to change.
export const LONG_RUN_MAX_AGE_HOURS = 15;

const HOUR_MS = 60 * 60 * 1000;
const numberOrNull = (value) => (Number.isFinite(value) ? value : null);

/**
 * The hourly run with the long run's later hours added after its last one:
 * `{ forecast, extended }`.
 *
 * `extended` is null, and `forecast` is the hourly run itself, untouched, unless the long run
 * is the same model, started no more than LONG_RUN_MAX_AGE_HOURS before `now` (and not after
 * it), and has hours later than the hourly run's last. Otherwise `extended` is
 * `{ from, init_time, hours }`: the first added time, the long run's start, and how many hours
 * were added; the same object is on `forecast.extended`.
 *
 * Places are the hourly run's, matched by id. A place the long run does not carry, and a
 * variable whose unit the two runs state differently, get nulls for the added hours: a gap,
 * never a number in the wrong unit.
 */
export function joinRuns(hourly, long, now) {
    const alone = { forecast: hourly, extended: null };
    const times = Array.isArray(hourly?.valid_times) ? hourly.valid_times : null;
    if (!times || times.length === 0 || !Array.isArray(hourly.stations)) return alone;
    if (!long || !Array.isArray(long.valid_times) || !Array.isArray(long.stations)) return alone;
    if (typeof hourly.model !== 'string' || long.model !== hourly.model) return alone;

    const longInit = Date.parse(long.init_time);
    if (!Number.isFinite(longInit) || longInit > now || now - longInit > LONG_RUN_MAX_AGE_HOURS * HOUR_MS) return alone;

    const last = Math.max(...times.map((time) => Date.parse(time)).filter(Number.isFinite));
    if (!Number.isFinite(last)) return alone;
    const tail = long.valid_times
        .map((time, index) => ({ time, index, ms: Date.parse(time) }))
        .filter((entry) => Number.isFinite(entry.ms) && entry.ms > last);
    if (tail.length === 0) return alone;

    const sameUnit = (variable) => {
        const unit = hourly.variables?.[variable]?.units;
        return typeof unit === 'string' && long.variables?.[variable]?.units === unit;
    };
    const longById = new Map(long.stations.filter((station) => typeof station?.id === 'string').map((station) => [station.id, station]));

    const stations = hourly.stations.map((station) => {
        if (!station?.forecasts || typeof station.forecasts !== 'object') return station;
        const later = longById.get(station.id)?.forecasts;
        const forecasts = {};
        for (const [variable, series] of Object.entries(station.forecasts)) {
            if (!Array.isArray(series)) {
                forecasts[variable] = series;
                continue;
            }
            // The hourly series, made as long as its times, then the long run's later values.
            const own = times.map((_, i) => (i < series.length ? series[i] : null));
            const more = sameUnit(variable) && Array.isArray(later?.[variable]) ? later[variable] : null;
            forecasts[variable] = [...own, ...tail.map((entry) => (more ? numberOrNull(more[entry.index]) : null))];
        }
        return { ...station, forecasts };
    });

    const extended = { from: tail[0].time, init_time: long.init_time, hours: tail.length };
    return {
        forecast: { ...hourly, valid_times: [...times, ...tail.map((entry) => entry.time)], stations, extended },
        extended,
    };
}
