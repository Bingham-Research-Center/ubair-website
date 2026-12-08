// Aviation page: runway winds at KVEL (Vernal Regional), runway 17/35.
//
// One question: how hard does the wind blow across the runway?
//   - Now: the latest KVEL observation from the Synoptic feed. The feed is raw SI (m/s) and
//     api.js deliberately does not convert it, so this page converts at display time.
//   - A line chart of the HRRR sub-hourly forecast that brc-tools pushes hourly as
//     forecast_hrrr_kvel_crosswind_YYYYMMDD_HHMMZ.json (docs/WEBSITE-BRCTOOLS-CONTRACT.md §5c).
//
// The page has the weather page's three views (weatherViews.js). Public sees the crosswind
// alone; Industry and Forecasters add the wind itself, with its gusts and direction, and read
// the axis in Zulu. Forecasters also get the tropopause over Vernal (tropopause.js).
//
// The chart is hand-built SVG through chartStack.js, as on the weather page: no chart library,
// no zoom, and a pointer that reads one step in words. There is no table (John, 7 Dec 2026):
// the line under the chart says everything a row of it did.
//
// Steps already in the past are hidden: a run reaches the site a few hours after its init time,
// so a large part of its 6 h window is history by the time anyone reads it.
//
// Conventions: directions are degrees true, as in the payload and in METARs. For a runway end
// with heading h and wind from d at speed V, headwind = V cos(d - h) and crosswind =
// V sin(d - h); a positive crosswind blows from the right of a pilot rolling along h. These are
// the producer's conventions, and the tests check that they reproduce its series.

import { getLatestFilename } from './api.js';
import { drawStack, NARROW_PX, stackLayout } from './chartStack.js';
import { getCardinalDirection } from './mapUtils.js';
import { mountainClock } from './mountainTime.js';
import { drawAtWidth, svg } from './svgKit.js';
import { currentView } from './weatherViews.js';

export const STATION_ID = 'KVEL';
export const CROSSWIND_PREFIX = 'forecast_hrrr_kvel_crosswind_';
const TIME_ZONE = 'America/Denver';

// Runway 17/35, true headings from the FAA chart (brc-tools #59). Used for the observed wind when
// no forecast payload is available to supply runway_headings_deg.
const KVEL_RUNWAY_HEADINGS = [179, 359];

const MODEL_NAMES = { hrrr_subh: 'HRRR sub-hourly', hrrr: 'HRRR' };

// An observation older than this is left off the chart, so it cannot stretch the time axis.
const OBS_ON_CHART_MS = 90 * 60 * 1000;

// A step stays on screen until it is more than half a 15 min step old.
const STEP_GRACE_MS = 7.5 * 60 * 1000;

// Below this the wind is reported as calm and no runway end is favoured.
const CALM_KT = 0.5;

const KNOTS_PER_UNIT = {
    'kt': 1, 'kts': 1, 'knot': 1, 'knots': 1,
    'm/s': 1.943844, 'meters/second': 1.943844, 'm s-1': 1.943844,
    'mph': 0.868976, 'miles/hour': 0.868976,
    'km/h': 0.539957, 'kph': 0.539957,
};

/** Convert a speed to knots. Returns null for a unit it does not know, rather than guessing. */
export function toKnots(value, unit) {
    if (!Number.isFinite(value)) return null;
    const factor = KNOTS_PER_UNIT[String(unit ?? '').trim().toLowerCase()];
    return factor === undefined ? null : value * factor;
}

/** Head and cross components of a wind on a runway end. Positive cross = from the right. */
export function windComponents(speedKt, fromDeg, headingDeg) {
    if (!Number.isFinite(speedKt) || !Number.isFinite(fromDeg) || !Number.isFinite(headingDeg)) return null;
    const angle = ((fromDeg - headingDeg) * Math.PI) / 180;
    return { head: speedKt * Math.cos(angle), cross: speedKt * Math.sin(angle) };
}

/** Runway number from a heading, as the producer derives it (floor, not round); 0 is 36. */
export function runwayNumber(headingDeg) {
    const n = Math.floor(headingDeg / 10) % 36;
    return String(n === 0 ? 36 : n).padStart(2, '0');
}

/** Series key for one runway end: 'crosswind_kt_179', 'headwind_kt_359'. */
export function seriesKey(kind, headingDeg) {
    return `${kind}_kt_${String(headingDeg).padStart(3, '0')}`;
}

