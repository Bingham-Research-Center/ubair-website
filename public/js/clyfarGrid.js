// A grid of days across and a few named rows down, each cell shaded by a value from 0 to 1.
//
// The Clyfar page draws its ozone categories with it (four rows, shaded by possibility) and
// the share of runs over each ozone level (three rows). Plain SVG through svgKit.js, in the
// style of the weather page's charts: coloured by the stylesheet, no zoom, and a pointer that
// reads one day in words. A row's colour is a class; the value's shade is the cell's opacity.
//
// The functions above the "drawing" line are pure and tested.

import { NARROW_PX } from './chartStack.js';
import { cellOpacity, dateMs, labelEveryDay } from './clyfarModel.js';
import { svg, svgText } from './svgKit.js';
import { blendRgb, lightInkReads, tokenRgb } from './themeTokens.js';

const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

/**
 * Where things sit for a grid `width` pixels wide with `rowCount` rows:
 * `{ left, right, top, rowHeight, bottom, height }`. The row names go in the left margin; the
 * day numbers and the month go under the last row. `compact` is for one of several small grids.
 */
export function gridLayout(width, rowCount, { compact = false } = {}) {
    const narrow = width < NARROW_PX;
    const left = narrow ? 80 : 96;
    const right = width - (narrow ? 4 : 12);
    const top = 16;
    const rowHeight = compact ? (narrow ? 18 : 20) : (narrow ? 26 : 32);
    const bottom = top + rowHeight * rowCount;
    return { left, right, top, rowHeight, bottom, height: bottom + 36 };
}

/**
 * The labels under the columns: `[{ column, text, month }]`. Wide columns say "Sat 5", narrow
 * ones the day number alone, and where they are narrower still only every second or third is
 * labelled. `month` is set on the first label and on the first of each new month.
 */
export function dayTicks(dates, innerWidth) {
    const wide = dates.length > 0 && innerWidth / dates.length >= 44;
    const every = labelEveryDay(dates.length, innerWidth, wide ? 44 : 20);
    const ticks = [];
    let lastMonth = null;
    dates.forEach((date, column) => {
        const ms = dateMs(date);
        if (ms === null || column % every !== 0) return;
        const day = new Date(ms);
        const month = day.getUTCMonth();
        ticks.push({
            column,
            text: wide ? `${WEEKDAYS[day.getUTCDay()]} ${day.getUTCDate()}` : String(day.getUTCDate()),
            month: month === lastMonth ? null : MONTHS[month],
        });
        lastMonth = month;
    });
    return ticks;
}

/** The column under a pointer `px` from the grid's left edge, or -1 outside it. */
export function columnAt(px, innerWidth, count) {
    if (!(count > 0) || !(innerWidth > 0) || px < 0 || px > innerWidth) return -1;
    return Math.min(count - 1, Math.floor((px / innerWidth) * count));
}

/** The narrowest column, in pixels, that a cell's number is printed in. */
export const NUMBER_MIN_COLUMN = 34;

/**
 * A possibility as a cell prints it: "0.38", as the tables do, and "<0.01" for one above zero
 * that would round to nothing. Zero and no value print nothing. Never a percentage.
 */
export function possibilityText(value) {
    if (!Number.isFinite(value) || value <= 0) return '';
    return value < 0.005 ? '<0.01' : Math.min(1, value).toFixed(2);
}

/** A share of the runs as a cell prints it: "13%", as its table does. Zero and no value print nothing. */
export function shareText(value) {
    if (!Number.isFinite(value) || value <= 0) return '';
    return value < 0.005 ? '<1%' : `${Math.round(Math.min(1, value) * 100)}%`;
}

// ── drawing ───────────────────────────────────────────────────────────────────────────────

/**
 * True when a cell's number reads better in light ink than in dark: the row's colour (its `tone`,
 * a token) at the cell's opacity over the page, against the theme's text colour and the light
 * ink on Clyfar's colours. Dark ink when any of them is not known.
 */
export function toneInkOnDark(row, opacity) {
    const [fill, surface, dark, light] = [row.tone, '--color-surface', '--color-text', '--color-on-clyfar'].map((token) => (token ? tokenRgb(token) : null));
    return Boolean(fill && surface && dark && light) && lightInkReads(blendRgb(fill, opacity, surface), dark, light);
}

/**
 * Draw a grid into `box`.
 *
 *   dates       the days across, "2026-12-05", in order
 *   rows        top to bottom: [{ label, className, values }], one value per date, 0 to 1 or null;
 *               `current: true` marks the row the page is showing elsewhere (its name in bold)
 *   markBefore  a column to draw a dashed line before, with `markLabel` beside it, or -1
 *   onPoint     called with the column under the pointer, or null when it leaves
 *   compact     shorter rows, for one of several small grids
 *   numberText  value => the text printed in its cell ('' for none), or null for no numbers.
 *               Printed only where a column is at least NUMBER_MIN_COLUMN wide; the stylesheet
 *               decides whether they show. Each carries `data-cell="<row>:<column>"`, so a drawing
 *               laid over the grid (clyfarNotes.js) can find it
 *   inkOnDark   (row, opacity) => true for light ink on that cell; by default, the ink that
 *               reads better on the row's colour token (`tone`) in the theme
 */
