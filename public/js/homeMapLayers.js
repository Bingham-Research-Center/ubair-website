// What the homepage map draws besides the ozone markers (index_map.js does the drawing):
//
//  - a small number beside each station: its air temperature, always on;
//  - a small arrow and speed where the wind is worth noticing (MAP_WIND_MIN_MPH);
//  - the ground the Weather and Roads lights speak for, while either is amber or red: a road
//    stretch as a line, a National Weather Service alert as a hatched area.
//
// Pure functions only, so the rules can be tested without a map. The colour of a hazard is the
// server's (server/statusLights.js); nothing here decides one.

import { toCelsius, toFahrenheit, toMetresPerSecond, toMph } from './met.js';
import { getCardinalDirection } from './mapUtils.js';

// A wind slower than this gets no arrow: the map stays a map of temperature until the wind is
// something a person outdoors would remark on. One number, JRL's (confirmed 7 Dec 2026).
export const MAP_WIND_MIN_MPH = 10;

const finite = (value) => typeof value === 'number' && Number.isFinite(value);

/**
 * What one station's label says, from the readings the map already holds (raw SI, with the
 * feed's own unit names): { temp, wind } with either null, or null when there is nothing to
 * say. A value in a unit met.js does not know is left out, never guessed.
 *
 *   temp  '26°'
 *   wind  { speed: '18', towards: 70, words: 'WSW 18 mph' }: `towards` is the compass bearing
 *         the air is moving to, which is the way the arrow points; `words` is for a reader
 *         who cannot see the arrow
 */
export function stationLabel(measurements = {}, units = {}, imperial = true) {
    const rawTemp = measurements.Temperature;
    const shownTemp = imperial ? toFahrenheit(rawTemp, units.Temperature) : toCelsius(rawTemp, units.Temperature);
    const temp = finite(rawTemp) && shownTemp !== null ? `${Math.round(shownTemp)}°` : null;

    let wind = null;
    const rawSpeed = measurements['Wind Speed'];
    const from = measurements['Wind Direction'];
    const mph = finite(rawSpeed) ? toMph(rawSpeed, units['Wind Speed']) : null;
    if (mph !== null && mph >= MAP_WIND_MIN_MPH && finite(from) && from >= 0 && from <= 360) {
        const shown = imperial ? mph : toMetresPerSecond(rawSpeed, units['Wind Speed']);
        if (shown !== null) {
            const speed = String(Math.round(shown));
            wind = { speed, towards: (from + 180) % 360, words: `${getCardinalDirection(from)} ${speed} ${imperial ? 'mph' : 'm/s'}` };
        }
    }
    return temp || wind ? { temp, wind } : null;
}

// Label sizes in px, from the label's CSS (.map-label in home-map.css): 12px bold figures.
const CHAR_PX = 7.2;
const ARROW_PX = 11;
const PART_GAP_PX = 4;
export const LABEL_HEIGHT_PX = 15;

/** The width a label needs, close enough to keep two from touching. */
export function labelWidth(label) {
    const temp = label.temp ? label.temp.length * CHAR_PX : 0;
    const wind = label.wind ? ARROW_PX + 1 + label.wind.speed.length * CHAR_PX : 0;
    return Math.ceil(temp + wind + (temp && wind ? PART_GAP_PX : 0));
}

const GAP_PX = 3;        // between a marker's edge and its label
const overlaps = (a, b) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;

/**
 * Where each label goes, so that no label covers a marker or another label.
 *
 * Each item is { id, x, y, r, w, h }: the marker's centre and radius in map-container pixels
 * and the label's size. Items are placed in the order given (the first is the one most worth
 * a label) on the first free side of right, left, below, above. An item with no free side
 * gets no label: a missing number is honest, a number sitting on the wrong dot is not.
 *
 * Returns Map(id → { dx, dy }), the label's top-left corner relative to the marker's centre.
 */
export function placeLabels(items, { width, height }) {
    const discs = items.map((item) => ({ x: item.x - item.r, y: item.y - item.r, w: 2 * item.r, h: 2 * item.r, id: item.id }));
    const taken = [];
    const placed = new Map();
    for (const item of items) {
        const sides = [
            { dx: item.r + GAP_PX, dy: -item.h / 2 },
            { dx: -item.r - GAP_PX - item.w, dy: -item.h / 2 },
            { dx: -item.w / 2, dy: item.r + GAP_PX - 1 },
            { dx: -item.w / 2, dy: -item.r - GAP_PX - item.h + 1 },
        ];
        for (const side of sides) {
            const box = { x: item.x + side.dx, y: item.y + side.dy, w: item.w, h: item.h };
            if (box.x < 0 || box.y < 0 || box.x + box.w > width || box.y + box.h > height) continue;
            if (taken.some((other) => overlaps(box, other))) continue;
            if (discs.some((disc) => disc.id !== item.id && overlaps(box, disc))) continue;
            taken.push(box);
            placed.set(item.id, side);
            break;
        }
    }
    return placed;
}

