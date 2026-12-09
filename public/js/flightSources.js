// The Forecasters view of /aviation: three forecasts of one threshold side by side, and what
// the airport reports, as written.
//
// The Industry view gives every threshold from one source (NBM). This view gives one threshold
// from every source, on one hourly axis, so a forecaster sees where they agree (John, 8 Dec
// 2026: side by side, no blend until each is scored at these airports). Each row is its own
// kind of number and is worded as such:
//   Reported  what the airport said, hour by hour: met (filled), not met (a ring), not known
//   NBM       a calibrated chance, the darker the likelier
//   REFS      how many members of how many: shaded by the share of members, never a chance
//   HRRR      one run's answer: met (filled), not met (a ring)
// A source with no file for this airport has no row; one whose newest run is too old has a
// grey row named "delayed", and the stamp says which run it was.
//
// Under it, the airport's newest METAR and, for Vernal, its TAF, as plain text.
//
// Nothing here is loaded until the Forecasters view is first opened. The functions above the
// "drawing" line are pure and tested.

import { airportWxFile, crosswindFile, nbmFile, refsFile } from './aviationData.js';
import { aviationState } from './aviationState.js';
import { ageSuffix, localLabel, stepTicks, zuluLabel } from './aviation.js';
import { drawStack, NARROW_PX } from './chartStack.js';
import {
    airportReports, hourlyReports, isNight, meetsThreshold, reportHistory, THRESHOLDS, thresholdById, thresholdLabel, thresholdWords,
} from './flightCategory.js';
import {
    chanceOpacity, HRRR_DELAYED_HOURS, hrrrAt, NBM_DELAYED_HOURS, nbmAt, REFS_DELAYED_HOURS, refsAt, runDelayed, stepsAhead,
} from './flightGuidance.js';
import { heightLabel, visibilityLabel } from './met.js';
import { drawAtWidth, svg, svgText } from './svgKit.js';
import { currentView } from './weatherViews.js';

const HOUR = 3600000;

/**
 * The rows for one threshold, each `{ source, label, delayed, cells: Map(t -> cell) }`, where a
 * cell is `{ span, state: 'met'|'not'|'unknown'|'share', share, text }`. Rows with no data for
 * the threshold are left out; a delayed source keeps its row, with no cells.
 */
export function sourceRows({ threshold, reported = [], nbm = null, refs = null, hrrr = null, nowMs, delays = {} }) {
    const rows = [];
    if (reported.length) {
        const cells = new Map();
        for (const hour of reported) {
            const value = threshold.kind === 'ceiling' ? hour.ceiling : hour.visibility;
            const met = meetsThreshold(threshold, value);
            cells.set(hour.t, { span: 1, state: met === null ? 'unknown' : (met ? 'met' : 'not') });
        }
        rows.push({ source: 'reported', label: 'Reported', delayed: false, cells });
    }
    if (nbm) {
        const cells = new Map();
        for (const step of stepsAhead(nbm.steps, nowMs)) {
            if (!(threshold.id in step.chance)) continue;
            const pct = step.chance[threshold.id];
            cells.set(step.t, pct === null ? { span: step.span, state: 'unknown' } : { span: step.span, state: 'share', share: pct / 100, text: `${pct}% chance` });
        }
        if (cells.size || delays.nbm) rows.push({ source: 'nbm', label: delays.nbm ? 'NBM (delayed)' : 'NBM', delayed: Boolean(delays.nbm), cells: delays.nbm ? new Map() : cells });
    }
    if (refs) {
        const cells = new Map();
        for (const step of stepsAhead(refs.steps, nowMs)) {
            if (!(threshold.id in step.count)) continue;
            const count = step.count[threshold.id];
            cells.set(step.t, count === null || step.members === null
                ? { span: 1, state: 'unknown' }
                : { span: 1, state: 'share', share: count / step.members, text: `${count} of ${step.members} members` });
        }
        if (cells.size || delays.refs) rows.push({ source: 'refs', label: delays.refs ? 'REFS (delayed)' : 'REFS', delayed: Boolean(delays.refs), cells: delays.refs ? new Map() : cells });
    }
    if (hrrr) {
        const cells = new Map();
        for (const step of stepsAhead(hrrr.steps, nowMs)) {
            const met = step.meets[threshold.id];
            const value = threshold.kind === 'ceiling' ? step.ceiling : step.visibility;
            cells.set(step.t, { span: 1, state: met === null ? 'unknown' : (met ? 'met' : 'not'), value });
        }
        if (cells.size || delays.hrrr) rows.push({ source: 'hrrr', label: delays.hrrr ? 'HRRR (delayed)' : 'HRRR', delayed: Boolean(delays.hrrr), cells: delays.hrrr ? new Map() : cells });
    }
    return rows;
}

