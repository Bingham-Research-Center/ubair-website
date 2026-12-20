// The GEFS ensemble on /forecast_weather, drawn by the site: for each variable a shaded band
// from the 10th to the 90th percentile of the 31 model runs, and a line for the middle run
// (the median), over about 16 days.
//
//   Industry      "The next two weeks": temperature and snow on the ground
//   Forecasters   all five variables, with each of the 31 runs as a faint line behind the band
//
// The numbers are for one point that represents the Basin, not for a town: the charts say so.
// They come from GET /api/weather-forecast/gefs (the percentiles, 3 kB) and, on the Forecasters
// view only, /api/weather-forecast/gefs/members (17 kB). Neither is asked for until its chart
// is reached. The producer sends them only while its winter ozone job runs, so for much of
// the year there is no run: the charts then say they are unavailable and draw nothing.
//
// Units are converted here, at display, by met.js from the units the file states. A variable
// stated in a unit met.js does not know is left off the chart.
//
// The functions above the "drawing" line are pure and tested.

import { NARROW_PX, drawStack, stackLayout } from './chartStack.js';
import {
    fromUnits, inchesToCentimetres, oneDecimal, toCelsius, toFahrenheit, toHectopascals, toInches, toMetresPerSecond, toMillimetres, toMph,
    toWattsPerSquareMetre,
} from './met.js';
import { modelRunLabel, mountainClock, mountainDay, mountainHour } from './mountainTime.js';
import { drawAtWidth, svg, ticksBetween } from './svgKit.js';
import { onUnitsChange, pageUnits } from './weatherUnits.js';
import { whenNear } from './whenNear.js';

const HOUR = 60 * 60 * 1000;

/**
 * The variables the producer sends, in the order the Forecasters view stacks them. `bracket`
 * is the other unit a snow amount is also given in, in brackets after its own.
 */
export const GEFS_VARIABLES = Object.freeze([
    { key: 'temp', name: 'temperature', title: 'Temperature (°F)', convert: toFahrenheit, unit: '°F', digits: 0, fromZero: false, freezing: 32 },
    { key: 'snow', name: 'snow on the ground', title: 'Snow on the ground (in)', convert: toInches, unit: ' in', digits: 1, fromZero: true,
        bracket: Object.freeze({ unit: ' cm', convert: inchesToCentimetres }) },
    { key: 'wind', name: 'wind', title: 'Wind speed (mph)', convert: toMph, unit: ' mph', digits: 0, fromZero: true },
    { key: 'mslp', name: 'pressure', title: 'Sea-level pressure (hPa)', convert: toHectopascals, unit: ' hPa', digits: 0, fromZero: false },
    { key: 'solar', name: 'sunshine', title: 'Sunshine reaching the ground (W/m²)', convert: toWattsPerSquareMetre, unit: ' W/m²', digits: 0, fromZero: true },
].map((variable) => Object.freeze(variable)));

const toCentimetres = (value, unit) => {
    const mm = toMillimetres(value, unit);
    return mm === null ? null : mm / 10;
};

/**
 * The same variables for a reader who has chosen Metric (issue 552): °C, snow in centimetres
 * with inches in brackets, wind in m/s. Pressure and sunshine are metric already. Only the
 * Industry view can be in metric: the Forecasters view stays in U.S. units.
 */
export const GEFS_METRIC_VARIABLES = Object.freeze(GEFS_VARIABLES.map((variable) => Object.freeze({
    temp: { ...variable, title: 'Temperature (°C)', convert: toCelsius, unit: '°C', freezing: 0 },
    snow: { ...variable, title: 'Snow on the ground (cm)', convert: toCentimetres, unit: ' cm',
        bracket: Object.freeze({ unit: ' in', convert: (cm) => fromUnits('snow', cm, 'metric') }) },
    wind: { ...variable, title: 'Wind speed (m/s)', convert: toMetresPerSecond, unit: ' m/s' },
}[variable.key] ?? variable)));

/** The variables in 'us' or 'metric' units. */
export const gefsVariables = (units = 'us') => (units === 'metric' ? GEFS_METRIC_VARIABLES : GEFS_VARIABLES);

/** What the Industry view shows. */
export const INDUSTRY_PAIR = Object.freeze(['temp', 'snow']);

