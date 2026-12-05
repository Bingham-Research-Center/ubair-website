// A stack of small charts on one time axis, read by one pointer.
//
// The town chart on /forecast_weather is three panels (temperature, wind, precipitation) that
// share their hours. This module lays the panels out, draws what every panel has (its title,
// its gridlines and numbers, the time labels under the last one, the "now" line) and owns the
// pointer: one line through every panel at the nearest time. Each panel draws its own marks.
//
// Plain SVG through svgKit.js, coloured by the stylesheet. There is no zoom and no pan: the
// chart shows the whole run, and pointing at it reads one time in words.
//
// The functions above the "drawing" line are pure and tested.

import { mountainClock, mountainWeekday, sameMountainDay } from './mountainTime.js';
import { linear, svg, svgText } from './svgKit.js';

/** Below this width a chart is drawn for a phone: tighter margins, fewer labels. */
export const NARROW_PX = 560;

/**
 * Where each panel sits for a chart `width` pixels wide and panels of the given heights:
 * `{ left, right, panels: [{ top, bottom }], axisY, height }`. A panel's title goes in the gap
 * above it; the time labels go under the last panel. `margins` may widen the left or right
 * margin, for a chart whose numbers or names need more room than the usual.
 */
export function stackLayout(width, heights, margins = {}) {
    const narrow = width < NARROW_PX;
    const pad = { top: 22, right: margins.right ?? (narrow ? 12 : 20), bottom: 30, left: margins.left ?? (narrow ? 38 : 46) };
    const gap = 26;
    let top = pad.top;
    const panels = heights.map((height) => {
        const panel = { top, bottom: top + height };
        top += height + gap;
        return panel;
    });
    const axisY = panels.length ? panels.at(-1).bottom : pad.top;
    return { left: pad.left, right: width - pad.right, panels, axisY, height: axisY + pad.bottom };
}

/**
 * How many steps apart to label the time axis so the labels do not touch: 1, 3, 6, 12 or 24,
 * the first that leaves each label `minPx` of room.
 */
export function labelEvery(count, innerWidth, minPx = 64) {
    if (count < 2 || !(innerWidth > 0)) return 1;
    const perStep = innerWidth / (count - 1);
    return [1, 3, 6, 12, 24].find((step) => perStep * step >= minPx) ?? 24;
}

/** The index of the time nearest to `t`, or -1 when there are none. */
export function nearestIndex(times, t) {
    let best = -1;
    for (let i = 0; i < times.length; i += 1) {
        if (best < 0 || Math.abs(times[i] - t) < Math.abs(times[best] - t)) best = i;
    }
    return best;
}

/**
 * Clock labels for hourly times, `every` steps apart: `[{ t, text, anchor }]`. The day is
 * given on the first label and wherever it changes: "Fri 12 AM".
 */
export function hourTicks(times, every) {
    const ticks = [];
    let lastLabelled = null;
    times.forEach((t, i) => {
        if (i % every !== 0) return;
        const newDay = lastLabelled === null || !sameMountainDay(t, lastLabelled);
        lastLabelled = t;
        ticks.push({
            t,
            text: newDay ? `${mountainWeekday(t)} ${mountainClock(t)}` : mountainClock(t),
            anchor: i === 0 ? 'start' : (i === times.length - 1 ? 'end' : 'middle'),
        });
    });
    return ticks;
}

// ── drawing ───────────────────────────────────────────────────────────────────────────────

/**
 * Draw the stack into `box`.
 *
 *   times      the shared times, in milliseconds, in order
 *   panels     [{ title, height, domain: [low, high], ticks, tickLabel, draw }], where `draw`
 *              is given `{ group, x, y, left, right, top, bottom }` and appends its marks
 *   ticks      the time labels: [{ t, text, anchor }]
 *   nowMs      where to draw the "now" line, or null
 *   marks      other times to mark with a line through every panel: [{ t, label }]
 *   onPoint    called with the index of the time under the pointer, or null when it leaves
 *   xDomain    the times at the left and right edges, where they are not the first and last
 *              of `times`: a chart of columns leaves half a column at each end
 *   margins    passed to stackLayout
 */
