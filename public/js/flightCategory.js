// Flight categories, and what the airports report now.
//
// The categories are the FAA's (AIM 7-1-7, "Categorical Ceiling and Visibility Conditions"),
// for reported and forecast conditions alike, set by the worse of the two:
//   VFR   ceiling above 3,000 ft and visibility above 5 statute miles
//   MVFR  ceiling 1,000 to 3,000 ft and/or visibility 3 to 5 SM, both ends included
//   IFR   ceiling 500 to below 1,000 ft and/or visibility 1 to below 3 SM
//   LIFR  ceiling below 500 ft and/or visibility below 1 SM
// A ceiling is the lowest layer reported broken, overcast or obscured (VV), not thin or partial
// (14 CFR 1.1): few and scattered layers never make one. They are a summary for planning, not a
// legal minimum, and the page says so.
//
// A ceiling is a number of feet, the string "none" (the sky was reported and has no ceiling),
// or null (not known). The two are never confused: the station feed cannot say "none", only
// a METAR can, so a feed with no ceiling row leaves the ceiling not known (John, 8 Dec 2026:
// missing is grey, a reported clear sky is hollow).
//
// When only one of the two is known the category can still be bounded: a visibility of 2 SM is
// IFR or worse whatever the ceiling. A known VFR half says nothing, so it gives no category.
//
// The functions are pure and tested.

import { heightLabel, toFeet, toMiles, visibilityLabel } from './met.js';

export const CATEGORIES = Object.freeze(['VFR', 'MVFR', 'IFR', 'LIFR']);
const RANK = Object.freeze({ VFR: 0, MVFR: 1, IFR: 2, LIFR: 3 });
export const NO_CEILING = 'none';

/** The category a ceiling alone gives, or null when it is not known. */
export function ceilingCategory(feet) {
    if (feet === NO_CEILING) return 'VFR';
    if (!Number.isFinite(feet)) return null;
    if (feet < 500) return 'LIFR';
    if (feet < 1000) return 'IFR';
    if (feet <= 3000) return 'MVFR';
    return 'VFR';
}

/** The category a visibility alone gives, or null when it is not known. */
export function visibilityCategory(miles) {
    if (!Number.isFinite(miles)) return null;
    if (miles < 1) return 'LIFR';
    if (miles < 3) return 'IFR';
    if (miles <= 5) return 'MVFR';
    return 'VFR';
}

/**
 * The flight category of a ceiling and a visibility: `{ category, atLeast }`. `atLeast` is
 * true when one half is not known and the other already puts it below VFR ("IFR or worse");
 * `category` is null when that cannot be said.
 */
export function flightCategory(ceiling, visibility) {
    const byCeiling = ceilingCategory(ceiling);
    const byVisibility = visibilityCategory(visibility);
    if (byCeiling && byVisibility) {
        return { category: RANK[byCeiling] >= RANK[byVisibility] ? byCeiling : byVisibility, atLeast: false };
    }
    const known = byCeiling ?? byVisibility;
    if (known && known !== 'VFR') return { category: known, atLeast: true };
    return { category: null, atLeast: false };
}

/** "MVFR", "IFR or worse", or null. */
export function categoryText({ category, atLeast }) {
    if (!category) return null;
    return atLeast && category !== 'LIFR' ? `${category} or worse` : category;
}

// ── The six thresholds ────────────────────────────────────────────────────────────────────
// The rows of the risk chart: where each category starts, for the ceiling and the visibility
// apart. NBM and LAMP publish their chances on exactly these, and REFS on the same numbers
// with strict inequalities at MVFR.

export const THRESHOLDS = Object.freeze([
    Object.freeze({ id: 'cig_mvfr', kind: 'ceiling', category: 'MVFR', limit: 3000, inclusive: true }),
    Object.freeze({ id: 'cig_ifr', kind: 'ceiling', category: 'IFR', limit: 1000, inclusive: false }),
    Object.freeze({ id: 'cig_lifr', kind: 'ceiling', category: 'LIFR', limit: 500, inclusive: false }),
    Object.freeze({ id: 'vis_mvfr', kind: 'visibility', category: 'MVFR', limit: 5, inclusive: true }),
    Object.freeze({ id: 'vis_ifr', kind: 'visibility', category: 'IFR', limit: 3, inclusive: false }),
    Object.freeze({ id: 'vis_lifr', kind: 'visibility', category: 'LIFR', limit: 1, inclusive: false }),
]);

