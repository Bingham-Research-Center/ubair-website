// GEFS rain and snow, day by day, on /forecast_weather's Industry view: for each day of the
// next two weeks, how many of the 31 model runs have any rain or snow, 1 in of snow or more,
// and 4 in of snow or more (John, 12 Dec 2026). One small panel per amount on a shared day
// axis, a bar a day; pointing at it reads one day in words; the same counts sit in a table
// behind a closed disclosure.
//
// A count of model runs, never a chance or a probability (the manifest's notes on
// gefs_precip). For the Basin floor as a whole, not a town: the mean of the model's grid cells
// below 1,850 m, nine of them to day 10 and three larger ones after. Snow is the model's water
// at a fixed ten to one. The line under the chart says all three.
//
// The answer comes from GET /api/weather-forecast/gefs/precip (about 2 kB), asked for when the
// reader reaches it. The section is not on the Public view, so Public never asks.
//
// The functions above the "drawing" line are pure and tested.

import { NARROW_PX, drawStack, stackLayout } from './chartStack.js';
import { elevationLabel, liquidLabel, snowLabel } from './met.js';
import { modelRunLabel, mountainClock, mountainDay, mountainWeekday } from './mountainTime.js';
import { drawAtWidth, svg } from './svgKit.js';
import { onUnitsChange, pageUnits } from './weatherUnits.js';
import { whenNear } from './whenNear.js';

const HOUR = 60 * 60 * 1000;
const FEET_PER_METRE = 1 / 0.3048;

export const PRECIP_UNAVAILABLE = 'The GEFS rain and snow counts are not available right now.';
export const PRECIP_NO_DAYS_AHEAD = 'The newest GEFS rain and snow forecast has no days still ahead. It will return with the next run.';

/** What to say in place of the chart, or null when the answer can be drawn. */
export function precipNotice(body) {
    if (body?.status === 'ok' && body.counts) return null;
    const init = Date.parse(body?.run);
    if (body?.reason === 'stale' && Number.isFinite(init)) {
        return `The newest GEFS rain and snow forecast is from ${modelRunLabel(init)}, which is too old to show.`;
    }
    if (body?.reason === 'none') return 'No GEFS rain and snow forecast has been received.';
    return PRECIP_UNAVAILABLE;
}

/**
 * The days still ahead of `now` (a day is kept until it ends) and each row's counts for them,
 * or null when there is nothing to draw:
 * `{ run, initMs, days: [{ startMs, endMs, midMs, whole }], rows: [{ key, kind, thresholdIn,
 * counts, of }], changeMs, counts }`. `changeMs` is where the Basin's grid cells change, or
 * null when that is not among the days shown.
 */
export function precipView(body, now) {
    if (precipNotice(body) !== null) return null;
    const { counts } = body;
    const kept = (Array.isArray(counts.days) ? counts.days : [])
        .map((day, i) => ({ i, startMs: Date.parse(day?.start), endMs: Date.parse(day?.end), whole: day?.whole !== false }))
        .filter((day) => Number.isFinite(day.startMs) && Number.isFinite(day.endMs) && day.endMs > day.startMs && day.endMs > now);
    if (kept.length === 0) return null;
    const pick = (list) => kept.map((day) => (Array.isArray(list) && Number.isFinite(list[day.i]) ? list[day.i] : null));
    const rows = (Array.isArray(counts.rows) ? counts.rows : [])
        .map((row) => ({ key: row.key, kind: row.kind, thresholdIn: row.thresholdIn, counts: pick(row.counts), of: pick(row.of) }))
        .filter((row) => row.counts.some((count) => count !== null));
    if (rows.length === 0) return null;
    const initMs = Date.parse(body.run);
    const changeAt = Number.isFinite(initMs) && Number.isFinite(counts.areaChange?.hour) ? initMs + counts.areaChange.hour * HOUR : null;
    const days = kept.map(({ startMs, endMs, whole }) => ({ startMs, endMs, midMs: (startMs + endMs) / 2, whole }));
    const shown = changeAt !== null && changeAt > days[0].startMs && changeAt < days.at(-1).endMs;
    return { run: body.run, initMs, days, rows, changeMs: shown ? changeAt : null, counts };
}

/** A panel's title: the amount in the reader's unit first, the other in brackets. */
export function rowTitle(row, units = 'us') {
    if (row.kind === 'liquid') return `Rain or snow, ${liquidLabel(row.thresholdIn, { units })} of water or more`;
    return `Snow, ${snowLabel(row.thresholdIn, { units })} or more`;
}