export const GEFS_UNAVAILABLE = 'The GEFS ensemble forecast is not available right now.';

/** What to say in place of the charts, or null when the answer can be drawn. */
export function gefsNotice(body) {
    if (body?.status === 'ok' && body.forecast) return null;
    const init = Date.parse(body?.run);
    if (body?.reason === 'stale' && Number.isFinite(init)) {
        return `The newest GEFS ensemble forecast is from ${modelRunLabel(init)}, which is too old to show.`;
    }
    // No file at all is the ordinary state outside the winter season.
    if (body?.reason === 'none') return 'No GEFS ensemble forecast is being sent at the moment. It arrives with the winter ozone forecast.';
    return GEFS_UNAVAILABLE;
}

const convertAll = (values, times, variable, unit) =>
    times.map((_, i) => variable.convert(Array.isArray(values) ? values[i] : null, unit));

/**
 * The percentiles in display units (`units`, 'us' or 'metric'), or null when there is nothing
 * to draw: `{ run, initMs, times, units, variables: { [key]: { p10, p50, p90 } } }`, one value
 * per time, null where the file has none. A variable the file does not carry, or states in a
 * unit met.js does not know, is not in `variables`.
 */
export function gefsView(body, units = 'us') {
    if (gefsNotice(body) !== null) return null;
    const doc = body.forecast;
    const times = (Array.isArray(doc.forecast_times) ? doc.forecast_times : []).map((time) => Date.parse(time));
    if (times.length < 2 || !times.every(Number.isFinite)) return null;
    const variables = {};
    for (const variable of gefsVariables(units)) {
        const sent = doc.weather_percentiles?.[variable.key];
        const unit = doc.metadata?.variables?.[variable.key]?.units;
        if (!sent || variable.convert(1, unit) === null) continue;
        const bands = Object.fromEntries(['p10', 'p50', 'p90'].map((p) => [p, convertAll(sent[p], times, variable, unit)]));
        if (bands.p50.some((value) => value !== null)) variables[variable.key] = bands;
    }
    if (Object.keys(variables).length === 0) return null;
    const view = { run: body.run, initMs: Date.parse(doc.metadata?.init_datetime), times, units: units === 'metric' ? 'metric' : 'us', variables };
    const sun = doc.solar_3h;
    const grid = Array.isArray(sun?.forecast_times) ? sun.forecast_times.map(Date.parse) : [];
    const pct = ['p10', 'p50', 'p90'];
    if (variables.solar && sun?.method === 'paired_3h_v1' && sun.units === 'W/m²'
        && grid.length >= 2 && grid.at(-1) === times.at(-1) && grid[0] === times[0]
        && grid.every((time, i) => time === view.initMs + i * 3 * HOUR)
        && pct.every((key) => Array.isArray(sun[key]) && sun[key].length === grid.length
            && sun[key].every((v) => v === null || (Number.isFinite(v) && v >= 0)))
        && sun.p50.some(Number.isFinite)) {
        view.solarTimes = grid;
        variables.solar = Object.fromEntries(pct.map((key) => [key, sun[key]]));
    }
    return view;
}

/**
 * The GEFS run a reader can see charted right now, as a UTC time string ("2026-12-05T06:00:00Z"),
 * or null: when nothing can be drawn, or when no chart's section is on show (the Public view).
 */
export function chartedRun(view, chartOnShow) {
    if (!chartOnShow || !view || !Number.isFinite(view.initMs)) return null;
    return new Date(view.initMs).toISOString().replace('.000Z', 'Z');
}

/**
 * One variable's member runs in display units, one list per member, for the run `view` shows.
 * Empty when the members are unavailable, are from another run than the band, or do not share
 * its times: lines from one run are never drawn behind a band from another.
 */
