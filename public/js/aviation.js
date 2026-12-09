// Aviation page: four airports in and beside the Uintah Basin (Vernal, Roosevelt, Rangely and
// Duchesne), their ceilings, visibility and runway winds, now and forecast.
//
// This module draws what every view shares, the airport picker above the tabs (each airport
// with its runway diagram and the category it reports now), and the Public view: what the
// chosen airport reports now, in words, and the crosswind on its runways from HRRR.
// The Industry view is flightRisk.js; the Forecasters view is flightSources.js, with the
// tropopause in tropopause.js. No part is in two views (John, 8 Dec 2026).
//
//   - Now: the station feed (map_obs, every 5 minutes) and, when it reaches this box, the
//     airports' METARs (airport_wx), which alone can say a sky has no ceiling. The feed is raw
//     SI and api.js does not convert it, so this page converts at display time (met.js).
//   - The crosswind: HRRR sub-hourly, pushed hourly per airport as
//     forecast_hrrr_<airport>_crosswind_YYYYMMDD_HHMMZ.json. Runways are named from the FAA's
//     table (airports.js), never from the heading.
//
// Charts are hand-built SVG through chartStack.js, as on the weather page: no chart library,
// no zoom, and a pointer that reads one step in words. Steps already in the past are hidden.
//
// Conventions: directions are degrees true, as in the payload and in METARs. For a runway end
// with heading h and wind from d at speed V, headwind = V cos(d - h) and crosswind =
// V sin(d - h); a positive crosswind blows from the right of a pilot rolling along h. These are
// the producer's conventions, and the tests check that they reproduce its series.

import { AIRPORTS, endForHeading } from './airports.js';
import { airportWxFile, crosswindFile, observationsFile } from './aviationData.js';
import { aviationState, setAirport, setDetailed, setUnits } from './aviationState.js';
import { drawStack, NARROW_PX, stackLayout } from './chartStack.js';
import { categoryText, flightCategory, reportNow } from './flightCategory.js';
import { getCardinalDirection } from './mapUtils.js';
import { heightLabel, knotsLabel, toKnots, visibilityLabel } from './met.js';
import { mountainClock } from './mountainTime.js';
import { drawRunwayDiagram } from './runwayDiagram.js';
import { drawAtWidth, svg } from './svgKit.js';
import { currentView } from './weatherViews.js';

export { toKnots };

export const STATION_ID = 'KVEL';
const TIME_ZONE = 'America/Denver';

const MODEL_NAMES = { hrrr_subh: 'HRRR sub-hourly', hrrr: 'HRRR' };

// An observation older than this is left off the chart, so it cannot stretch the time axis.
const OBS_ON_CHART_MS = 90 * 60 * 1000;

// A step stays on screen until it is more than half a 15 min step old.
const STEP_GRACE_MS = 7.5 * 60 * 1000;

// Below this the wind is reported as calm and no runway end is favoured.
const CALM_KT = 0.5;

/** Head and cross components of a wind on a runway end. Positive cross = from the right. */
export function windComponents(speedKt, fromDeg, headingDeg) {
    if (!Number.isFinite(speedKt) || !Number.isFinite(fromDeg) || !Number.isFinite(headingDeg)) return null;
    const angle = ((fromDeg - headingDeg) * Math.PI) / 180;
    return { head: speedKt * Math.cos(angle), cross: speedKt * Math.sin(angle) };
}

/**
 * A runway number worked out from a true heading (floor, not round; 0 is 36), as the producer
 * labels its series. Only a fallback: a runway's real number is the FAA's (airports.js), which
 * comes from the magnetic heading and differs at Roosevelt and Duchesne.
 */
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
 * The name of a runway end at a true heading: the FAA's designator when `airport` has an end
 * within 5° of it, else (no airport given) the number worked out from the heading. With an
 * airport and no such end, null: a heading that is no runway of it is not named as one.
 */
export function endName(heading, airport = null) {
    if (!airport) return runwayNumber(heading);
    return endForHeading(airport, heading)?.end.designator ?? null;
}

