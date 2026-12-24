// The Clyfar ozone forecast page, drawn by the site from Clyfar's JSON.
//
//   Public        all 31 runs at once: one grid of the four ozone levels by day
//   Industry      adds what the four levels mean, Clyfar's scenarios, and the share of runs
//                 over 50, 60 and 75 ppb
//   Forecasters   adds each run on its own, with its daily peak ozone in ppb
//
// The views are the weather page's (weatherViews.js); the LLM text above the grid follows
// them (llmText.js). The numbers come from GET /api/clyfar-forecast (4 kB, every view) and
// /api/clyfar-forecast/members (12 kB, asked for only when the Forecasters view is reached).
// Clyfar runs in the winter ozone season: with no run fresh enough to show, the page says so
// and draws nothing.
//
// The wording and the arithmetic are in clyfarModel.js and the grid in clyfarGrid.js, both
// tested. This file fetches, fills the page and wires the pointer to the words.

import { NARROW_PX, drawStack } from './chartStack.js';
import { NUMBER_MIN_COLUMN, drawGrid, gridLayout, possibilityText, shareText } from './clyfarGrid.js';
import {
    CATEGORIES, CATEGORY_LABELS, CLYFAR_SETS, CLYFAR_UNAVAILABLE, GRID_ROWS, SHADE_EDGES, SHADE_OPACITY, SHOWN_THRESHOLDS,
    clyfarNotice, clyfarSource, coarseFrom, dateMs, dayLabel, ensembleSentence, finiteRuns, forecastKey,
    labelEveryDay, ppbAxis, runSentence, scenarioTitle, shareSentence, shownDays,
} from './clyfarModel.js';
import { drawTree } from './clyfarTree.js';
import { drawNotes, gridNotes, noteLine, noteSentence } from './clyfarNotes.js';
import { formatInitDate, outlookFilenameToInit } from './clyfarRuns.js';
import { placementDayNotes } from './llmForecast.js';
import { latestLlmFiles } from './llmText.js';
import { drawAtWidth, linear, svg, svgText } from './svgKit.js';
import { currentView, onDevHost } from './weatherViews.js';
import { whenNear } from './whenNear.js';

const REFRESH_MS = 10 * 60 * 1000;
const DAY_MS = 24 * 60 * 60 * 1000;
const IDLE = 'Point at the grid, or tap it, for one day.';
const COARSE_LABEL = 'coarser model grid from here';

let summary = null;      // the answer from /api/clyfar-forecast, or null before it arrives
let members = null;      // the answer from /api/clyfar-forecast/members, or null
let days = [];           // the days drawn, as indexes into summary.dates
let chosen = null;       // the run shown in "Run by run", "clyfar003"
let llmFiles = null;     // the newest LLM forecast file of each persona, from llmText.js
let dayNotes = [];       // its notes on the first grid, numbered for the days drawn
let drawnKey = null;     // the run, revision and days the page last drew
let membersWanted = false;
let comparison = null;
let generation = 0;
const experimental = () => currentView() === 'experimental';
const redraws = [];      // one per chart that is drawn at its own width

const byId = (id) => document.getElementById(id);

/** An HTML element with attributes and children. Text goes in as text, never as markup. */
function el(tag, attributes = {}, ...children) {
    const node = document.createElement(tag);
    for (const [name, value] of Object.entries(attributes)) {
        if (value !== null && value !== undefined && value !== false) node.setAttribute(name, String(value));
    }
    node.append(...children.flat().filter((child) => child !== null && child !== undefined && child !== false));
    return node;
}

function table(head, rows) {
    return el('table', { class: 'town-table' },
        el('thead', {}, el('tr', {}, head.map((text) => el('th', { scope: 'col' }, text)))),
        el('tbody', {}, rows.map(([first, ...rest]) => el('tr', {}, el('th', { scope: 'row' }, first), rest.map((text) => el('td', {}, text))))));
}

const shownDates = () => days.map((index) => summary.dates[index]);
const pick = (values) => days.map((index) => (Array.isArray(values) ? values[index] : null));
const number = (value, digits = 2) => (Number.isFinite(value) ? value.toFixed(digits) : '');

/** The grid's rows for one set of possibilities, highest level at the top. */
const categoryRows = (possibility) => GRID_ROWS.map((category) => ({
    label: CATEGORY_LABELS[category], className: `clyfar-cell-${category}`, tone: `--clyfar-level-${category}`, values: pick(possibility?.[category]),
}));

