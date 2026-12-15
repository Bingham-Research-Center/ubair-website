import fs from 'fs';
import { describe, expect, test } from '@jest/globals';
import {
    LABEL_HEIGHT_PX,
    MAP_WIND_MIN_MPH,
    hazardShapes,
    labelWidth,
    mapKey,
    placeLabels,
    stationLabel,
    zoneRings,
} from '../homeMapLayers.js';

// What the homepage map draws besides the ozone markers (7 Dec 2026): a temperature beside
// each station, an arrow where the wind is up, and the ground the Weather and Roads lights
// speak for. The colours are the server's; these are the rules for what is drawn and where.

const UNITS = { Temperature: 'Celsius', 'Wind Speed': 'm/s', 'Wind Direction': 'Degrees' };
const MS_PER_MPH = 0.44704;

describe('a station\'s label', () => {
    test('the temperature in whole degrees, in the unit the map is showing', () => {
        expect(stationLabel({ Temperature: -3.6 }, UNITS, true)).toEqual({ temp: '26°', wind: null });
        expect(stationLabel({ Temperature: -3.6 }, UNITS, false)).toEqual({ temp: '-4°', wind: null });
    });

    test('nothing for a station with no temperature, or one in a unit met.js does not know', () => {
        expect(stationLabel({ Ozone: 41 }, UNITS, true)).toBeNull();
        expect(stationLabel({}, UNITS, true)).toBeNull();
        expect(stationLabel({ Temperature: 500 }, { Temperature: 'Rankine' }, true)).toBeNull();
        expect(stationLabel({ Temperature: 5 }, {}, true)).toBeNull();
    });

    test(`an arrow only from ${MAP_WIND_MIN_MPH} mph, pointing the way the air is moving`, () => {
        const blowing = (mph, from = 270) => stationLabel(
            { Temperature: 0, 'Wind Speed': mph * MS_PER_MPH, 'Wind Direction': from }, UNITS, true);
        expect(blowing(MAP_WIND_MIN_MPH - 0.5).wind).toBeNull();
        expect(blowing(MAP_WIND_MIN_MPH).wind).toEqual({ speed: '10', towards: 90, words: 'W 10 mph' });
        // A north wind blows towards the south.
        expect(blowing(18, 0).wind).toMatchObject({ towards: 180, words: 'N 18 mph' });
        expect(blowing(18, 200).wind).toMatchObject({ speed: '18', towards: 20, words: 'SSW 18 mph' });
    });

    test('the threshold is in mph whatever unit is shown; the speed follows the switch', () => {
        const label = stationLabel({ Temperature: 0, 'Wind Speed': 9, 'Wind Direction': 250 }, UNITS, false);
        expect(label).toEqual({ temp: '0°', wind: { speed: '9', towards: 70, words: 'WSW 9 m/s' } });
    });

    test('no arrow without a direction, or for a speed in a unit it does not know', () => {
        expect(stationLabel({ Temperature: 0, 'Wind Speed': 12 }, UNITS, true).wind).toBeNull();
        expect(stationLabel({ Temperature: 0, 'Wind Speed': 12, 'Wind Direction': 400 }, UNITS, true).wind).toBeNull();
        expect(stationLabel({ Temperature: 0, 'Wind Speed': 30, 'Wind Direction': 90 }, { ...UNITS, 'Wind Speed': 'furlongs' }, true).wind).toBeNull();
        // A windy station with no thermometer still gets its arrow.
        expect(stationLabel({ 'Wind Speed': 12, 'Wind Direction': 90 }, UNITS, true)).toMatchObject({ temp: null, wind: { speed: '27' } });
    });

    test('is wider with a wind than without', () => {
        const calm = { temp: '26°', wind: null };
        const windy = { temp: '26°', wind: { speed: '18', towards: 70, words: '' } };
        expect(labelWidth(windy)).toBeGreaterThan(labelWidth(calm) + 20);
        expect(labelWidth(calm)).toBeGreaterThan(15);
    });
});