export function drawGrid({
    box, width, dates, rows, markBefore = -1, markLabel = '', onPoint = () => {}, ariaLabel, compact = false, numberText = null, inkOnDark = toneInkOnDark,
}) {
    const layout = gridLayout(width, rows.length, { compact });
    const { left, right, top, rowHeight, bottom } = layout;
    const inner = right - left;
    const columnWidth = inner / Math.max(1, dates.length);
    const chart = svg('svg', {
        class: 'chart-stack clyfar-grid', width, height: layout.height, viewBox: `0 0 ${width} ${layout.height}`, role: 'img', 'aria-label': ariaLabel,
    });

    rows.forEach((row, r) => {
        const y = top + r * rowHeight;
        chart.append(svgText(row.label, { class: row.current ? 'chart-tick clyfar-row-name is-current' : 'chart-tick clyfar-row-name', x: left - 8, y: y + rowHeight / 2 + 4, 'text-anchor': 'end' }));
        row.values.forEach((value, column) => {
            const x = left + column * columnWidth;
            if (!Number.isFinite(value)) {
                // No value is not zero: a short dash, where an empty cell means "not possible".
                chart.append(svg('line', { class: 'clyfar-cell-none', x1: x + columnWidth * 0.35, x2: x + columnWidth * 0.65, y1: y + rowHeight / 2, y2: y + rowHeight / 2 }));
                return;
            }
            const opacity = cellOpacity(value);
            if (opacity === 0) return;
            chart.append(svg('rect', {
                class: `clyfar-cell ${row.className}`, x: (x + 1).toFixed(1), y: y + 1, width: Math.max(1, columnWidth - 2).toFixed(1), height: rowHeight - 2, 'fill-opacity': opacity,
            }));
            const text = numberText && columnWidth >= NUMBER_MIN_COLUMN ? numberText(value) : '';
            if (text) {
                chart.append(svgText(text, {
                    class: inkOnDark(row, opacity) ? 'clyfar-cell-number is-on-dark' : 'clyfar-cell-number',
                    x: (x + columnWidth / 2).toFixed(1), y: (y + rowHeight / 2).toFixed(1), 'text-anchor': 'middle', 'dominant-baseline': 'central', 'data-cell': `${r}:${column}`,
                }));
            }
        });
    });
    // Rules between the rows and a frame, drawn over the cells so an empty row still reads as a row.
    for (let r = 0; r <= rows.length; r += 1) {
        const y = top + r * rowHeight;
        chart.append(svg('line', { class: r === rows.length ? 'chart-axis' : 'chart-grid', x1: left, x2: right, y1: y, y2: y }));
    }

    for (const tick of dayTicks(dates, inner)) {
        const x = left + (tick.column + 0.5) * columnWidth;
        chart.append(svgText(tick.text, { class: 'chart-tick', x, y: bottom + 15, 'text-anchor': 'middle' }));
        if (tick.month) chart.append(svgText(tick.month, { class: 'chart-tick clyfar-month', x, y: bottom + 30, 'text-anchor': 'middle' }));
    }

    if (markBefore > 0 && markBefore < dates.length) {
        const x = left + markBefore * columnWidth;
        const roomRight = right - x > String(markLabel).length * 6.4 + 8;
        chart.append(
            svg('line', { class: 'chart-seam', x1: x, x2: x, y1: top - 12, y2: bottom }),
            svgText(markLabel, { class: 'chart-tick chart-seam-label', x: roomRight ? x + 4 : x - 4, y: top - 4, 'text-anchor': roomRight ? 'start' : 'end' }),
        );
    }

    // The pointer: a frame round the day it is over.
    const cursor = svg('rect', { class: 'clyfar-cursor', y: top, width: columnWidth.toFixed(1), height: bottom - top, visibility: 'hidden' });
    const hit = svg('rect', { class: 'chart-hit chart-stack-hit', x: left, y: top, width: inner, height: bottom - top });
    const point = (event) => {
        const column = columnAt(event.clientX - chart.getBoundingClientRect().left - left, inner, dates.length);
        if (column < 0) return;
        cursor.setAttribute('x', (left + column * columnWidth).toFixed(1));
        cursor.setAttribute('visibility', 'visible');
        onPoint(column);
    };
    hit.addEventListener('pointermove', point);
    hit.addEventListener('pointerdown', point);
    hit.addEventListener('pointerleave', () => {
        cursor.setAttribute('visibility', 'hidden');
        onPoint(null);
    });
    chart.append(cursor, hit);
    box.replaceChildren(chart);
}
