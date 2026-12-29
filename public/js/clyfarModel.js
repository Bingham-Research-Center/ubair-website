// Clyfar's ozone forecast as the site reads it and puts it into words.
//
// Clyfar gives, for each day and each of four ozone categories, a possibility from 0 to 1. A
// possibility is not a probability: the four values for a day need not add to 1, because the
// categories overlap (CLYFAR_SETS). Nothing here turns one into the other. Shade on a grid is
// the possibility itself; where the 31 runs are shown at once it is their mean, with the count
// of runs above zero beside it, both worked out by the server (server/clyfarForecast.js).
//
// Everything in this file is pure and tested. forecast_air_quality.js does the drawing.

import { modelRunLabel, mountainDateKey } from './mountainTime.js';

export const CATEGORIES = Object.freeze(['background', 'moderate', 'elevated', 'extreme']);
/** Top row to bottom row on a grid: the highest category at the top, as on a thermometer. */
export const GRID_ROWS = Object.freeze(['extreme', 'elevated', 'moderate', 'background']);
export const CATEGORY_LABELS = Object.freeze({ background: 'Background', moderate: 'Moderate', elevated: 'Elevated', extreme: 'Extreme' });

/**
 * Clyfar v1's four ozone categories, as ranges of the day's peak ozone in ppb:
 * `[starts, fully from, fully to, ends]`. Each is a trapezoid, and neighbours overlap: at
 * 55 ppb "moderate" is fully possible and "elevated" half. No file carries these; they are
 * copied from the model's definition (clyfar `fis/v0p9.py`, frozen at v1) and declared as a
 * site-held constant in DATA_MANIFEST.json. They draw the legend's diagram and nothing else.
 */
export const CLYFAR_SETS = Object.freeze({
    background: Object.freeze([20, 30, 40, 50]),
    moderate: Object.freeze([40, 50, 60, 70]),
    elevated: Object.freeze([50, 60, 75, 90]),
    extreme: Object.freeze([60, 75, 90, 125]),
});

/** How fully `ppb` belongs to a category, 0 to 1, by the trapezoid above. */
export function membership(category, ppb) {
    const set = CLYFAR_SETS[category];
    if (!set || !Number.isFinite(ppb)) return null;
    const [from, fullFrom, fullTo, to] = set;
    if (ppb <= from || ppb >= to) return 0;
    if (ppb < fullFrom) return (ppb - from) / (fullFrom - from);
    if (ppb > fullTo) return (to - ppb) / (to - fullTo);
    return 1;
}

/** The levels whose shares are drawn. Clyfar's file also has 30 ppb, which every run is over. */
export const SHOWN_THRESHOLDS = Object.freeze([50, 60, 75]);

const HOUR = 60 * 60 * 1000;
const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const DATE_RE = /^(\d{4})-(\d{2})-(\d{2})$/;

/** Noon UTC on a "2026-12-05" date: a time to place the day on an axis. Null for anything else. */
export function dateMs(date) {
    const match = DATE_RE.exec(String(date ?? ''));
    if (!match) return null;
    const ms = Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3]), 12);
    return new Date(ms).toISOString().slice(0, 10) === date ? ms : null;
}

/** "Tue 15 Dec". The file's dates are days in the Basin, so no time zone is applied. */
export function dayLabel(date) {
    const ms = dateMs(date);
    if (ms === null) return '';
    const day = new Date(ms);
    return `${WEEKDAYS[day.getUTCDay()]} ${day.getUTCDate()} ${MONTHS[day.getUTCMonth()]}`;
}

export const CLYFAR_UNAVAILABLE = 'The Clyfar ozone forecast is not available right now.';

/** The two charts must describe the same edition of a run. Archived pairs have no revision header. */
export function forecastKey(body) {
    return body?.status === 'ok' && body.run ? JSON.stringify([body.run, body.source, body.revision]) : null;
}

/** What to say in place of the forecast, or null when the answer can be drawn. */
export function clyfarNotice(body) {
    if (body?.status === 'ok' && Array.isArray(body.dates)) return null;
    const init = Date.parse(body?.run);
    if (body?.reason === 'stale' && Number.isFinite(init)) {
        const day = new Date(init);
        return `No new Clyfar run since ${MONTHS[day.getUTCMonth()]} ${day.getUTCDate()}, ${day.getUTCFullYear()}. `
            + 'Clyfar runs during the winter ozone season, so there is no forecast to show.';
    }
    // No file at all is the ordinary state on a new box, or after the uploads are pruned.
    if (body?.reason === 'none') return 'No Clyfar ozone forecast is being sent at the moment. Clyfar runs during the winter ozone season.';
    return CLYFAR_UNAVAILABLE;
}