/** Every time any row has, in order. */
export function sourceTimes(rows) {
    return [...new Set(rows.flatMap((row) => [...row.cells.keys()]))].sort((a, b) => a - b);
}

/** One time in words, for every row: "04Z (9 PM MST), ceiling below 1,000 ft: reported not met; NBM 5% chance; ..." */
export function sourcesSentence(t, rows, threshold, units = 'us') {
    const iso = new Date(t).toISOString();
    const parts = rows.map((row) => {
        const cell = row.cells.get(t) ?? [...row.cells.entries()].find(([at, one]) => t > at && t < at + one.span * HOUR)?.[1];
        if (row.delayed) return `${row.label} not shown`;
        if (!cell) return null;
        if (cell.state === 'unknown') return `${row.label} not known`;
        if (cell.state === 'share') return `${row.label} ${cell.text}`;
        const said = cell.state === 'met' ? 'yes' : 'no';
        if (row.source === 'hrrr') {
            // HRRR's visibility runs to 56 SM; a report stops at "10+", and so does this.
            const seen = (sm) => (sm > 10 ? visibilityLabel(10, { units, brackets: false, atLeast: true }) : visibilityLabel(sm, { units, brackets: false }));
            const value = cell.value === 'none'
                ? 'no ceiling'
                : (threshold.kind === 'ceiling' ? heightLabel(cell.value, { units, brackets: false }) : seen(cell.value));
            return `HRRR ${said}${value ? ` (${value})` : ''}`;
        }
        return `${row.label} ${said}`;
    }).filter(Boolean);
    return `${localLabel(iso)} (${zuluLabel(iso)}), ${thresholdWords(threshold, units)}: ${parts.length ? parts.join('; ') : 'nothing for this hour'}.`;
}

// The shaded rows' key, by which of the two sources are drawn. One source per line: the page's
// test holds that no line naming the members' source calls it anything but a count.
const SHADE_WORDS = {
    nbm: "NBM's chance: the darker, the likelier",
    refs: "REFS's share of members: the darker, the more",
    both: "NBM's chance, or REFS's share of members: the darker, the more",
};

/**
 * Which keys the legend shows, and their words, from the rows drawn: a key names only the
 * sources on the chart (John, 9 Dec 2026). `night` is whether any cell is drawn at night.
 */
export function sourceKeys(rows, { night = false } = {}) {
    const drawn = rows.filter((row) => !row.delayed);
    const yesNo = drawn.filter((row) => row.source === 'reported' || row.source === 'hrrr');
    const states = (list) => list.flatMap((row) => [...row.cells.values()].map((cell) => cell.state));
    const shaded = drawn.filter((row) => row.source === 'nbm' || row.source === 'refs').map((row) => row.source);
    const names = yesNo.map((row) => row.label).join(' or ');
    const met = states(yesNo).includes('met');
    return {
        met,
        metText: `${names}: met`,
        not: states(yesNo).includes('not'),
        // Beside "met" it needs no names; alone, it says whose it is.
        notText: met ? 'Not met' : `${names}: not met`,
        shade: shaded.length > 0,
        shadeText: SHADE_WORDS[shaded.length > 1 ? 'both' : (shaded[0] ?? 'both')],
        unknown: rows.some((row) => row.delayed) || states(drawn).includes('unknown'),
        night,
    };
}

/** Airports for which the Weather Service issues a TAF: of these four, Vernal alone. */
const TAF_AIRPORTS = new Set(['KVEL']);

/**
 * The line over the TAF, or null for none: an airport that is issued no TAF gets no line, and
 * Vernal's missing TAF is said to be missing, never that it is not issued.
 */
export function tafLine(airport, taf, nowMs) {
    if (taf?.raw) return `The TAF issued ${zuluLabel(taf.issued)}${ageSuffix(taf.issued, nowMs)}.`;
    return TAF_AIRPORTS.has(airport.id) ? `No current TAF for ${airport.name} on this site.` : null;
}

// ── drawing ───────────────────────────────────────────────────────────────────────────────

let thresholdId = THRESHOLDS[0].id;
let loaded = false;
let redraw = null;
let data = null;   // { airport, rows, nowMs }

const IDLE = 'Point at the chart, or tap it, for one hour.';

/** Shows the legend's keys that `sourceKeys` names, in its words, and the legend only if any. */
function showKeys(keys) {
    const legend = document.getElementById('sources-legend');
    if (!legend) return;
    const items = [...legend.querySelectorAll('[data-key]')];
    for (const item of items) item.hidden = !keys[item.dataset.key];
    const words = (key, text) => { const span = legend.querySelector(`[data-key="${key}"] [data-key-text]`); if (span) span.textContent = text; };
    words('met', keys.metText);
    words('not', keys.notText);
    words('shade', keys.shadeText);
    legend.hidden = items.every((item) => item.hidden);
}

