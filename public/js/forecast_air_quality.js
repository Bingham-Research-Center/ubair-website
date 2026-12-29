// The Clyfar ozone forecast page, drawn by the site from Clyfar's JSON.
//
//   Public        all 31 runs at once: one grid of the four ozone levels by day
//   Industry      adds what the four levels mean, Clyfar's scenarios, and the share of runs
//                 over 50, 60 and 75 ppb
//   Forecasters   adds each run on its own, with its daily peak ozone in ppb
//
//   Experimental (dev only)   one three-day sensitivity comparison, from its own file
//
// The views are the weather page's (weatherViews.js); the LLM text above the grid follows
// them (llmText.js). The numbers come from GET /api/clyfar-forecast (4 kB, operational views) and
// /api/clyfar-forecast/members (12 kB, asked for only when the Forecasters view is reached).
// Clyfar runs in the winter ozone season: with no run fresh enough to show, the page says so
// and draws nothing.
//
// A reader can step back from the newest forecast through the seven before it (JRL, 24 Dec
// 2026), in those three views: both answers take `?run=<stamp>`, and an earlier forecast is drawn on
// the newest one's days, so a grid changes in place. On an earlier forecast Industry and
// Forecasters also get the LLM text written about it (GET /api/llm-forecasts/clyfar/<stamp>);
// Forecasters get Clyfar's shares from all eight by calendar day (/api/clyfar-forecast/history).
// Nothing is compared between forecasts but what all the runs say: a run's number does not
// carry over, so stepping puts "Run by run" back on its first run.
//
// The wording and the arithmetic are in clyfarModel.js and the grid in clyfarGrid.js, both
// tested. This file fetches, fills the page and wires the pointer to the words.

import { NARROW_PX, drawStack } from './chartStack.js';
import { NUMBER_MIN_COLUMN, drawGrid, gridLayout, possibilityText, shareText } from './clyfarGrid.js';
import {
    CATEGORIES, CATEGORY_LABELS, CLYFAR_SETS, CLYFAR_UNAVAILABLE, GRID_ROWS, RUN_NUMBER_CAUTION, SHADE_EDGES, SHADE_OPACITY, SHOWN_THRESHOLDS,
    clyfarNotice, clyfarSource, coarseFrom, dateMs, dayLabel, dayNotReached, daysOnAxis, earlierNotice, ensembleSentence, finiteRuns, forecastKey,
    forecastPlace, forecastPlaceText, forecastRowLabel, historyRows, historySentence, historySources, labelEveryDay, paneToHold, peakNotice, ppbAxis,
    runSentence, runToShow, scenarioTitle, shareSentence, shownDays, signedPpb,
} from './clyfarModel.js';
import { drawTree } from './clyfarTree.js';
import { drawNotes, gridNotes, noteLine, noteSentence } from './clyfarNotes.js';
import { formatInitDate, outlookFilenameToInit } from './clyfarRuns.js';
import { placementDayNotes } from './llmForecast.js';
import { earlierBlockModel, latestLlmFiles, modelForTier, renderLlmBlock } from './llmText.js';
import { drawAtWidth, linear, svg, svgText } from './svgKit.js';
import { VIEW_TIER, currentView, onDevHost } from './weatherViews.js';
import { whenNear } from './whenNear.js';

const REFRESH_MS = 10 * 60 * 1000;
const DAY_MS = 24 * 60 * 60 * 1000;
const IDLE = 'Point at the grid, or tap it, for one day.';
const COARSE_LABEL = 'coarser model grid from here';

let summary = null;      // the answer from /api/clyfar-forecast, or null before it arrives
let members = null;      // the answer from /api/clyfar-forecast/members, or null
let axis = [];           // the days drawn, as dates: the newest forecast's, whichever forecast is on show
let days = [];           // each of those days as an index into summary.dates, or -1 where this forecast has none
let chosen = null;       // the run shown in "Run by run", "clyfar003"
let chosenIn = null;     // the forecast that run was chosen in: a run's number does not carry over
let forecasts = [];      // the forecasts on offer, newest first: [{ stamp, run }]
let selected = null;     // the stamp of an earlier forecast the reader stepped to, or null for the newest
let history = null;      // the answer from /api/clyfar-forecast/history, or null
let historyWanted = false;
let historyLevel = SHOWN_THRESHOLDS[0];
const earlierTexts = new Map();   // stamp → the file of LLM text about that earlier forecast, or null
let llmFiles = null;     // the newest LLM forecast file of each persona, from llmText.js
let dayNotes = [];       // its notes on the first grid, numbered for the days drawn
let drawnKey = null;     // the run, revision and days the page last drew
let membersWanted = false;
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

