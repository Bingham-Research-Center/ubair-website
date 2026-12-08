// What three forecasts say about low cloud and poor visibility at an airport.
//
// Three sources, never blended (John, 8 Dec 2026): each says a different kind of thing, and
// the page keeps them apart in its words as well as its marks.
//   NBM   the National Blend of Models: a calibrated CHANCE, in percent, for each threshold.
//         Hourly to 25 h, then 3-hourly to 72 h for the IFR thresholds only (all NBS gives).
//   REFS  the RRFS ensemble: how many MEMBERS of how many meet a threshold. A count, never a
//         chance: REFS is not calibrated, and the NWS says it overdoes IFR and LIFR.
//   HRRR  one model run: a ceiling and a visibility at each step, so YES or NO per threshold.
// Ceiling and visibility are separate: their combined chance is not published, and nothing
// here adds or multiplies them.
//
// A source whose newest run is older than its limit below is delayed: the page shows it grey
// and says so, never as if it were current. The limits are first guesses, two missed runs and
// the usual lag; they are John's numbers to change.
//
// The functions are pure and tested.

import { THRESHOLDS, meetsThreshold, NO_CEILING } from './flightCategory.js';

export const NBM_DELAYED_HOURS = 3;    // hourly runs, about an hour to arrive
export const REFS_DELAYED_HOURS = 15;  // four runs a day, about three hours to arrive
export const HRRR_DELAYED_HOURS = 5;   // hourly runs, about two hours to arrive

const HOUR = 3600000;

/** True when a run that started at `initIso` is older than `hours`, or has no usable time. */
export function runDelayed(initIso, nowMs, hours) {
    const t = Date.parse(initIso);
    return !Number.isFinite(t) || nowMs - t > hours * HOUR;
}

const times = (list) => (Array.isArray(list) ? list.map((iso) => Date.parse(iso)) : []);
const percent = (value) => (Number.isInteger(value) && value >= 0 && value <= 100 ? value : null);

/**
 * One airport in an nbm_airports file: `{ init, version, steps }`, where each step is
 * `{ t, span, chance: { cig_mvfr: 58, ... } }` (whole percent or null, a threshold missing
 * when that part of the bulletin does not give it) and `span` is 1 for an hourly column and 3
 * for a 3-hourly one. Null when the airport is not in the file.
 */
export function nbmAt(doc, id) {
    const entry = (doc?.airports || []).find((airport) => airport?.id === id);
    if (!entry) return null;
    const steps = [];
    for (const [part, span] of [['hourly', 1], ['three_hourly', 3]]) {
        const block = entry[part];
        if (!block) continue;
        const at = times(block.valid_times);
        at.forEach((t, i) => {
            if (!Number.isFinite(t)) return;
            // A 3-hourly column that repeats an hourly one is dropped: hourly wins.
            if (span === 3 && steps.some((step) => step.t === t)) return;
            const chance = {};
            for (const threshold of THRESHOLDS) {
                const series = block.chance_pct?.[threshold.id];
                if (Array.isArray(series)) chance[threshold.id] = percent(series[i]);
            }
            steps.push({ t, span, chance });
        });
    }
    steps.sort((a, b) => a.t - b.t);
    return { init: doc.init_time ?? null, version: doc.nbm_version ?? null, steps };
}

/**
 * One airport in a refs_airports file: `{ init, steps: [{ t, members, count: { id: n } }] }`.
 * A count above its step's members, or not a whole number, is dropped as unreadable.
 */
export function refsAt(doc, id) {
    const entry = (doc?.airports || []).find((airport) => airport?.id === id);
    if (!entry) return null;
    const steps = times(entry.valid_times).map((t, i) => {
        const members = Number.isInteger(entry.members?.[i]) && entry.members[i] > 0 ? entry.members[i] : null;
        const count = {};
        for (const threshold of THRESHOLDS) {
            const value = entry.count?.[threshold.id]?.[i];
            if (members !== null && Number.isInteger(value) && value >= 0 && value <= members) count[threshold.id] = value;
            else if (Array.isArray(entry.count?.[threshold.id])) count[threshold.id] = null;
        }
        return { t, span: 1, members, count };
    }).filter((step) => Number.isFinite(step.t));
    return { init: doc.init_time ?? null, steps };
}

/**
 * The HRRR ceiling and visibility in an airport's crosswind file, at whole hours only (the file
 * steps every 15 minutes; the other sources step by the hour): `{ init, steps: [{ t, ceiling,
 * visibility, meets: { id: true|false|null } }] }`. Null when the file has neither series.
 */
export function hrrrAt(payload) {
    const series = payload?.series || {};
    if (!Array.isArray(series.ceiling_ft_agl) && !Array.isArray(series.visibility_sm)) return null;
    const steps = [];
    times(payload.valid_times).forEach((t, i) => {
        if (!Number.isFinite(t) || t % HOUR !== 0) return;
        const raw = series.ceiling_ft_agl?.[i];
        const ceiling = raw === NO_CEILING || Number.isFinite(raw) ? raw : null;
        const visibility = Number.isFinite(series.visibility_sm?.[i]) ? series.visibility_sm[i] : null;
        const meets = {};
        for (const threshold of THRESHOLDS) {
            meets[threshold.id] = meetsThreshold(threshold, threshold.kind === 'ceiling' ? ceiling : visibility);
        }
        steps.push({ t, span: 1, ceiling, visibility, meets });
    });
    return { init: payload.init_time ?? null, steps };
}

/** Steps whose time has not passed (a step stays while it is under half its span old). */
export function stepsAhead(steps, nowMs) {
    return (steps || []).filter((step) => step.t + (step.span * HOUR) / 2 > nowMs);
}

/**
 * How dark a cell is for a chance of `pct` percent: no fill at 0, then from a faint 0.14 at
 * 1% up to full at 100%, as on the Clyfar page's grid. Null (not known) is not a shade at all:
 * it is drawn grey by its own class.
 */
export function chanceOpacity(pct) {
    if (!Number.isFinite(pct) || pct <= 0) return 0;
    return Number((0.14 + 0.86 * Math.min(1, pct / 100)).toFixed(3));
}