/** Whether `t` falls in the night at the airport (civil twilight). */
const nightAt = (airport, t) => isNight(airport.lat, airport.lon, t);

function draw(width) {
    const box = document.getElementById('sources-chart');
    const readout = document.getElementById('sources-readout');
    if (!box || !data) return;
    const { airport, reported, nbm, refs, hrrr, nowMs, delays } = data;
    const { units } = aviationState();
    const threshold = thresholdById(thresholdId);
    const rows = sourceRows({ threshold, reported, nbm, refs, hrrr, nowMs, delays });
    const times = sourceTimes(rows);
    if (times.length < 2) {
        showKeys(sourceKeys([]));
        box.replaceChildren();
        if (readout) readout.textContent = rows.length ? 'No source gives this threshold for the hours ahead.' : '';
        return;
    }
    const night = rows.some((row) => [...row.cells.keys()].some((t) => nightAt(airport, t)));
    showKeys(sourceKeys(rows, { night }));
    const narrow = width < NARROW_PX;
    const rowHeight = 20;
    const panel = {
        title: `${thresholdWords(threshold, units).replace(/^./, (c) => c.toUpperCase())}`,
        height: rowHeight * rows.length,
        domain: [0, rows.length],
        ticks: [],
        tickLabel: () => '',
        draw({ group, x, left, top }) {
            // Night behind each row's own hours only: shaded across a row with nothing in it,
            // the band would read as something there (John, 9 Dec 2026).
            rows.forEach((row, r) => {
                for (const [t, cell] of row.cells) {
                    if (!nightAt(airport, t)) continue;
                    const half = (cell.span * HOUR) / 2;
                    group.append(svg('rect', { class: 'risk-night', x: x(t - half), y: top + r * rowHeight, width: Math.max(0, x(t + half) - x(t - half)), height: rowHeight }));
                }
            });
            rows.forEach((row, r) => {
                const y = top + r * rowHeight;
                group.append(svgText(row.label, { class: 'chart-tick risk-row-label', x: left - 6, y: y + rowHeight / 2 + 4, 'text-anchor': 'end' }));
                if (row.delayed) {
                    group.append(svg('rect', { class: 'risk-cell risk-unknown', x: x(times[0] - HOUR / 2) + 1, y: y + 1, width: Math.max(1, x(times.at(-1) + HOUR / 2) - x(times[0] - HOUR / 2) - 2), height: rowHeight - 2 }));
                    return;
                }
                for (const [t, cell] of row.cells) {
                    const half = (cell.span * HOUR) / 2;
                    const attrs = { x: (x(t - half) + 1).toFixed(1), y: (y + 1).toFixed(1), width: Math.max(1, x(t + half) - x(t - half) - 2).toFixed(1), height: rowHeight - 2 };
                    if (cell.state === 'unknown') group.append(svg('rect', { ...attrs, class: 'risk-cell risk-unknown' }));
                    else if (cell.state === 'share') {
                        const opacity = chanceOpacity(cell.share * 100);
                        if (opacity > 0) group.append(svg('rect', { ...attrs, class: 'risk-cell', 'data-category': threshold.category, 'fill-opacity': opacity }));
                    } else {
                        group.append(svg('rect', { ...attrs, class: cell.state === 'met' ? 'risk-cell' : 'risk-cell risk-not', 'data-category': threshold.category }));
                    }
                }
            });
        },
    };
    const margins = { left: narrow ? 84 : 104 };
    drawStack({
        box, width, times, panels: [panel], margins, nowMs,
        xDomain: [times[0] - HOUR / 2, times.at(-1) + HOUR / 2],
        ticks: stepTicks(times, width - margins.left - 20, { zulu: true }),
        className: 'aviation-svg sources-svg',
        ariaLabel: `${airport.name}, ${thresholdWords(threshold, units)}: ${rows.map((row) => row.label).join(', ')}, hour by hour`,
        onPoint: (index) => {
            if (!readout) return;
            readout.textContent = index === null ? IDLE : sourcesSentence(times[index], rows, threshold, units);
        },
    });
    if (readout) readout.textContent = IDLE;
}