const shownDates = () => axis;
const pick = (values) => days.map((index) => (index >= 0 && Array.isArray(values) ? values[index] : null));
/** The sentence for a day drawn: `say` of its index in this forecast, or that the forecast stops short of it. */
const sayDay = (column, say) => (days[column] >= 0 ? say(days[column]) : dayNotReached(axis[column]));
/** The days this forecast has, for a table: a day it stops short of is no row. */
const ownDays = () => days.filter((index) => index >= 0);
/** True while the forecast on show is one the reader stepped back to. */
const onEarlier = () => summary?.status === 'ok' && forecasts.length > 0 && summary.stamp !== forecasts[0].stamp;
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
    if (!axis.length) return;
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
        onPoint: (column) => { byId('clyfar-ensemble-readout').textContent = column === null ? IDLE : sayDay(column, (index) => ensembleSentence(summary, index)) + noteSentence(dayNotes, column); },
    });
    drawNotes(byId('clyfar-ensemble-chart'), width, days.length, dayNotes);
}

/** Number the LLM forecast's day notes for the days drawn, list them, and frame their cells. */
function showDayNotes() {
    // The archived comparison carries no LLM text, so none of its notes either. Nor does an
    // earlier forecast: the notes are the current text's.
    const fresh = summary?.status === 'ok' && !onEarlier() && days.length > 0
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
        ownDays().map((index) => [dayLabel(summary.dates[index]), ...CATEGORIES.map((category) => (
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
            onPoint: (column) => { readout.textContent = column === null ? IDLE : sayDay(column, (index) => runSentence(summary.dates, scenario.possibility, scenario.scenarios, index)); },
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
        onPoint: (column) => { byId('clyfar-shares-readout').textContent = column === null ? IDLE : sayDay(column, (index) => shareSentence(summary, thresholds, index)); },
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
        ownDays().map((index) => [dayLabel(summary.dates[index]), ...all.map((threshold) => {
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
    byId('clyfar-member-readout').textContent = column === null || at < 0 ? IDLE : sayDay(column, (index) => runSentence(members.dates, memberPossibility(at), memberPpb(at), index));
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
    const times = axis.map(dateMs);
    const grid = gridLayout(width, GRID_ROWS.length);
    const [low, high, step] = ppbAxis(ppb.p10, ppb.p50, ppb.p90);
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
                for (const [first, last] of finiteRuns(ppb.p50)) {
                    if (last === first) continue;
                    const points = [];
                    for (let i = first; i <= last; i += 1) points.push(at2(i, ppb.p50[i]));
                    group.append(svg('polyline', { class: 'town-chart-line', points: points.join(' ') }));
                }
            },
        }],
        ticks: times.filter((_, i) => i % every === 0).map((t) => ({ t, text: dayLabel(axis[times.indexOf(t)]).split(' ').slice(0, 2).join(' '), anchor: 'middle' })),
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
    byId('clyfar-member-table').replaceChildren(table(
        ['Day', ...CATEGORIES.map((category) => CATEGORY_LABELS[category]), '10th (ppb)', '50th (ppb)', '90th (ppb)'],
        ownDays().map((index) => [dayLabel(members.dates[index]), ...CATEGORIES.map((category) => number(possibility[category][index])),
            ...['p10', 'p50', 'p90'].map((p) => number(ppb[p][index], 0))]),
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
    drawTree(byId('clyfar-tree'), ok ? members : null, choose);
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
    // The run chosen is kept while this forecast is on show (a refresh, a correction) and never
    // carried to another forecast: there its number names another run.
    const run = runToShow(members, chosen, chosenIn);
    chosenIn = members.run;
    choose(run);
}

// The last qualifying comparison keeps its own initialization across skipped cycles.
function showPeakComparison(result) {
    const notice = peakNotice(result);
    const ok = notice === null;
    const status = byId('clyfar-run-status');
    status.classList.toggle('is-stale', !ok);
    status.classList.remove('is-earlier');
    const fallback = ok
        ? 'Archived experiment · Clyfar ' + result.operational + ' · ' + result.init.slice(0, 10) + ' at ' + result.init.slice(11, 13) + ' UTC'
        : notice;
    byId('experiment-results').hidden = !ok;
    if (ok && result.candidate) {
        const time = result.init.slice(0, 10) + ' at ' + result.init.slice(11, 13) + ' UTC';
        status.replaceChildren('Trial ' + result.candidate + ' · Control ' + result.operational + ' · ',
            el('time', { datetime: result.init }, time));
    } else {
        status.textContent = fallback;
    }
    const method = byId('experiment-method');
    if (!ok) {
        method.textContent = 'There is no comparison to show.';
        return;
    }
    const center = result.peaks.map((p) => p.ppb).sort((a, b) => a - b)[1];
    method.textContent = 'The last three daily station peaks had a median of ' + center
        + ' ppb. The trial adds the difference from 35 ppb to the next three daily peaks, halving it every two days. Forecast skill remains unproven.';
    byId('experiment-source').textContent = result.peaks.map((p) =>
        dayLabel(p.date) + ' · ' + p.ppb + ' ppb from ' + p.hours + ' hours').join('  /  ')
        + '. Snapshot from ' + result.snapshotIssued.slice(0, 10) + ' at ' + result.snapshotIssued.slice(11, 16) + ' UTC.';
    const bars = result.days.map(({ date, change, control, trial, reporting, eligible }) => {
        const bar = svg('svg', { class: 'experiment-bar', viewBox: '0 0 100 10', preserveAspectRatio: 'none' });
        bar.append(svg('rect', { x: 50 + 10 * Math.min(0, change), y: 0, width: 10 * Math.abs(change), height: 10 }));
        const note = 'Peak ' + control.toFixed(1) + ' → ' + trial.toFixed(1)
            + ' ppb · ' + eligible + '/' + reporting + ' eligible';
        return el('div', { class: 'experiment-row' }, el('span', {}, dayLabel(date)),
            el('span', { class: 'experiment-scale', 'aria-hidden': 'true' }, bar),
            el('strong', {}, signedPpb(change)),
            el('span', { class: 'experiment-pair' }, note));
    });
    byId('experiment-differences').replaceChildren(...bars);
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
    // An earlier forecast that cannot be read still lists the forecasts, so the reader can step away.
    const lostEarlier = summary?.status !== 'ok' && Array.isArray(summary?.runs) && summary.runs.length > 1 && summary.stamp !== summary.runs[0].stamp;
    const notice = lostEarlier ? earlierNotice(summary.run) : clyfarNotice(summary);
    const now = Date.now();
    axis = [];
    days = [];
    if (notice === null) {
        const own = shownDays(summary.dates, summary.ensemble.counted, now);
        // An earlier forecast comes with the newest one's days, and is drawn on them: stepping
        // changes the cells and leaves every day where it was.
        const newest = Array.isArray(summary.newest?.dates) ? summary.newest : null;
        axis = newest ? shownDays(newest.dates, newest.counted, now).map((index) => newest.dates[index]) : own.map((index) => summary.dates[index]);
        days = newest ? daysOnAxis(summary.dates, axis) : own;
    }
    const drawable = notice === null && days.some((index) => index >= 0);
    const earlier = drawable && onEarlier();
    showDayNotes();
    showForecasts();
    const status = byId('clyfar-run-status');
    // A run with no day left to show says so; it never leaves an empty grid.
    status.textContent = drawable ? clyfarSource(summary, now, { earlier }) : (notice ?? CLYFAR_UNAVAILABLE);
    status.classList.toggle('is-stale', !drawable);
    status.classList.toggle('is-earlier', earlier);
    document.querySelector('main.content').classList.toggle('clyfar-none', !drawable);
    byId('clyfar-ensemble').hidden = !drawable;
    // The ozone text follows the Clyfar run drawn below it. On an earlier forecast the current
    // text is not shown at all: Industry and Forecasters get the text written then (showEarlierText).
    if (drawable && !earlier) document.documentElement.dataset.chartClyfar = summary.run;
    else document.documentElement.removeAttribute('data-chart-clyfar');
    showEarlierText();
    if (!drawable) {
        drawnKey = null;
        return;
    }
    const key = `${forecastKey(summary)}|${axis.join(',')}|${days.join(',')}`;
    if (key === drawnKey) return;
    drawnKey = key;
    byId('clyfar-ensemble-readout').textContent = IDLE;
    byId('clyfar-shares-readout').textContent = IDLE;
    drawKey();
    fillEnsembleTable();
    fillShares();
    buildScenarios();
    showHistory();
    for (const entry of redraws) entry.redraw();
}

// ── which forecast: the newest, or one of the seven before it ─────────────────────────────

/**
 * Make a change to the page and leave the pane the reader is looking at where it was in the
 * window. A step between forecasts changes the height of what is above a grid (text comes and
 * goes, a scenario more or fewer), and the grid being watched must not move (paneToHold).
 */
async function keepingPlace(change) {
    const bar = byId('clyfar-forecasts');
    const under = bar.hidden ? 0 : Math.max(0, bar.getBoundingClientRect().bottom);
    const shown = (pane) => pane.getClientRects().length > 0;
    const panes = window.scrollY > 0 ? [...byId('weather-view-panel').children] : [];
    const mark = panes[paneToHold(panes.map((pane) => {
        const { top, bottom } = pane.getBoundingClientRect();
        return { top, bottom, text: pane.querySelector(':scope > .llm-block') !== null };
    }), under, window.innerHeight)];
    const before = mark?.getBoundingClientRect().top;
    change();
    // The current LLM text is redrawn by llmText.js when the run on show changes, a moment after
    // (a mutation observer): wait for it, still before the window is painted.
    await null;
    if (!mark || !shown(mark)) return;
    const moved = mark.getBoundingClientRect().top - before;
    if (Math.abs(moved) >= 1) window.scrollBy({ top: moved, behavior: 'instant' });
}

const runQuery = () => (selected ? `?run=${encodeURIComponent(selected)}` : '');

/** The selector: which forecast is on show, and a step either way. Hidden with nothing to step to. */
function showForecasts() {
    const bar = byId('clyfar-forecasts');
    const place = forecastPlace(forecasts, selected);
    bar.hidden = experimental() || place.count < 2;
    if (bar.hidden) return;
    byId('clyfar-forecast-which').textContent = `Forecast from ${forecastPlaceText(forecasts, selected)}`;
    byId('clyfar-forecast-earlier').disabled = place.earlier === null;
    byId('clyfar-forecast-later').disabled = place.later === null;
}

function stepForecast(by) {
    if (experimental()) return;
    const place = forecastPlace(forecasts, selected);
    const next = by < 0 ? place.earlier : place.later;
    if (next === null) return;
    // The newest is asked for by no name, so the page moves on with it when a newer run arrives.
    selected = next === forecasts[0].stamp ? null : next;
    showForecasts();
    loadSummary();
}

let earlierShown = '';
const earlierAsked = new Set();

/**
 * On an earlier forecast, the LLM text written about it, in the wording for the view: Industry
 * and Forecasters only, and asked for only then. With none, or in any other case, nothing.
 */
function showEarlierText() {
    const box = byId('clyfar-llm-earlier');
    const view = currentView();
    const stamp = onEarlier() && ['industry', 'forecasters'].includes(view) ? summary.stamp : null;
    const file = stamp ? earlierTexts.get(stamp) : null;
    const model = file ? modelForTier(earlierBlockModel(file, { now: Date.now(), chartClyfar: summary.run }), VIEW_TIER[view]) : null;
    const signature = model ? JSON.stringify(model.tabs.map((tab) => [tab.tier, tab.paragraphs, tab.meta])) : '';
    if (signature !== earlierShown) {
        earlierShown = signature;
        keepingPlace(() => renderLlmBlock(box, model));
    }
    if (!stamp || earlierTexts.has(stamp) || earlierAsked.has(stamp)) return;
    earlierAsked.add(stamp);
    fetch(`/api/llm-forecasts/clyfar/${encodeURIComponent(stamp)}`, { cache: 'no-store' })
        .then((response) => (response.ok ? response.json() : null))
        .then((body) => {
            // "None" is kept, so it is asked once; a failed request is asked again on the next step.
            if (body?.status === 'ok') earlierTexts.set(stamp, body.file ?? null);
        })
        .catch(() => {})
        .finally(() => {
            earlierAsked.delete(stamp);
            if (earlierTexts.has(stamp)) showEarlierText();
        });
}

// ── Forecasters: Clyfar's shares in each of the last eight forecasts ──────────────────────

const HISTORY_IDLE = 'Point at the grid, or tap it, for one day in every forecast.';

function drawHistory(width) {
    const rows = historyRows(history, axis, historyLevel);
    if (rows.length < 2) return;
    drawGrid({
        box: byId('clyfar-history-chart'),
        width,
        dates: axis,
        rows: rows.map((row) => ({ label: row.label, className: 'clyfar-cell-share', tone: '--clyfar-share', values: row.values, current: row.stamp === summary.stamp })),
        numberText: shareText,
        compact: true,
        ariaLabel: `The share of Clyfar's runs over ${historyLevel} ppb on each day, in each of the last ${rows.length} forecasts, newest at the top`,
        onPoint: (column) => { byId('clyfar-history-readout').textContent = column === null ? HISTORY_IDLE : historySentence(rows, axis, column, historyLevel); },
    });
}

/** Everything about the history but its grid, which is drawn at its own width (drawHistory). */
function showHistory() {
    const usable = history?.status === 'ok' && summary?.status === 'ok' && axis.length > 0;
    const levels = usable ? SHOWN_THRESHOLDS.filter((threshold) => historyRows(history, axis, threshold).length > 1) : [];
    if (levels.length && !levels.includes(historyLevel)) [historyLevel] = levels;
    const rows = levels.length ? historyRows(history, axis, historyLevel) : [];
    const notice = byId('clyfar-history-notice');
    notice.hidden = rows.length > 0;
    if (!rows.length) {
        const single = usable && history.runs.length === 1;
        notice.textContent = history === null ? 'Loading the earlier forecasts…'
            : single ? 'Only one forecast has reached the site, so there is nothing to compare yet.' : 'The earlier forecasts are not available right now.';
        byId('clyfar-history-chart').replaceChildren();
    }
    for (const id of ['clyfar-history-levels', 'clyfar-history-numbers']) byId(id).hidden = !rows.length;
    byId('clyfar-history-readout').textContent = rows.length ? HISTORY_IDLE : '';
    for (const chip of byId('clyfar-history-levels').children) {
        chip.hidden = !levels.includes(Number(chip.dataset.level));
        chip.setAttribute('aria-pressed', String(Number(chip.dataset.level) === historyLevel));
    }
    const sources = historySources(history);
    byId('clyfar-history-source').textContent = !rows.length ? ''
        : `Shares are Clyfar's own, from each forecast's 50th percentile; this site only lines them up by calendar day.`
            + (sources.length > 1 ? ` These forecasts were made by ${sources.join(' and ')}.` : '')
            + (rows.length < 8 ? ` ${rows.length} of the last eight forecasts reached the site.` : '');
    if (!rows.length) return;
    byId('clyfar-history-table').replaceChildren(table(
        ['Forecast (UTC)', ...axis.map(dayLabel)],
        rows.map((row) => [row.label, ...row.values.map((share) => (Number.isFinite(share) ? `${Math.round(share * 100)}%` : ''))]),
    ));
}

let historyDue = true;   // set by the timer: a step between forecasts does not ask again

async function loadHistory() {
    if (!historyWanted || experimental() || summary?.status !== 'ok') return;
    if (!historyDue && history?.status === 'ok' && history.run === forecasts[0]?.run) return;
    historyDue = false;
    const result = await ask('/api/clyfar-forecast/history');
    if (experimental()) return;
    history = result;
    showHistory();
    redraws.find((entry) => entry.id === 'clyfar-history-chart')?.redraw();
}

async function loadSummary() {
    const request = ++generation;
    if (experimental()) {
        const result = await ask('/api/clyfar-forecast/experimental/peak');
        if (request === generation && experimental()) showPeakComparison(result);
        return;
    }
    // On a step to another forecast, a reader who has the runs open gets them with it, so the
    // page changes once and nothing is blank in between. A refresh asks for the runs only when
    // the forecast turns out to have changed (loadMembers).
    const runsOnShow = () => membersWanted && !byId('clyfar-members').hidden;
    const stepping = runsOnShow() && membersOk() && (selected ?? forecasts[0]?.stamp) !== summary?.stamp;
    const [result, runs] = await Promise.all([
        ask(`/api/clyfar-forecast${runQuery()}`),
        stepping ? ask(`/api/clyfar-forecast/members${runQuery()}`) : null,
    ]);
    if (request !== generation) return;
    keepingPlace(() => {
        summary = result;
        forecasts = Array.isArray(result?.runs) ? result.runs : [];
        // A forecast that has left the eight is answered with the newest.
        if (selected && typeof result?.stamp === 'string' && result.stamp !== selected) selected = null;
        if (runs && forecastKey(runs) === forecastKey(summary)) members = runs;
        const together = members === runs && membersOk();
        if (members && !membersOk()) {
            members = null;
            fillMembers();
        }
        showSummary();
        if (together) fillMembers();
    });
    if (runsOnShow()) loadMembers();
    loadHistory();
}

async function loadMembers() {
    if (experimental() || summary?.status !== 'ok' || membersOk()) return;
    const request = generation;
    const result = await ask(`/api/clyfar-forecast/members${runQuery()}`);
    if (request !== generation || experimental()) return;
    // Never retain a mismatched answer. It would look reusable on the next poll
    // even though its charts and tables were never drawn.
    members = forecastKey(result) === forecastKey(summary) ? result : { status: 'unavailable' };
    keepingPlace(fillMembers);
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
        redraws.push({ id, members: forMembers, redraw: drawAtWidth(byId(id), (width) => { if (summary?.status === 'ok') draw(width); }) });
    };
    chart('clyfar-ensemble-chart', drawEnsemble);
    chart('clyfar-sets-chart', drawSets);
    chart('clyfar-shares-chart', drawShares);
    chart('clyfar-history-chart', drawHistory);
    chart('clyfar-member-grid', drawMemberGrid, true);
    chart('clyfar-member-ppb', drawMemberPpb, true);

    // The numbers switch shows what every grid already holds; nothing is drawn again.
    const numbers = byId('clyfar-numbers');
    numbers.addEventListener('click', () => {
        const on = numbers.getAttribute('aria-pressed') !== 'true';
        numbers.setAttribute('aria-pressed', String(on));
        byId('weather-view-panel').classList.toggle('clyfar-numbers-on', on);
    });

    // Which forecast: a step either way, by the buttons or by [ and ].
    byId('clyfar-forecast-earlier').addEventListener('click', () => stepForecast(-1));
    byId('clyfar-forecast-later').addEventListener('click', () => stepForecast(1));
    byId('clyfar-members-caution').textContent = RUN_NUMBER_CAUTION;
    byId('clyfar-history-levels').replaceChildren(...SHOWN_THRESHOLDS.map((threshold) => {
        const chip = el('button', { type: 'button', class: 'strip-chip', 'data-level': threshold, 'aria-pressed': String(threshold === historyLevel) }, `Over ${threshold} ppb`);
        chip.addEventListener('click', () => {
            historyLevel = threshold;
            showHistory();
            redraws.find((entry) => entry.id === 'clyfar-history-chart')?.redraw();
        });
        return chip;
    }));

    byId('clyfar-member').addEventListener('change', (event) => choose(event.target.value));
    byId('clyfar-member-previous').addEventListener('click', () => step(-1));
    byId('clyfar-member-next').addEventListener('click', () => step(1));
    // < and > step through the runs, as they always have on this page, while the runs are on show;
    // [ and ] step through the forecasts, in any view.
    document.addEventListener('keydown', (event) => {
        if (event.ctrlKey || event.metaKey || event.altKey) return;
        if (['INPUT', 'SELECT', 'TEXTAREA'].includes(event.target?.tagName)) return;
        if (event.key === '[') stepForecast(-1);
        if (event.key === ']') stepForecast(1);
        if (byId('clyfar-members').hidden) return;
        if (event.key === '<' || event.key === ',') step(-1);
        if (event.key === '>' || event.key === '.') step(1);
    });

    let showingTrial = experimental();
    document.querySelector('main.content').classList.toggle('clyfar-trial', showingTrial);
    document.addEventListener('weatherview', () => {
        if (showingTrial === experimental()) return;
        showingTrial = experimental();
        summary = members = drawnKey = null;
        const main = document.querySelector('main.content');
        main.classList.toggle('clyfar-trial', showingTrial);
        main.classList.add('clyfar-none');
        byId('clyfar-ensemble').hidden = true;
        if (!showingTrial) loadFfionLink('outlook');
        byId('experiment-results').hidden = true;
        byId('experiment-method').textContent = 'Loading the archived comparison…';
        byId('clyfar-run-status').textContent = 'Loading…';
        document.documentElement.removeAttribute('data-chart-clyfar');
        fillMembers();
        loadSummary();
    });
    // A change of view can bring in, or take away, the selector and the earlier forecast's text.
    document.addEventListener('weatherview', () => {
        showForecasts();
        showEarlierText();
        if (membersWanted && !byId('clyfar-members').hidden && !experimental()) loadMembers();
    });
    if (!showingTrial) loadFfionLink('outlook');
    loadSummary();
    setInterval(() => {
        historyDue = true;
        loadSummary();
    }, REFRESH_MS);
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
        if (!experimental()) loadFfionLink('discussion');
    });
    // Nor for the eight forecasts' shares, until the reader reaches their grid.
    whenNear(byId('clyfar-history'), () => {
        historyWanted = true;
        loadHistory();
    });
}
