// The tropopause over Vernal for the last 72 hours, on the Aviation page's Forecasters view.
//
// The ADS-B hub (brc-adsb-buffer) analyses the air above 5 km four times a day from the heights
// airliners report, and draws the result as a PNG of hexes. This module draws the same hexes
// in the browser from the numbers behind that figure:
//   aircraft_tropopause_kvel_YYYYMMDD_HHMMZ.json   (dataType `aircraft`; DATA_MANIFEST.json)
//
//   - A hex is 1.5 hours wide and 500 m deep. Its shade is the probability that the tropopause
//     is in it. No data is grey, never zero.
//   - Two lines are GFS's own tropopause at Vernal (thermal, and the 2-PVU surface). They are
//     a model's, drawn to compare, and no part of the hexes.
//   - Under the hexes, a meter for each six-hourly analysis: how many of the six measured
//     ingredients of a tropopause fold were present. John's call (7 Dec 2026): lamps and a
//     count, and no sentence grading how likely a fold is. The page holds no threshold: which
//     hexes are lit, and which ingredients count, are decided by the producer.
//
// On a phone the hexes are not drawn on the page (John, 7 Dec 2026): a hex would be a few
// pixels wide. The lamps and the meters are the whole of it there, and the pointer names the
// ingredients. The chart itself is behind a disclosure, and opens to fill the screen sideways.
//
// Plain SVG through svgKit.js and chartStack.js, as on the weather page: no chart library, no
// zoom, and a pointer that reads one time in words. A shade's hexes are one path, so the whole
// honeycomb is about ten elements. Colours are classes, set from tokens by the stylesheet.
//
// The functions above the "drawing" line are pure and tested.

import { getLatestFilename } from './api.js';
import { drawStack, NARROW_PX, stackLayout } from './chartStack.js';
import { modelRunLabel, mountainClock, mountainWeekday } from './mountainTime.js';
import { drawAtWidth, svg, svgText } from './svgKit.js';
import { currentView } from './weatherViews.js';

export const TROPOPAUSE_PREFIX = 'aircraft_tropopause_kvel_';
const HOUR_MS = 3600 * 1000;

// An analysis is made every six hours and reaches the site about half an hour after its time.
// One older than this has missed two in a row and is not drawn. The number is a first guess:
// change it with John.
export const STALE_AFTER_HOURS = 13;

/** The six ingredients the producer measures, by the ids in its file. No thresholds here. */
export const INGREDIENT_LABELS = Object.freeze({
    jet: 'Strong jet at 250 hPa',
    shear: 'Wind changing with height through the jet',
    tropopause: 'Tropopause low, falling or broken',
    height_falls: 'Heights falling under north-west flow',
    turbulence: 'Turbulence near the tropopause',
    stable_layers: 'Stable layers in climbs and descents',
});

// A chart narrower than this is a phone's, and draws no hexes: each would be under five pixels
// wide. A tablet still gets them. It is the chart's own width, not the window's.
export const HEXES_FROM_PX = 480;

/** How many shades the hexes are drawn in. A probability below the first is left unshaded. */
export const SHADES = 5;
const UNSHADED_BELOW = 0.02;

/** 0 for a hex too unlikely to shade, otherwise 1 (palest) to 5 (darkest). */
export function shadeOf(probability) {
    if (!Number.isFinite(probability) || probability < UNSHADED_BELOW) return 0;
    return Math.min(SHADES, Math.floor(probability * SHADES) + 1);
}

const isTime = (text) => typeof text === 'string' && Number.isFinite(Date.parse(text));
const finite = (value) => (Number.isFinite(value) ? value : null);

/**
 * What the chart draws, or null when the file is not one this page can read:
 *
 *   validMs, startMs   the analysis's time, and 72 hours (window_hours) before it
 *   rowM, columnMs     a hex's depth and width
 *   rows               bottom to top: { heightM, edge, cells: [{ t, p, isBreak }] }; p is null
 *                      where there is no data, and `edge` is 'floor' or 'ceiling' for the two
 *                      rows that hold what lies beyond the aircraft
 *   slots              every time a hex is centred on, in order: what the pointer steps through
 *   gfs                { points: [{ t, thermalM, pv2M }] } or null
 *   order, analyses    the ingredients' ids, and for each analysis { t, clear, on, unknown }
 *   lit                the hexes the producer lights: [{ t, heightM }]
 *   newest             { aircraft, poolHours, medianM, loM, hiM }, each null when not known
 */