/**
 * The days to draw, as indexes into the run's dates: those the run has a value for, from
 * today (in Mountain time) on. A run reaches the site half a day after it starts, so its
 * first date is usually yesterday, and often has no value at all.
 */
export function shownDays(dates, counted, now) {
    const today = mountainDateKey(now);
    return (Array.isArray(dates) ? dates : [])
        .map((date, index) => ({ date, index }))
        .filter(({ date, index }) => dateMs(date) !== null && date >= today && (counted?.[index] ?? 0) > 0)
        .map(({ index }) => index);
}

/**
 * The first date that lies wholly after the run's 240th hour, where the GEFS grid goes from
 * a quarter of a degree to half a degree: Clyfar's own figure marks it "coarser resolution
 * hereon". The index into `dates`, or -1 when the run does not reach it.
 */
export function coarseFrom(dates, initMs) {
    if (!Number.isFinite(initMs)) return -1;
    const lastFineDay = mountainDateKey(initMs + 240 * HOUR);
    return (Array.isArray(dates) ? dates : []).findIndex((date) => date > lastFineDay);
}

/**
 * Where one shade of a cell ends and the next begins (JRL, 18 Dec 2026). Every grid on the page
 * draws a value from 0 to 1 (a possibility, a mean of possibilities or a share of runs) in one
 * of five shades: above 0 and under 0.05, then from 0.05, 0.1, 0.2 and 0.5. The edges are about
 * evenly spaced on a log scale (1, 2, 5) because most of what the all-runs grid and the shares
 * show is small: an even ramp drew nearly all of it in its palest fifth.
 */
export const SHADE_EDGES = Object.freeze([0.05, 0.1, 0.2, 0.5]);

/** The five shades as the level colour's opacity, palest first: even steps of lightness over white. */
export const SHADE_OPACITY = Object.freeze([0.2, 0.4, 0.6, 0.8, 1]);

/** The shade a value falls in: 0 for zero or no value, 1 (palest) to 5 above zero. An edge starts its shade. */
export function shadeBand(value) {
    if (!Number.isFinite(value) || value <= 0) return 0;
    return 1 + SHADE_EDGES.filter((edge) => value >= edge).length;
}

/**
 * A cell's opacity for a possibility or a share: its shade's. Zero is empty; anything above
 * zero takes at least the palest shade, so "a little" never reads as "none".
 */
export function cellOpacity(value) {
    const band = shadeBand(value);
    return band === 0 ? 0 : SHADE_OPACITY[band - 1];
}

// A value above zero that rounds to 0.00 is not printed as zero.
const two = (value) => (value > 0 && value < 0.005 ? 'under 0.01' : value.toFixed(2));
const listOf = (items) => (items.length <= 1 ? items.join('') : `${items.slice(0, -1).join(', ')} and ${items.at(-1)}`);

/**
 * One day of all the runs at once, in words: "Tue 15 Dec: background is possible in 30 of 31
 * runs (mean possibility 0.86), moderate in 9 (0.18), elevated in 8 (0.09); extreme in none."
 */
export function ensembleSentence(summary, index) {
    const date = summary?.dates?.[index];
    const counted = summary?.ensemble?.counted?.[index];
    if (!date || !counted) return date ? `${dayLabel(date)}: the run has no forecast for this day.` : '';
    const some = [];
    const none = [];
    for (const category of CATEGORIES) {
        const above = summary.ensemble.above[category]?.[index];
        const mean = summary.ensemble.mean[category]?.[index];
        if (!Number.isFinite(above) || !Number.isFinite(mean)) continue;
        if (above === 0) none.push(category);
        else if (some.length === 0) some.push(`${category} is possible in ${above} of ${counted} runs (mean possibility ${two(mean)})`);
        else some.push(`${category} in ${above} (${two(mean)})`);
    }
    const parts = [some.join(', '), none.length ? `${listOf(none)} in none` : ''].filter(Boolean);
    return `${dayLabel(date)}: ${parts.join('; ')}.`;
}

/**
 * One day of one run in words: "Tue 15 Dec: background 0.50, moderate 0.50, elevated 0.50;
 * peak ozone about 54 ppb (29 to 80)." `possibility` is `{ <category>: [...] }` and `ppb` is
 * `{ p10, p50, p90 }`, each a list by date. The ppb part is left off when the run has none.
 */
