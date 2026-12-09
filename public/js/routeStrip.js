// The place picker on /forecast_weather: the towns and passes along US-40 as dots on a small
// sketch of the road, west to east, each at its own height. Tap a dot, or step west or east,
// to choose the place the town chart shows. It is the side view "Across the Basin" in
// miniature, so the picker also says where a place is and how high.
//
// It names the places weatherPlaces.js lists; the run townForecast.js loaded supplies where
// they are. Nothing is fetched here.
//
// A town the run marks as off the highway (`route`) is not a dot on the road: it is a button
// in a short row under the strip, which is hidden while the run carries no such town.
//
// The functions above the "drawing" line are pure and tested.

import { chooseLabels, profilePoints } from './basinProfile.js';
import { NARROW_PX } from './chartStack.js';
import { elevationLabel } from './met.js';
import { drawAtWidth, linear, svg, svgText } from './svgKit.js';
import { STRIP_ROWS, displayName, onHighway } from './weatherPlaces.js';
import { pageUnits } from './weatherUnits.js';

const FEET_PER_METRE = 3.28084;

// Two dots closer than this cannot both be tapped with a finger.
export const MIN_DOT_GAP = 36;

/** The points of `row`, in the order the run lists them (west to east). */
export function stripPlaces(points, row) {
    const wanted = new Set(row.ids);
    return points.filter((point) => wanted.has(point.id));
}

/**
 * Where each dot sits across a strip `width` pixels wide: `{ xs: { [id]: px }, even }`.
 * Dots are placed by their distance along the road when that leaves room to tap each one;
 * when it does not (a phone: Myton, Roosevelt and Fort Duchesne are a few miles apart) they
 * are spaced evenly, and `even` is true.
 */
export function stripLayout(places, width, { edge = 20, minGap = MIN_DOT_GAP } = {}) {
    if (places.length === 0) return { xs: {}, even: false };
    const left = edge;
    const right = Math.max(edge, width - edge);
    const middle = (left + right) / 2;
    const span = places.at(-1).miles - places[0].miles;
    const byMiles = places.map((place) => (span > 0 ? left + ((place.miles - places[0].miles) / span) * (right - left) : middle));
    const even = !(span > 0) || byMiles.some((px, i) => i > 0 && px - byMiles[i - 1] < minGap);
    const positions = even
        ? places.map((_, i) => (places.length === 1 ? middle : left + (i / (places.length - 1)) * (right - left)))
        : byMiles;
    return { xs: Object.fromEntries(places.map((place, i) => [place.id, positions[i]])), even };
}

/**
 * The id one step west (-1) or east (+1) of `chosen`, or null at the end of the row. From a
 * place that is not in the row, a step east starts at the west end and a step west at the east.
 */
export function stepPlace(ids, chosen, step) {
    if (ids.length === 0) return null;
    const index = ids.indexOf(chosen);
    if (index < 0) return step > 0 ? ids[0] : ids.at(-1);
    return ids[index + step] ?? null;
}

/**
 * The towns the run marks as off US-40, in the order the file lists them:
 * `[{ id, name, elevationFt }]`, the height null when the file gives none.
 */
export function offHighwayPlaces(forecast) {
    return (Array.isArray(forecast?.stations) ? forecast.stations : [])
        .filter((station) => typeof station?.id === 'string' && typeof station?.name === 'string' && !onHighway(station))
        .map((station) => ({
            id: station.id,
            name: displayName(station),
            elevationFt: Number.isFinite(station.elevation_m) ? Math.round((station.elevation_m * FEET_PER_METRE) / 10) * 10 : null,
        }));
}

/**
 * "Vernal, 5,320 ft" ("Vernal, 1,620 m" on Metric), or the name alone for a place whose height
 * the file does not give.
 */
export const placeLabel = (place, units = 'us') => (Number.isFinite(place.elevationFt)
    ? `${place.name}, ${elevationLabel(place.elevationFt, { units })}`
    : place.name);

// ── drawing ───────────────────────────────────────────────────────────────────────────────

let state = null;   // { forecast, chosenId, onChoose, focus }
let redraw = null;

function choose(id, focus = false) {
    if (!state || !id || id === state.chosenId) return;
    state.focus = focus;
    state.onChoose(id);
}

// The towns off the highway: one button each, the chosen one pressed.
function drawOffHighway(off) {
    const row = document.getElementById('route-strip-off');
    const list = document.getElementById('route-strip-off-list');
    if (!row || !list) return;
    row.hidden = off.length === 0;
    list.replaceChildren(...off.map((place) => {
        const button = document.createElement('button');
        button.type = 'button';
        button.className = 'strip-chip';
        button.textContent = place.name;
        button.setAttribute('aria-pressed', String(place.id === state.chosenId));
        button.addEventListener('click', () => choose(place.id));
        return button;
    }));
}

function drawFoot(places, all) {
    const name = document.getElementById('route-strip-name');
    const ids = places.map((place) => place.id);
    const off = offHighwayPlaces(state.forecast);
    drawOffHighway(off);
    const chosen = [...all, ...off].find((place) => place.id === state.chosenId);
    if (name) name.textContent = chosen ? placeLabel(chosen, pageUnits()) : '';
    for (const [buttonId, step] of [['route-strip-west', -1], ['route-strip-east', 1]]) {
        const button = document.getElementById(buttonId);
        if (!button) continue;
        button.disabled = stepPlace(ids, state.chosenId, step) === null;
        if (!button.dataset.wired) {
            button.dataset.wired = 'true';
            button.addEventListener('click', () => {
                if (!state) return;
                const row = stripPlaces(profilePoints(state.forecast), STRIP_ROWS[0]).map((place) => place.id);
                choose(stepPlace(row, state.chosenId, step));
            });
        }
    }
}

