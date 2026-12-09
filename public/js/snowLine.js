// "Snow level, hour by hour" on /forecast_weather: a chart of height against time. Height
// runs up the side and the hours ahead run across; in each hour a mark sits at the height of
// every forecast point where the model has snow, rain or a mix, and a grey band marks the
// heights between which rain turns to snow. An hour with no precipitation is left blank.
//
// The server works out everything (server/statusLights.js `precipByHour` and `snowLineAt`):
// each point's type in each hour, and the range of heights between which rain turns to snow.
// This module turns that answer into marks, rows and words. The same answer point by point is
// a table behind "Show every forecast point", which reads aloud correctly as it stands.
//
// The range is always "between this point and that one": fifteen points cannot give a single
// height, and the page does not pretend to one. The heights are the road forecast's own; they
// differ from the town file's for the same towns, and the two are not mixed.
//
// The functions above the "drawing" line are pure and tested.

import { NARROW_PX, drawStack, labelEvery, stackLayout } from './chartStack.js';
import { elevationLabel, fromUnits, inUnits } from './met.js';
import { mountainClock, mountainWeekday, sameMountainDay } from './mountainTime.js';
import { drawAtWidth, svg, svgText, ticksBetween } from './svgKit.js';
import { onUnitsChange, pageUnits } from './weatherUnits.js';

export const TYPE_WORDS = { snow: 'Snow', rain: 'Rain', mix: 'Mix', dry: 'Dry' };
// Font Awesome names, the same as the homepage tile and the table by elevation band.
export const TYPE_ICONS = { snow: ['fa-snowflake'], rain: ['fa-cloud-rain'], mix: ['fa-cloud-rain', 'fa-snowflake'], dry: [] };

/**
 * One hour's rain-to-snow range in words. `line` is what `snowLineAt` returned. Heights in feet,
 * or in metres on Metric (`units`).
 */
export function snowLineSentence(line, units = 'us') {
    const feet = (ft) => elevationLabel(ft, { units });
    switch (line?.kind) {
        case 'between':
            return `Snow from about ${feet(line.highFt)} up; rain or a mix at ${feet(line.lowFt)} and below.`;
        case 'zone':
            return `Snow as low as ${feet(line.lowFt)}, and rain or a mix as high as ${feet(line.highFt)}: both fall in between.`;
        case 'snow':
            return `Snow at every point with precipitation, down to ${feet(line.downToFt)}.`;
        case 'rain':
            return `Rain or a mix at every point with precipitation, up to ${feet(line.upToFt)}. No snow.`;
        default:
            return 'No precipitation at any forecast point.';
    }
}

/** True when a point at `elevationFt` lies in the hour's rain-to-snow range. */
export function inSnowLineRange(line, elevationFt) {
    return (line?.kind === 'between' || line?.kind === 'zone') && elevationFt >= line.lowFt && elevationFt <= line.highFt;
}

/**
 * The hillside for one answer from /api/weather-forecast/precip:
 * `{ columns, rows, sentences }`, or null when there is nothing to draw.
 *
 *   columns    the hours, "11 PM" with the day where it changes
 *   rows       one per forecast point, highest first: `{ name, elevation, cells }`, where
 *              each cell is `{ type, words, icons, inRange }`
 *   sentences  one per hour: where rain turns to snow, in words
 */
export function hillsideView(body, units = 'us') {
    if (body?.status !== 'ok' || !Array.isArray(body.hours) || body.hours.length === 0
        || !Array.isArray(body.places) || body.places.length === 0) {
        return null;
    }
    const places = body.places.filter((place) => Number.isFinite(place?.elevationFt) && Array.isArray(place.types));
    if (places.length === 0) return null;
    const lines = Array.isArray(body.snowLine) ? body.snowLine : [];

    const columns = body.hours.map((hour, i) => {
        const ms = Date.parse(hour);
        const newDay = i === 0 || !sameMountainDay(ms, Date.parse(body.hours[i - 1]));
        return newDay ? `${mountainWeekday(ms)} ${mountainClock(ms)}` : mountainClock(ms);
    });
    const rows = places.map((place) => ({
        name: String(place.name ?? ''),
        elevation: elevationLabel(place.elevationFt, { units }),
        cells: body.hours.map((_, i) => {
            const type = place.types[i];
            const known = Object.hasOwn(TYPE_WORDS, type);
            return {
                type: known ? type : null,
                words: known ? TYPE_WORDS[type] : 'No forecast',
                icons: known ? TYPE_ICONS[type] : [],
                inRange: inSnowLineRange(lines[i], place.elevationFt),
            };
        }),
    }));
    return { columns, rows, sentences: body.hours.map((_, i) => snowLineSentence(lines[i], units)) };
}