export function memberLines(membersBody, view, key) {
    const variable = gefsVariables(view?.units).find((candidate) => candidate.key === key);
    if (!variable || !view || membersBody?.status !== 'ok' || membersBody.run !== view.run) return [];
    const times = (Array.isArray(membersBody.times) ? membersBody.times : []).map((time) => Date.parse(time));
    if (times.length !== view.times.length || times.some((time, i) => time !== view.times[i])) return [];
    if (key === 'solar' && view.solarTimes) {
        const sun = membersBody.solar3h;
        if (!Array.isArray(sun?.times) || sun.times.length !== view.solarTimes.length
            || sun.times.some((t, i) => Date.parse(t) !== view.solarTimes[i]) || !Array.isArray(sun.values)) return [];
        return sun.values.filter((row) => Array.isArray(row) && row.length === sun.times.length)
            .map((row) => row.map((v) => Number.isFinite(v) && v >= 0 ? v : null));
    }
    const unit = membersBody.variables?.[key]?.units;
    if (variable.convert(1, unit) === null) return [];
    return (Array.isArray(membersBody.series?.[key]) ? membersBody.series[key] : []).map((values) => convertAll(values, times, variable, unit));
}

/**
 * The stretches of consecutive indices at which every one of `lists` has a number:
 * `[[first, last], ...]`. A band or a line is drawn stretch by stretch, so a gap in the data is
 * a gap on the chart, never a line drawn across it.
 */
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

/** A round step that gives a range about four gridlines. */
export function niceStep(range) {
    return [0.1, 0.2, 0.5, 1, 2, 5, 10, 20, 50, 100, 200, 500, 1000].find((step) => range / step <= 4) ?? 1000;
}

/**
 * The days along the axis: a tick at each Mountain midnight, labelled "Fri 5", `every` days
 * apart where each day is too narrow to label: `[{ t, text, anchor }]`.
 */
export function dayTicks(times, innerWidth, minPx = 46) {
    const first = times[0];
    const last = times.at(-1);
    const midnights = [];
    for (let t = Math.ceil(first / HOUR) * HOUR; t <= last; t += HOUR) {
        if (mountainHour(t) === 0) midnights.push(t);
    }
    const perDay = innerWidth / Math.max(1, (last - first) / (24 * HOUR));
    const every = [1, 2, 3, 4, 7].find((step) => perDay * step >= minPx) ?? 7;
    return midnights.filter((_, i) => i % every === 0).map((t) => ({ t, text: mountainDay(t), anchor: 'middle' }));
}

const amount = (value, variable) => value.toFixed(variable.digits);

/**
 * One time in words, for the pointer: "Tue 9, 11 AM: temperature 28 to 36°F in most runs,
 * middle 31°F; snow on the ground 0.4 to 2.1 in, middle 0.8 in (1 to 5.3 cm, middle 2 cm)."
 * In the units the view was built in.
 */
export function stepSentence(view, keys, point) {
    const t = (keys.includes('solar') && view.solarTimes ? view.solarTimes : view.times)[point];
    if (!Number.isFinite(t)) return '';
    const parts = [];
    for (const key of keys) {
        const variable = gefsVariables(view.units).find((candidate) => candidate.key === key);
        const index = (key === 'solar' && view.solarTimes ? view.solarTimes : view.times).indexOf(t);
        const bands = view.variables[key];
        if (!variable || !bands || ![bands.p10[index], bands.p50[index], bands.p90[index]].every(Number.isFinite)) continue;
        const [low, middle, high] = [bands.p10[index], bands.p50[index], bands.p90[index]].map((value) => amount(value, variable));
        const range = low === high ? `${low}${variable.unit}` : `${low} to ${high}${variable.unit}`;
        // The chosen unit first, then the same three numbers in the other, in brackets.
        let other = '';
        if (variable.bracket) {
            const [lowB, middleB, highB] = [bands.p10[index], bands.p50[index], bands.p90[index]]
                .map((value) => oneDecimal(variable.bracket.convert(value)));
            other = ` (${lowB === highB ? lowB : `${lowB} to ${highB}`}${variable.bracket.unit}, middle ${middleB}${variable.bracket.unit})`;
        }
        parts.push(`${variable.name} ${range}${parts.length === 0 ? ' in most runs' : ''}, middle ${middle}${variable.unit}${other}`);
    }
    const when = `${mountainDay(t)}, ${mountainClock(t)}`;
    return parts.length ? `${when}: ${parts.join('; ')}.` : `${when}: the run has no values for this time.`;
}