function draw(width) {
    const box = document.getElementById('route-strip-chart');
    if (!box || !state) return;
    const units = pageUnits();
    const all = profilePoints(state.forecast);
    const places = stripPlaces(all, STRIP_ROWS[0]);
    if (places.length < 2) {
        box.replaceChildren();
        drawFoot(places, all);
        return;
    }

    const narrow = width < NARROW_PX;
    // On a phone the chosen place is named under the strip; on a wide screen the names fit.
    const nameRoom = narrow ? 0 : 20;
    const base = narrow ? 54 : 58;
    const height = base + nameRoom;
    const { xs } = stripLayout(places, width);
    const heights = places.map((place) => place.elevationFt);
    const y = linear(Math.min(...heights), Math.max(...heights), base - 12, 12);

    const chart = svg('svg', {
        class: 'route-strip-svg', width, height, viewBox: `0 0 ${width} ${height}`,
        role: 'radiogroup', 'aria-label': STRIP_ROWS[0].label,
    });
    const outline = places.map((place) => `${xs[place.id].toFixed(1)},${y(place.elevationFt).toFixed(1)}`).join(' ');
    chart.append(
        svg('polygon', { class: 'profile-ground', points: `${xs[places[0].id]},${base} ${outline} ${xs[places.at(-1).id]},${base}` }),
        svg('line', { class: 'chart-axis', x1: xs[places[0].id], x2: xs[places.at(-1).id], y1: base, y2: base }),
    );

    const ids = places.map((place) => place.id);
    let chosenGroup = null;
    for (const place of places) {
        const on = place.id === state.chosenId;
        const cx = xs[place.id];
        const cy = y(place.elevationFt);
        const group = svg('g', {
            class: 'strip-place', role: 'radio', 'aria-checked': String(on), 'aria-label': placeLabel(place, units),
            // One stop for the keyboard: the chosen place, or the first when none is chosen.
            tabindex: on || (!ids.includes(state.chosenId) && place === places[0]) ? 0 : -1,
        });
        group.append(
            svg('title', {}, placeLabel(place, units)),
            svg('circle', { class: 'chart-hit', cx, cy, r: Math.min(18, MIN_DOT_GAP / 2) }),
            svg('circle', { class: 'strip-dot', cx, cy, r: on ? 8 : 6 }),
        );
        group.addEventListener('click', () => choose(place.id));
        group.addEventListener('keydown', (event) => {
            const step = { ArrowRight: 1, ArrowLeft: -1 }[event.key];
            if (step) {
                event.preventDefault();
                choose(stepPlace(ids, place.id, step), true);
            } else if (event.key === 'Enter' || event.key === ' ') {
                event.preventDefault();
                choose(place.id, true);
            }
        });
        if (on) chosenGroup = group;
        chart.append(group);
    }

    if (!narrow) {
        // About six pixels a letter, as the side view reckons it; the chosen place is named first.
        // A name is centred under its dot, or pushed inward where that would run off an end.
        const spot = (place) => {
            const cx = xs[place.id];
            const w = place.name.length * 6.4;
            if (cx - w / 2 < 0) return { anchor: 'start', x: Math.max(0, cx - 8), extent: [Math.max(0, cx - 8), Math.max(0, cx - 8) + w] };
            if (cx + w / 2 > width) return { anchor: 'end', x: Math.min(width, cx + 8), extent: [Math.min(width, cx + 8) - w, Math.min(width, cx + 8)] };
            return { anchor: 'middle', x: cx, extent: [cx - w / 2, cx + w / 2] };
        };
        const spots = Object.fromEntries(places.map((place) => [place.id, spot(place)]));
        const named = chooseLabels(places, Object.fromEntries(places.map((place) => [place.id, spots[place.id].extent])), 10, state.chosenId);
        for (const place of places) {
            if (!named.has(place.id)) continue;
            chart.append(svgText(place.name, {
                class: place.id === state.chosenId ? 'strip-name strip-name-chosen' : 'strip-name',
                x: spots[place.id].x, y: base + 16, 'text-anchor': spots[place.id].anchor,
            }));
        }
    }

    box.replaceChildren(chart);
    drawFoot(places, all);
    if (state.focus && chosenGroup) chosenGroup.focus();
    state.focus = false;
}

/**
 * Called by townForecast.js with each run it loads and each place chosen, or with a null
 * forecast when there is none. `onChoose(id)` is called when the reader picks another place.
 */
export function showRouteStrip(forecast, chosenId, onChoose) {
    const box = document.getElementById('route-strip-chart');
    if (!box) return;
    if (!forecast) {
        state = null;
        box.replaceChildren();
        const name = document.getElementById('route-strip-name');
        if (name) name.textContent = '';
        const off = document.getElementById('route-strip-off');
        if (off) off.hidden = true;
        document.getElementById('route-strip-off-list')?.replaceChildren();
        for (const buttonId of ['route-strip-west', 'route-strip-east']) {
            const button = document.getElementById(buttonId);
            if (button) button.disabled = true;
        }
        return;
    }
    state = { forecast, chosenId, onChoose, focus: state?.focus ?? false };
    if (redraw) redraw();
    else redraw = drawAtWidth(box, draw);
}