// ── Hazard areas ──────────────────────────────────────────────────────────────────────────

const HAZARD_LEVELS = ['red', 'amber'];
// The lights whose answer has a place on the ground. Ozone and the forecast tile do not.
const AREA_LIGHTS = ['weather', 'roads'];
const ZONE_CODE = /^[A-Z]{2}[CZ]\d{3}$/;

const isPoint = (point) => Array.isArray(point) && finite(point[0]) && Math.abs(point[0]) <= 90
    && finite(point[1]) && Math.abs(point[1]) <= 180;
const isPath = (path, least) => Array.isArray(path) && path.length >= least && path.every(isPoint);

/**
 * The shapes to draw from one /api/status-lights answer: every well-formed area of a Weather
 * or Roads light that is itself amber or red. Anything else (a quiet light, a missing answer,
 * an area in a shape this map does not know) draws nothing.
 *
 *   { kind: 'line', level, name, light, path }
 *   { kind: 'polygon', level, name, light, rings }
 *   { kind: 'zone', level, name, light, code }       the outline is in nws-zones.json
 */
export function hazardShapes(body) {
    const shapes = [];
    for (const light of Array.isArray(body?.lights) ? body.lights : []) {
        if (!AREA_LIGHTS.includes(light?.key) || !HAZARD_LEVELS.includes(light.level)) continue;
        for (const area of Array.isArray(light.areas) ? light.areas : []) {
            if (!HAZARD_LEVELS.includes(area?.level)) continue;
            const base = { kind: area.kind, level: area.level, name: typeof area.name === 'string' ? area.name : '', light: light.key };
            if (area.kind === 'line' && isPath(area.path, 2)) shapes.push({ ...base, path: area.path });
            else if (area.kind === 'polygon' && Array.isArray(area.rings) && area.rings.length && area.rings.every((ring) => isPath(ring, 4))) {
                shapes.push({ ...base, rings: area.rings });
            } else if (area.kind === 'zone' && typeof area.code === 'string' && ZONE_CODE.test(area.code)) {
                shapes.push({ ...base, code: area.code });
            }
        }
    }
    return shapes;
}

/** The rings of a zone from public/reference/nws-zones.json, or null if the file lacks it. */
export function zoneRings(zones, code) {
    const rings = zones?.[code]?.rings;
    return Array.isArray(rings) && rings.length && rings.every((ring) => isPath(ring, 4)) ? rings : null;
}

/**
 * The lines of the map's key, for what is on the map now and nothing else. Each is
 * { kind: 'figures' | 'wind' | 'line' | 'area', level, text }; a 'figures' line also has `sample`.
 */
export function mapKey({ labels = 0, winds = 0, shapes = [], imperial = true }) {
    const key = [];
    // `sample` is the key's specimen figure: a winter afternoon in the unit on show.
    if (labels > 0) key.push({ kind: 'figures', level: null, sample: imperial ? '26°' : '-3°', text: `Air temperature, ${imperial ? '°F' : '°C'}` });
    // The threshold is in mph whichever unit is on show, so it is named in mph.
    if (winds > 0) key.push({ kind: 'wind', level: null, text: `Wind of ${MAP_WIND_MIN_MPH} mph or more${imperial ? '' : ', in m/s'}: the arrow points downwind` });
    for (const level of HAZARD_LEVELS) {
        const roads = shapes.filter((shape) => shape.kind === 'line' && shape.level === level);
        if (roads.length) key.push({ kind: 'line', level, text: level === 'red' ? 'Road closed, icy or snow covered (UDOT)' : 'Road wet, slushy, snowy or restricted (UDOT)' });
    }
    for (const level of HAZARD_LEVELS) {
        const names = [...new Set(shapes.filter((shape) => shape.kind !== 'line' && shape.level === level).map((shape) => shape.name).filter(Boolean))];
        if (names.length) key.push({ kind: 'area', level, text: `${names.join(', ')} (National Weather Service)` });
    }
    return key;
}