/** The same in few words, in the reader's unit alone, for a table heading or a sentence that names several. */
export function rowName(row, units = 'us') {
    if (row.kind === 'liquid') return 'rain or snow';
    return `${snowLabel(row.thresholdIn, { units, brackets: false })} of snow or more`;
}

/** "Fri 11 PM to Sat 11 PM": the hours a day covers, in Mountain time. */
export function daySpan(day) {
    return `${mountainWeekday(day.startMs)} ${mountainClock(day.startMs)} to ${mountainWeekday(day.endMs)} ${mountainClock(day.endMs)}`;
}

/** "23 of 31 runs", or null where the file has no count. */
export function countLabel(count, of) {
    return Number.isFinite(count) && Number.isFinite(of) ? `${count} of ${of} runs` : null;
}

/**
 * One day in words, for the pointer: "Sat 13 (Fri 11 PM to Sat 11 PM): rain or snow in 23 of
 * 31 runs; 1 in of snow or more in 3 of 31 runs; 4 in of snow or more in 0 of 31 runs."
 */
export function daySentence(view, index, units = 'us') {
    const day = view.days[index];
    if (!day) return '';
    const parts = view.rows.map((row) => {
        const label = countLabel(row.counts[index], row.of[index]);
        return label ? `${rowName(row, units)} in ${label}` : `${rowName(row, units)}: no count`;
    });
    return `${mountainDay(day.midMs)} (${daySpan(day)}): ${parts.join('; ')}.`;
}

/**
 * The day labels along the axis, at the middle of each day, `every` days apart where a day is
 * too narrow to label: `[{ t, text, anchor }]`.
 */
export function dayLabels(view, innerWidth, minPx = 44) {
    const span = view.days.at(-1).endMs - view.days[0].startMs;
    const perDay = innerWidth / Math.max(1, span / (24 * HOUR));
    const every = [1, 2, 3, 4, 7].find((step) => perDay * step >= minPx) ?? 7;
    return view.days.filter((_, i) => i % every === 0).map((day) => ({ t: day.midMs, text: mountainDay(day.midMs), anchor: 'middle' }));
}

/**
 * The line under the chart: the run and its age, what the Basin value is, when a day starts
 * and how snow is made. "GEFS ensemble run from Thu 11 AM (18Z), 11 hours old. ..."
 */
export function precipSource(view, now, units = 'us') {
    const age = Math.max(0, Math.round((now - view.initMs) / HOUR));
    const parts = [`GEFS ensemble run from ${modelRunLabel(view.initMs)}, ${age} hour${age === 1 ? '' : 's'} old.`];
    const { maxElevationM, areaChange, snowRatio } = view.counts;
    const below = Number.isFinite(maxElevationM)
        ? ` below ${elevationLabel(maxElevationM * FEET_PER_METRE, { units })} (${elevationLabel(maxElevationM * FEET_PER_METRE, { units: units === 'metric' ? 'us' : 'metric' })})`
        : '';
    const cells = areaChange && Number.isInteger(areaChange.before?.cells) && Number.isInteger(areaChange.after?.cells)
        ? `: ${areaChange.before.cells} of them to day ${Math.round(areaChange.hour / 24)}, ${areaChange.after.cells} larger ones after`
        : '';
    parts.push(`Each count is for the Basin floor, the mean of the model's grid cells${below}${cells}.`);
    const whole = view.days.find((day) => day.whole);
    if (whole) parts.push(`A day runs from ${mountainClock(whole.startMs)} to ${mountainClock(whole.endMs)} Mountain time.`);
    if (Number.isFinite(snowRatio)) parts.push(`Snow is the model's water at a fixed ${snowRatio} to 1.`);
    parts.push('A count of model runs, not an amount for any one town.');
    return parts.join(' ');
}

// ── drawing ───────────────────────────────────────────────────────────────────────────────

const REFRESH_MS = 30 * 60 * 1000;
const IDLE = 'Point at the chart, or tap it, for one day.';

let answer = null; // the answer from /api/weather-forecast/gefs/precip, or null before it arrives
let redraw = null;
const parts = {};

