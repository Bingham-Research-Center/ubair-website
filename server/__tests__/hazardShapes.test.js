import fs from 'fs';
import {
    HOME_LINE_TOLERANCE_M,
    ROAD_LINE_END_LIMIT_M,
    alertAreas,
    decodePolyline,
    metresBetween,
    roadAreas,
    roadPath,
    thinPath,
} from '../hazardShapes.js';
import { BASIN_ZONES } from '../nwsAlerts.js';
import { roadsLight, weatherLight } from '../statusLights.js';

// Where a homepage light applies, for the homepage map (7 Dec 2026). Only Roads now and
// Weather now have real geography. The road fixture is what UDOT sent on the evening of
// 4 Dec 2026, with a few points of each line kept.

const read = (file) => fs.readFileSync(new URL(file, import.meta.url), 'utf8');
const ROADS = JSON.parse(read('./fixtures/udot_roads_20261204.json'));
const LINES = JSON.parse(read('../../public/reference/road-lines.json')).lines;
const NOW = Date.parse('2026-12-05T03:00:00Z');
const road = (name) => ROADS.find((segment) => segment.name === name);
const VERNAL_NORTH = 'US-191 Vernal to Greendale Jct';

describe('geometry helpers', () => {
    test('distance in metres', () => {
        expect(metresBetween([40, -110], [40, -110])).toBe(0);
        // A degree of latitude is about 111 km.
        expect(metresBetween([40, -110], [41, -110])).toBeGreaterThan(111000);
        expect(metresBetween([40, -110], [41, -110])).toBeLessThan(111400);
    });

    test('decodes a stored line as the roads page does', () => {
        // Google's own worked example.
        expect(decodePolyline('_p~iF~ps|U_ulLnnqC_mqNvxq`@')).toEqual([[38.5, -120.2], [40.7, -120.95], [43.252, -126.453]]);
        expect(decodePolyline('')).toEqual([]);
    });

    test('thinning keeps the ends and every bend that matters, and drops the rest', () => {
        const straight = Array.from({ length: 50 }, (_, i) => [40 + i * 0.001, -110]);
        expect(thinPath(straight, 40)).toEqual([straight[0], straight.at(-1)]);
        const bend = [[40, -110], [40.01, -110], [40.01, -109.99]];
        expect(thinPath(bend, 40)).toEqual(bend);
        // A wobble of a few metres is dropped; one of a few hundred is kept.
        expect(thinPath([[40, -110], [40.005, -110.00005], [40.01, -110]], 40)).toHaveLength(2);
        expect(thinPath([[40, -110], [40.005, -110.005], [40.01, -110]], 40)).toHaveLength(3);
        expect(thinPath([[40, -110]], 40)).toEqual([[40, -110]]);
    });
});

describe('the line for a stretch of road', () => {
    test('is the surveyed centreline while UDOT\'s stretch is the one it was cut for', () => {
        const path = roadPath(road(VERNAL_NORTH), LINES);
        expect(path.length).toBeGreaterThan(road(VERNAL_NORTH).coordinates.length);
        // It starts and ends where UDOT's stretch does.
        expect(metresBetween(path[0], road(VERNAL_NORTH).coordinates[0])).toBeLessThan(ROAD_LINE_END_LIMIT_M);
        expect(metresBetween(path.at(-1), road(VERNAL_NORTH).coordinates.at(-1))).toBeLessThan(ROAD_LINE_END_LIMIT_M);
        // And is thinned for a small map: far fewer points than the centreline holds.
        expect(path.length).toBeLessThan(decodePolyline(LINES[VERNAL_NORTH].line).length);
        for (const [lat, lng] of path) {
            expect(Number.isFinite(lat) && Number.isFinite(lng)).toBe(true);
            expect(String(lat).split('.')[1]?.length ?? 0).toBeLessThanOrEqual(5);
        }
    });

    test('is UDOT\'s own line when the stretch has moved, or no centreline is stored', () => {
        const own = road(VERNAL_NORTH).coordinates;
        const moved = { name: VERNAL_NORTH, coordinates: [[own[0][0] + 0.05, own[0][1]], ...own.slice(1)] };
        expect(roadPath(moved, LINES)[0]).toEqual([Math.round((own[0][0] + 0.05) * 1e5) / 1e5, Math.round(own[0][1] * 1e5) / 1e5]);
        expect(roadPath(road(VERNAL_NORTH), null).length).toBeLessThanOrEqual(own.length);
        expect(roadPath({ name: 'A road with no survey', coordinates: [[40, -110], [40.1, -110]] }, LINES)).toEqual([[40, -110], [40.1, -110]]);
    });

    test('is nothing without two good points', () => {
        for (const coordinates of [undefined, [], [[40, -110]], [[40, -110], ['x', null]]]) {
            expect(roadPath({ name: 'x', coordinates }, LINES)).toBeNull();
        }
    });

    test('the roads page and this file agree on how far a stretch may move', () => {
        const page = read('../../public/js/roads/RoadWeatherMap.js');
        expect(page).toContain(`const ROAD_LINE_END_LIMIT_M = ${ROAD_LINE_END_LIMIT_M};`);
        expect(HOME_LINE_TOLERANCE_M).toBeLessThan(100); // under a pixel of the homepage map
    });
});