/** "GEFS ensemble run from Thu 11 PM (06Z), 16 hours old: ..." */
export function gefsSource(view, now) {
    const age = Math.max(0, Math.round((now - view.initMs) / HOUR));
    return `GEFS ensemble run from ${modelRunLabel(view.initMs)}, ${age} hour${age === 1 ? '' : 's'} old: 31 model runs for one point that `
        + 'represents the Basin, every 3 hours for 10 days and every 6 after. Model output, not a forecast for any one town.'
        + (view.solarTimes ? ' Sunshine uses three-hour averages. Beyond day 10, each run’s earlier daily pattern divides the six-hour total into two estimates.' : '');
}

// ── drawing ───────────────────────────────────────────────────────────────────────────────

const REFRESH_MS = 30 * 60 * 1000;
const IDLE = 'Point at the chart, or tap it, for one time.';

let percentiles = null;   // the answer from /api/weather-forecast/gefs, or null before it arrives
let members = null;       // the answer from /api/weather-forecast/gefs/members, or null
const charts = [];        // { section, box, readout, notice, source, legend, keys, withMembers, redraw }

function panelFor(variable, view, lines, narrow, height) {
    const solar = variable.key === 'solar' && view.solarTimes;
    const grid = solar || view.times;
    const bands = view.variables[variable.key];
    const all = [bands.p10, bands.p90, bands.p50, ...lines].flat().filter(Number.isFinite);
    const low = variable.fromZero ? 0 : Math.min(...all);
    const high = Math.max(...all, low + (variable.fromZero ? 1 : 0));
    const step = niceStep(high - low || 1);
    const ticks = ticksBetween(low, high, step);
    return {
        title: solar ? 'Sunshine · 3 h means (W/m²)' : variable.title,
        height,
        domain: [ticks[0], ticks.at(-1)],
        ticks,
        tickLabel: (tick) => (step < 1 ? tick.toFixed(1) : String(tick)),
        draw({ group, x, y }) {
            const at = (i, value) => `${x(grid[i]).toFixed(1)},${y(value).toFixed(1)}`;
            // Each of the 31 runs, faint, behind the band.
            for (const line of lines) {
                for (const [first, last] of finiteRuns(line)) {
                    if (last === first) continue;
                    const points = [];
                    for (let i = first; i <= last; i += 1) points.push(at(i, line[i]));
                    group.append(svg('polyline', { class: 'gefs-member', points: points.join(' ') }));
                }
            }
            // The band: up along the 90th percentile and back along the 10th.
            for (const [first, last] of finiteRuns(bands.p10, bands.p90)) {
                if (last === first) continue;
                const upper = [];
                const lower = [];
                for (let i = first; i <= last; i += 1) {
                    upper.push(at(i, bands.p90[i]));
                    lower.unshift(at(i, bands.p10[i]));
                }
                group.append(svg('polygon', { class: 'gefs-band', points: [...upper, ...lower].join(' ') }));
            }
            for (const [first, last] of finiteRuns(bands.p50)) {
                if (last === first) continue;
                const points = [];
                for (let i = first; i <= last; i += 1) points.push(at(i, bands.p50[i]));
                group.append(svg('polyline', { class: 'town-chart-line', points: points.join(' ') }));
            }
            const freezing = variable.freezing;
            if (Number.isFinite(freezing) && ticks[0] < freezing && ticks.at(-1) > freezing) {
                group.append(svg('line', { class: 'chart-freezing', x1: x(view.times[0]), x2: x(view.times.at(-1)), y1: y(freezing), y2: y(freezing) }));
            }
        },
    };
}

function drawChart(chart, width) {
    // Each chart is on one view only, so the page's units are the chart's: the Forecasters
    // view's ensemble is always in U.S. units.
    const view = gefsView(percentiles, pageUnits());
    if (!view) return;
    const variables = gefsVariables(view.units).filter((variable) => chart.keys.includes(variable.key) && view.variables[variable.key]);
    if (variables.length === 0) return;
    const narrow = width < NARROW_PX;
    const frame = stackLayout(width, []);
    const height = chart.withMembers ? (narrow ? 120 : 140) : (narrow ? 130 : 150);
    drawStack({
        box: chart.box,
        width,
        times: chart.keys.includes('solar') && view.solarTimes ? view.solarTimes : view.times,
        panels: variables.map((variable) => panelFor(variable, view, chart.withMembers ? memberLines(members, view, variable.key) : [], narrow, height)),
        ticks: dayTicks(view.times, frame.right - frame.left),
        nowMs: Date.now(),
        className: 'gefs-svg',
        ariaLabel: `GEFS ensemble for the Basin over the next two weeks: ${variables.map((variable) => variable.name).join(', ')}, `
            + 'as the range of 31 model runs and the middle run',
        onPoint: (index) => {
            if (chart.readout) chart.readout.textContent = index === null ? IDLE : stepSentence(view, variables.map((variable) => variable.key), index);
        },
    });
    if (chart.readout) chart.readout.textContent = IDLE;
}