function drawChart(width) {
    const view = precipView(answer, Date.now());
    if (!view) return;
    const units = pageUnits();
    const narrow = width < NARROW_PX;
    const height = narrow ? 64 : 76;
    const frame = stackLayout(width, []);
    const top = Math.max(1, ...view.rows.flatMap((row) => row.of).filter(Number.isFinite));
    const ticks = [0, 10, 20, 30].filter((tick) => tick <= top);
    drawStack({
        box: parts.box,
        width,
        times: view.days.map((day) => day.midMs),
        xDomain: [view.days[0].startMs, view.days.at(-1).endMs],
        panels: view.rows.map((row) => ({
            title: rowTitle(row, units),
            height,
            domain: [0, top],
            ticks,
            tickLabel: String,
            draw({ group, x, y }) {
                view.days.forEach((day, i) => {
                    const count = row.counts[i];
                    if (!Number.isFinite(count) || count <= 0) return;
                    const left = x(day.startMs) + 1;
                    const right = x(day.endMs) - 1;
                    group.append(svg('rect', {
                        class: `gefs-count gefs-count-${row.kind}`,
                        x: left.toFixed(1), y: y(count).toFixed(1), width: Math.max(1, right - left).toFixed(1), height: (y(0) - y(count)).toFixed(1),
                    }));
                });
            },
        })),
        ticks: dayLabels(view, frame.right - frame.left),
        nowMs: Date.now(),
        marks: view.changeMs === null ? [] : [{ t: view.changeMs, label: 'coarser grid after' }],
        className: 'gefs-svg gefs-precip-svg',
        ariaLabel: `How many of the 31 GEFS model runs have ${view.rows.map((row) => rowName(row, units)).join(', ')} on each day of the next two weeks, for the Basin floor`,
        onPoint: (index) => {
            if (parts.readout) parts.readout.textContent = index === null ? IDLE : daySentence(view, index, units);
        },
    });
    if (parts.readout) parts.readout.textContent = IDLE;
}

function cell(tag, text) {
    const element = document.createElement(tag);
    element.textContent = text ?? '–';
    return element;
}

function fillTable(view, units) {
    const head = parts.table?.querySelector('thead tr');
    const body = parts.table?.querySelector('tbody');
    if (!head || !body) return;
    head.replaceChildren(cell('th', 'Day'), ...view.rows.map((row) => cell('th', rowName(row, units).replace(/^./, (c) => c.toUpperCase()))));
    for (const th of head.children) th.scope = 'col';
    body.replaceChildren(...view.days.map((day, i) => {
        const tr = document.createElement('tr');
        tr.append(cell('th', `${mountainDay(day.midMs)} (${daySpan(day)})`), ...view.rows.map((row) => cell('td', countLabel(row.counts[i], row.of[i]))));
        tr.firstChild.scope = 'row';
        return tr;
    }));
}

function show() {
    const now = Date.now();
    const notice = answer === null ? 'Loading the ensemble forecast…' : precipNotice(answer);
    const view = notice === null ? precipView(answer, now) : null;
    const units = pageUnits();
    if (parts.notice) {
        // A run that cannot be drawn says so in words; it never leaves an empty chart.
        parts.notice.textContent = view ? '' : (notice ?? PRECIP_NO_DAYS_AHEAD);
        parts.notice.hidden = Boolean(view);
    }
    if (parts.source) parts.source.textContent = view ? precipSource(view, now, units) : '';
    if (parts.numbers) parts.numbers.hidden = !view;
    if (!view) {
        parts.box.replaceChildren();
        if (parts.readout) parts.readout.textContent = '';
        return;
    }
    fillTable(view, units);
    if (redraw) redraw();
    else redraw = drawAtWidth(parts.box, drawChart);
}

async function load() {
    try {
        const response = await fetch('/api/weather-forecast/gefs/precip', { cache: 'no-store' });
        answer = await response.json();
    } catch (error) {
        console.warn('weather page: GEFS rain and snow unavailable', error);
        answer = { status: 'unavailable', reason: 'unreadable' };
    }
    show();
}

if (typeof document !== 'undefined') {
    const root = document.getElementById('gefs-precip');
    Object.assign(parts, {
        box: document.getElementById('gefs-precip-chart'),
        readout: document.getElementById('gefs-precip-readout'),
        notice: document.getElementById('gefs-precip-notice'),
        source: document.getElementById('gefs-precip-source'),
        numbers: document.getElementById('gefs-precip-numbers'),
        table: document.getElementById('gefs-precip-table'),
    });
    if (root && parts.box) {
        // Nothing is asked for until the reader reaches it; a hidden section is never near.
        whenNear(root, () => {
            load();
            setInterval(load, REFRESH_MS);
        });
        onUnitsChange(() => { if (answer) show(); });
    }
}