function renderReports(reports, airport, nowMs) {
    const section = document.getElementById('airport-reports');
    if (!section) return;
    const entry = airportReports(reports, airport.id);
    if (!entry) {
        section.hidden = true;
        return;
    }
    section.hidden = false;
    const metar = document.getElementById('metar-text');
    const metarStamp = document.getElementById('metar-stamp');
    const taf = document.getElementById('taf-text');
    const tafStamp = document.getElementById('taf-stamp');
    if (metar) {
        metar.textContent = entry.latest?.raw ?? '';
        metar.hidden = !entry.latest?.raw;
    }
    if (metarStamp) {
        metarStamp.textContent = entry.latest?.time
            ? `The newest METAR, ${zuluLabel(entry.latest.time)}${ageSuffix(entry.latest.time, nowMs)}.`
            : `No report from ${airport.name} in the last 12 hours.`;
    }
    if (taf && tafStamp) {
        taf.textContent = entry.taf?.raw ?? '';
        taf.hidden = !entry.taf?.raw;
        // Empty for an airport that is issued no TAF: the stamp then takes no room (aviation.css).
        tafStamp.textContent = tafLine(airport, entry.taf, nowMs) ?? '';
    }
}

async function render() {
    const section = document.getElementById('flight-sources');
    const stamp = document.getElementById('sources-stamp');
    if (!section) return;
    const { airport } = aviationState();
    const [nbmDoc, refsDoc, reports, payload] = await Promise.all([nbmFile(), refsFile(), airportWxFile(), crosswindFile(airport.id)]);
    if (aviationState().airport.id !== airport.id) return;
    const nowMs = Date.now();
    renderReports(reports, airport, nowMs);

    const nbm = nbmAt(nbmDoc, airport.id);
    const refs = refsAt(refsDoc, airport.id);
    const hrrr = payload?.airport === airport.id ? hrrrAt(payload) : null;
    const reported = hourlyReports(reportHistory(reports, airport.id), nowMs);
    const delays = {
        nbm: nbm ? runDelayed(nbm.init, nowMs, NBM_DELAYED_HOURS) : false,
        refs: refs ? runDelayed(refs.init, nowMs, REFS_DELAYED_HOURS) : false,
        hrrr: hrrr ? runDelayed(hrrr.init, nowMs, HRRR_DELAYED_HOURS) : false,
    };
    if (!nbm && !refs && !hrrr) {
        // No forecast of ceiling or visibility for this airport on this box: not shown.
        section.hidden = true;
        data = null;
        return;
    }
    section.hidden = false;
    data = { airport, reported, nbm, refs, hrrr, nowMs, delays };

    if (stamp) {
        const run = (name, init, delayed) => `${name} ${zuluLabel(init)}${ageSuffix(init, nowMs)}${delayed ? ', delayed, not shown' : ''}`;
        const runs = [];
        if (nbm) runs.push(run('NBM', nbm.init, delays.nbm));
        if (refs) runs.push(run('REFS', refs.init, delays.refs));
        if (hrrr) runs.push(run('HRRR', hrrr.init, delays.hrrr));
        const strict = thresholdById(thresholdId).inclusive && refs ? ' REFS counts its MVFR rows below 3,000 ft and below 5 SM, where the FAA includes 3,000 ft and 5 SM.' : '';
        stamp.textContent = `Experimental. Runs: ${runs.join('; ')}.${strict}`;
    }
    const box = document.getElementById('sources-chart');
    if (!box) return;
    if (redraw) redraw();
    else redraw = drawAtWidth(box, draw);
}

function start() {
    if (loaded) return;
    loaded = true;
    const pick = document.getElementById('sources-threshold');
    if (pick) {
        pick.replaceChildren();
        const { units } = aviationState();
        for (const threshold of THRESHOLDS) {
            const button = document.createElement('button');
            button.type = 'button';
            button.className = 'strip-chip';
            button.dataset.threshold = threshold.id;
            button.dataset.category = threshold.category;
            button.textContent = `${threshold.kind === 'ceiling' ? 'Ceiling' : 'Visibility'} ${thresholdLabel(threshold, units)}`;
            button.setAttribute('aria-pressed', String(threshold.id === thresholdId));
            button.addEventListener('click', () => {
                thresholdId = threshold.id;
                for (const other of pick.querySelectorAll('[data-threshold]')) other.setAttribute('aria-pressed', String(other === button));
                render();
            });
            pick.append(button);
        }
    }
    render();
    document.addEventListener('aviationchange', () => {
        const { units } = aviationState();
        for (const button of document.querySelectorAll('#sources-threshold [data-threshold]')) {
            const threshold = thresholdById(button.dataset.threshold);
            button.textContent = `${threshold.kind === 'ceiling' ? 'Ceiling' : 'Visibility'} ${thresholdLabel(threshold, units)}`;
        }
        render();
    });
}

if (typeof document !== 'undefined' && document.getElementById('flight-sources')) {
    const whenForecasters = () => {
        if (currentView() !== 'forecasters') return;
        start();
        if (redraw) redraw();
    };
    document.addEventListener('weatherview', whenForecasters);
    whenForecasters();
}