const isReciprocal = (a, b) => Math.abs(((((b - a) % 360) + 360) % 360) - 180) <= 1;

/**
 * Group runway-end headings into physical runways: [179, 359] -> one runway, "17/35".
 * The two ends of one strip share a crosswind and split the headwind, so the page shows one
 * set of numbers per strip instead of two mirror-image columns.
 */
export function runwayPairs(headings) {
    const left = (headings || []).filter(Number.isFinite).sort((a, b) => a - b);
    const pairs = [];
    while (left.length) {
        const first = left.shift();
        const i = left.findIndex((other) => isReciprocal(first, other));
        const ends = i >= 0 ? [first, left.splice(i, 1)[0]] : [first];
        pairs.push({ ends, label: ends.map(runwayNumber).join('/') });
    }
    return pairs;
}

/**
 * What one physical runway sees from one wind.
 * comp is { head, cross } relative to ends[0]. Returns
 *   cross      crosswind magnitude, kt
 *   crossFrom  compass side it blows from ('W'), or null when there is none to speak of
 *   gustCross  crosswind in the gust, kt: never below cross, null when there is no gust value
 *   favoured   heading of the end with the headwind, or null when calm or straight across
 *   head       headwind on that end, kt (negative only for a lone end with a tailwind)
 */
export function summariseRunway(ends, comp, speedKt, gustKt = null) {
    if (!comp || !Number.isFinite(comp.head) || !Number.isFinite(comp.cross)) return null;
    const calm = !Number.isFinite(speedKt) || speedKt < CALM_KT;
    const cross = Math.abs(comp.cross);
    const sideBearing = (ends[0] + (comp.cross >= 0 ? 90 : 270)) % 360;

    // HRRR's sub-hourly gust sometimes comes out below the sustained wind; floor it at the wind.
    let gustCross = null;
    if (Number.isFinite(gustKt)) gustCross = calm ? 0 : (Math.max(gustKt, speedKt) * cross) / speedKt;

    let favoured = ends[0];
    let head = comp.head;
    if (ends.length > 1 && comp.head < 0) {
        favoured = ends[1];
        head = -comp.head;
    }
    if (calm || (ends.length > 1 && Math.abs(head) < CALM_KT)) favoured = null;

    return {
        cross: calm ? 0 : cross,
        crossFrom: calm || cross < CALM_KT ? null : getCardinalDirection(sideBearing),
        gustCross,
        favoured,
        head: calm ? 0 : head,
    };
}

/** Components for forecast step i on ends[0]: the producer's series, or computed if absent. */
export function forecastComponents(payload, ends, i) {
    const series = payload.series || {};
    const head = series[seriesKey('headwind', ends[0])]?.[i];
    const cross = series[seriesKey('crosswind', ends[0])]?.[i];
    if (Number.isFinite(head) && Number.isFinite(cross)) return { head, cross };
    return windComponents(series.wind_speed_kt?.[i], series.wind_dir_deg?.[i], ends[0]);
}

/** Indices of the steps that are not yet past. */
export function upcomingIndices(validTimes, nowMs, graceMs = STEP_GRACE_MS) {
    const out = [];
    (validTimes || []).forEach((iso, i) => {
        const t = Date.parse(iso);
        if (Number.isFinite(t) && t >= nowMs - graceMs) out.push(i);
    });
    return out;
}

/**
 * The newest KVEL wind in a raw observation file ([{stid, variable, value, units, date_time}]).
 * Returns { speedKt, dirDeg, time } or null. Speed is converted using the row's own units.
 */
export function stationWind(rows, stid = STATION_ID) {
    let speed = null;
    let dir = null;
    for (const row of rows || []) {
        if (row?.stid !== stid) continue;
        if (row.variable === 'wind_speed') speed = row;
        if (row.variable === 'wind_direction') dir = row;
    }
    const speedKt = toKnots(speed?.value, speed?.units);
    if (speedKt === null) return null;
    const dirDeg = Number.isFinite(dir?.value) ? dir.value : null;
    return { speedKt, dirDeg, time: speed.date_time || dir?.date_time || null };
}

// ---- formatting ---------------------------------------------------------------------------

export function fmtKt(value) {
    return Number.isFinite(value) ? String(Math.round(value)) : '—';
}