const WET = ['snow', 'rain', 'mix'];
const extent = (heights) => (heights.length > 0 ? [Math.min(...heights), Math.max(...heights)] : null);

/**
 * The chart for one answer from /api/weather-forecast/precip, or null when there is nothing to
 * draw: `{ hours, places, lowFt, highFt }`.
 *
 *   hours    one per hour: `{ t, label, sentence, marks, snow, liquid, band }`.
 *            `marks` is `{ elevationFt, type }` for each point with precipitation in the hour.
 *            `snow` and `liquid` are the `[lowest, highest]` heights of the points with snow,
 *            and with rain or a mix: the fills never reach past a point that has it.
 *            `band` is the `[low, high]` range in which rain turns to snow, as the server
 *            gave it, or null when the hour is all snow, all rain or dry.
 *   places   every forecast point, highest first: `{ name, elevationFt }`
 *   lowFt, highFt   the lowest and highest point
 */
export function snowLevelView(body, units = 'us') {
    const table = hillsideView(body, units);
    if (!table) return null;
    const places = body.places.filter((place) => Number.isFinite(place?.elevationFt) && Array.isArray(place.types));
    const lines = Array.isArray(body.snowLine) ? body.snowLine : [];
    const hours = body.hours.map((hour, i) => {
        const marks = places
            .map((place) => ({ elevationFt: place.elevationFt, type: place.types[i] }))
            .filter((mark) => WET.includes(mark.type));
        const line = lines[i] ?? null;
        const ranged = line?.kind === 'between' || line?.kind === 'zone';
        return {
            t: Date.parse(hour),
            label: table.columns[i],
            sentence: table.sentences[i],
            marks,
            snow: extent(marks.filter((mark) => mark.type === 'snow').map((mark) => mark.elevationFt)),
            liquid: extent(marks.filter((mark) => mark.type !== 'snow').map((mark) => mark.elevationFt)),
            band: ranged && Number.isFinite(line.lowFt) && Number.isFinite(line.highFt) ? [line.lowFt, line.highFt] : null,
        };
    }).filter((hour) => Number.isFinite(hour.t));
    if (hours.length === 0) return null;
    const heights = places.map((place) => place.elevationFt);
    return {
        hours,
        places: places.map((place) => ({ name: String(place.name ?? ''), elevationFt: place.elevationFt })),
        lowFt: Math.min(...heights),
        highFt: Math.max(...heights),
    };
}

// The names that get a label first where several points sit at nearly the same height.
const NAME_ORDER = ['Vernal', 'Roosevelt', 'Duchesne', 'Daniels Summit', 'Indian Canyon Summit', 'Fruitland', 'Dinosaur', 'Strawberry',
    'Myton', 'Ouray'];

/**
 * Which points to name beside the chart so that no two names touch: taken in order of how
 * well known the place is (then highest first), each kept only if it clears every name kept
 * so far by `gap` pixels. `y` turns a height into a pixel position. Returned highest first.
 */
export function chooseHeightLabels(places, y, gap = 13) {
    const rank = (name) => (NAME_ORDER.includes(name) ? NAME_ORDER.indexOf(name) : NAME_ORDER.length);
    const kept = [];
    for (const place of [...places].sort((a, b) => rank(a.name) - rank(b.name) || b.elevationFt - a.elevationFt)) {
        if (kept.every((other) => Math.abs(y(other.elevationFt) - y(place.elevationFt)) >= gap)) kept.push(place);
    }
    return kept.sort((a, b) => b.elevationFt - a.elevationFt);
}

// ── drawing ───────────────────────────────────────────────────────────────────────────────