export function tropopauseView(doc) {
    if (!doc || doc.product !== 'aircraft_tropopause' || !isTime(doc.valid_time)) return null;
    const validMs = Date.parse(doc.valid_time);
    const windowHours = Number(doc.window_hours);
    const rowM = Number(doc.hexes?.row_m);
    const columnH = Number(doc.hexes?.column_h);
    if (!(windowHours > 0) || !(rowM > 0) || !(columnH > 0) || !Array.isArray(doc.hexes?.rows)) return null;
    const at = (offsetH) => validMs + offsetH * HOUR_MS;

    const slots = new Set();
    const rows = [];
    for (const row of doc.hexes.rows) {
        if (!Number.isFinite(row?.height_m) || !Number.isFinite(row?.first_h) || !Array.isArray(row?.p)) return null;
        const breaks = new Set(Array.isArray(row.breaks) ? row.breaks : []);
        const cells = row.p.map((value, k) => {
            const t = at(row.first_h + k * columnH);
            slots.add(t);
            // A probability is 0 to 1. Anything else in the file is "no data", not a number to draw.
            const p = Number.isFinite(value) && value >= 0 && value <= 1 ? value : null;
            return { t, p, isBreak: p !== null && breaks.has(k) };
        });
        rows.push({ heightM: row.height_m, edge: row.edge === 'floor' || row.edge === 'ceiling' ? row.edge : null, cells });
    }
    if (rows.length === 0 || slots.size < 2) return null;
    rows.sort((a, b) => a.heightM - b.heightM);

    let gfs = null;
    const sent = doc.gfs;
    if (sent && Array.isArray(sent.offsets_h)) {
        const points = sent.offsets_h
            .map((offset, i) => ({ t: at(offset), thermalM: finite(sent.thermal_tropopause_m?.[i]), pv2M: finite(sent.pv2_surface_m?.[i]) }))
            .filter((point) => Number.isFinite(point.t) && (point.thermalM !== null || point.pv2M !== null))
            .sort((a, b) => a.t - b.t);
        if (points.length > 0) gfs = { points };
    }

    const order = (Array.isArray(doc.ingredients?.order) ? doc.ingredients.order : []).filter((id) => typeof id === 'string');
    const analyses = (Array.isArray(doc.ingredients?.analyses) ? doc.ingredients.analyses : [])
        .filter((analysis) => Number.isFinite(analysis?.offset_h) && Array.isArray(analysis.clear) && analysis.clear.length === order.length)
        .map((analysis) => {
            // true is present, false is absent, anything else is "could not be measured".
            const clear = analysis.clear.map((value) => (value === true || value === false ? value : null));
            return { t: at(analysis.offset_h), clear, on: clear.filter((value) => value === true).length, unknown: clear.filter((value) => value === null).length };
        })
        .sort((a, b) => a.t - b.t);

    const lit = Number.isFinite(doc.lit?.offset_h) && Array.isArray(doc.lit?.heights_m)
        ? doc.lit.heights_m.filter(Number.isFinite).map((heightM) => ({ t: at(doc.lit.offset_h), heightM }))
        : [];

    return {
        validMs,
        startMs: validMs - windowHours * HOUR_MS,
        rowM,
        columnMs: columnH * HOUR_MS,
        rows,
        slots: [...slots].sort((a, b) => a - b),
        gfs,
        order,
        analyses,
        lit,
        newest: {
            aircraft: finite(doc.newest?.aircraft),
            poolHours: finite(doc.newest?.pool_hours),
            medianM: finite(doc.newest?.median_m),
            loM: finite(doc.newest?.lo_m),
            hiM: finite(doc.newest?.hi_m),
        },
    };
}