/** Direction to the nearest 10 degrees, three digits, 360 for north: '290°'. */
export function directionLabel(deg) {
    if (!Number.isFinite(deg)) return '—';
    const tens = Math.round(deg / 10) * 10;
    return `${String(tens % 360 || 360).padStart(3, '0')}°`;
}

export function windLabel(dirDeg, speedKt) {
    if (!Number.isFinite(speedKt)) return '—';
    if (Math.round(speedKt) === 0) return 'Calm';
    return `${directionLabel(dirDeg)} ${Math.round(speedKt)} kt`;
}

/** '0315Z' */
export function zuluLabel(iso) {
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return '—';
    return `${String(d.getUTCHours()).padStart(2, '0')}${String(d.getUTCMinutes()).padStart(2, '0')}Z`;
}

const localParts = new Intl.DateTimeFormat('en-US', {
    timeZone: TIME_ZONE, hour: 'numeric', minute: '2-digit', hour12: true, timeZoneName: 'short',
});

/** '8:15 PM MST', assembled from parts so the spacing does not depend on the ICU version. */
export function localLabel(iso) {
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return '';
    const p = Object.fromEntries(localParts.formatToParts(d).map((part) => [part.type, part.value]));
    return `${p.hour}:${p.minute} ${String(p.dayPeriod).toUpperCase()} ${p.timeZoneName}`;
}

/** ' (12 min ago)', or '' when the time is missing or in the future. */
function ageSuffix(iso, nowMs) {
    const minutes = Math.round((nowMs - Date.parse(iso)) / 60000);
    if (!Number.isFinite(minutes) || minutes < 0) return '';
    return minutes < 90 ? ` (${minutes} min ago)` : ` (${Math.round(minutes / 60)} h ago)`;
}

const COMPASS_WORDS = {
    N: 'north', NNE: 'north-north-east', NE: 'north-east', ENE: 'east-north-east',
    E: 'east', ESE: 'east-south-east', SE: 'south-east', SSE: 'south-south-east',
    S: 'south', SSW: 'south-south-west', SW: 'south-west', WSW: 'west-south-west',
    W: 'west', WNW: 'west-north-west', NW: 'north-west', NNW: 'north-north-west',
};

/**
 * The forecast as the chart draws it, for one physical runway (`ends`): one entry per step
 * that is not yet past, `{ t, iso, speed, gust, dir, cross, crossFrom, gustCross, favoured, head }`.
 * `gust` and `gustCross` are null unless the gust is stronger than the sustained wind, so a
 * gust line is drawn only where there is a gust to speak of.
 */
export function crosswindSteps(payload, ends, nowMs) {
    const series = payload?.series || {};
    return upcomingIndices(payload?.valid_times, nowMs).map((i) => {
        const speed = series.wind_speed_kt?.[i];
        const gust = series.gust_kt?.[i];
        const summary = summariseRunway(ends, forecastComponents(payload, ends, i), speed, gust);
        const gusting = Number.isFinite(gust) && Number.isFinite(speed) && Math.round(gust) > Math.round(speed);
        return {
            t: Date.parse(payload.valid_times[i]),
            iso: payload.valid_times[i],
            speed: Number.isFinite(speed) ? speed : null,
            gust: gusting ? gust : null,
            dir: Number.isFinite(series.wind_dir_deg?.[i]) ? series.wind_dir_deg[i] : null,
            cross: summary?.cross ?? null,
            crossFrom: summary?.crossFrom ?? null,
            gustCross: summary && Number.isFinite(summary.gustCross) && Math.round(summary.gustCross) > Math.round(summary.cross) ? summary.gustCross : null,
            favoured: summary?.favoured ?? null,
            head: summary?.head ?? null,
        };
    });
}

/**
 * One step in words, for the line under the chart. The Public view gets the crosswind alone;
 * `full` adds the wind and the headwind, which is everything a row of the old table held.
 */
export function stepSentence(step, { full = false } = {}) {
    const when = `${localLabel(step.iso)} (${zuluLabel(step.iso)})`;
    if (step.cross === null) return `${when}: the run has no wind for this step.`;
    const parts = [];
    if (full) {
        const gust = step.gust !== null ? `, gusting ${Math.round(step.gust)}` : '';
        parts.push(`wind ${windLabel(step.dir, step.speed)}${gust}`);
    }
    const from = step.crossFrom ? ` from the ${COMPASS_WORDS[step.crossFrom] ?? step.crossFrom}` : '';
    const inGusts = step.gustCross !== null ? `, ${fmtKt(step.gustCross)} kt in gusts` : '';
    parts.push(`crosswind ${fmtKt(step.cross)} kt${from}${inGusts}`);
    if (full) {
        if (step.favoured === null) parts.push('no headwind to speak of on either end');
        else parts.push(`${step.head < 0 ? 'tailwind' : 'headwind'} ${fmtKt(Math.abs(step.head))} kt on Rwy ${runwayNumber(step.favoured)}`);
    }
    return `${when}: ${parts.join('; ')}.`;
}