/**
 * Group runway-end headings into physical runways: [179, 359] -> one runway, "17/35".
 * The two ends of one strip share a crosswind and split the headwind, so the page shows one
 * set of numbers per strip instead of two mirror-image columns. With an airport the label is
 * the FAA's; a pair with an end the airport does not have gets a null label.
 */
export function runwayPairs(headings, airport = null) {
    const left = (headings || []).filter(Number.isFinite).sort((a, b) => a - b);
    const pairs = [];
    while (left.length) {
        const first = left.shift();
        const i = left.findIndex((other) => isReciprocal(first, other));
        const ends = i >= 0 ? [first, left.splice(i, 1)[0]] : [first];
        const names = ends.map((end) => endName(end, airport));
        pairs.push({ ends, label: names.includes(null) ? null : names.join('/') });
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

/**
 * The runway end of an airport with the most headwind from a wind, among all its runways, as
 * its designator: what the detailed diagram marks. Null when calm, or straight across all.
 */
export function favouredEnd(airport, wind) {
    if (!airport || !wind || !Number.isFinite(wind.speedKt) || wind.speedKt < CALM_KT || !Number.isFinite(wind.dirDeg)) return null;
    let best = null;
    for (const runway of airport.runways) {
        for (const end of runway.ends) {
            const head = windComponents(wind.speedKt, wind.dirDeg, end.trueHeading).head;
            if (head >= CALM_KT && (best === null || head > best.head)) best = { head, designator: end.designator };
        }
    }
    return best?.designator ?? null;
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
 * The newest wind of one station in a raw observation file ([{stid, variable, value, units,
 * date_time}]). Returns { speedKt, dirDeg, time } or null. Speed is converted using the row's
 * own units.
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

/** A speed in the chosen units alone, for a sentence: "3 kt" or "2 m/s"; '—' for no number. */
export function speedWords(knots, units = 'us') {
    return knotsLabel(knots, { units, brackets: false }) ?? '—';
}

/** Direction to the nearest 10 degrees, three digits, 360 for north: '290°'. */
export function directionLabel(deg) {
    if (!Number.isFinite(deg)) return '—';
    const tens = Math.round(deg / 10) * 10;
    return `${String(tens % 360 || 360).padStart(3, '0')}°`;
}

export function windLabel(dirDeg, speedKt, units = 'us') {
    if (!Number.isFinite(speedKt)) return '—';
    if (Math.round(speedKt) === 0) return 'Calm';
    return `${directionLabel(dirDeg)} ${speedWords(speedKt, units)}`;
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
export function ageSuffix(iso, nowMs) {
    const minutes = Math.round((nowMs - Date.parse(iso)) / 60000);
    if (!Number.isFinite(minutes) || minutes < 0) return '';
    return minutes < 90 ? ` (${minutes} min ago)` : ` (${Math.round(minutes / 60)} h ago)`;
}

export const COMPASS_WORDS = {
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
 * One step in words, for the line under a chart. The crosswind alone, or with `full` the wind
 * and the headwind too. One amount each, in the chosen units: a sentence with several amounts
 * carries no brackets (the site's rule). `airport` names the runway end from the FAA's table.
 */
export function stepSentence(step, { full = false, units = 'us', airport = null } = {}) {
    const when = `${localLabel(step.iso)} (${zuluLabel(step.iso)})`;
    if (step.cross === null) return `${when}: the run has no wind for this step.`;
    const parts = [];
    if (full) {
        const gust = step.gust !== null ? `, gusting ${speedWords(step.gust, units).replace(/ (kt|m\/s)$/, '')}` : '';
        parts.push(`wind ${windLabel(step.dir, step.speed, units)}${gust}`);
    }
    const from = step.crossFrom ? ` from the ${COMPASS_WORDS[step.crossFrom] ?? step.crossFrom}` : '';
    const inGusts = step.gustCross !== null ? `, ${speedWords(step.gustCross, units)} in gusts` : '';
    parts.push(`crosswind ${speedWords(step.cross, units)}${from}${inGusts}`);
    if (full) {
        if (step.favoured === null) parts.push('no headwind to speak of on either end');
        else parts.push(`${step.head < 0 ? 'tailwind' : 'headwind'} ${speedWords(Math.abs(step.head), units)} on Rwy ${endName(step.favoured, airport) ?? runwayNumber(step.favoured)}`);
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
    const every = [1, 2, 3, 6, 12].find((n) => perHourPx * n >= (zulu ? 40 : 56)) ?? 12;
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

/** The words for a report's category: "MVFR", "IFR or worse", "Not known" or "Delayed". */
export function reportCategoryWords(report) {
    if (!report) return { words: 'Not known', category: null };
    if (report.delayed) return { words: 'Delayed', category: null };
    const result = flightCategory(report.ceiling, report.visibility);
    return { words: categoryText(result) ?? 'Not known', category: result.category, atLeast: result.atLeast };
}

/**
 * The runway figures under "Now at", `[{ label, value, detail }]`: each runway's crosswind, and
 * its headwind only when there is one. Calm, or a wind straight across, has no headwind to give,
 * and a figure of "—" would only take the room.
 */
export function runwayFigures(airport, wind, units = 'us') {
    const figures = [];
    for (const runway of airport.runways) {
        const ends = runway.ends.map((end) => end.trueHeading);
        const summary = summariseRunway(ends, windComponents(wind.speedKt, wind.dirDeg, ends[0]), wind.speedKt);
        const label = runway.ends.map((end) => end.designator).join('/');
        figures.push({
            label: `Crosswind, Rwy ${label}`,
            value: summary ? knotsLabel(summary.cross, { units }) : '—',
            detail: summary?.crossFrom ? `from the ${COMPASS_WORDS[summary.crossFrom] ?? summary.crossFrom}` : '',
        });
        if (summary?.favoured) {
            figures.push({
                label: `Headwind, Rwy ${label}`,
                value: knotsLabel(Math.abs(summary.head), { units }),
                detail: `on Rwy ${endName(summary.favoured, airport)}`,
            });
        }
    }
    return figures;
}

// ---- drawing ------------------------------------------------------------------------------

function el(tag, className, text) {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text !== undefined) node.textContent = text;
    return node;
}

function figure(label, value, detail) {
    const box = el('div', 'now-figure');
    const shown = el('span', 'now-value');
    // "2,900 ft (880 m)": the other unit's bracket is kept whole, and goes to the next line
    // when it must, never split inside it.
    const at = value.indexOf(' (');
    if (at > 0) shown.append(value.slice(0, at), ' ', el('span', 'now-other', value.slice(at + 1)));
    else shown.textContent = value;
    box.append(el('span', 'now-label', label), shown);
    if (detail) box.append(el('span', 'now-detail', detail));
    return box;
}

/** A category chip: a ring for VFR, a filled dot below it, grey for not known. */
function categoryChip(words, category) {
    const chip = el('span', 'flight-chip');
    chip.dataset.category = category ?? 'unknown';
    chip.append(el('span', 'flight-chip-mark'), el('span', 'flight-chip-text', words));
    return chip;
}

/** A line chart panel: a line over a faint fill, and a dashed line wherever there is a gust above it. */
export function linePanel({ title, height, steps, key, gustKey, top, observed = null }) {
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

/**
 * The wind itself, in knots, with an arrow at each of `arrowTimes` pointing the way the air is
 * moving. The Industry view stacks it under the chance of low cloud.
 */
export function windPanel({ steps, height, arrowTimes }) {
    const top = knotsTop(steps.flatMap((step) => [step.speed, step.gust]));
    const panel = linePanel({ title: 'Wind and gusts (kt)', height, steps, key: 'speed', gustKey: 'gust', top });
    const lines = panel.draw;
    const arrowAt = new Set(arrowTimes);
    panel.domain = [-top * 0.45, top];
    panel.ticks = [0, top / 2, top];
    panel.draw = (area) => {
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
    return panel;
}

// ---- the airport picker (every view) -----------------------------------------------------

let feedRows = null;
let airportWx = null;

function airportWind(id) {
    return stationWind(feedRows, id);
}

function renderPicker() {
    const box = document.getElementById('airport-picker');
    if (!box) return;
    const { airport: chosen, detailed } = aviationState();
    const nowMs = Date.now();
    box.replaceChildren();
    for (const airport of AIRPORTS) {
        const button = el('button', 'airport-choice');
        button.type = 'button';
        button.setAttribute('aria-pressed', String(airport.id === chosen.id));
        button.dataset.airport = airport.id;
        const wind = airportWind(airport.id);
        const report = reportNow({ feedRows, airportWx, id: airport.id, nowMs });
        const { words, category } = reportCategoryWords(report);
        const text = el('span', 'airport-choice-text');
        text.append(el('span', 'airport-choice-id', airport.id), el('span', 'airport-choice-name', airport.name), categoryChip(words, category));
        button.append(drawRunwayDiagram(airport, { detailed, wind, favoured: favouredEnd(airport, wind) }), text);
        button.addEventListener('click', () => setAirport(airport.id));
        box.append(button);
    }
}

function renderControls() {
    const { units, detailed } = aviationState();
    const unitsSwitch = document.getElementById('aviation-units');
    if (unitsSwitch) {
        unitsSwitch.setAttribute('aria-checked', String(units === 'metric'));
        unitsSwitch.classList.toggle('active', units === 'metric');
    }
    const detail = document.getElementById('aviation-detailed');
    if (detail) detail.setAttribute('aria-checked', String(detailed));
    for (const node of document.querySelectorAll('[data-airport-name]')) {
        const { airport } = aviationState();
        node.textContent = `${airport.name} (${airport.id})`;
    }
}

// ---- Public: now, in words ---------------------------------------------------------------

function renderNow() {
    const stamp = document.getElementById('nowStamp');
    const box = document.getElementById('runwayNow');
    if (!stamp || !box) return;
    const { airport, units } = aviationState();
    const nowMs = Date.now();
    box.replaceChildren();
    const wind = airportWind(airport.id);
    const report = reportNow({ feedRows, airportWx, id: airport.id, nowMs });
    if (!wind && !report) {
        stamp.textContent = `The latest report from ${airport.name} is not available right now.`;
        return;
    }

    const parts = [];
    if (report?.time) {
        const what = report.source === 'metar' ? 'Reported (METAR)' : 'Observed';
        parts.push(`${what} ${zuluLabel(report.time)}, ${localLabel(report.time)}${ageSuffix(report.time, nowMs)}.`);
        if (report.delayed) parts.push('That is too old to call now, so no category is given until the next report arrives.');
    } else if (wind?.time) {
        parts.push(`Observed ${zuluLabel(wind.time)}, ${localLabel(wind.time)}${ageSuffix(wind.time, nowMs)}.`);
    }
    if (report?.source === 'feed' && report.ceiling === null) {
        parts.push('The station feed sends a ceiling only when there is one, so with no ceiling in it the ceiling is not known here.');
    }
    stamp.textContent = parts.join(' ');

    const category = reportCategoryWords(report);
    const categoryBox = figure('Flight category', '', category.category ? 'AIM 7-1-7, from the ceiling and visibility' : '');
    categoryBox.querySelector('.now-value').append(categoryChip(category.words, category.category));
    box.append(categoryBox);

    const ceilingText = report?.ceiling === 'none'
        ? 'None'
        : (heightLabel(report?.ceiling, { units }) ?? 'Not known');
    box.append(figure('Ceiling', ceilingText, report?.ceiling === 'none' ? 'no broken or overcast layer reported' : 'above the ground'));
    box.append(figure('Visibility', visibilityLabel(report?.visibility, { units, atLeast: report?.atLeast, below: report?.below }) ?? 'Not known'));

    if (wind) {
        const other = units === 'metric' ? 'us' : 'metric';
        box.append(figure('Wind', windLabel(wind.dirDeg, wind.speedKt, units), Math.round(wind.speedKt) === 0 ? '' : speedWords(wind.speedKt, other)));
        for (const one of runwayFigures(airport, wind, units)) box.append(figure(one.label, one.value, one.detail));
    }
}

// ---- Public: the crosswind chart ---------------------------------------------------------

const IDLE = 'Point at the chart, or tap it, for one step.';

let chart = null;   // { payload, airport, nowMs }
let redraw = null;

function drawCrosswind(width) {
    const box = document.getElementById('crosswindChart');
    const readout = document.getElementById('crosswindReadout');
    const legend = document.getElementById('crosswindLegend');
    if (!box || !chart) return;
    const { payload, airport, nowMs } = chart;
    const { units } = aviationState();
    // In the FAA table's order: the main runway first.
    const order = (pair) => airport.runways.findIndex((runway) => runway.ends.some((end) => endName(pair.ends[0], airport) === end.designator));
    const pairs = runwayPairs(payload.runway_headings_deg, airport).filter((pair) => pair.label !== null)
        .sort((a, b) => order(a) - order(b));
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
    const wind = airportWind(airport.id);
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

    const first = observed ? observed.t : times[0];
    drawStack({
        box,
        width,
        times,
        xDomain: [first, times.at(-1)],
        panels,
        ticks: stepTicks(times, (frame.right - frame.left) * ((times.at(-1) - times[0]) / (times.at(-1) - first))),
        className: 'aviation-svg',
        ariaLabel: `Forecast crosswind on runway ${pairs.map((pair) => pair.label).join(' and ')} at ${airport.name} in knots, sustained and in gusts, `
            + `over the next ${Math.round((times.at(-1) - times[0]) / 3600000)} hours`,
        onPoint: (index) => {
            if (!readout) return;
            if (index === null) { readout.textContent = IDLE; return; }
            readout.textContent = perPair.map(({ pair, steps: pairSteps }) => {
                const sentence = stepSentence(pairSteps[index], { units, airport });
                return pairs.length > 1 ? `Rwy ${pair.label}, ${sentence}` : sentence;
            }).join(' ');
        },
    });
    if (readout) readout.textContent = IDLE;
    if (legend) {
        legend.hidden = false;
        const show = { gust: steps.some((step) => step.gustCross !== null), observed: observed !== null };
        for (const key of legend.querySelectorAll('[data-series]')) {
            if (key.dataset.series in show) key.hidden = !show[key.dataset.series];
        }
    }
}

async function renderCrosswind() {
    const section = document.getElementById('crosswind');
    const stamp = document.getElementById('forecastStamp');
    const box = document.getElementById('crosswindChart');
    if (!section) return;
    const { airport } = aviationState();
    const payload = await crosswindFile(airport.id);
    // The reader may have picked another airport while this one loaded.
    if (aviationState().airport.id !== airport.id) return;
    delete document.documentElement.dataset.chartRunwayHrrr;
    if (!payload || payload.airport !== airport.id) {
        // No forecast for this airport on this box: the part is not shown.
        chart = null;
        section.hidden = true;
        if (box) box.replaceChildren();
        return;
    }
    section.hidden = false;
    const nowMs = Date.now();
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
    // Rhiannon's summary is of KVEL's run: it is matched to that file alone (llmText.js).
    if (steps.length >= 2 && payload.init_time && airport.id === 'KVEL') document.documentElement.dataset.chartRunwayHrrr = payload.init_time;
    chart = { payload, airport, nowMs };
    if (!box) return;
    if (redraw) redraw();
    else redraw = drawAtWidth(box, drawCrosswind);
}

// ---- start --------------------------------------------------------------------------------

function renderAll() {
    renderControls();
    renderPicker();
    renderNow();
}

async function initAviation() {
    document.getElementById('aviation-units')?.addEventListener('click', () => {
        setUnits(aviationState().units === 'metric' ? 'us' : 'metric');
    });
    document.getElementById('aviation-detailed')?.addEventListener('click', () => {
        setDetailed(!aviationState().detailed);
    });
    renderControls();
    const [rows, reports] = await Promise.all([observationsFile(), airportWxFile()]);
    feedRows = Array.isArray(rows) ? rows : null;
    airportWx = reports;
    renderAll();
    renderCrosswind();
    document.addEventListener('aviationchange', (event) => {
        renderAll();
        if (chart?.airport.id !== event.detail.airport.id) renderCrosswind();
        else if (redraw) redraw();
    });
}

if (typeof document !== 'undefined' && document.querySelector('body[data-page-type="aviation"]')) {
    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', initAviation);
    } else {
        initAviation();
    }
}

// The view decides nothing on this module's charts any more, but a hidden chart is drawn at
// width zero: draw it again when the Public view comes back.
if (typeof document !== 'undefined') {
    document.addEventListener('weatherview', () => { if (currentView() === 'public' && redraw) redraw(); });
}