/** Why nothing is drawn, in words, or null when the view can be drawn now. */
export function tropopauseNotice(view, nowMs) {
    if (!view) return 'The newest upper-air analysis could not be read, so nothing is drawn.';
    const ageHours = (nowMs - view.validMs) / HOUR_MS;
    if (ageHours > STALE_AFTER_HOURS) {
        return `The newest upper-air analysis is for ${modelRunLabel(view.validMs)}, ${Math.round(ageHours)} hours ago. `
            + 'One is made every six hours, so this one is out of date and is not drawn.';
    }
    return null;
}

/** "10.5 km" */
export const kmLabel = (metres) => `${(metres / 1000).toFixed(1)} km`;

/**
 * The flight level of a pressure altitude, to the nearest ten: "FL340". A flight level is a
 * pressure altitude in hundreds of feet, so this is the same height in a pilot's units.
 */
export function flightLevel(metres) {
    return `FL${String(Math.round(metres / 0.3048 / 1000) * 10).padStart(3, '0')}`;
}

/** The corners of a hex centred on (cx, cy): `halfWidth` to each side, `radius` up and down. */
export function hexPath(cx, cy, halfWidth, radius) {
    const f = (n) => n.toFixed(1);
    const [l, r] = [f(cx - halfWidth), f(cx + halfWidth)];
    const [top, upper, lower, bottom] = [f(cy - radius), f(cy - radius / 2), f(cy + radius / 2), f(cy + radius)];
    return `M${f(cx)},${top}L${r},${upper}L${r},${lower}L${f(cx)},${bottom}L${l},${lower}L${l},${upper}Z`;
}

/**
 * The likeliest hex at time `t` among the rows inside the data, or null: { heightM, p }.
 * Every other row is shifted by half a column, so a time is the centre of one set of rows'
 * hexes and the shared edge of the other set's: a hex counts when `t` is on it or on its edge.
 */
export function likeliestAt(view, t) {
    let best = null;
    for (const row of view.rows) {
        if (row.edge) continue;
        for (const cell of row.cells) {
            if (cell.p === null || Math.abs(cell.t - t) > view.columnMs / 2) continue;
            if (best === null || cell.p > best.p) best = { heightM: row.heightM, p: cell.p };
        }
    }
    return best;
}

/** The entry of `list` (each with a time `t`) nearest to `t` and within `withinMs` of it, or null. */
export function nearestWithin(list, t, withinMs) {
    let best = null;
    for (const entry of list) {
        const gap = Math.abs(entry.t - t);
        if (gap <= withinMs && (best === null || gap < Math.abs(best.t - t))) best = entry;
    }
    return best;
}

/** "2 of 6", or "2 of 6 (1 not measured)". A count, never a grade. */
export function countLabel(analysis, total) {
    const base = `${analysis.on} of ${total}`;
    return analysis.unknown > 0 ? `${base} (${analysis.unknown} not measured)` : base;
}

// Below this a hex is too faint a guess to name as "the" tropopause.
const WORTH_NAMING = 0.15;

/** "Sat 8 PM (03Z)", or "Mon 9:30 AM (1630Z)" for a time that is not on the hour. */
export function slotLabel(t) {
    const at = new Date(t);
    if (at.getUTCMinutes() === 0) return modelRunLabel(t);
    const zulu = `${String(at.getUTCHours()).padStart(2, '0')}${String(at.getUTCMinutes()).padStart(2, '0')}Z`;
    return `${mountainWeekday(t)} ${mountainClock(t)} (${zulu})`;
}

/** One time in words, for the line under the chart. */
export function slotSentence(view, index) {
    const t = view.slots[index];
    const parts = [];
    const best = likeliestAt(view, t);
    if (best === null) parts.push('too few aircraft to say');
    else if (best.p < WORTH_NAMING) parts.push('no height stands out in what the aircraft reached');
    else parts.push(`tropopause most likely near ${kmLabel(best.heightM)} (${flightLevel(best.heightM)}), ${Math.round(best.p * 100)}% in that hex`);

    const model = view.gfs ? nearestWithin(view.gfs.points, t, 3 * HOUR_MS) : null;
    if (model && model.thermalM !== null) parts.push(`GFS ${kmLabel(model.thermalM)}`);

    const analysis = nearestWithin(view.analyses, t, 3 * HOUR_MS);
    if (analysis) parts.push(`fold ingredients ${countLabel(analysis, view.order.length)}`);
    return `${slotLabel(t)}: ${parts.join('; ')}.`;
}