export function runSentence(dates, possibility, ppb, index) {
    const date = dates?.[index];
    if (!date) return '';
    const parts = CATEGORIES
        .map((category) => [category, possibility?.[category]?.[index]])
        .filter(([, value]) => Number.isFinite(value) && value > 0)
        .map(([category, value]) => `${category} ${two(value)}`);
    const known = CATEGORIES.some((category) => Number.isFinite(possibility?.[category]?.[index]));
    if (!known) return `${dayLabel(date)}: the run has no forecast for this day.`;
    const [low, middle, high] = ['p10', 'p50', 'p90'].map((p) => ppb?.[p]?.[index]);
    const peak = [low, middle, high].every(Number.isFinite) ? `; peak ozone about ${Math.round(middle)} ppb (${Math.round(low)} to ${Math.round(high)})` : '';
    return `${dayLabel(date)}: ${parts.length ? parts.join(', ') : 'no category is possible'}${peak}.`;
}

const percent = (share) => `${Math.round(share * 100)}%`;

/**
 * One day's shares in words: "Tue 15 Dec: 19% of the 31 runs are over 50 ppb, 3% over 60 ppb,
 * none over 75 ppb." A share is the part of the runs whose own middle estimate is over the level.
 */
export function shareSentence(summary, thresholds, index) {
    const date = summary?.dates?.[index];
    const shares = summary?.exceedance?.shares;
    if (!date || !shares) return '';
    const known = thresholds.filter((threshold) => Number.isFinite(shares[threshold]?.[index]));
    if (known.length === 0) return `${dayLabel(date)}: the run has no forecast for this day.`;
    const runs = Number.isFinite(summary.exceedance.members) ? `the ${summary.exceedance.members} runs` : 'the runs';
    if (known.every((threshold) => shares[threshold][index] === 0)) return `${dayLabel(date)}: none of ${runs} is over ${known[0]} ppb.`;
    const parts = known.map((threshold, i) => {
        const share = shares[threshold][index];
        const amount = share === 0 ? 'none' : percent(share);
        return i === 0 ? `${amount} of ${runs} ${share === 0 ? 'is' : 'are'} over ${threshold} ppb` : `${amount} over ${threshold} ppb`;
    });
    return `${dayLabel(date)}: ${parts.join(', ')}.`;
}

/**
 * "Clyfar v1.0.7 run from Fri 11 PM (06Z), 15 hours old: ..." With `earlier`, for a forecast the
 * reader has stepped back to, it says first that this is not the newest.
 */
export function clyfarSource(summary, now, { earlier = false } = {}) {
    const init = Date.parse(summary?.run);
    if (!Number.isFinite(init)) return '';
    const age = Math.max(0, Math.round((now - init) / HOUR));
    const older = age >= 48 ? `${Math.round(age / 24)} days old` : `${age} hour${age === 1 ? '' : 's'} old`;
    return `${earlier ? 'An earlier forecast, not the newest. ' : ''}${summary.source || 'Clyfar'} run from ${modelRunLabel(init)}, ${older}: ${summary.memberCount} runs of an experimental ozone model, `
        + 'one value a day for the Basin as a whole. Model output, not an official forecast.';
}

// ── The last eight forecasts (JRL, 24 Dec 2026) ───────────────────────────────────────────
//
// The page can step back through the forecasts the server offers (`runs`, newest first, each
// `{ stamp, run }`), and Forecasters see Clyfar's shares from all of them lined up by calendar
// day. Only what all the runs of a forecast say together is ever compared between forecasts.
// A run's number does not carry over: GEFS draws 31 new perturbations every cycle, so run 003
// of one forecast is not run 003 of the next, and nothing here follows one.

/** Said wherever single runs are shown beside a choice of forecasts. */
export const RUN_NUMBER_CAUTION = 'A run\'s number does not carry over. Each forecast starts from 31 newly perturbed weather runs, '
    + 'so run 003 of one forecast is not run 003 of the next: compare what the runs say together, never one run from forecast to forecast.';

/**
 * Where the forecast stamped `stamp` sits among those on offer: `{ index, count, earlier, later }`,
 * the last two being the stamps a step either way leads to, or null at an end. A stamp that is
 * not on offer (or none) is the newest.
 */