/** The drawn column that the coarser-grid line goes before, or -1. */
function coarseColumn() {
    const from = coarseFrom(summary.dates, Date.parse(summary.run));
    return from < 0 ? -1 : days.findIndex((index) => index >= from);
}

// ── every view: all the runs at once ──────────────────────────────────────────────────────

function drawEnsemble(width) {
    if (!days.length) return;
    // Where a day's column is too narrow for its number, the switch is not offered.
    const { left, right } = gridLayout(width, GRID_ROWS.length);
    byId('clyfar-numbers').classList.toggle('is-cramped', (right - left) / days.length < NUMBER_MIN_COLUMN);
    drawGrid({
        box: byId('clyfar-ensemble-chart'),
        width,
        dates: shownDates(),
        rows: categoryRows(summary.ensemble.mean),
        numberText: possibilityText,
        markBefore: coarseColumn(),
        markLabel: COARSE_LABEL,
        ariaLabel: `Clyfar ozone forecast for the Basin, ${summary.memberCount} runs together: the mean possibility of background, moderate, elevated `
            + `and extreme ozone on each of the next ${days.length} days`,
        onPoint: (column) => { byId('clyfar-ensemble-readout').textContent = column === null ? IDLE : ensembleSentence(summary, days[column]) + noteSentence(dayNotes, column); },
    });
    drawNotes(byId('clyfar-ensemble-chart'), width, days.length, dayNotes);
}

/** Number the LLM forecast's day notes for the days drawn, list them, and frame their cells. */
function showDayNotes() {
    // The archived comparison carries no LLM text, so none of its notes either.
    const fresh = summary?.status === 'ok' && !comparison && days.length > 0
        ? gridNotes(placementDayNotes('clyfar.summary', llmFiles, { now: Date.now(), chartClyfar: summary.run }), shownDates())
        : [];
    const changed = JSON.stringify(fresh) !== JSON.stringify(dayNotes);
    dayNotes = fresh;
    byId('clyfar-notes').hidden = dayNotes.length === 0;
    byId('clyfar-notes-list').replaceChildren(...dayNotes.map((entry) => el('li', {}, noteLine(entry))));
    if (changed) for (const entry of redraws.filter((candidate) => !candidate.members)) entry.redraw();
}

/**
 * The key: an empty cell for "not possible", then each level's five shades, palest first, with
 * the edges between them written under the joins. The cells sit in the middle of the drawing,
 * with as much room above them as the labels take below, so the words either side line up
 * with the cells.
 */
function drawKey() {
    const cell = 26;
    const row = 7;
    const pad = 14;
    const cells = row * GRID_ROWS.length;
    const width = cell * (SHADE_OPACITY.length + 1) + 6;
    const height = pad + cells + pad;
    const key = svg('svg', { class: 'clyfar-key-ramp', width, height, viewBox: `0 0 ${width} ${height}` });
    GRID_ROWS.forEach((category, r) => {
        SHADE_OPACITY.forEach((opacity, i) => {
            key.append(svg('rect', { class: `clyfar-cell clyfar-cell-${category}`, x: cell * (i + 1), y: pad + r * row, width: cell - 1, height: row - 1, 'fill-opacity': opacity }));
        });
    });
    key.append(svg('rect', { class: 'clyfar-key-empty', x: 0.5, y: pad + 0.5, width: cell - 2, height: cells - 2 }));
    // 0 where colour starts, each edge where one shade gives way to the next, and 1 at the end.
    [0, ...SHADE_EDGES, 1].forEach((edge, i) => {
        key.append(svgText(String(edge), { class: 'chart-tick', x: cell * (i + 1) - 0.5, y: pad + cells + 11, 'text-anchor': 'middle' }));
    });
    byId('clyfar-key').replaceChildren(el('span', {}, 'Not possible'), key, el('span', {}, 'Fully possible'));
}

function fillEnsembleTable() {
    const { mean, above } = summary.ensemble;
    byId('clyfar-ensemble-table').replaceChildren(table(
        ['Day', ...CATEGORIES.map((category) => `${CATEGORY_LABELS[category]}: mean possibility (runs above zero)`)],
        days.map((index) => [dayLabel(summary.dates[index]), ...CATEGORIES.map((category) => (
            Number.isFinite(mean[category][index]) ? `${number(mean[category][index])} (${above[category][index]})` : ''))]),
    ));
}