/**
 * One analysis in words, for a phone, where the meters are all that is drawn: the count, and
 * which ingredients it counts. Still a count and never a grade.
 */
export function analysisSentence(view, index) {
    const analysis = view.analyses[index];
    const present = view.order
        .filter((_, i) => analysis.clear[i] === true)
        .map((id) => { const label = INGREDIENT_LABELS[id] ?? id; return label.charAt(0).toLowerCase() + label.slice(1); });
    const which = present.length > 0 ? `: ${present.join('; ')}` : '';
    return `${modelRunLabel(analysis.t)}: ${countLabel(analysis, view.order.length)} fold ingredients present${which}.`;
}

/**
 * Labels for the time axis at 00Z and 12Z, the hours the analyses and the sondes keep:
 * "Sat 00Z" at each midnight UTC and "12Z" between. On a narrow chart, midnights only.
 */
export function synopticTicks(startMs, endMs, innerWidth) {
    const step = innerWidth / ((endMs - startMs) / (12 * HOUR_MS)) >= 54 ? 12 : 24;
    const ticks = [];
    for (let t = Math.ceil(startMs / (step * HOUR_MS)) * step * HOUR_MS; t <= endMs; t += step * HOUR_MS) {
        const midnight = new Date(t).getUTCHours() === 0;
        const weekday = new Intl.DateTimeFormat('en-US', { timeZone: 'UTC', weekday: 'short' }).format(new Date(t));
        ticks.push({ t, text: midnight ? `${weekday} 00Z` : '12Z', anchor: t === startMs ? 'start' : (t === endMs ? 'end' : 'middle') });
    }
    return ticks;
}

/** The line under the heading: which analysis, how old, and from how many aircraft. */
export function tropopauseStamp(view, nowMs) {
    const hours = Math.round((nowMs - view.validMs) / HOUR_MS);
    const age = hours < 1 ? 'under an hour ago' : (hours === 1 ? '1 hour ago' : `${hours} hours ago`);
    const { aircraft, poolHours, medianM, loM, hiM } = view.newest;
    const from = aircraft !== null && poolHours !== null ? ` Its newest ${poolHours} hours hold ${aircraft} aircraft.` : '';
    const where = medianM !== null && loM !== null && hiM !== null
        ? ` Tropopause then: ${kmLabel(medianM)} (${(loM / 1000).toFixed(1)} to ${(hiM / 1000).toFixed(1)}), ${flightLevel(medianM)}.`
        : '';
    return `Analysis for ${modelRunLabel(view.validMs)}, ${age}.${from}${where}`;
}

// ── drawing ───────────────────────────────────────────────────────────────────────────────

const IDLE = 'Point at the chart, or tap it, for one time.';
const IDLE_COMPACT = 'Point at a meter, or tap it, for that analysis.';

let view = null;
let redraw = null;

function element(tag, className, text) {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text !== undefined) node.textContent = text;
    return node;
}

// The lamps: one for each ingredient of the newest analysis, and the count beside them.
function drawLamps(box) {
    const newest = view.analyses.at(-1);
    if (!newest || newest.t !== view.validMs || view.order.length === 0) {
        box.hidden = true;
        return;
    }
    box.hidden = false;
    const total = view.order.length;
    const count = element('p', 'fold-count');
    count.append(
        element('span', 'fold-count-number', String(newest.on)),
        element('span', 'fold-count-text', ` of ${total} fold ingredients present at ${modelRunLabel(view.validMs)}`),
    );
    if (view.lit.length > 0) count.dataset.lit = 'true';
    const list = element('ul', 'fold-lamp-list');
    view.order.forEach((id, i) => {
        const state = newest.clear[i] === true ? 'on' : (newest.clear[i] === false ? 'off' : 'unknown');
        const item = element('li', 'fold-lamp');
        item.dataset.state = state;
        const lamp = element('span', 'fold-lamp-light');
        lamp.setAttribute('aria-hidden', 'true');
        const words = { on: 'present', off: 'not present', unknown: 'not measured' }[state];
        item.append(lamp, element('span', 'fold-lamp-name', INGREDIENT_LABELS[id] ?? id), element('span', 'visually-hidden', `: ${words}`));
        list.append(item);
    });
    box.replaceChildren(count, list);
}

