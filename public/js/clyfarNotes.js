// Days the LLM forecast points to on the Clyfar page's all-runs grid. The cell of that day and
// level is framed in ink, with the note's number in a tab at its corner, and the notes are
// listed under the grid. They come from the LLM forecast file ("day_notes", llmForecast.js),
// shown under the same guards as its text, and never from this site.
//
// The functions above the "drawing" line are pure and tested.

import { gridLayout } from './clyfarGrid.js';
import { CATEGORY_LABELS, GRID_ROWS, dayLabel } from './clyfarModel.js';
import { svg, svgText } from './svgKit.js';

/**
 * The notes to draw on a grid of `dates` (the days shown), numbered from 1 in date order and,
 * within a day, from the highest level down: `[{ number, column, row, date, level, note }]`.
 * A note for a day the grid does not show is left out and takes no number.
 */
export function gridNotes(notes, dates, rows = GRID_ROWS) {
    return (Array.isArray(notes) ? notes : [])
        .map((entry) => ({ ...entry, column: dates.indexOf(entry.date), row: rows.indexOf(entry.level) }))
        .filter((entry) => entry.column >= 0 && entry.row >= 0)
        .sort((a, b) => a.column - b.column || a.row - b.row)
        .map((entry, i) => ({ number: i + 1, ...entry }));
}

/** One note as the list under the grid gives it: "(1) Wed 23 Dec, elevated: …". */
export function noteLine(entry) {
    return `(${entry.number}) ${dayLabel(entry.date)}, ${CATEGORY_LABELS[entry.level].toLowerCase()}: ${entry.note}`;
}

/** The notes on one column, to follow the pointer's sentence; '' when there are none. */
export function noteSentence(entries, column) {
    const here = entries.filter((entry) => entry.column === column);
    return here.length ? ` LLM forecast: ${here.map((entry) => `(${entry.number}) ${entry.note}`).join(' ')}` : '';
}

// ── drawing ───────────────────────────────────────────────────────────────────────────────

const TAB = 13;

/**
 * Frame each noted cell of the grid drawn in `box` (by drawGrid, `width` wide, `columnCount`
 * days across, the four levels down) and put its number in a tab at the cell's top corner. A
 * value printed in that cell (the Forecasters switch) moves down, into the room under the tab.
 */
export function drawNotes(box, width, columnCount, entries) {
    const chart = box.firstElementChild;
    if (!chart || !entries.length || !(columnCount > 0)) return;
    const { left, right, top, rowHeight } = gridLayout(width, GRID_ROWS.length);
    const columnWidth = (right - left) / columnCount;
    const tab = Math.max(6, Math.min(TAB, columnWidth - 3, rowHeight - 3));
    const printed = new Map([...chart.children]
        .filter((child) => child.getAttribute?.('data-cell'))
        .map((child) => [child.getAttribute('data-cell'), child]));
    for (const entry of entries) {
        const x = left + entry.column * columnWidth + 1.5;
        const y = top + entry.row * rowHeight + 1.5;
        // Centred between the tab's foot and the frame's inner edge, so the tab never covers it.
        printed.get(`${entry.row}:${entry.column}`)?.setAttribute('y', (y + (tab + rowHeight - 4.5) / 2).toFixed(1));
        chart.append(
            svg('rect', { class: 'clyfar-note-frame', x: x.toFixed(1), y: y.toFixed(1), width: (columnWidth - 3).toFixed(1), height: rowHeight - 3 }),
            svg('rect', { class: 'clyfar-note-tab', x: x.toFixed(1), y: y.toFixed(1), width: tab.toFixed(1), height: tab.toFixed(1) }),
            svgText(entry.number, { class: 'clyfar-note-number', x: (x + tab / 2).toFixed(1), y: (y + tab / 2).toFixed(1), 'text-anchor': 'middle', 'dominant-baseline': 'central' }),
        );
    }
}