// ── Industry and Forecasters ──────────────────────────────────────────────────────────────

/** The four levels as overlapping ranges of ppb: no data in it, only Clyfar's definition. */
function drawSets(width) {
    const narrow = width < NARROW_PX;
    const left = narrow ? 30 : 40;
    const right = width - (narrow ? 8 : 16);
    const top = 44;
    const bottom = top + (narrow ? 90 : 110);
    const all = Object.values(CLYFAR_SETS).flat();
    const x = linear(Math.min(...all), Math.max(...all), left, right);
    const y = linear(0, 1, bottom, top);
    const chart = svg('svg', {
        class: 'chart-stack clyfar-sets', width, height: bottom + 44, viewBox: `0 0 ${width} ${bottom + 44}`, role: 'img',
        'aria-label': `Clyfar's four ozone levels as overlapping ranges of the day's peak ozone: ${CATEGORIES.map((category) => (
            `${category} from ${CLYFAR_SETS[category][0]} to ${CLYFAR_SETS[category][3]} ppb, fully from ${CLYFAR_SETS[category][1]} to ${CLYFAR_SETS[category][2]}`)).join('; ')}`,
    });
    for (const level of [0, 0.5, 1]) {
        chart.append(
            svg('line', { class: 'chart-grid', x1: left, x2: right, y1: y(level), y2: y(level) }),
            svgText(level === 0.5 ? '0.5' : String(level), { class: 'chart-tick', x: left - 6, y: y(level) + 4, 'text-anchor': 'end' }),
        );
    }
    chart.append(svgText('Possibility', { class: 'chart-panel-title', x: left, y: 10, 'text-anchor': 'start' }));
    CATEGORIES.forEach((category, i) => {
        const [from, fullFrom, fullTo, to] = CLYFAR_SETS[category];
        const points = [[from, 0], [fullFrom, 1], [fullTo, 1], [to, 0]].map(([ppb, level]) => `${x(ppb).toFixed(1)},${y(level).toFixed(1)}`).join(' ');
        chart.append(
            svg('polygon', { class: `clyfar-cell clyfar-cell-${category}`, points, 'fill-opacity': 0.22 }),
            svg('polyline', { class: `clyfar-set-line clyfar-line-${category}`, points }),
            // The names sit over their flat tops, on two lines so neighbours do not touch.
            svgText(CATEGORY_LABELS[category], { class: 'chart-tick clyfar-set-name', x: x((fullFrom + fullTo) / 2), y: top - (i % 2 === 0 ? 20 : 6), 'text-anchor': 'middle' }),
        );
    });
    chart.append(svg('line', { class: 'chart-axis', x1: left, x2: right, y1: bottom, y2: bottom }));
    for (let ppb = 20; ppb <= 120; ppb += narrow ? 20 : 10) {
        chart.append(svgText(String(ppb), { class: 'chart-tick', x: x(ppb), y: bottom + 16, 'text-anchor': 'middle' }));
    }
    chart.append(svgText('Peak ozone for the day (ppb)', { class: 'chart-tick', x: (left + right) / 2, y: bottom + 36, 'text-anchor': 'middle' }));
    byId('clyfar-sets-chart').replaceChildren(chart);
}

function buildScenarios() {
    const list = byId('clyfar-scenario-list');
    const figures = summary.scenarios.map((scenario, position) => {
        const box = el('div', { class: 'gefs-chart clyfar-chart' });
        const readout = el('p', { class: 'chart-readout' }, IDLE);
        drawAtWidth(box, (width) => drawGrid({
            box,
            width,
            dates: shownDates(),
            rows: categoryRows(scenario.possibility),
            numberText: possibilityText,
            markBefore: coarseColumn(),
            markLabel: COARSE_LABEL,
            compact: true,
            ariaLabel: `${scenarioTitle(scenario, position, summary.memberCount)}: the possibility of each ozone level by day in run ${scenario.medoid}`,
            onPoint: (column) => { readout.textContent = column === null ? IDLE : runSentence(summary.dates, scenario.possibility, scenario.scenarios, days[column]); },
        }));
        return el('div', { class: 'clyfar-scenario' },
            el('h3', { class: 'clyfar-scenario-title' }, scenarioTitle(scenario, position, summary.memberCount)),
            el('p', { class: 'clyfar-scenario-note' }, `Drawn from run ${scenario.medoid}.`),
            box, readout);
    });
    list.replaceChildren(...(figures.length ? figures : [el('p', { class: 'chart-verdict' }, 'Clyfar sent no scenarios with this run.')]));
}