// The tropopause panel: the hexes, the model's lines over them, and the lit hexes. `sparse`
// labels every second kilometre, and `clipId` must be the only one of its name on the page.
function hexPanel({ height, sparse = false, clipId = 'tropopause-clip' }) {
    const heights = view.rows.map((row) => row.heightM);
    const [lowest, highest] = [Math.min(...heights), Math.max(...heights)];
    const kmTicks = [];
    for (let km = Math.ceil((lowest + view.rowM) / 1000); km * 1000 <= highest - view.rowM; km += sparse ? 2 : 1) kmTicks.push(km * 1000);

    return {
        title: 'Tropopause height (km, pressure altitude)',
        height,
        // A little over a hex's radius beyond the outer rows, so no hex is cut off.
        domain: [lowest - view.rowM * 0.8, highest + view.rowM * 0.8],
        ticks: kmTicks,
        tickLabel: (tick) => String(tick / 1000),
        draw({ group, x, y, left, right, top, bottom }) {
            const halfWidth = Math.abs(x(view.columnMs) - x(0)) / 2;
            const radius = Math.abs(y(0) - y(view.rowM)) / 1.5;
            const paths = { none: '', lattice: '', breaks: '', lit: '' };
            const shades = Array.from({ length: SHADES + 1 }, () => '');
            for (const row of view.rows) {
                for (const cell of row.cells) {
                    const d = hexPath(x(cell.t), y(row.heightM), halfWidth, radius);
                    if (cell.p === null) {
                        paths.none += d;
                        continue;
                    }
                    paths.lattice += d;
                    const shade = shadeOf(cell.p);
                    if (shade > 0) shades[shade] += d;
                    if (cell.isBreak) paths.breaks += d;
                }
            }
            for (const hex of view.lit) paths.lit += hexPath(x(hex.t), y(hex.heightM), halfWidth, radius);

            if (paths.none) group.append(svg('path', { class: 'trop-hex-none', d: paths.none }));
            // Where a hex is only a few pixels wide, an outline round each one is all the eye sees.
            if (paths.lattice && halfWidth >= 5) group.append(svg('path', { class: 'trop-hex-lattice', d: paths.lattice }));
            shades.forEach((d, shade) => {
                if (shade > 0 && d) group.append(svg('path', { class: `trop-hex trop-hex-${shade}`, d }));
            });
            if (paths.breaks) group.append(svg('path', { class: 'trop-hex-break', d: paths.breaks }));

            if (view.gfs) {
                // A line that leaves the chart is cut at its edge, as the model's 2-PVU surface
                // often does below the floor: it is never bent to stay inside.
                group.append(svg('clipPath', { id: clipId }, svg('rect', { x: left, y: top, width: right - left, height: bottom - top })));
                for (const [key, className] of [['pv2M', 'trop-gfs trop-gfs-pv2'], ['thermalM', 'trop-gfs']]) {
                    const points = view.gfs.points.filter((point) => point[key] !== null);
                    if (points.length >= 2) {
                        group.append(svg('polyline', {
                            class: className, 'clip-path': `url(#${clipId})`,
                            points: points.map((point) => `${x(point.t).toFixed(1)},${y(point[key]).toFixed(1)}`).join(' '),
                        }));
                    }
                }
            }
            if (paths.lit) group.append(svg('path', { class: 'trop-hex-lit', d: paths.lit }));

            // The two outer rows hold what lies beyond the aircraft, not a height.
            for (const row of view.rows) {
                if (!row.edge) continue;
                group.append(svgText(row.edge === 'ceiling' ? 'over' : 'under', { class: 'chart-tick', x: left - 6, y: y(row.heightM) + 4, 'text-anchor': 'end' }));
            }
        },
    };
}