describe('placing the labels', () => {
    const MAP = { width: 480, height: 400 };
    const item = (id, x, y, extra = {}) => ({ id, x, y, r: 11, w: 24, h: LABEL_HEIGHT_PX, ...extra });
    const boxOf = (it, at) => ({ x: it.x + at.dx, y: it.y + at.dy, w: it.w, h: it.h });
    const overlap = (a, b) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;

    test('to the right of its marker when there is room', () => {
        const placed = placeLabels([item('A', 100, 100)], MAP);
        expect(placed.get('A')).toEqual({ dx: 14, dy: -LABEL_HEIGHT_PX / 2 });
    });

    test('on the left at the right-hand edge, so it is never cut off', () => {
        const at = placeLabels([item('A', 470, 100)], MAP).get('A');
        expect(at.dx).toBeLessThan(0);
        expect(470 + at.dx).toBeGreaterThanOrEqual(0);
    });

    test('never over another marker or another label', () => {
        // Vernal: a monitor, an airport and a road sensor within a few pixels of each other.
        const items = [item('QV4', 300, 120), item('KVEL', 322, 126, { r: 8 }), item('UTASH', 296, 142, { r: 8 }), item('A3822', 345, 118)];
        const placed = placeLabels(items, MAP);
        const boxes = items.filter((it) => placed.has(it.id)).map((it) => ({ id: it.id, box: boxOf(it, placed.get(it.id)) }));
        for (const a of boxes) {
            for (const b of boxes) if (a.id !== b.id) expect(overlap(a.box, b.box)).toBe(false);
            for (const it of items) {
                if (it.id === a.id) continue;
                expect(overlap(a.box, { x: it.x - it.r, y: it.y - it.r, w: 2 * it.r, h: 2 * it.r })).toBe(false);
            }
        }
        // The first in the list is the one most worth a label, and it gets one.
        expect(placed.has('QV4')).toBe(true);
    });

    test('a station with no free side gets no label rather than one on the wrong dot', () => {
        const crowd = [item('MID', 100, 100)];
        for (const [dx, dy] of [[30, 0], [-30, 0], [0, 24], [0, -24]]) crowd.push(item(`N${dx},${dy}`, 100 + dx, 100 + dy));
        const placed = placeLabels([...crowd.slice(1), crowd[0]], MAP);
        expect(placed.has('MID')).toBe(false);
    });
});