/**
 * Labels for the time axis at whole hours, thinned so they do not touch: `[{ t, text, anchor }]`.
 * Mountain time for the Public view ("8 PM"), Zulu for the others ("03Z").
 */
export function stepTicks(times, innerWidth, { zulu = false } = {}) {
    const hours = times.filter((t) => t % 3600000 === 0);
    if (hours.length === 0 || !(innerWidth > 0)) return [];
    const span = Math.max(1, times.at(-1) - times[0]);
    const perHourPx = (innerWidth * 3600000) / span;
    const every = [1, 2, 3, 6].find((n) => perHourPx * n >= (zulu ? 40 : 56)) ?? 6;
    return hours.filter((_, i) => i % every === 0).map((t) => ({
        t,
        text: zulu ? `${String(new Date(t).getUTCHours()).padStart(2, '0')}Z` : mountainClock(t),
        anchor: t === times[0] ? 'start' : (t === times.at(-1) ? 'end' : 'middle'),
    }));
}

/**
 * The stretches of a gust line: `[[{ t, value }, ...], ...]`. A gust is drawn from the
 * sustained line of the step before it, up to the gust and back down to the step after, so
 * one gusty step still shows; where there is no gust nothing is drawn over the sustained line.
 */
export function gustRuns(steps, key, gustKey) {
    const gusty = (i) => i >= 0 && i < steps.length && steps[i][gustKey] !== null && steps[i][key] !== null;
    const runs = [];
    let run = [];
    steps.forEach((step, i) => {
        if (step[key] !== null && (gusty(i) || gusty(i - 1) || gusty(i + 1))) {
            run.push({ t: step.t, value: step[gustKey] ?? step[key] });
        } else if (run.length) {
            runs.push(run);
            run = [];
        }
    });
    if (run.length) runs.push(run);
    return runs.filter((stretch) => stretch.length >= 2);
}

/** A round top for an axis of knots that starts at zero: at least 10, in steps of 10. */
export function knotsTop(values) {
    const most = Math.max(0, ...values.filter(Number.isFinite));
    return Math.max(10, Math.ceil(most / 10) * 10);
}

// ---- DOM ----------------------------------------------------------------------------------

function el(tag, className, text) {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text !== undefined) node.textContent = text;
    return node;
}

function figure(label, value, detail) {
    const box = el('div', 'now-figure');
    box.append(el('span', 'now-label', label), el('span', 'now-value', value));
    if (detail) box.append(el('span', 'now-detail', detail));
    return box;
}

function renderNow(wind, headings, nowMs) {
    const stamp = document.getElementById('nowStamp');
    const box = document.getElementById('runwayNow');
    if (!stamp || !box) return;
    box.replaceChildren();
    if (!wind) {
        stamp.textContent = 'The latest KVEL observation is not available right now.';
        return;
    }
    stamp.textContent = wind.time
        ? `Observed ${zuluLabel(wind.time)}, ${localLabel(wind.time)}${ageSuffix(wind.time, nowMs)}. Gusts are not in the live feed.`
        : 'Latest observation.';

    box.append(figure('Wind', windLabel(wind.dirDeg, wind.speedKt)));
    for (const pair of runwayPairs(headings)) {
        const summary = summariseRunway(pair.ends, windComponents(wind.speedKt, wind.dirDeg, pair.ends[0]), wind.speedKt);
        box.append(figure(`Crosswind, Rwy ${pair.label}`, summary ? `${fmtKt(summary.cross)} kt` : '—',
            summary?.crossFrom ? `from the ${summary.crossFrom}` : ''));
        box.append(figure('Headwind', summary?.favoured ? `${fmtKt(Math.abs(summary.head))} kt` : '—',
            summary?.favoured ? `on Rwy ${runwayNumber(summary.favoured)}` : 'calm or straight across'));
    }
}