// The LLM text beside a chart is hidden once it describes an older run than the chart
// (llmText.js reads this attribute). The text may arrive first, so the run is published when
// the chart is drawn, and again when the view changes: Public shows no GEFS chart, so there
// the text is judged by its own expiry alone, whatever view the reader opened before.
function publishRun() {
    const root = document.documentElement;
    const run = chartedRun(gefsView(percentiles), charts.some((chart) => !chart.section.hidden));
    if (run && root.dataset.chartGefs !== run) root.dataset.chartGefs = run;
    if (!run && root.hasAttribute('data-chart-gefs')) root.removeAttribute('data-chart-gefs');
}

function showAll() {
    const notice = percentiles === null ? '' : gefsNotice(percentiles);
    const view = notice === null ? gefsView(percentiles) : null;
    publishRun();
    for (const chart of charts) {
        const drawable = Boolean(view);
        if (chart.notice) {
            // A run that cannot be drawn says so in words; it never leaves an empty chart.
            chart.notice.textContent = drawable ? '' : (notice || (percentiles === null ? 'Loading the ensemble forecast…' : GEFS_UNAVAILABLE));
            chart.notice.hidden = drawable;
        }
        if (chart.legend) chart.legend.hidden = !drawable;
        if (chart.source) chart.source.textContent = drawable ? gefsSource(view, Date.now()) : '';
        if (!drawable) {
            chart.box.replaceChildren();
            if (chart.readout) chart.readout.textContent = '';
            continue;
        }
        if (chart.redraw) chart.redraw();
        else chart.redraw = drawAtWidth(chart.box, (width) => drawChart(chart, width));
    }
}

async function loadPercentiles() {
    try {
        const response = await fetch('/api/weather-forecast/gefs', { cache: 'no-store' });
        percentiles = await response.json();
    } catch (error) {
        console.warn('weather page: GEFS ensemble unavailable', error);
        percentiles = { status: 'unavailable', reason: 'unreadable' };
    }
    showAll();
}

// The 31 runs, for the Forecasters view. Asked for again only when the band's run changes.
async function loadMembers() {
    if (percentiles?.status !== 'ok' || members?.run === percentiles.run) return;
    try {
        const response = await fetch('/api/weather-forecast/gefs/members', { cache: 'no-store' });
        members = await response.json();
    } catch (error) {
        console.warn('weather page: GEFS members unavailable', error);
        members = null;
    }
    showAll();
}

let started = false;
let membersWanted = false;
async function start(withMembers) {
    membersWanted ||= withMembers;
    if (!started) {
        started = true;
        await loadPercentiles();
        setInterval(async () => {
            await loadPercentiles();
            if (membersWanted) loadMembers();
        }, REFRESH_MS);
    }
    if (membersWanted) loadMembers();
}

if (typeof document !== 'undefined') {
    for (const [id, keys, withMembers] of [
        ['gefs-outlook', INDUSTRY_PAIR, false],
        ['gefs-ensemble', GEFS_VARIABLES.map((variable) => variable.key), true],
    ]) {
        const section = document.getElementById(id);
        const box = document.getElementById(`${id}-chart`);
        if (!section || !box) continue;
        charts.push({
            section,
            box,
            keys,
            withMembers,
            readout: document.getElementById(`${id}-readout`),
            notice: document.getElementById(`${id}-notice`),
            source: document.getElementById(`${id}-source`),
            legend: document.getElementById(`${id}-legend`),
            redraw: null,
        });
        // Nothing is asked for until the reader reaches a chart; a hidden section is never near.
        whenNear(section, () => start(withMembers));
    }
    // weatherViews.js has hidden or shown the sections by the time it says the view changed.
    document.addEventListener('weatherview', publishRun);
    onUnitsChange(() => { if (percentiles) showAll(); });
}