describe('hazard shapes', () => {
    const line = { kind: 'line', level: 'red', name: 'US-191 north of Vernal', path: [[40.45, -109.52], [40.6, -109.47]] };
    const zone = { kind: 'zone', level: 'amber', name: 'Winter Weather Advisory', code: 'UTZ024' };
    const polygon = { kind: 'polygon', level: 'red', name: 'Flash Flood Warning', rings: [[[40.4, -109.6], [40.4, -109.4], [40.5, -109.4], [40.4, -109.6]]] };
    const body = (lights) => ({ lights });

    test('the areas of a Weather or Roads light that is amber or red', () => {
        const shapes = hazardShapes(body([
            { key: 'weather', level: 'amber', areas: [zone, polygon] },
            { key: 'roads', level: 'red', areas: [line] },
        ]));
        expect(shapes).toEqual([
            { ...zone, light: 'weather' }, { ...polygon, light: 'weather' }, { ...line, light: 'roads' },
        ]);
    });

    test('nothing from a quiet, green or grey light, nor from one with no place on the ground', () => {
        for (const level of ['quiet', 'green', 'grey', undefined]) {
            expect(hazardShapes(body([{ key: 'roads', level, areas: [line] }]))).toEqual([]);
        }
        // The ozone outlook is for the whole Basin and the forecast tile reads points along
        // the highways: an area sent for either is not drawn.
        expect(hazardShapes(body([{ key: 'ozone', level: 'red', areas: [zone] }, { key: 'ahead', level: 'red', areas: [zone] }]))).toEqual([]);
    });

    test('nothing when the answer is missing or failed: the map cannot vouch for an old shape', () => {
        for (const odd of [null, undefined, {}, { lights: 'x' }, { lights: [null, 7] }]) expect(hazardShapes(odd)).toEqual([]);
    });

    test('a malformed area is dropped, and the others still drawn', () => {
        const bad = [
            { ...line, path: [[40.45, -109.52]] },                 // one point is not a line
            { ...line, path: [[40.45, -109.52], [400, 'x']] },
            { ...line, level: 'green' },                            // only hazards are drawn
            { ...zone, code: 'UTZ024"><script>' },
            { ...zone, code: 42 },
            { ...polygon, rings: [[[40.4, -109.6], [40.4, -109.4]]] },
            { kind: 'circle', level: 'red', name: 'x' },
            null,
        ];
        expect(hazardShapes(body([{ key: 'roads', level: 'red', areas: [...bad, line] }]))).toEqual([{ ...line, light: 'roads' }]);
    });

    test('a zone is drawn from the outline file, or not at all', () => {
        const zones = { UTZ024: { rings: polygon.rings } };
        expect(zoneRings(zones, 'UTZ024')).toEqual(polygon.rings);
        expect(zoneRings(zones, 'UTZ999')).toBeNull();
        expect(zoneRings(null, 'UTZ024')).toBeNull();
        expect(zoneRings({ UTZ024: { rings: [[[1, 2]]] } }, 'UTZ024')).toBeNull();
    });
});

describe('the map\'s key', () => {
    test('explains only what is on the map', () => {
        expect(mapKey({})).toEqual([]);
        expect(mapKey({ labels: 9 }).map((entry) => entry.text)).toEqual(['Air temperature, °F']);
        expect(mapKey({ labels: 9, imperial: false })[0].text).toBe('Air temperature, °C');
        const full = mapKey({
            labels: 9, winds: 2,
            shapes: [
                { kind: 'line', level: 'red', name: 'US-191 north of Vernal' },
                { kind: 'line', level: 'red', name: 'US-191 Indian Canyon' },
                { kind: 'line', level: 'amber', name: 'US-40 Roosevelt' },
                { kind: 'zone', level: 'amber', name: 'Winter Weather Advisory' },
                { kind: 'zone', level: 'amber', name: 'Winter Weather Advisory' },
            ],
        });
        expect(full.map((entry) => `${entry.kind}/${entry.level}: ${entry.text}`)).toEqual([
            'figures/null: Air temperature, °F',
            `wind/null: Wind of ${MAP_WIND_MIN_MPH} mph or more: the arrow points downwind`,
            'line/red: Road closed, icy or snow covered (UDOT)',
            'line/amber: Road wet, slushy, snowy or restricted (UDOT)',
            'area/amber: Winter Weather Advisory (National Weather Service)',
        ]);
    });
});

describe('the module', () => {
    const source = fs.readFileSync(new URL('../homeMapLayers.js', import.meta.url), 'utf8');
    const drawing = fs.readFileSync(new URL('../index_map.js', import.meta.url), 'utf8');

    test('decides no hazard colour: the level is the server\'s, passed through', () => {
        expect(source).not.toMatch(/snow covered'|icy'|closed'|roadCondition|GUST_MPH|SUSTAINED_MPH/);
    });

    test('text from the server reaches the map as text, never as HTML', () => {
        expect(drawing).toMatch(/text\.textContent = name;/);
        // The one innerHTML on the page's map is the ozone legend, built from constants.
        expect(drawing.match(/innerHTML/g)).toHaveLength(1);
        expect(drawing).toMatch(/legend\.innerHTML = legendMarkup\(\)/);
    });

    test('holds no colour of its own', () => {
        for (const text of [source, drawing]) expect(text).not.toMatch(/#[0-9a-fA-F]{3,8}\b(?!-)|rgba?\(/);
    });
});
