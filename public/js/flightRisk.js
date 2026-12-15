// The Industry view of /aviation: the chance of a low ceiling and of low visibility at the chosen
// airport, hour by hour, stacked over the wind on the same time axis with one pointer.
//
//   - The chances are the National Blend of Models' (flightGuidance.js): calibrated, ceiling
//     and visibility apart, never added. Six rows, the thresholds where MVFR, IFR and LIFR
//     begin, for the next 25 hours; or the two IFR rows, which are all NBM gives past 25 hours,
//     for the next 3 days. No GEFS: nothing calibrated reaches further (John, 8 Dec 2026).
//   - A cell's colour is the category its threshold starts, and the darker it is the likelier.
//     0% is no fill; a blank in the bulletin is grey (not known), never a 0.
//   - Before "now", one row of what the airport reported, hour by hour (the airport file): a
//     ring for VFR, a filled cell for the rest, grey where it is not known.
//   - Night is shaded: from the end of evening civil twilight to the start of morning civil
//     twilight (14 CFR 1.1), worked out here from where the sun is.
//   - Under it, the wind and gusts from the airport's HRRR crosswind file, which reaches 6 h
//     today (18 h once CHPC extends it). The pointer's sentence adds the crosswind and
//     headwind on the runways by name.
// Each part waits for its file: with neither file for this airport, the section says so.
//
// Nothing here is loaded until the Industry view is first opened. The functions above the
// "drawing" line are pure and tested.

import { airportWxFile, crosswindFile, nbmFile } from './aviationData.js';
import { aviationState } from './aviationState.js';
import {
    ageSuffix, crosswindSteps, localLabel, runwayPairs, stepSentence, stepTicks, windPanel, zuluLabel,
} from './aviation.js';
import { drawStack, NARROW_PX } from './chartStack.js';
import {
    categoryText, hourlyReports, isNight, reportHistory, THRESHOLDS, thresholdById, thresholdLabel, thresholdWords,
} from './flightCategory.js';
import { chanceOpacity, NBM_DELAYED_HOURS, nbmAt, runDelayed, stepsAhead } from './flightGuidance.js';
import { heightLabel, visibilityLabel } from './met.js';
import { drawAtWidth, svg, svgText } from './svgKit.js';
import { currentView } from './weatherViews.js';

const HOUR = 3600000;

/** The two spans the view offers: the next 25 hours (every threshold) or 3 days (IFR only). */
export const SPANS = Object.freeze({
    day: Object.freeze({ thresholds: THRESHOLDS.map((threshold) => threshold.id), wind: true }),
    days: Object.freeze({ thresholds: ['cig_ifr', 'vis_ifr'], wind: false }),
});

/**
 * The columns of the chart: the reported hours before now, then NBM's steps ahead, each
 * `{ t, span, kind: 'reported' | 'forecast', ... }`. With `span` 'day' NBM's hourly steps
 * alone; with 'days' every step (hourly to 25 h, then 3-hourly), for the IFR rows.
 */
export function riskColumns({ reported = [], nbm = null, span = 'day', nowMs }) {
    const ahead = stepsAhead(nbm?.steps ?? [], nowMs).filter((step) => span === 'days' || step.span === 1);
    const firstAhead = ahead[0]?.t ?? Infinity;
    const past = reported.filter((hour) => hour.t < firstAhead).map((hour) => ({ ...hour, span: 1, kind: 'reported' }));
    return [...past, ...ahead.map((step) => ({ ...step, kind: 'forecast' }))];
}

/**
 * The times the pointer reads and the axis's two ends: `{ times, xDomain }`. Each column leaves
 * half of itself at either end. The wind widens the axis wherever it runs past the columns, as
 * it does after "now" when there are no chances to draw (no NBM file, or a run too old to show):
 * its whole hours join the columns' times, so the pointer still reads one hour. With no
 * columns, the wind alone: every step, from the first to the last.
 */