export function forecastPlace(runs, stamp) {
    const list = Array.isArray(runs) ? runs.filter((entry) => typeof entry?.stamp === 'string' && Number.isFinite(Date.parse(entry.run))) : [];
    const index = Math.max(0, list.findIndex((entry) => entry.stamp === stamp));
    return { index, count: list.length, earlier: list[index + 1]?.stamp ?? null, later: index > 0 ? list[index - 1].stamp : null };
}

/** "Wed 11 PM (06Z), the newest of 8" or "Tue 5 PM (00Z), 30 hours before the newest"; '' with none. */
export function forecastPlaceText(runs, stamp) {
    const { index, count } = forecastPlace(runs, stamp);
    if (count === 0) return '';
    const list = runs.filter((entry) => typeof entry?.stamp === 'string' && Number.isFinite(Date.parse(entry.run)));
    const at = Date.parse(list[index].run);
    if (index === 0) return `${modelRunLabel(at)}, the newest${count > 1 ? ` of ${count}` : ''}`;
    const hours = Math.round((Date.parse(list[0].run) - at) / HOUR);
    return `${modelRunLabel(at)}, ${hours} hours before the newest`;
}

/**
 * The run "Run by run" shows: the one the reader chose, while the forecast it was chosen in is
 * still the one on show; otherwise the forecast's first. A choice is never carried to another
 * forecast, where the same number names another run.
 */
export function runToShow(members, chosen, chosenIn) {
    const list = Array.isArray(members?.members) ? members.members : [];
    return chosenIn === members?.run && list.includes(chosen) ? chosen : (list[0] ?? null);
}

/** What to say in place of an earlier forecast that cannot be drawn. */
export function earlierNotice(run) {
    const init = Date.parse(run);
    return `The forecast from ${Number.isFinite(init) ? modelRunLabel(init) : 'that time'} cannot be shown: its files could not be read. Step to another.`;
}

/** For each day drawn, its place in a forecast's own dates, or -1 where the forecast has no such day. */
export function daysOnAxis(dates, axis) {
    return (Array.isArray(axis) ? axis : []).map((date) => (Array.isArray(dates) ? dates.indexOf(date) : -1));
}

/** In place of a day's sentence, for a day drawn that an earlier forecast stops short of. */
export const dayNotReached = (date) => `${dayLabel(date)}: this forecast does not reach this day.`;

/** "24 Dec 06Z": a forecast's start, short enough for a row's name. The date is UTC, as the hour is. */
export function forecastRowLabel(run) {
    const init = Date.parse(run);
    if (!Number.isFinite(init)) return '';
    const day = new Date(init);
    return `${day.getUTCDate()} ${MONTHS[day.getUTCMonth()]} ${String(day.getUTCHours()).padStart(2, '0')}Z`;
}

/**
 * The forecasts' shares over one level, lined up on the days drawn: `[{ stamp, run, label,
 * values }]`, newest first, one value per day of `axis` and null where a forecast has no value
 * for that calendar day. A forecast is lined up by date, never by how far ahead a day was.
 * `history` is the answer from /api/clyfar-forecast/history.
 */
export function historyRows(history, axis, threshold) {
    const runs = history?.status === 'ok' && Array.isArray(history.runs) ? history.runs : [];
    return runs
        .filter((row) => Array.isArray(row?.dates) && Array.isArray(row.shares?.[threshold]) && Number.isFinite(Date.parse(row.run)))
        .map((row) => ({
            stamp: row.stamp,
            run: row.run,
            label: forecastRowLabel(row.run),
            values: (Array.isArray(axis) ? axis : []).map((date) => {
                const at = row.dates.indexOf(date);
                const share = at < 0 ? null : row.shares[threshold][at];
                return Number.isFinite(share) ? share : null;
            }),
        }));
}

/**
 * One day down the history, in words: "Tue 6 Jan: 19% of the runs are over 50 ppb in the newest
 * forecast; in the 3 before it, newest first: 26%, 35% and no value."
 */
export function historySentence(rows, axis, column, threshold) {
    const date = axis?.[column];
    if (!date || !Array.isArray(rows) || rows.length === 0) return '';
    const say = (share) => (Number.isFinite(share) ? percent(share) : 'no value');
    const [newest, ...before] = rows.map((row) => row.values[column]);
    const first = Number.isFinite(newest) ? `${percent(newest)} of the runs are over ${threshold} ppb in the newest forecast` : `the newest forecast has no value over ${threshold} ppb`;
    if (before.length === 0) return `${dayLabel(date)}: ${first}.`;
    const rest = before.length === 1 ? `in the one before it, ${say(before[0])}` : `in the ${before.length} before it, newest first: ${listOf(before.map(say))}`;
    return `${dayLabel(date)}: ${first}; ${rest}.`;
}