function draw(width) {
    const box = document.getElementById('tropopause-chart');
    const readout = document.getElementById('tropopause-readout');
    if (!box || !view) return;
    const narrow = width < NARROW_PX;
    const total = view.order.length;
    // The stylesheet shows the words that go with what is drawn: the hexes' key and notes, or
    // the line that says where the hexes are.
    const compact = width < HEXES_FROM_PX;
    document.getElementById('tropopause').dataset.layout = compact ? 'compact' : 'full';

    const hexes = hexPanel({ height: narrow ? 250 : 320, sparse: narrow });

    // One meter for each analysis: a segment for each ingredient, lit from the bottom up.
    const meter = {
        title: `Fold ingredients present, each analysis (of ${total})`,
        height: compact ? 72 : (narrow ? 54 : 60),
        domain: [0, total],
        ticks: [0, total],
        tickLabel: (tick) => String(tick),
        draw({ group, x, y }) {
            const segmentWidth = Math.max(6, Math.min(22, Math.abs(x(6 * HOUR_MS) - x(0)) * 0.55));
            const on = [];
            const off = [];
            for (const analysis of view.analyses) {
                // The meter of an analysis at the very edge is drawn inside the chart.
                const cx = Math.min(x(view.validMs) - segmentWidth / 2, Math.max(x(view.startMs) + segmentWidth / 2, x(analysis.t)));
                for (let segment = 0; segment < total; segment += 1) {
                    const d = `M${(cx - segmentWidth / 2).toFixed(1)},${(y(segment + 1) + 1).toFixed(1)}h${segmentWidth.toFixed(1)}v${(y(segment) - y(segment + 1) - 2).toFixed(1)}h${(-segmentWidth).toFixed(1)}Z`;
                    (segment < analysis.on ? on : off).push(d);
                }
            }
            if (off.length) group.append(svg('path', { class: 'fold-segment', d: off.join('') }));
            if (on.length) group.append(svg('path', { class: 'fold-segment fold-segment-on', d: on.join('') }));
        },
    };

    const inner = width - (narrow ? 50 : 66);
    const metered = total > 0 && view.analyses.length > 0;
    if (compact) {
        // A phone: the meters alone, and the pointer steps from one analysis to the next.
        if (!metered) {
            box.replaceChildren();
            if (readout) readout.textContent = '';
            return;
        }
        drawStack({
            box,
            width,
            times: view.analyses.map((analysis) => analysis.t),
            xDomain: [view.startMs, view.validMs],
            panels: [meter],
            ticks: synopticTicks(view.startMs, view.validMs, inner),
            className: 'tropopause-svg',
            ariaLabel: 'For each six-hourly analysis of the last 72 hours, how many of the measured ingredients of a tropopause fold were present over Vernal',
            onPoint: (index) => { if (readout) readout.textContent = index === null ? IDLE_COMPACT : analysisSentence(view, index); },
        });
        if (readout) readout.textContent = IDLE_COMPACT;
        return;
    }
    drawStack({
        box,
        width,
        times: view.slots,
        xDomain: [view.startMs, view.validMs],
        panels: metered ? [hexes, meter] : [hexes],
        ticks: synopticTicks(view.startMs, view.validMs, inner),
        className: 'tropopause-svg',
        ariaLabel: 'Where the tropopause was over Vernal in the last 72 hours, as hexes shaded by probability, '
            + 'with the GFS model\'s tropopause as lines and, for each six-hourly analysis, how many fold ingredients were present',
        onPoint: (index) => { if (readout) readout.textContent = index === null ? IDLE : slotSentence(view, index); },
    });
    if (readout) readout.textContent = IDLE;
}

// On a phone the tropopause chart is not on the page, but it can be opened to fill the screen,
// drawn sideways when the phone is upright (the stylesheet turns it) and the right way up when
// the phone is turned. It is a picture: pointing at it reads nothing, because a turned chart
// would read the wrong place. Panel height is whatever the screen leaves under the title and key.
let redrawFull = null;