export function chartSpan(columns, windSteps = []) {
    if (columns.length === 0) {
        const times = windSteps.map((step) => step.t);
        return { times, xDomain: [times[0], times.at(-1)] };
    }
    const start = columns[0].t - (columns[0].span * HOUR) / 2;
    const end = columns.at(-1).t + (columns.at(-1).span * HOUR) / 2;
    const hours = (keep) => windSteps.filter((step) => step.t % HOUR === 0 && keep(step.t)).map((step) => step.t);
    return {
        times: [...hours((t) => t < start), ...columns.map((column) => column.t), ...hours((t) => t > end)],
        xDomain: [Math.min(start, windSteps[0]?.t ?? start), Math.max(end, windSteps.at(-1)?.t ?? end)],
    };
}

/** One column in words, for the line under the chart (one amount each, in the chosen units). */
export function columnSentence(column, { span = 'day', units = 'us' } = {}) {
    const iso = new Date(column.t).toISOString();
    const when = `${localLabel(iso)} (${zuluLabel(iso)})`;
    if (column.kind === 'reported') {
        const words = categoryText(column) ?? 'not known';
        const ceiling = column.ceiling === 'none' ? 'no ceiling' : (column.ceiling === null ? 'ceiling not known' : `ceiling ${heightLabel(column.ceiling, { units, brackets: false })}`);
        const visibility = column.visibility === null ? 'visibility not known' : `visibility ${visibilityLabel(column.visibility, { units, brackets: false })}`;
        return `${when}, reported: ${words} (${ceiling}, ${visibility}).`;
    }
    const parts = SPANS[span].thresholds.map((id) => {
        const threshold = thresholdById(id);
        if (!(id in column.chance)) return null;
        const value = column.chance[id];
        return `${thresholdWords(threshold, units)}: ${value === null ? 'not given' : `${value}%`}`;
    }).filter(Boolean);
    return parts.length ? `${when}, NBM's chance of a ${parts.join('; ')}.` : `${when}: NBM gives no chance for this hour.`;
}

/**
 * Which keys and notes the part shows, from what its chart draws: `reported` is the reported
 * columns drawn. A key for something not drawn, or a note about a source that is not there,
 * only takes the room (John, 9 Dec 2026). Called with nothing, it shows nothing.
 */
export function riskKeys({ chances = false, reported = [], wind = false, night = false } = {}) {
    const unknownReport = reported.some((column) => !column.category);
    return {
        scale: chances,
        unknown: chances || unknownReport,
        unknownText: chances ? 'Not given' : 'Not known',
        night: (chances || reported.length > 0) && night,
        vfr: reported.length > 0,
        nbmNote: chances,
        windNote: wind,
    };
}

// ── drawing ───────────────────────────────────────────────────────────────────────────────

let span = 'day';
let loaded = false;
let redraw = null;
let data = null;   // { airport, nbm, reported, payload, nowMs, delayed }

const IDLE = 'Point at the chart, or tap it, for one hour.';

/** Shows the legend's keys and the notes that `riskKeys` names, and the legend only if any. */
function showKeys(keys) {
    const legend = document.getElementById('risk-legend');
    if (legend) {
        const items = [...legend.querySelectorAll('[data-key]')];
        for (const item of items) item.hidden = !keys[item.dataset.key];
        const unknown = legend.querySelector('[data-key="unknown"] [data-key-text]');
        if (unknown) unknown.textContent = keys.unknownText;
        legend.hidden = items.every((item) => item.hidden);
    }
    document.getElementById('risk-caveat-nbm')?.toggleAttribute('hidden', !keys.nbmNote);
    document.getElementById('risk-caveat-wind')?.toggleAttribute('hidden', !keys.windNote);
    document.getElementById('risk-caveat')?.toggleAttribute('hidden', !keys.nbmNote && !keys.windNote);
}

function nightRects({ group, x, top, bottom }, columns, airport) {
    for (const column of columns) {
        if (!isNight(airport.lat, airport.lon, column.t)) continue;
        const half = (column.span * HOUR) / 2;
        group.append(svg('rect', { class: 'risk-night', x: x(column.t - half), y: top, width: Math.max(0, x(column.t + half) - x(column.t - half)), height: bottom - top }));
    }
}