describe('road areas', () => {
    test('one line per stretch that is not dry, in the light\'s colour, named as the tile names it', () => {
        const areas = roadAreas([
            { name: VERNAL_NORTH, where: 'US-191 north of Vernal', condition: 'red', coordinates: road(VERNAL_NORTH).coordinates },
            { name: 'US-40 Through Roosevelt', where: 'US-40 Roosevelt', condition: 'yellow', coordinates: road('US-40 Through Roosevelt').coordinates },
            { name: 'US-40 Through Duchesne', where: 'US-40 Duchesne', condition: 'green', coordinates: road('US-40 Through Duchesne').coordinates },
            { name: 'Somewhere', where: 'Somewhere', condition: 'gray', coordinates: [[40, -110], [40.1, -110]] },
            { name: 'No line', where: 'No line', condition: 'red', coordinates: [] },
        ], LINES);
        expect(areas.map((area) => `${area.kind} ${area.level} ${area.name}`)).toEqual([
            'line red US-191 north of Vernal', 'line amber US-40 Roosevelt',
        ]);
    });

    test('the roads light sends them with its colour, and none when every route is dry', () => {
        const snowy = roadsLight({ roads: { status: 'ok', segments: ROADS, lastUpdated: null }, events: [], now: NOW, roadLines: LINES });
        expect(snowy.level).toBe('red');
        expect(snowy.areas.length).toBeGreaterThan(2);
        expect(snowy.areas.every((area) => area.kind === 'line' && ['red', 'amber'].includes(area.level))).toBe(true);
        expect(snowy.areas.some((area) => area.level === 'red' && area.name === 'US-191 north of Vernal')).toBe(true);
        // Only the Basin's major routes: the tile does not speak for the Wasatch Back.
        expect(snowy.areas.some((area) => /I-80|US 6|SR-/.test(area.name))).toBe(false);

        const dry = roadsLight({
            roads: { status: 'ok', segments: ROADS.map((segment) => ({ ...segment, roadCondition: 'Dry', weatherCondition: 'Fair', restriction: 'none' })), lastUpdated: null },
            events: [], now: NOW, roadLines: LINES,
        });
        expect(dry).toMatchObject({ level: 'green', line: 'Major routes dry' });
        expect(dry.areas).toBeUndefined();
        expect(roadsLight({ roads: { status: 'unavailable' }, events: [], now: NOW }).areas).toBeUndefined();
    });

    test('a closure UDOT sent only as a traffic event has no line, and is not given one', () => {
        const closure = { isFullClosure: true, roadwayName: 'US 40', latitude: 40.3, longitude: -109.99 };
        const light = roadsLight({
            roads: { status: 'ok', segments: [{ name: 'US-40 Through Duchesne', coordinates: [[40.17, -110.5], [40.2, -110.3]], roadCondition: 'Dry', weatherCondition: 'Fair', restriction: 'none' }], lastUpdated: null },
            events: [closure], now: NOW, roadLines: LINES,
        });
        expect(light.level).toBe('red');
        expect(light.areas).toEqual([]);
    });
});