export const thresholdById = (id) => THRESHOLDS.find((threshold) => threshold.id === id) ?? null;

/** Whether a value is at or past a threshold: true, false, or null when it is not known. */
export function meetsThreshold(threshold, value) {
    if (threshold.kind === 'ceiling' && value === NO_CEILING) return false;
    if (!Number.isFinite(value)) return null;
    return threshold.inclusive ? value <= threshold.limit : value < threshold.limit;
}

/** A threshold as a row's short label: "≤ 3,000 ft", "< 3 SM"; metric "≤ 910 m", "< 4,800 m". */
export function thresholdLabel(threshold, units = 'us') {
    const sign = threshold.inclusive ? '≤' : '<';
    const amount = threshold.kind === 'ceiling'
        ? heightLabel(threshold.limit, { units, brackets: false })
        : visibilityLabel(threshold.limit, { units, brackets: false });
    return `${sign} ${amount}`;
}

/** A threshold in words, for a sentence: "ceiling at or below 3,000 ft", "visibility below 3 SM". */
export function thresholdWords(threshold, units = 'us') {
    const amount = threshold.kind === 'ceiling'
        ? heightLabel(threshold.limit, { units, brackets: false })
        : visibilityLabel(threshold.limit, { units, brackets: false });
    return `${threshold.kind} ${threshold.inclusive ? 'at or below' : 'below'} ${amount}`;
}

// ── What the airports report ──────────────────────────────────────────────────────────────

/** A report older than this is delayed: not shown as now, and the page says so. */
export const REPORT_DELAYED_MINUTES = 90;

/**
 * The newest ceiling and visibility of one station in the five-minute feed
 * ([{ stid, variable, value, units, date_time }]): `{ ceiling, visibility, time }`, each half
 * null when the feed has no row for it. A missing ceiling row stays null: the feed cannot tell
 * a clear sky from a missing report.
 */
export function feedSky(rows, stid) {
    let ceiling = null;
    let visibility = null;
    for (const row of rows || []) {
        if (row?.stid !== stid) continue;
        if (row.variable === 'ceiling') ceiling = row;
        if (row.variable === 'visibility') visibility = row;
    }
    const time = visibility?.date_time ?? ceiling?.date_time ?? null;
    return {
        ceiling: ceiling ? toFeet(ceiling.value, ceiling.units) : null,
        visibility: visibility ? toMiles(visibility.value, visibility.units) : null,
        time,
    };
}

/** One airport's entry in an airport_wx file, or null. */
export function airportReports(doc, id) {
    return (doc?.airports || []).find((entry) => entry?.id === id) ?? null;
}

const ceilingValue = (value) => (value === NO_CEILING || Number.isFinite(value) ? value : null);

/**
 * What one airport reports now: `{ source, time, ceiling, visibility, atLeast, raw, delayed }`.
 * The newest METAR is used when the airport file has one that is not delayed, since only a
 * METAR can say "no ceiling"; else the station feed. `delayed` is true when the newest of the
 * two is older than REPORT_DELAYED_MINUTES; null when there is nothing at all.
 */
export function reportNow({ feedRows, airportWx, id, nowMs }) {
    const age = (iso) => (nowMs - Date.parse(iso)) / 60000;
    const metar = airportReports(airportWx, id)?.latest ?? null;
    const metarOk = metar?.time && Number.isFinite(Date.parse(metar.time));
    const feed = feedSky(feedRows, id);
    const feedOk = feed.time && Number.isFinite(Date.parse(feed.time));

    if (metarOk && (age(metar.time) <= REPORT_DELAYED_MINUTES || !feedOk || Date.parse(metar.time) >= Date.parse(feed.time))) {
        return {
            source: 'metar',
            time: metar.time,
            ceiling: ceilingValue(metar.ceiling_ft_agl),
            visibility: Number.isFinite(metar.visibility_sm) ? metar.visibility_sm : null,
            atLeast: metar.visibility_at_least === true,
            below: metar.visibility_below === true,
            raw: typeof metar.raw === 'string' ? metar.raw : null,
            delayed: age(metar.time) > REPORT_DELAYED_MINUTES,
        };
    }
    if (feedOk) {
        return {
            source: 'feed', time: feed.time, ceiling: feed.ceiling, visibility: feed.visibility,
            atLeast: false, below: false, raw: null, delayed: age(feed.time) > REPORT_DELAYED_MINUTES,
        };
    }
    return null;
}