function rowsPanel({ title, rows, columns, airport, cell }) {
    const rowHeight = 18;
    return {
        title,
        height: rowHeight * rows.length,
        domain: [0, rows.length],
        ticks: [],
        tickLabel: () => '',
        draw(area) {
            const { group, x, left, top } = area;
            nightRects(area, columns, airport);
            rows.forEach((row, r) => {
                const y = top + r * rowHeight;
                group.append(svgText(row.label, { class: 'chart-tick risk-row-label', x: left - 6, y: y + rowHeight / 2 + 4, 'text-anchor': 'end' }));
                for (const column of columns) {
                    const half = (column.span * HOUR) / 2;
                    const x1 = x(column.t - half) + 1;
                    const width = Math.max(1, x(column.t + half) - x(column.t - half) - 2);
                    const mark = cell(row, column);
                    if (!mark) continue;
                    group.append(svg('rect', { ...mark, x: x1.toFixed(1), y: (y + 1).toFixed(1), width: width.toFixed(1), height: rowHeight - 2 }));
                }
            });
        },
    };
}

function draw(width) {
    const box = document.getElementById('risk-chart');
    const readout = document.getElementById('risk-readout');
    if (!box || !data) return;
    const { airport, nbm, reported, payload, nowMs, delayed } = data;
    const { units } = aviationState();
    const narrow = width < NARROW_PX;
    const columns = riskColumns({ reported, nbm: delayed ? null : nbm, span, nowMs });
    const forecast = columns.filter((column) => column.kind === 'forecast');
    const pastCols = columns.filter((column) => column.kind === 'reported');

    // The wind: only on the 25-hour span, where it is not lost in three days.
    const pair = payload ? runwayPairs(payload.runway_headings_deg, airport).find((one) => one.label !== null) : null;
    const windSteps = SPANS[span].wind && pair ? crosswindSteps(payload, pair.ends, nowMs) : [];

    const { times, xDomain } = chartSpan(columns, windSteps);
    if (times.length < 2) {
        // Nothing to draw: no box, key or note is left taking the room.
        showKeys(riskKeys());
        box.replaceChildren();
        if (readout) readout.textContent = '';
        return;
    }
    showKeys(riskKeys({
        chances: forecast.length > 0,
        reported: pastCols,
        wind: windSteps.length >= 2,
        night: columns.some((column) => isNight(airport.lat, airport.lon, column.t)),
    }));
    const panels = [];
    if (pastCols.length) {
        panels.push(rowsPanel({
            title: 'Reported', rows: [{ label: 'Category' }], columns: pastCols, airport,
            cell: (row, column) => ({ class: column.category ? `risk-cell risk-reported` : 'risk-cell risk-unknown', 'data-category': column.category ?? 'unknown' }),
        }));
    }
    for (const kind of ['ceiling', 'visibility']) {
        const rows = SPANS[span].thresholds.map(thresholdById).filter((threshold) => threshold.kind === kind)
            .map((threshold) => ({ threshold, label: thresholdLabel(threshold, units) }));
        if (!forecast.length || !rows.length) continue;
        panels.push(rowsPanel({
            title: kind === 'ceiling' ? 'Ceiling: NBM’s chance' : 'Visibility: NBM’s chance',
            rows, columns: forecast, airport,
            cell: (row, column) => {
                if (!(row.threshold.id in column.chance)) return null;
                const value = column.chance[row.threshold.id];
                if (value === null) return { class: 'risk-cell risk-unknown' };
                const opacity = chanceOpacity(value);
                return opacity > 0 ? { class: 'risk-cell', 'data-category': row.threshold.category, 'fill-opacity': opacity } : null;
            },
        }));
    }
    if (windSteps.length >= 2) {
        const arrows = stepTicks(windSteps.map((step) => step.t), width - 120, { zulu: true }).map((tick) => tick.t);
        panels.push(windPanel({ steps: windSteps, height: narrow ? 96 : 108, arrowTimes: arrows }));
    }

    const margins = { left: narrow ? 66 : 78 };
    drawStack({
        box, width, times, panels, margins, xDomain, nowMs,
        ticks: stepTicks(times, width - margins.left - 20, { zulu: true }),
        className: 'aviation-svg risk-svg',
        ariaLabel: `${airport.name}: ${pastCols.length ? 'the category reported hour by hour, then ' : ''}`
            + `${forecast.length ? 'the National Blend of Models\' chance of a low ceiling and of low visibility' : ''}`
            + `${windSteps.length ? ', and the forecast wind' : ''}`,
        onPoint: (index) => {
            if (!readout) return;
            if (index === null) { readout.textContent = IDLE; return; }
            const t = times[index];
            const column = columns.find((one) => one.t === t);
            const parts = [];
            if (column) parts.push(columnSentence(column, { span, units }));
            const step = windSteps.find((one) => Math.abs(one.t - t) <= 7.5 * 60000);
            if (step) {
                parts.push(stepSentence(step, { full: true, units, airport }).replace(/^[^:]*: /, 'HRRR: '));
            }
            readout.textContent = parts.join(' ');
        },
    });
    if (readout) readout.textContent = IDLE;
}