// ---- the chart ----------------------------------------------------------------------------

const IDLE = 'Point at the chart, or tap it, for one step.';

let state = null;   // { payload, wind, nowMs }
let redraw = null;

const points = (list, x, y, key) => list.map((step) => `${x(step.t).toFixed(1)},${y(step[key]).toFixed(1)}`).join(' ');

/** The stretches of consecutive steps that have a number for `key`: a gap stays a gap. */
function stretches(steps, key) {
    const out = [];
    let run = [];
    for (const step of steps) {
        if (step[key] !== null) {
            run.push(step);
        } else if (run.length) {
            out.push(run);
            run = [];
        }
    }
    if (run.length) out.push(run);
    return out;
}

// A line over a faint fill, and a dashed line wherever there is a gust above it.
function linePanel({ title, height, steps, key, gustKey, top, observed = null }) {
    return {
        title,
        height,
        domain: [0, top],
        ticks: [0, top / 2, top],
        tickLabel: (tick) => String(tick),
        draw({ group, x, y }) {
            for (const run of stretches(steps, key)) {
                if (run.length < 2) continue;
                const line = points(run, x, y, key);
                group.append(
                    svg('polygon', { class: 'town-chart-area', points: `${x(run[0].t).toFixed(1)},${y(0)} ${line} ${x(run.at(-1).t).toFixed(1)},${y(0)}` }),
                    svg('polyline', { class: 'town-chart-line', points: line }),
                );
            }
            for (const run of gustRuns(steps, key, gustKey)) {
                group.append(svg('polyline', { class: 'aviation-gust-line', points: points(run, x, y, 'value') }));
            }
            if (observed) group.append(svg('circle', { class: 'town-chart-dot', cx: x(observed.t), cy: y(Math.min(observed.value, top)), r: 4 }));
        },
    };
}

function draw(width) {
    const box = document.getElementById('crosswindChart');
    const readout = document.getElementById('crosswindReadout');
    const legend = document.getElementById('crosswindLegend');
    if (!box || !state) return;
    const { payload, wind, nowMs } = state;
    const pairs = runwayPairs(payload.runway_headings_deg);
    const full = currentView() !== 'public';
    const perPair = pairs.map((pair) => ({ pair, steps: crosswindSteps(payload, pair.ends, nowMs) }));
    const steps = perPair[0]?.steps ?? [];
    if (steps.length < 2) {
        box.replaceChildren();
        if (readout) readout.textContent = '';
        if (legend) legend.hidden = true;
        return;
    }

    const narrow = width < NARROW_PX;
    const times = steps.map((step) => step.t);
    const frame = stackLayout(width, []);
    // A recent observation sits just left of the first step, on the first runway's panel.
    let observed = null;
    if (wind?.time && nowMs - Date.parse(wind.time) <= OBS_ON_CHART_MS && Date.parse(wind.time) < times[0]) {
        const summary = summariseRunway(pairs[0].ends, windComponents(wind.speedKt, wind.dirDeg, pairs[0].ends[0]), wind.speedKt);
        if (summary) observed = { t: Date.parse(wind.time), value: summary.cross };
    }

    const panels = perPair.map(({ pair, steps: pairSteps }, i) => linePanel({
        title: `Crosswind on Rwy ${pair.label} (kt)`,
        height: narrow ? 150 : 180,
        steps: pairSteps,
        key: 'cross',
        gustKey: 'gustCross',
        top: knotsTop([...pairSteps.flatMap((step) => [step.cross, step.gustCross]), i === 0 ? observed?.value : null]),
        observed: i === 0 ? observed : null,
    }));

    if (full) {
        // The wind itself, with an arrow at each labelled hour pointing the way the air is moving.
        const top = knotsTop(steps.flatMap((step) => [step.speed, step.gust]));
        const windPanel = linePanel({ title: 'Wind and gusts (kt)', height: narrow ? 96 : 108, steps, key: 'speed', gustKey: 'gust', top });
        const lines = windPanel.draw;
        const arrowAt = new Set(stepTicks(times, frame.right - frame.left, { zulu: true }).map((tick) => tick.t));
        windPanel.domain = [-top * 0.45, top];
        windPanel.draw = (area) => {
            lines(area);
            const row = (area.y(0) + area.bottom) / 2;
            for (const step of steps) {
                if (!arrowAt.has(step.t) || step.dir === null || step.speed === null || Math.round(step.speed) === 0) continue;
                area.group.append(svg('path', {
                    class: 'town-chart-arrow', d: 'M0,6 L0,-6 M-3.5,-2 L0,-6 L3.5,-2',
                    transform: `translate(${area.x(step.t).toFixed(1)},${row.toFixed(1)}) rotate(${(step.dir + 180) % 360})`,
                }));
            }
        };
        panels.push(windPanel);
    }

    const first = observed ? observed.t : times[0];
    drawStack({
        box,
        width,
        times,
        xDomain: [first, times.at(-1)],
        panels,
        ticks: stepTicks(times, (frame.right - frame.left) * ((times.at(-1) - times[0]) / (times.at(-1) - first)), { zulu: full }),
        className: 'aviation-svg',
        ariaLabel: `Forecast crosswind on runway ${pairs.map((pair) => pair.label).join(' and ')} at Vernal in knots, sustained and in gusts, `
            + `over the next ${Math.round((times.at(-1) - times[0]) / 3600000)} hours${full ? ', with the wind speed, gusts and direction' : ''}`,
        onPoint: (index) => { if (readout) readout.textContent = index === null ? IDLE : stepSentence(steps[index], { full }); },
    });
    if (readout) readout.textContent = IDLE;
    if (legend) {
        legend.hidden = false;
        const show = { gust: steps.some((step) => step.gustCross !== null || (full && step.gust !== null)), observed: observed !== null, arrow: full };
        for (const key of legend.querySelectorAll('[data-series]')) {
            if (key.dataset.series in show) key.hidden = !show[key.dataset.series];
        }
    }
}