/**
 * The last hours of reports at one airport, oldest first, from the airport file's history:
 * `[{ t, ceiling, visibility, category, atLeast }]`.
 */
export function reportHistory(doc, id) {
    const history = airportReports(doc, id)?.history;
    if (!Array.isArray(history)) return [];
    return history
        .map((entry) => {
            const t = Date.parse(entry?.time);
            const ceiling = ceilingValue(entry?.ceiling_ft_agl);
            const visibility = Number.isFinite(entry?.visibility_sm) ? entry.visibility_sm : null;
            return { t, ceiling, visibility, ...flightCategory(ceiling, visibility) };
        })
        .filter((entry) => Number.isFinite(entry.t))
        .sort((a, b) => a.t - b.t);
}

/**
 * The reports of the last `hours` hours, one per clock hour, each report going to its nearest
 * hour: `[{ t, category, atLeast, ceiling, visibility }]`, oldest first. An hour with several
 * reports keeps the worst; an hour with none is left out, so a gap stays a gap.
 */
export function hourlyReports(history, nowMs, hours = 12) {
    const HOUR = 3600000;
    const last = Math.round(nowMs / HOUR) * HOUR;
    const first = last - (hours - 1) * HOUR;
    const byHour = new Map();
    for (const report of history || []) {
        const t = Math.round(report.t / HOUR) * HOUR;
        if (t < first || t > last || report.t > nowMs) continue;
        const held = byHour.get(t);
        const rank = report.category ? RANK[report.category] : -1;
        const heldRank = held?.category ? RANK[held.category] : -1;
        if (!held || rank > heldRank) byHour.set(t, report);
    }
    return [...byHour.entries()].sort((a, b) => a[0] - b[0]).map(([t, report]) => ({
        t, category: report.category, atLeast: report.atLeast, ceiling: report.ceiling, visibility: report.visibility,
    }));
}

// ── Night ─────────────────────────────────────────────────────────────────────────────────
// Night is "the time between the end of evening civil twilight and the beginning of morning
// civil twilight" (14 CFR 1.1): the sun more than 6° below the horizon. Where the sun is, by
// the U.S. Naval Observatory's approximate solar coordinates (good to about a minute of arc
// for centuries either side of 2000): a standard formula, so it may be worked out here.

const RAD = Math.PI / 180;

/** The sun's altitude in degrees at a place and a time (ms). */
export function sunAltitude(lat, lon, ms) {
    const d = ms / 86400000 + 2440587.5 - 2451545.0;
    const g = (357.529 + 0.98560028 * d) * RAD;
    const q = 280.459 + 0.98564736 * d;
    const longitude = (q + 1.915 * Math.sin(g) + 0.020 * Math.sin(2 * g)) * RAD;
    const obliquity = (23.439 - 0.00000036 * d) * RAD;
    const rightAscension = Math.atan2(Math.cos(obliquity) * Math.sin(longitude), Math.cos(longitude));
    const declination = Math.asin(Math.sin(obliquity) * Math.sin(longitude));
    const gmstHours = (((18.697374558 + 24.06570982441908 * d) % 24) + 24) % 24;
    const hourAngle = (gmstHours * 15 + lon) * RAD - rightAscension;
    const altitude = Math.asin(Math.sin(lat * RAD) * Math.sin(declination)
        + Math.cos(lat * RAD) * Math.cos(declination) * Math.cos(hourAngle));
    return altitude / RAD;
}

/** True between the end of evening and the start of morning civil twilight. */
export const isNight = (lat, lon, ms) => sunAltitude(lat, lon, ms) < -6;