const shownThresholds = () => SHOWN_THRESHOLDS.filter((threshold) => summary.exceedance?.shares?.[threshold]);

function drawShares(width) {
    const thresholds = shownThresholds();
    if (!days.length || !thresholds.length) return;
    drawGrid({
        box: byId('clyfar-shares-chart'),
        width,
        dates: shownDates(),
        rows: [...thresholds].reverse().map((threshold) => ({ label: `Over ${threshold} ppb`, className: 'clyfar-cell-share', tone: '--clyfar-share', values: pick(summary.exceedance.shares[threshold]) })),
        numberText: shareText,
        markBefore: coarseColumn(),
        markLabel: COARSE_LABEL,
        ariaLabel: `The share of Clyfar's runs whose middle estimate of the day's peak ozone is over ${thresholds.join(', ')} ppb, by day`,
        onPoint: (column) => { byId('clyfar-shares-readout').textContent = column === null ? IDLE : shareSentence(summary, thresholds, days[column]); },
    });
}

function fillShares() {
    const section = byId('clyfar-shares');
    const has = shownThresholds().length > 0;
    section.classList.toggle('clyfar-empty', !has);
    if (!has) return;
    const all = summary.exceedance.thresholds;
    byId('clyfar-shares-table').replaceChildren(table(
        ['Day', ...all.map((threshold) => `Over ${threshold} ppb`)],
        days.map((index) => [dayLabel(summary.dates[index]), ...all.map((threshold) => {
            const share = summary.exceedance.shares[threshold][index];
            return Number.isFinite(share) ? `${Math.round(share * 100)}%` : '';
        })]),
    ));
}

// ── Forecasters: run by run ───────────────────────────────────────────────────────────────

// A reissue can land between the two requests even with an unchanged GEFS cycle.
const membersOk = () => members?.status === 'ok' && !!members.run && forecastKey(members) === forecastKey(summary);
const memberIndex = () => (membersOk() ? members.members.indexOf(chosen) : -1);
const memberPossibility = (at) => Object.fromEntries(CATEGORIES.map((category) => [category, members.possibility[category][at]]));
const memberPpb = (at) => Object.fromEntries(['p10', 'p50', 'p90'].map((p) => [p, members.scenarios[p][at]]));
const memberReadout = (column) => {
    const at = memberIndex();
    byId('clyfar-member-readout').textContent = column === null || at < 0 ? IDLE : runSentence(members.dates, memberPossibility(at), memberPpb(at), days[column]);
};

function drawMemberGrid(width) {
    const at = memberIndex();
    if (at < 0 || !days.length) return;
    drawGrid({
        box: byId('clyfar-member-grid'),
        width,
        dates: shownDates(),
        rows: categoryRows(memberPossibility(at)),
        numberText: possibilityText,
        markBefore: coarseColumn(),
        markLabel: COARSE_LABEL,
        ariaLabel: `Run ${chosen}: the possibility of each ozone level by day`,
        onPoint: memberReadout,
    });
}