function element(tag, className, text) {
    const el = document.createElement(tag);
    if (className) el.className = className;
    if (text !== undefined) el.textContent = text;
    return el;
}

let shown = null;   // the view on the chart now
let shownBody = null;   // the answer it was drawn from, kept to draw again in other units
let redraw = null;

const IDLE = 'Point at the chart, or tap it, for one hour.';

function draw(width) {
    const box = document.getElementById('snow-level-chart');
    const readout = document.getElementById('snow-level-readout');
    if (!box || !shown) return;
    const view = shown;
    const narrow = width < NARROW_PX;
    const units = pageUnits();
    // Room on the left for a height; on a wide screen, room on the right for place names.
    const margins = { left: narrow ? 44 : 52, right: narrow ? 12 : 150 };
    const frame = stackLayout(width, [], margins);
    const times = view.hours.map((hour) => hour.t);
    const step = times.length > 1 ? times[1] - times[0] : 60 * 60 * 1000;
    const column = ((frame.right - frame.left) / times.length) * 0.84;
    const lowFt = Math.floor((view.lowFt - 300) / 500) * 500;
    const highFt = Math.ceil((view.highFt + 300) / 500) * 500;
    const every = labelEvery(times.length + 1, frame.right - frame.left, 52);

    // The chart is drawn in feet. On Metric its ticks sit every 250 metres, labelled in metres.
    const ticks = units === 'metric'
        ? ticksBetween(inUnits('height', lowFt, units), inUnits('height', highFt, units), 250).map((m) => fromUnits('height', m, units))
        : ticksBetween(lowFt, highFt, 1000);
    const panel = {
        title: units === 'metric' ? 'Height (m)' : 'Height (ft)',
        height: narrow ? 240 : 290,
        domain: [lowFt, highFt],
        ticks: ticks.filter((ft) => ft >= lowFt && ft <= highFt),
        tickLabel: (tick) => Math.round(inUnits('height', tick, units)).toLocaleString('en-US'),
        draw({ group, x, y, right }) {
            // A fill between the lowest and highest point of its kind; one point alone still shows.
            const fill = (className, range, cx) => {
                if (!range) return;
                const top = y(range[1]);
                const height = Math.max(6, y(range[0]) - top);
                group.append(svg('rect', { class: className, x: cx - column / 2, y: top - (height - (y(range[0]) - top)) / 2, width: column, height }));
            };
            for (const hour of view.hours) {
                const cx = x(hour.t);
                fill('snow-level-rain', hour.liquid, cx);
                fill('snow-level-snow', hour.snow, cx);
                fill('snow-level-band', hour.band, cx);
                for (const mark of hour.marks) {
                    const dot = svg('circle', { class: 'snow-level-mark', cx, cy: y(mark.elevationFt), r: narrow ? 3 : 3.5 });
                    dot.dataset.type = mark.type;
                    group.append(dot);
                }
            }
            if (!narrow) {
                for (const place of chooseHeightLabels(view.places, y)) {
                    group.append(
                        svg('line', { class: 'chart-axis', x1: right, x2: right + 5, y1: y(place.elevationFt), y2: y(place.elevationFt) }),
                        svgText(place.name, { class: 'chart-tick', x: right + 9, y: y(place.elevationFt) + 4, 'text-anchor': 'start' }),
                    );
                }
            }
        },
    };

    drawStack({
        box,
        width,
        times,
        panels: [panel],
        ticks: view.hours.filter((_, i) => i % every === 0).map((hour) => ({ t: hour.t, text: hour.label, anchor: 'middle' })),
        // Half a column of room at each end, so the first and last hours are whole columns.
        xDomain: [times[0] - step / 2, times.at(-1) + step / 2],
        margins,
        className: 'snow-level-svg',
        ariaLabel: `Snow level over the next ${times.length} hours: the height of each forecast point with snow, rain or a mix, hour by hour`,
        onPoint: (index) => { if (readout) readout.textContent = index === null ? IDLE : `${view.hours[index].label}: ${view.hours[index].sentence}`; },
    });
    if (readout) readout.textContent = IDLE;
}