/** The Clyfar versions that made the forecasts, oldest first: ["Clyfar v1.2.1", "Clyfar v1.2.2"]. */
export function historySources(history) {
    const runs = history?.status === 'ok' && Array.isArray(history.runs) ? history.runs : [];
    return [...new Set([...runs].reverse().map((row) => row?.source).filter((source) => typeof source === 'string' && source))];
}

/** "Scenario 2: 13 of 31 runs", numbered by size, largest first. */
export function scenarioTitle(scenario, position, memberCount) {
    return `Scenario ${position + 1}: ${scenario.size} of ${memberCount} run${memberCount === 1 ? '' : 's'}`;
}

/**
 * Which pane of a view to hold still while the page changes around it: the first with any part
 * on screen below `under`, or -1. Never LLM text: it comes and goes on a step, and the element
 * around it stays in the page with no height, so holding that would let the grid below it move.
 * `panes`: `[{ top, bottom, text }]` in page order; a hidden pane has no height.
 */
export function paneToHold(panes, under, windowHeight) {
    return panes.findIndex(({ top, bottom, text }) => !text && bottom > top && bottom > under + 1 && top < windowHeight);
}

/** The start of a run as the Experimental tab gives it: "2026-12-29 at 12 UTC". */
export const utcStart = (init) => `${init.slice(0, 10)} at ${init.slice(11, 13)} UTC`;

/**
 * What the Experimental tab says in place of the peak comparison, or null when there is one to
 * show. A skipped cycle leaves the last comparison in place, so one whose three days have all gone
 * by (in Mountain time) is named and not drawn.
 */
export function peakNotice(body, now) {
    if (body?.status === 'ok') {
        return body.days.at(-1).date < mountainDateKey(now)
            ? `The newest experimental comparison is from ${utcStart(body.init)}, and its three days have passed.` : null;
    }
    return body?.reason === 'none' ? 'No experimental comparison has been sent to this site.'
        : 'The experimental comparison is not available right now.';
}

/** A change in ppb to one decimal, with its sign: "+2.1", "-0.4", "0.0". */
export function signedPpb(value) {
    const rounded = Number(value.toFixed(1)) || 0;
    return `${rounded > 0 ? '+' : ''}${rounded.toFixed(1)}`;
}

/**
 * One day of the peak comparison in words: `{ applied, change, note }`. On a day when no run
 * qualifies the trial changes nothing because it was not applied, which is not a change of 0.0.
 */
export function peakDay({ change, control, trial, reporting, eligible }) {
    if (eligible === 0) return { applied: false, change: '—', note: `Not applied · peak ${control.toFixed(1)} ppb · 0/${reporting} eligible` };
    return { applied: true, change: signedPpb(change), note: `Peak ${control.toFixed(1)} → ${trial.toFixed(1)} ppb · ${eligible}/${reporting} eligible` };
}

/** Runs of indexes where every list has a number: `[[first, last], ...]`, for a broken line. */
export function finiteRuns(...lists) {
    const length = Math.min(...lists.map((list) => list.length));
    const runs = [];
    let start = null;
    for (let i = 0; i <= length; i += 1) {
        const whole = i < length && lists.every((list) => Number.isFinite(list[i]));
        if (whole && start === null) start = i;
        if (!whole && start !== null) {
            runs.push([start, i - 1]);
            start = null;
        }
    }
    return runs;
}

/**
 * The ppb axis for a run's scenarios: `[low, high, step]` in round tens that hold every value,
 * never narrower than 20 to 80 so a flat run does not fill the chart with noise.
 */
export function ppbAxis(...lists) {
    const values = lists.flat().filter(Number.isFinite);
    const low = Math.min(20, ...values);
    const high = Math.max(80, ...values);
    const step = high - low > 80 ? 20 : 10;
    return [Math.floor(low / step) * step, Math.ceil(high / step) * step, step];
}

/** How many days apart to label the axis so the labels do not touch: 1, 2, 3, 4 or 7. */
export function labelEveryDay(count, innerWidth, minPx) {
    if (count < 1 || !(innerWidth > 0)) return 1;
    return [1, 2, 3, 4, 7].find((step) => (innerWidth / count) * step >= minPx) ?? 7;
}