describe('alert areas', () => {
    const alert = (event, zones, extra = {}) => ({ event, level: /Warning$/.test(event) ? 'warning' : 'advisory', scope: 'floor', zones, areaDesc: 'x', ends: null, polygon: null, ...extra });

    test('the floor zones an alert names, each once, in its worst colour', () => {
        const areas = alertAreas([
            alert('Winter Storm Warning', ['UTZ024', 'UTZ023']),
            alert('Wind Advisory', ['UTZ024', 'UTZ114']),
        ]);
        expect(areas).toEqual([
            { kind: 'zone', level: 'red', name: 'Winter Storm Warning', code: 'UTZ024' },
            { kind: 'zone', level: 'amber', name: 'Wind Advisory', code: 'UTZ114' },
        ]);
    });

    test('an alert\'s own polygon is drawn in place of the whole county it names', () => {
        const rings = [[[40.4, -109.6], [40.4, -109.4], [40.5, -109.4], [40.4, -109.6]]];
        expect(alertAreas([alert('Flash Flood Warning', ['UTC047'], { polygon: rings })])).toEqual([
            { kind: 'polygon', level: 'red', name: 'Flash Flood Warning', rings },
        ]);
    });

    test('the weather light sends them when an alert colours it, and never for wind alone', () => {
        const nws = (alerts) => ({ status: 'ok', alerts, fetchedAt: new Date(NOW).toISOString() });
        const obs = { rows: [], meta: [], fileTimeMs: NOW - 60000 };
        const advisory = weatherLight({ alerts: nws([alert('Winter Weather Advisory', ['UTZ024'])]), obs, rwis: [], now: NOW });
        expect(advisory).toMatchObject({ level: 'amber', areas: [{ kind: 'zone', level: 'amber', code: 'UTZ024' }] });
        expect(weatherLight({ alerts: nws([]), obs, rwis: [], now: NOW })).toMatchObject({ level: 'quiet' });
        expect(weatherLight({ alerts: nws([]), obs, rwis: [], now: NOW }).areas).toBeUndefined();
        // A gust measured at one road station is a point, not an area.
        const gusty = [{ name: 'US-40 @ Myton', lat: 40.2, lng: -110.07, windSpeedGust: '45', lastUpdated: new Date(NOW - 600000).toISOString() }];
        const windy = weatherLight({ alerts: nws([]), obs, rwis: gusty, now: NOW });
        expect(windy.level).toBe('amber');
        expect(windy.areas).toBeUndefined();
    });
});

describe('the zone outlines file', () => {
    const file = JSON.parse(read('../../public/reference/nws-zones.json'));
    const script = read('../../scripts/build-nws-zones.py');

    test('has an outline for every code that can colour the Weather light, and no other', () => {
        expect(Object.keys(file.zones).sort()).toEqual(Object.keys(BASIN_ZONES.floor).sort());
        for (const code of Object.keys(BASIN_ZONES.floor)) expect(script).toContain(`'${code}':`);
    });

    test('each outline is a closed ring of latitude-first points inside Utah\'s north-east corner', () => {
        for (const [code, zone] of Object.entries(file.zones)) {
            expect(zone.rings.length).toBeGreaterThan(0);
            for (const ring of zone.rings) {
                expect(ring.length).toBeGreaterThanOrEqual(4);
                expect([code, ring[0]]).toEqual([code, ring.at(-1)]);
                for (const [lat, lng] of ring) {
                    expect(lat).toBeGreaterThan(39);
                    expect(lat).toBeLessThan(41.1);
                    expect(lng).toBeGreaterThan(-111.3);
                    expect(lng).toBeLessThan(-108.9);
                }
            }
        }
    });

    test('is small enough to fetch with the page and says where it came from', () => {
        expect(read('../../public/reference/nws-zones.json').length).toBeLessThan(15000);
        expect(file.source).toMatch(/National Weather Service/);
        expect(file.built).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    });
});