function drawFull(width) {
    const box = document.getElementById('tropopause-full-chart');
    if (!box || !view) return;
    const frame = stackLayout(width, [0]);
    const height = Math.max(120, Math.floor(box.clientHeight) - frame.height);
    drawStack({
        box,
        width,
        times: view.slots,
        xDomain: [view.startMs, view.validMs],
        panels: [hexPanel({ height, sparse: height < 260, clipId: 'tropopause-full-clip' })],
        ticks: synopticTicks(view.startMs, view.validMs, frame.right - frame.left),
        className: 'tropopause-svg',
        ariaLabel: 'Where the tropopause was over Vernal in the last 72 hours, shaded by probability, with the GFS model\'s tropopause as lines',
    });
}

function openFull() {
    const dialog = document.getElementById('tropopause-full');
    const box = document.getElementById('tropopause-full-chart');
    if (!dialog || !box || !view || typeof dialog.showModal !== 'function') return;
    const title = document.getElementById('tropopause-full-title');
    if (title) title.textContent = `Tropopause over Vernal: 72 hours to ${modelRunLabel(view.validMs)}`;
    // The key is the page's own, as it stands for this analysis.
    const key = document.getElementById('tropopause-full-legend');
    const source = document.getElementById('tropopause-legend');
    if (key && source) key.replaceChildren(...[...source.children].map((item) => item.cloneNode(true)));
    dialog.showModal();
    if (redrawFull) redrawFull();
    else redrawFull = drawAtWidth(box, drawFull);
}

function show(doc) {
    const section = document.getElementById('tropopause');
    const body = document.getElementById('tropopause-body');
    const stamp = document.getElementById('tropopause-stamp');
    if (!section || !body || !stamp) return;
    const now = Date.now();
    const parsed = tropopauseView(doc);
    const notice = tropopauseNotice(parsed, now);
    section.hidden = false;
    body.hidden = notice !== null;
    if (notice !== null) {
        view = null;
        stamp.textContent = notice;
        return;
    }
    view = parsed;
    stamp.textContent = tropopauseStamp(view, now);
    const lamps = document.getElementById('fold-lamps');
    if (lamps) drawLamps(lamps);
    for (const key of document.querySelectorAll('#tropopause-legend [data-needs]')) {
        key.hidden = { gfs: !view.gfs, lit: view.lit.length === 0, breaks: !view.rows.some((row) => row.cells.some((cell) => cell.isBreak)) }[key.dataset.needs] ?? false;
    }
    if (redraw) redraw();
    else redraw = drawAtWidth(document.getElementById('tropopause-chart'), draw);
}

// Asked for once, the first time the Forecasters view is opened. With no file on this box the
// section stays hidden: a part that waits for data is not shown until the data arrives.
let asked = false;
async function load() {
    if (asked) return;
    asked = true;
    let doc;
    try {
        const name = await getLatestFilename(TROPOPAUSE_PREFIX, 'aircraft');
        const response = await fetch(`/api/static/aircraft/${name}`, { cache: 'no-store' });
        if (!response.ok) throw new Error(`${name}: ${response.status}`);
        doc = await response.json();
    } catch (error) {
        // No file on this box is the ordinary state wherever the hub does not send one.
        console.info('aviation: no tropopause analysis', error.message);
        return;
    }
    show(doc);
}

if (typeof document !== 'undefined' && document.getElementById('tropopause')) {
    const dialog = document.getElementById('tropopause-full');
    const more = document.getElementById('tropopause-more');
    // A browser with no <dialog> is not offered a button that would do nothing.
    if (more && (!dialog || typeof dialog.showModal !== 'function')) more.remove();
    document.getElementById('tropopause-open')?.addEventListener('click', openFull);
    document.getElementById('tropopause-close')?.addEventListener('click', () => dialog?.close());
    const whenForecasters = () => { if (currentView() === 'forecasters') load(); };
    document.addEventListener('weatherview', whenForecasters);
    whenForecasters();
}