/** The same answer point by point, as a table behind "Show every forecast point". */
function drawTable(body, units) {
    const wrap = document.getElementById('hillside-wrap');
    const view = hillsideView(body, units);
    if (!wrap || !view) return;

    const table = element('table', 'hillside');
    const caption = element('caption', 'visually-hidden', 'Rain, snow or dry at each forecast point, highest first, hour by hour');
    const head = element('tr');
    const corner = element('th', 'hillside-corner', 'Highest first');
    corner.scope = 'col';
    head.append(corner, ...view.columns.map((label, i) => {
        const th = element('th', '', label);
        th.scope = 'col';
        th.title = view.sentences[i];
        return th;
    }));
    const thead = element('thead');
    thead.append(head);

    const tbody = element('tbody');
    for (const row of view.rows) {
        const tr = element('tr');
        const th = element('th', 'hillside-place');
        th.scope = 'row';
        th.append(element('span', 'hillside-name', row.name), element('span', 'hillside-elevation', row.elevation));
        tr.append(th, ...row.cells.map((cellView) => {
            const td = element('td', 'hillside-cell');
            td.dataset.type = cellView.type ?? 'unknown';
            if (cellView.inRange) td.dataset.range = 'true';
            td.title = `${row.name}, ${row.elevation}: ${cellView.words}`;
            for (const icon of cellView.icons) {
                const glyph = element('i', `fas ${icon}`);
                glyph.setAttribute('aria-hidden', 'true');
                td.append(glyph);
            }
            if (cellView.type === 'dry') td.append(element('span', 'hillside-dry', '–'));
            td.append(element('span', 'visually-hidden', cellView.words));
            return td;
        }));
        tbody.append(tr);
    }
    table.append(caption, thead, tbody);
    wrap.replaceChildren(table);

    // What the table's symbols mean. Built here, like the cells, because the icons are data.
    const legend = document.getElementById('hillside-legend');
    if (legend) {
        const items = ['snow', 'rain', 'mix', 'dry'].map((type) => {
            const item = element('li', 'hillside-cell');
            item.dataset.type = type;
            for (const icon of TYPE_ICONS[type]) {
                const glyph = element('i', `fas ${icon}`);
                glyph.setAttribute('aria-hidden', 'true');
                item.append(glyph);
            }
            if (type === 'dry') item.append(element('span', 'hillside-dry', '–'));
            item.append(` ${TYPE_WORDS[type]}`);
            return item;
        });
        const range = element('li', 'hillside-legend-range');
        const swatch = element('span', 'hillside-range-swatch');
        swatch.setAttribute('aria-hidden', 'true');
        range.append(swatch, ' Where rain turns to snow');
        legend.replaceChildren(...items, range);
        legend.hidden = false;
    }
}

/** Draw the snow level from the answer weatherHazards.js already fetched. */
export function showSnowLevel(body) {
    const box = document.getElementById('snow-level-chart');
    const now = document.getElementById('snow-level-now');
    const note = document.getElementById('snow-level-note');
    const legend = document.getElementById('snow-level-legend');
    const numbers = document.getElementById('snow-level-numbers');
    const readout = document.getElementById('snow-level-readout');
    if (!box || !now || !note) return;

    shownBody = body;
    const units = pageUnits();
    const view = snowLevelView(body, units);
    if (!view) {
        shown = null;
        box.replaceChildren();
        if (legend) legend.hidden = true;
        if (numbers) numbers.hidden = true;
        if (readout) readout.textContent = '';
        now.textContent = typeof body?.detail === 'string' ? body.detail : 'The rain and snow forecast is not available right now.';
        note.textContent = '';
        return;
    }

    shown = view;
    if (redraw) redraw();
    else redraw = drawAtWidth(box, draw);
    drawTable(body, units);
    if (legend) legend.hidden = false;
    if (numbers) numbers.hidden = false;
    now.textContent = `${view.hours[0].label}: ${view.hours[0].sentence}`;
    note.textContent = `${body.detail} Each mark is a forecast point where the model has precipitation in that hour; an hour with none is `
        + 'left blank. The grey band is where rain turns to snow: it is known only as a range between two forecast points.';
}

// The reader's units changed: the sentences, the table and the scale beside the chart.
onUnitsChange(() => { if (shownBody) showSnowLevel(shownBody); });