function renderForecast(payload, wind, nowMs) {
    const stamp = document.getElementById('forecastStamp');
    const box = document.getElementById('crosswindChart');
    delete document.documentElement.dataset.chartRunwayHrrr;
    if (!payload) {
        state = null;
        if (stamp) stamp.textContent = 'The latest HRRR runway-wind forecast is not available right now.';
        if (box) box.replaceChildren();
        return;
    }
    const steps = upcomingIndices(payload.valid_times, nowMs);
    const model = (payload.product === 'aviation_crosswind' && MODEL_NAMES[payload.model]) || 'HRRR';
    const issued = payload.generated_at
        ? `, issued ${zuluLabel(payload.generated_at)}${ageSuffix(payload.generated_at, nowMs)}`
        : '';

    if (stamp) {
        stamp.textContent = steps.length >= 2
            ? `${model} run ${zuluLabel(payload.init_time)}${issued}. The ${steps.length} steps from now on, 15 minutes apart.`
            : `${model} run ${zuluLabel(payload.init_time)}${issued} has no steps left in the future. The forecast comes back when the next run lands.`;
    }
    if (steps.length >= 2 && payload.init_time) document.documentElement.dataset.chartRunwayHrrr = payload.init_time;
    state = { payload, wind, nowMs };
    if (!box) return;
    if (redraw) redraw();
    else redraw = drawAtWidth(box, draw);
}

async function fetchJson(url) {
    const res = await fetch(url, { cache: 'no-store' });
    if (!res.ok) throw new Error(`${url}: ${res.status}`);
    return res.json();
}

async function loadForecast() {
    try {
        const name = await getLatestFilename(CROSSWIND_PREFIX, 'forecasts');
        return await fetchJson(`/api/static/forecasts/${name}`);
    } catch (err) {
        console.warn('aviation: no crosswind forecast', err);
        return null;
    }
}

async function loadWind() {
    try {
        const name = await getLatestFilename('map_obs_', 'observations');
        return stationWind(await fetchJson(`/api/static/observations/${name}`));
    } catch (err) {
        console.warn('aviation: no KVEL observation', err);
        return null;
    }
}

async function initAviation() {
    const [payload, wind] = await Promise.all([loadForecast(), loadWind()]);
    const nowMs = Date.now();
    renderNow(wind, payload?.runway_headings_deg || KVEL_RUNWAY_HEADINGS, nowMs);
    renderForecast(payload, wind, nowMs);
    // The chart's panels and its clock depend on the view: draw it again when the view changes.
    document.addEventListener('weatherview', () => { if (redraw) redraw(); });
}

if (typeof document !== 'undefined' && document.querySelector('body[data-page-type="aviation"]')) {
    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', initAviation);
    } else {
        initAviation();
    }
}