function drawMemberPpb(width) {
    const at = memberIndex();
    const box = byId('clyfar-member-ppb');
    if (at < 0 || !days.length) return;
    const ppb = Object.fromEntries(Object.entries(memberPpb(at)).map(([p, values]) => [p, pick(values)]));
    if (!ppb.p50.some(Number.isFinite)) {
        box.replaceChildren();
        return;
    }
    const narrow = width < NARROW_PX;
    const times = days.map((index) => dateMs(summary.dates[index]));
    const grid = gridLayout(width, GRID_ROWS.length);
    const original = comparison ? pick(comparison.control.scenarios.p50[at]) : [];
    const [low, high, step] = ppbAxis(ppb.p10, [...ppb.p50, ...original], ppb.p90);
    const ticks = [];
    for (let tick = low; tick <= high; tick += step) ticks.push(tick);
    const every = labelEveryDay(times.length, grid.right - grid.left, 44);
    drawStack({
        box,
        width,
        times,
        // Half a day at each end, and the grid's own margins, so a day here sits under its column above.
        xDomain: [times[0] - DAY_MS / 2, times.at(-1) + DAY_MS / 2],
        margins: { left: grid.left, right: width - grid.right },
        panels: [{
            title: 'Peak ozone for the day (ppb)',
            height: narrow ? 120 : 140,
            domain: [low, high],
            ticks,
            tickLabel: String,
            draw({ group, x, y }) {
                const at2 = (i, value) => `${x(times[i]).toFixed(1)},${y(value).toFixed(1)}`;
                for (const [first, last] of finiteRuns(ppb.p10, ppb.p90)) {
                    if (last === first) continue;
                    const upper = [];
                    const lower = [];
                    for (let i = first; i <= last; i += 1) {
                        upper.push(at2(i, ppb.p90[i]));
                        lower.unshift(at2(i, ppb.p10[i]));
                    }
                    group.append(svg('polygon', { class: 'gefs-band', points: [...upper, ...lower].join(' ') }));
                }
                for (const [first, last] of finiteRuns(original)) {
                    const points = original.slice(first, last + 1).map((value, i) => at2(first + i, value));
                    group.append(svg('polyline', { class: 'clyfar-original', points: points.join(' ') }));
                }
                for (const [first, last] of finiteRuns(ppb.p50)) {
                    if (last === first) continue;
                    const points = [];
                    for (let i = first; i <= last; i += 1) points.push(at2(i, ppb.p50[i]));
                    group.append(svg('polyline', { class: 'town-chart-line', points: points.join(' ') }));
                }
            },
        }],
        ticks: times.filter((_, i) => i % every === 0).map((t) => ({ t, text: dayLabel(summary.dates[days[times.indexOf(t)]]).split(' ').slice(0, 2).join(' '), anchor: 'middle' })),
        className: 'gefs-svg',
        ariaLabel: `Run ${chosen}: the day's peak ozone in ppb, as a band from the 10th to the 90th percentile and a line for the 50th`,
        onPoint: memberReadout,
    });
}

function fillMemberTable() {
    const at = memberIndex();
    if (at < 0) return;
    const possibility = memberPossibility(at);
    const ppb = memberPpb(at);
    const original = comparison?.control.scenarios.p50[at];
    byId('clyfar-member-table').replaceChildren(table(
        ['Day', ...CATEGORIES.map((category) => CATEGORY_LABELS[category]), '10th (ppb)', '50th (ppb)', '90th (ppb)', ...(comparison ? ['Operational 50th', 'Change (ppb)'] : [])],
        days.map((index) => [dayLabel(members.dates[index]), ...CATEGORIES.map((category) => number(possibility[category][index])),
            ...['p10', 'p50', 'p90'].map((p) => number(ppb[p][index], 0)),
            ...(comparison ? [number(original[index], 0), signed(difference(ppb.p50[index], original[index]))] : [])]),
    ));
}

function choose(member) {
    if (!membersOk() || !members.members.includes(member)) return;
    chosen = member;
    byId('clyfar-tree').dataset.selected = member;
    for (const row of byId('clyfar-tree').querySelectorAll('[data-run]')) {
        row.setAttribute('aria-pressed', String(row.dataset.run === member));
    }
    byId('clyfar-member').value = member;
    byId('clyfar-member-readout').textContent = IDLE;
    fillMemberTable();
    for (const entry of redraws.filter((candidate) => candidate.members)) entry.redraw();
}

function step(by) {
    const at = memberIndex();
    if (at < 0) return;
    const count = members.members.length;
    choose(members.members[(at + by + count) % count]);
}