export function drawStack({
    box, width, times, panels, ticks, nowMs = null, ariaLabel, className = '', onPoint = () => {},
    xDomain = [times[0], times.at(-1)], margins = {}, marks = [],
}) {
    const layout = stackLayout(width, panels.map((panel) => panel.height), margins);
    const { left, right, axisY } = layout;
    const x = linear(xDomain[0], xDomain[1], left, right);
    const chart = svg('svg', {
        class: `chart-stack ${className}`.trim(), width, height: layout.height, viewBox: `0 0 ${width} ${layout.height}`,
        role: 'img', 'aria-label': ariaLabel,
    });

    panels.forEach((panel, i) => {
        const { top, bottom } = layout.panels[i];
        const y = linear(panel.domain[0], panel.domain[1], bottom, top);
        const group = svg('g', { class: 'chart-panel' });
        group.append(svgText(panel.title, { class: 'chart-panel-title', x: left, y: top - 8, 'text-anchor': 'start' }));
        for (const tick of panel.ticks) {
            group.append(
                svg('line', { class: 'chart-grid', x1: left, x2: right, y1: y(tick), y2: y(tick) }),
                svgText(panel.tickLabel(tick), { class: 'chart-tick', x: left - 6, y: y(tick) + 4, 'text-anchor': 'end' }),
            );
        }
        panel.draw({ group, x, y, left, right, top, bottom });
        group.append(svg('line', { class: 'chart-axis', x1: left, x2: right, y1: bottom, y2: bottom }));
        chart.append(group);
    });

    for (const tick of ticks) {
        chart.append(svgText(tick.text, { class: 'chart-tick', x: x(tick.t), y: axisY + 18, 'text-anchor': tick.anchor }));
    }

    const firstTop = layout.panels[0].top;
    // Now: what is left of it has happened, what is right of it has not.
    if (nowMs !== null && nowMs > times[0] && nowMs < times.at(-1)) {
        chart.append(
            svg('line', { class: 'chart-now', x1: x(nowMs), x2: x(nowMs), y1: firstTop, y2: axisY }),
            svgText('now', { class: 'chart-tick', x: x(nowMs) + 4, y: firstTop + 10, 'text-anchor': 'start' }),
        );
    }

    // A marked time, such as where one model run gives way to another. Its label sits to the
    // right of the line, or to the left where there is no room.
    for (const mark of marks) {
        if (!(mark.t > times[0] && mark.t < times.at(-1))) continue;
        const at = x(mark.t);
        const roomRight = right - at > String(mark.label).length * 6.4 + 8;
        chart.append(
            svg('line', { class: 'chart-seam', x1: at, x2: at, y1: firstTop, y2: axisY }),
            svgText(mark.label, { class: 'chart-tick chart-seam-label', x: roomRight ? at + 4 : at - 4, y: firstTop + 10, 'text-anchor': roomRight ? 'start' : 'end' }),
        );
    }

    // The pointer: one line through every panel at the nearest time.
    const cursor = svg('line', { class: 'chart-cursor', y1: firstTop, y2: axisY, visibility: 'hidden' });
    const hit = svg('rect', { class: 'chart-hit chart-stack-hit', x: left, y: firstTop, width: right - left, height: axisY - firstTop });
    const point = (event) => {
        const bounds = chart.getBoundingClientRect();
        const t = xDomain[0] + ((event.clientX - bounds.left - left) / (right - left)) * (xDomain[1] - xDomain[0]);
        const index = nearestIndex(times, t);
        if (index < 0) return;
        cursor.setAttribute('x1', x(times[index]));
        cursor.setAttribute('x2', x(times[index]));
        cursor.setAttribute('visibility', 'visible');
        onPoint(index);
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