async function render() {
    const section = document.getElementById('flight-risk');
    const stamp = document.getElementById('risk-stamp');
    if (!section) return;
    const { airport } = aviationState();
    const [nbmDoc, reports, payload] = await Promise.all([nbmFile(), airportWxFile(), crosswindFile(airport.id)]);
    if (aviationState().airport.id !== airport.id) return;
    const nowMs = Date.now();
    const nbm = nbmAt(nbmDoc, airport.id);
    const delayed = nbm ? runDelayed(nbm.init, nowMs, NBM_DELAYED_HOURS) : false;
    const reported = hourlyReports(reportHistory(reports, airport.id), nowMs);
    const crosswind = payload?.airport === airport.id ? payload : null;
    data = { airport, nbm, reported, payload: crosswind, nowMs, delayed };

    const parts = [];
    if (nbm) {
        const run = `NBM${nbm.version ? ` ${nbm.version}` : ''} run ${zuluLabel(nbm.init)}${ageSuffix(nbm.init, nowMs)}`;
        parts.push(delayed
            ? `${run} is the newest on this site, and it is too old to show: the chances come back when a newer run arrives.`
            : `${run}. Calibrated chances for ${airport.name}, the ceiling and the visibility apart: they are never added.`);
    }
    if (crosswind) parts.push(`Wind: HRRR run ${zuluLabel(crosswind.init_time)}.`);
    if (!nbm && !crosswind && !reported.length) parts.push(`This site has no forecast for ${airport.name} (${airport.id}) yet.`);
    if (stamp) stamp.textContent = parts.join(' ');

    // The heading says what is drawn: with no chances and no reports, the chart is the wind.
    // The keys and the notes follow what the chart draws (`showKeys`, from `draw`).
    const chances = Boolean(nbm && !delayed);
    const windOnly = Boolean(crosswind) && !chances && !reported.length;
    const heading = document.getElementById('risk-heading');
    if (heading) {
        heading.lastChild.textContent = windOnly ? ' The wind, hour by hour' : ' Low cloud and poor visibility, hour by hour';
        heading.querySelector('i')?.setAttribute('class', windOnly ? 'fas fa-wind' : 'fas fa-cloud');
    }
    const spanBox = document.getElementById('risk-span');
    if (spanBox) spanBox.hidden = !nbm || delayed;
    section.hidden = false;
    const box = document.getElementById('risk-chart');
    if (!box) return;
    if (redraw) redraw();
    else redraw = drawAtWidth(box, draw);
}

function start() {
    if (loaded) return;
    loaded = true;
    for (const button of document.querySelectorAll('#risk-span [data-span]')) {
        button.addEventListener('click', () => {
            span = button.dataset.span;
            for (const other of document.querySelectorAll('#risk-span [data-span]')) other.setAttribute('aria-pressed', String(other === button));
            if (redraw) redraw();
        });
    }
    render();
    document.addEventListener('aviationchange', () => { render(); });
}

if (typeof document !== 'undefined' && document.getElementById('flight-risk')) {
    const whenIndustry = () => {
        if (currentView() !== 'industry') return;
        start();
        if (redraw) redraw();
    };
    document.addEventListener('weatherview', whenIndustry);
    whenIndustry();
}