function fillMembers() {
    const ok = membersOk();
    drawTree(byId('clyfar-tree'), ok && !comparison ? members : null, choose);
    const notice = byId('clyfar-members-notice');
    notice.hidden = ok;
    if (!ok) notice.textContent = members === null ? 'Loading the runs…' : 'The runs are not available right now.';
    for (const id of ['clyfar-picker', 'clyfar-member-numbers', 'clyfar-clustering']) byId(id).hidden = !ok;
    if (!ok) {
        for (const id of ['clyfar-member-grid', 'clyfar-member-ppb']) byId(id).replaceChildren();
        byId('clyfar-member-readout').textContent = '';
        return;
    }
    // The picker lists the runs scenario by scenario, largest first, as the page draws them.
    const grouped = summary.scenarios.map((scenario, position) => el('optgroup', { label: scenarioTitle(scenario, position, summary.memberCount) },
        scenario.members.map((member) => el('option', { value: member }, member === scenario.medoid ? `${member} (drawn above)` : member))));
    const listed = new Set(summary.scenarios.flatMap((scenario) => scenario.members));
    const rest = members.members.filter((member) => !listed.has(member)).map((member) => el('option', { value: member }, member));
    byId('clyfar-member').replaceChildren(...grouped, ...rest);

    const info = members.clustering;
    const facts = info ? [
        ['Clyfar\'s summary', info.spread],
        ['Groups chosen', Number.isFinite(info.selectedK) ? `${info.selectedK} beside the background-only group${info.fallbackUsed ? ' (fallback used)' : ''}` : null],
        ['Days with any signal above background', Number.isFinite(info.activeDays) ? `${info.activeDays} of ${info.totalDays}` : null],
        ['Distance weights', Number.isFinite(info.weights.possibility) ? `possibility ${info.weights.possibility}, percentiles ${info.weights.percentile}` : null],
    ].filter(([, value]) => value) : [];
    byId('clyfar-clustering-facts').replaceChildren(...facts.flatMap(([term, value]) => [el('dt', {}, term), el('dd', {}, value)]));
    byId('clyfar-clustering-table').replaceChildren(table(
        ['Scenario', 'Kind', 'Runs', 'Drawn from', 'Its runs'],
        summary.scenarios.map((scenario, position) => [`Scenario ${position + 1}`, scenario.kind === 'null' ? 'background only' : (scenario.kind ?? ''),
            String(scenario.size), scenario.medoid, scenario.members.join(', ')]),
    ));
    choose(members.members.includes(chosen) ? chosen : members.members[0]);
}

const signed = (n) => Number.isFinite(n) ? ((n > 0 ? '+' : '') + Number(n.toFixed(1))) : '—';
const difference = (a, b) => Number.isFinite(a) && Number.isFinite(b) ? a - b : null;
const median = (values) => {
    const sorted = values.filter(Number.isFinite).sort((a, b) => a - b);
    const mid = Math.floor(sorted.length / 2);
    return sorted.length ? (sorted[mid] + sorted[sorted.length - 1 - mid]) / 2 : null;
};

function showComparison() {
    const { control, candidate, centers, windows, trainingCutoff, lookupSha256 } = comparison;
    byId('experiment-method').textContent = 'Research comparison only. Both forecasts use the same 31 runs from '
        + summary.run.slice(0, 10) + ' at ' + summary.run.slice(11, 13) + ' UTC. Clyfar ' + candidate
        + ' moves the background estimate with the season. Operational v' + control.version + ' centers it on 35 ppb.';
    byId('experiment-source').textContent = 'The comparison uses prior winters through ' + trainingCutoff
        + ' (lookup ' + lookupSha256.slice(0, 12) + '). A zero-day window uses 35 ppb. The charts below show the experimental run.';
    const rows = days.map((d) => {
        const old = control.scenarios.p50.map((series) => series[d]);
        const next = members.scenarios.p50.map((series) => series[d]);
        const changes = next.map((value, i) => difference(value, old[i])).filter(Number.isFinite);
        const shares = SHOWN_THRESHOLDS.map((t) => {
            const delta = difference(summary.exceedance.shares[t]?.[d], control.exceedance.shares[t]?.[d]);
            return delta === null ? '—' : signed(delta * 100);
        });
        return { day: dayLabel(summary.dates[d]), before: median(old), after: median(next),
            change: median(changes), count: changes.length, center: centers[d], window: windows[d], shares };
    });
    const partial = rows.filter((r) => r.count < members.memberCount);
    if (partial.length) {
        byId('experiment-method').textContent += ' Fewer paired values on '
            + partial.map((r) => r.day + ' (' + r.count + ' of ' + members.memberCount + ')').join(', ') + '.';
    }
    const bound = Math.max(1, ...rows.map(({ change }) => Math.abs(change ?? 0)));
    const bars = rows.map(({ day, change }) => {
        const bar = svg('svg', { class: 'experiment-bar', viewBox: '0 0 100 10', preserveAspectRatio: 'none' });
        if (Number.isFinite(change)) {
            bar.append(svg('rect', {
                x: 50 + 50 * Math.min(0, change) / bound, y: 0,
                width: 50 * Math.abs(change) / bound, height: 10,
            }));
        }
        return el('div', { class: 'experiment-row' }, el('span', {}, day),
            el('span', { class: 'experiment-scale', 'aria-hidden': 'true' }, bar),
            el('strong', {}, signed(change)));
    });
    byId('experiment-differences').replaceChildren(...bars);
    byId('experiment-table').replaceChildren(table(
        ['Day', 'Paired runs', 'Background (ppb)', 'Window (days)', 'Operational median (ppb)', 'Experimental median (ppb)',
            'Median change (ppb)', ...SHOWN_THRESHOLDS.map((t) => 'Change over ' + t + ' ppb (percentage points)')],
        rows.map((r) => [r.day, String(r.count), number(r.center, 1), String(r.window), number(r.before, 1),
            number(r.after, 1), signed(r.change), ...r.shares]),
    ));
    byId('experiment-results').hidden = false;
}

