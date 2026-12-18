// Each air-quality station's ozone for the last 7 days, and the rolling 8-hour average worked
// out from it. The file is CHPC's `ozone_week_*.json` (P40, DATA_MANIFEST.json
// observations.products.ozone_week): 175 UTC hours, each station's hourly reading or null.
// /live_aq draws it twice: a small trend in a station's popup, and the 7-day chart below the map
// (liveAqWeek.js).
//
// The 8-hour average is the mean of the hours that have a reading among the 8 ending at each
// hour, however many that is (John, 14 Dec 2026). It is not EPA's rule, which wants 6 of the 8,
// so the page says how many hours each average stands on. A hour with no reading is a gap, never
// a value: nothing here fills one in.
//
// Pure functions only; tested in __tests__/ozoneWeek.test.js.

import { mountainDateKey, mountainDay } from './mountainTime.js';

export const HOUR_MS = 60 * 60 * 1000;
/** Hours in the rolling average. */
export const AVERAGE_HOURS = 8;
/** Hours the chart shows: the week. The file also holds the 7 before, for the first averages. */
export const WEEK_HOURS = 168;

const isReading = (value) => typeof value === 'number' && Number.isFinite(value) && value >= 0;

/**
 * The file as `{ times, made, stations: [{ stid, name, ozone }] }`, times in milliseconds, or
 * null when it is not an ozone_week file this page can read. A station whose list does not match
 * the hours is left out, not stretched to fit.
 */
export function readOzoneWeek(doc) {
    if (!doc || doc.product !== 'ozone_week' || doc.units?.ozone !== 'ppb') return null;
    if (!Array.isArray(doc.hours) || doc.hours.length < AVERAGE_HOURS || !Array.isArray(doc.stations)) return null;
    const times = doc.hours.map((hour) => Date.parse(hour));
    for (let i = 0; i < times.length; i += 1) {
        if (!Number.isFinite(times[i]) || times[i] % HOUR_MS !== 0) return null;
        if (i > 0 && times[i] - times[i - 1] !== HOUR_MS) return null;
    }
    const stations = doc.stations
        .filter((station) => typeof station?.stid === 'string' && station.stid
            && Array.isArray(station.ozone) && station.ozone.length === times.length)
        .map((station) => ({
            stid: station.stid,
            name: typeof station.name === 'string' && station.name.trim() ? station.name.trim() : null,
            ozone: station.ozone.map((value) => (isReading(value) ? value : null)),
        }))
        .filter((station) => station.ozone.some((value) => value !== null));
    const made = Date.parse(doc.generated_at);
    return { times, made: Number.isFinite(made) ? made : null, stations };
}

/**
 * For each hour, the mean of the readings among the `hours` ending there, with how many there
 * were: `{ mean, count }`, or null where none of them has a reading. The first `hours - 1`
 * entries are null: their window reaches before the file.
 */
export function rollingAverage(values, hours = AVERAGE_HOURS) {
    return values.map((_, end) => {
        if (end < hours - 1) return null;
        let sum = 0;
        let count = 0;
        for (let i = end - hours + 1; i <= end; i += 1) {
            if (values[i] !== null && values[i] !== undefined) {
                sum += values[i];
                count += 1;
            }
        }
        return count === 0 ? null : { mean: sum / count, count };
    });
}

/**
 * One station's week as the chart draws it: the last WEEK_HOURS hours (fewer if the file is
 * short), each with its reading and its 8-hour average.
 */
export function stationWeek(week, stid) {
    const station = week?.stations.find((candidate) => candidate.stid === stid);
    if (!station) return null;
    const averages = rollingAverage(station.ozone);
    const start = Math.max(0, week.times.length - WEEK_HOURS);
    return {
        stid,
        name: station.name,
        times: week.times.slice(start),
        hourly: station.ozone.slice(start),
        average: averages.slice(start),
    };
}

/** The highest reading or average in a week, or null when it has neither. */
export function weekPeak(series) {
    let peak = null;
    for (const value of series.hourly) if (value !== null && (peak === null || value > peak)) peak = value;
    for (const entry of series.average) if (entry && (peak === null || entry.mean > peak)) peak = entry.mean;
    return peak;
}

/**
 * The chart's top, in ppb: at least 80, so the Good and Moderate bands always show, and a round
 * ten above the week's highest value otherwise.
 */
export function chartTop(series) {
    const peak = weekPeak(series) ?? 0;
    return Math.max(80, Math.ceil((peak + 5) / 10) * 10);
}

/**
 * The SVG path of a line through `values` (null breaks it), drawn into `width` by `height`
 * with 0 at the bottom and `top` at the top. A lone point between gaps becomes a short dash so
 * it still shows. Returns '' when there is nothing to draw.
 */
export function linePath(values, width, height, top) {
    const n = values.length;
    if (n === 0 || !(top > 0)) return '';
    const x = (i) => (n === 1 ? width / 2 : (i / (n - 1)) * width);
    const y = (v) => height - (Math.min(v, top) / top) * height;
    const round = (v) => Math.round(v * 10) / 10;
    let d = '';
    let run = 0;
    values.forEach((value, i) => {
        if (value === null || value === undefined) {
            if (run === 1) d += ` h0.1`;
            run = 0;
            return;
        }
        d += `${run === 0 ? `${d ? ' ' : ''}M` : ' L'}${round(x(i))} ${round(y(value))}`;
        run += 1;
    });
    if (run === 1) d += ' h0.1';
    return d;
}

/**
 * The popup's small trend: the 8-hour average over the week as one path, in a box `width` by
 * `height`. Its scale is the station's own week, so the shape shows even on a quiet week; the
 * chart below the map is the one to read numbers from.
 */
export function sparkline(series, width = 48, height = 16) {
    const means = series.average.map((entry) => (entry ? entry.mean : null));
    const peak = means.reduce((top, value) => (value !== null && value > top ? value : top), 0);
    // Headroom above the peak, so the line's top stays inside the box.
    return linePath(means, width, height, peak > 0 ? peak * 1.15 : 1);
}

/**
 * Each Mountain-time day of the week, oldest first: its highest hourly reading, and its highest
 * 8-hour average with the hours it stands on. `{ key, label, hourly, average, count }`, with
 * null where the day has none.
 */
export function dailyPeaks(series) {
    const days = new Map();
    series.times.forEach((t, i) => {
        const key = mountainDateKey(t);
        if (!days.has(key)) days.set(key, { key, label: mountainDay(t), hourly: null, average: null, count: null });
        const day = days.get(key);
        const value = series.hourly[i];
        if (value !== null && (day.hourly === null || value > day.hourly)) day.hourly = value;
        const entry = series.average[i];
        if (entry && (day.average === null || entry.mean > day.average)) {
            day.average = entry.mean;
            day.count = entry.count;
        }
    });
    return [...days.values()];
}

/** The order the chart steps through the stations: `preferred` first, as listed, then by name. */
export function stationOrder(stations, preferred = [], nameOf = (stid) => stid) {
    const rank = (stid) => {
        const i = preferred.indexOf(stid);
        return i < 0 ? preferred.length : i;
    };
    return [...stations]
        .map((station) => station.stid)
        .sort((a, b) => rank(a) - rank(b) || String(nameOf(a)).localeCompare(String(nameOf(b))));
}

/** "38 ppb, from 6 of 8 hours": an 8-hour average in words. */
export function averageWords(entry) {
    if (!entry) return null;
    const hours = entry.count === AVERAGE_HOURS ? 'all 8 hours' : `${entry.count} of 8 hours`;
    return `${Math.round(entry.mean)} ppb, from ${hours}`;
}
