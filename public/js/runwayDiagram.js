// A small diagram of an airport's runways, beside its name on the aviation page.
//
// Drawn from the FAA's own threshold positions (airports.js): north up, every airport at the
// same scale, so Vernal's 7,000 ft runway is drawn longer than Duchesne's 5,800 ft. Each
// runway's published number sits at its own threshold, where it is painted. A paved runway is
// a solid bar, a dirt one a thin dashed line. The runway's width is not to scale: at this size
// 100 ft is under a pixel.
//
// "Detailed" (John, 8 Dec 2026: both, with a toggle) adds the wind now, as an arrow the way the
// air moves, and marks the runway end that wind favours; a north mark says which way is up.
//
// Plain SVG through svgKit.js, coloured by the stylesheet. The functions above the "drawing"
// line are pure and tested.

import { AIRPORTS, runwayLabel } from './airports.js';
import { svg, svgText } from './svgKit.js';

const M_PER_DEG_LAT = 110540;
const M_PER_DEG_LON_EQUATOR = 111320;
const FT = 0.3048;

/** The diagram's size in pixels, and the room kept at its edge for the runway numbers. */
export const DIAGRAM_PX = 64;
export const LABEL_ROOM_PX = 11;

/**
 * Every runway end of an airport in metres east and north of the middle of its runways:
 * `{ ends: [{ designator, x, y, runway }], runways: [{ from, to, paved }] }`.
 */
export function airportPlan(airport) {
    const all = airport.runways.flatMap((runway) => runway.ends);
    const lat0 = (Math.min(...all.map((end) => end.lat)) + Math.max(...all.map((end) => end.lat))) / 2;
    const lon0 = (Math.min(...all.map((end) => end.lon)) + Math.max(...all.map((end) => end.lon))) / 2;
    const mPerDegLon = M_PER_DEG_LON_EQUATOR * Math.cos((lat0 * Math.PI) / 180);
    const ends = [];
    const runways = airport.runways.map((runway, index) => {
        const placed = runway.ends.map((end) => ({
            designator: end.designator,
            x: (end.lon - lon0) * mPerDegLon,
            y: (end.lat - lat0) * M_PER_DEG_LAT,
            runway: index,
        }));
        ends.push(...placed);
        return { from: placed[0], to: placed[1], paved: runway.paved !== false };
    });
    return { ends, runways };
}

/** Metres per pixel for every diagram: the longest runway of all fills the room inside the labels. */
export function diagramScale(airports = AIRPORTS, size = DIAGRAM_PX) {
    const longest = Math.max(...airports.flatMap((airport) => airport.runways.map((runway) => runway.lengthFt * FT)));
    return longest / (size - 2 * LABEL_ROOM_PX - 4);
}

/**
 * Where everything goes in a `size`-pixel square at `metresPerPx`: `{ runways: [{ x1, y1, x2,
 * y2, paved }], labels: [{ designator, x, y, endX, endY }] }`. A number sits beyond its own end,
 * along the runway, `LABEL_ROOM_PX - 3` pixels out.
 */
export function diagramLayout(airport, { size = DIAGRAM_PX, metresPerPx = diagramScale() } = {}) {
    const plan = airportPlan(airport);
    const c = size / 2;
    const px = (point) => ({ x: c + point.x / metresPerPx, y: c - point.y / metresPerPx });
    const runways = plan.runways.map((runway) => {
        const a = px(runway.from);
        const b = px(runway.to);
        return { x1: a.x, y1: a.y, x2: b.x, y2: b.y, paved: runway.paved };
    });
    const labels = plan.ends.map((end) => {
        const runway = plan.runways[end.runway];
        const other = runway.from === end ? runway.to : runway.from;
        const here = px(end);
        const there = px(other);
        const length = Math.hypot(here.x - there.x, here.y - there.y) || 1;
        const out = LABEL_ROOM_PX - 3;
        return {
            designator: end.designator,
            endX: here.x,
            endY: here.y,
            x: here.x + ((here.x - there.x) / length) * out,
            y: here.y + ((here.y - there.y) / length) * out,
        };
    });
    return { runways, labels };
}

/** A sentence for a screen reader: "Runway 17/35, 7,000 ft, asphalt." */
export function diagramLabel(airport) {
    const parts = airport.runways.map((runway) => `runway ${runwayLabel(runway)}, ${runway.lengthFt.toLocaleString('en-US')} ft, ${runway.surface}`);
    return `${airport.name}: ${parts.join('; ')}.`;
}

// ── drawing ───────────────────────────────────────────────────────────────────────────────

/**
 * The diagram as an <svg>. `detailed` adds `wind` ({ dirDeg, speedKt }, the way it blows from)
 * as an arrow, the `favoured` runway end (its designator) marked, and a north mark.
 */
export function drawRunwayDiagram(airport, { size = DIAGRAM_PX, detailed = false, wind = null, favoured = null } = {}) {
    const layout = diagramLayout(airport, { size });
    const box = svg('svg', {
        class: 'runway-diagram', width: size, height: size, viewBox: `0 0 ${size} ${size}`,
        role: 'img', 'aria-label': diagramLabel(airport),
    });
    for (const runway of layout.runways) {
        box.append(svg('line', {
            class: runway.paved ? 'runway-strip' : 'runway-strip runway-unpaved',
            x1: runway.x1.toFixed(1), y1: runway.y1.toFixed(1), x2: runway.x2.toFixed(1), y2: runway.y2.toFixed(1),
        }));
    }
    for (const label of layout.labels) {
        const on = detailed && favoured === label.designator;
        if (on) box.append(svg('circle', { class: 'runway-favoured-end', cx: label.endX.toFixed(1), cy: label.endY.toFixed(1), r: 3 }));
        box.append(svgText(label.designator, {
            class: on ? 'runway-number runway-number-favoured' : 'runway-number',
            x: label.x.toFixed(1), y: label.y.toFixed(1), 'text-anchor': 'middle', 'dominant-baseline': 'central',
        }));
    }
    if (detailed) {
        box.append(svgText('N', { class: 'runway-north', x: size - 4, y: 7, 'text-anchor': 'end' }));
        if (wind && Number.isFinite(wind.dirDeg) && Number.isFinite(wind.speedKt) && Math.round(wind.speedKt) > 0) {
            // The arrow crosses the middle the way the air moves (from dirDeg towards dirDeg + 180).
            const toward = ((wind.dirDeg + 180) % 360) * (Math.PI / 180);
            const half = size * 0.2;   // inside the runway numbers
            const dx = Math.sin(toward) * half;
            const dy = -Math.cos(toward) * half;
            const c = size / 2;
            box.append(svg('path', {
                class: 'runway-wind',
                d: `M${(c - dx).toFixed(1)},${(c - dy).toFixed(1)} L${(c + dx).toFixed(1)},${(c + dy).toFixed(1)}`,
            }));
            const head = 5;
            const back = toward + Math.PI;
            const tip = { x: c + dx, y: c + dy };
            const wing = (turn) => `${(tip.x + Math.sin(back + turn) * head).toFixed(1)},${(tip.y - Math.cos(back + turn) * head).toFixed(1)}`;
            box.append(svg('path', { class: 'runway-wind', d: `M${wing(0.5)} L${tip.x.toFixed(1)},${tip.y.toFixed(1)} L${wing(-0.5)}` }));
        }
    }
    return box;
}