// ── loading ───────────────────────────────────────────────────────────────────────────────

async function ask(url) {
    try {
        const response = await fetch(url, { cache: 'no-store' });
        const body = await response.json();
        const revision = response.headers.get('X-Clyfar-Revision');
        return revision ? { ...body, revision } : body;
    } catch (error) {
        console.warn(`clyfar page: ${url} unavailable`, error);
        return { status: 'unavailable', reason: 'unreadable' };
    }
}

function showSummary() {
    const notice = clyfarNotice(summary);
    days = notice === null ? shownDays(summary.dates, summary.ensemble.counted, comparison ? Date.parse(summary.run) : Date.now()) : [];
    const drawable = notice === null && days.length > 0;
    showDayNotes();
    const status = byId('clyfar-run-status');
    // A run with no day left to show says so; it never leaves an empty grid.
    status.textContent = drawable ? clyfarSource(summary, Date.now()) : (notice ?? CLYFAR_UNAVAILABLE);
    status.classList.toggle('is-stale', !drawable);
    document.querySelector('main.content').classList.toggle('clyfar-none', !drawable);
    byId('clyfar-ensemble').hidden = !drawable;
    // The ozone text follows the Clyfar run drawn below it.
    if (drawable && !comparison) document.documentElement.dataset.chartClyfar = summary.run;
    else document.documentElement.removeAttribute('data-chart-clyfar');
    if (!drawable) {
        drawnKey = null;
        if (experimental()) status.textContent = 'No complete experimental pair is available.';
        return;
    }
    if (comparison) status.textContent = 'Archived research comparison · ' + summary.run.slice(0, 10) + ' · ' + summary.run.slice(11, 13) + ' UTC';

    const key = `${forecastKey(summary)}|${days.join(',')}`;
    if (key === drawnKey) return;
    drawnKey = key;
    byId('clyfar-ensemble-readout').textContent = IDLE;
    byId('clyfar-shares-readout').textContent = IDLE;
    drawKey();
    fillEnsembleTable();
    fillShares();
    buildScenarios();
    for (const entry of redraws) entry.redraw();
}

async function loadSummary() {
    const request = ++generation;
    const trial = experimental();
    const result = await ask(trial ? '/api/clyfar-forecast/experimental' : '/api/clyfar-forecast');
    if (request !== generation) return;
    comparison = trial && result?.status === 'ok' ? result : null;
    summary = comparison?.summary ?? result;
    if (trial) {
        members = comparison?.members ?? null;
        byId('experiment-results').hidden = !comparison;
        if (!comparison) byId('experiment-method').textContent = 'Waiting for a matched pair of forecasts.';
    }
    if (members && !membersOk()) {
        members = null;
        fillMembers();
    }
    showSummary();
    if (comparison) {
        showComparison();
        fillMembers();
    } else if (!trial && membersWanted) loadMembers();
}

async function loadMembers() {
    if (experimental() || summary?.status !== 'ok' || membersOk()) return;
    const request = generation;
    const result = await ask('/api/clyfar-forecast/members');
    if (request !== generation || experimental()) return;
    // Never retain a mismatched answer. It would look reusable on the next poll
    // even though its charts and tables were never drawn.
    members = forecastKey(result) === forecastKey(summary) ? result : { status: 'unavailable' };
    fillMembers();
}

// Ffion's two PDFs, each as a link to its newest file. The server names the one file
// (GET /api/latest), so the folder's whole list is never sent. A link can be from last
// season, so it says which day it is for.
const FFION_LINKS = Object.freeze({
    // The outlook is linked on basinwx.dev alone (John, 24 Dec 2026): any other host asks for
    // nothing, and its link stays hidden.
    outlook: { id: 'ffion-outlook', prefix: 'LLM-OUTLOOK-', name: /^LLM-OUTLOOK-\d{8}_\d{4}Z\.pdf$/, devOnly: true },
    // The discussion is written once a day, for the 12Z run; a file for another hour is not linked.
    discussion: { id: 'ffion-discussion', prefix: 'LLM-DISCUSSION-', name: /^LLM-DISCUSSION-\d{8}_1200Z\.pdf$/ },
});

export async function loadFfionLink(which, host = globalThis.location?.hostname) {
    const { id, prefix, name, devOnly } = FFION_LINKS[which];
    if (devOnly && !onDevHost(host)) return;
    try {
        const response = await fetch(`/api/latest/llm_outlooks?prefix=${prefix}&ext=.pdf`);
        if (!response.ok) return;
        const { filename } = await response.json();
        if (typeof filename !== 'string' || !name.test(filename)) return;
        const link = byId(id + '-btn');
        link.href = '/api/static/llm_outlooks/' + filename;
        byId(id + '-date').textContent = ' (' + formatInitDate(outlookFilenameToInit(filename)) + ')';
        link.hidden = false;
    } catch { /* the link stays hidden */ }
}

if (typeof document !== 'undefined' && document.getElementById('clyfar-ensemble')) {
    const chart = (id, draw, forMembers = false) => {
        // Each chart is drawn at the width it is shown, and again when a new run or another member is in hand.
        redraws.push({ members: forMembers, redraw: drawAtWidth(byId(id), (width) => { if (summary?.status === 'ok') draw(width); }) });
    };
    chart('clyfar-ensemble-chart', drawEnsemble);
    chart('clyfar-sets-chart', drawSets);
    chart('clyfar-shares-chart', drawShares);
    chart('clyfar-member-grid', drawMemberGrid, true);
    chart('clyfar-member-ppb', drawMemberPpb, true);

    // The numbers switch shows what every grid already holds; nothing is drawn again.
    const numbers = byId('clyfar-numbers');
    numbers.addEventListener('click', () => {
        const on = numbers.getAttribute('aria-pressed') !== 'true';
        numbers.setAttribute('aria-pressed', String(on));
        byId('weather-view-panel').classList.toggle('clyfar-numbers-on', on);
    });

    byId('clyfar-member').addEventListener('change', (event) => choose(event.target.value));
    byId('clyfar-member-previous').addEventListener('click', () => step(-1));
    byId('clyfar-member-next').addEventListener('click', () => step(1));
    // < and > step through the runs, as they always have on this page, while the runs are on show.
    document.addEventListener('keydown', (event) => {
        if (byId('clyfar-members').hidden || event.ctrlKey || event.metaKey || event.altKey) return;
        if (['INPUT', 'SELECT', 'TEXTAREA'].includes(event.target?.tagName)) return;
        if (event.key === '<' || event.key === ',') step(-1);
        if (event.key === '>' || event.key === '.') step(1);
    });

    let showingTrial = experimental();
    document.querySelector('main.content').classList.toggle('clyfar-trial', showingTrial);
    document.addEventListener('weatherview', () => {
        if (showingTrial === experimental()) return;
        showingTrial = experimental();
        comparison = summary = members = drawnKey = null;
        const main = document.querySelector('main.content');
        main.classList.toggle('clyfar-trial', showingTrial);
        main.classList.add('clyfar-none');
        byId('experiment-results').hidden = true;
        byId('experiment-method').textContent = 'Loading the paired forecasts…';
        byId('clyfar-run-status').textContent = 'Loading…';
        document.documentElement.removeAttribute('data-chart-clyfar');
        fillMembers();
        loadSummary();
    });
    loadFfionLink('outlook');
    loadSummary();
    setInterval(loadSummary, REFRESH_MS);
    // llmText.js hands on each answer it gets, so the day notes cost no request of their own.
    // It runs first, so its first answer can come before this listens: take that one too.
    document.addEventListener('llmfiles', (event) => {
        llmFiles = event.detail?.files ?? null;
        showDayNotes();
    });
    if (latestLlmFiles()) {
        llmFiles = latestLlmFiles();
        showDayNotes();
    }
    // Nothing is asked for the runs, or for the discussion linked above them, until the reader
    // reaches them; a hidden section is never near.
    whenNear(byId('clyfar-members'), () => {
        membersWanted = true;
        loadMembers();
        loadFfionLink('discussion');
    });
}
