import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import { describe, expect, it, jest } from '@jest/globals';

// The line the roads map draws for a stretch of road. UDOT sends some stretches as a point
// every few kilometres (US-191 through Indian Canyon: 38 points for 67 km), so the map draws
// the state's surveyed centreline in their place, from public/reference/road-lines.json.
// The stretches here are what UDOT sent on the evening of 4 Dec 2026; the fixture keeps a few
// points of each line (the build script checks a centreline against every point).

const ROADS = JSON.parse(readFileSync(new URL('../../../server/__tests__/fixtures/udot_roads_20261204.json', import.meta.url), 'utf8'));
const FILE = JSON.parse(readFileSync(new URL('../../reference/road-lines.json', import.meta.url), 'utf8'));
const MAP_SOURCE = readFileSync(new URL('../roads/RoadWeatherMap.js', import.meta.url), 'utf8');
const BUILD_SCRIPT = readFileSync(new URL('../../../scripts/build-road-lines.py', import.meta.url), 'utf8');

const INDIAN_CANYON = 'US-191 Duchesne to Helper through Indian Canyon';
const road = (name) => ROADS.find((item) => item.name === name);

function browser(fetch) {
    const lines = [];
    const context = vm.createContext({
        console: { error: jest.fn() },
        document: { getElementById: () => ({ dataset: {} }) },
        window: { dispatchEvent: jest.fn() },
        fetch,
        AbortSignal,
        L: {
            polyline: (coordinates, style) => {
                const line = { coordinates, style, bindPopup() {}, on() {}, addTo() {} };
                lines.push(line);
                return line;
            },
            circleMarker: (position) => ({ position }),
            layerGroup: (layers) => ({ layers, addTo() { return this; } }),
        },
    });
    for (const name of ['utils', 'DataCache']) {
        vm.runInContext(readFileSync(new URL(`../roads/${name}.js`, import.meta.url), 'utf8'), context);
    }
    vm.runInContext(MAP_SOURCE, context);
    const map = vm.runInContext('new RoadWeatherMap("road-map")', context);
    map.map = { removeLayer() {} };
    return { map, lines };
}

const segment = (name, extra = {}) => ({
    ...road(name), id: name, source: 'UDOT', type: 'monitored', closed: false,
    overallCondition: { condition: 'yellow', status: 'Use Caution' }, ...extra,
});

// Metres, on a flat sheet laid over one stretch of road.
function sheet(points) {
    const lat0 = points[0][0];
    const k = Math.cos(lat0 * Math.PI / 180);
    return ([lat, lng]) => [(lng - points[0][1]) * 111320 * k, (lat - lat0) * 110540];
}
const lengthOf = (xy) => xy.slice(1).reduce((sum, p, i) => sum + Math.hypot(p[0] - xy[i][0], p[1] - xy[i][1]), 0);
function metresFromLine(p, line) {
    let best = Infinity;
    for (let i = 0; i < line.length - 1; i++) {
        const [ax, ay] = line[i];
        const dx = line[i + 1][0] - ax;
        const dy = line[i + 1][1] - ay;
        const span = dx * dx + dy * dy;
        const t = span === 0 ? 0 : Math.max(0, Math.min(1, ((p[0] - ax) * dx + (p[1] - ay) * dy) / span));
        best = Math.min(best, Math.hypot(p[0] - ax - t * dx, p[1] - ay - t * dy));
    }
    return best;
}

describe('the line drawn for a stretch of road', () => {
    it('is the surveyed centreline where UDOT sent a handful of points', () => {
        const { map, lines } = browser();
        map.roadLines = FILE.lines;
        map.renderRoadSegments([segment(INDIAN_CANYON)]);
        expect(lines[0].coordinates.length).toBeGreaterThan(200);
        const flat = sheet(road(INDIAN_CANYON).coordinates);
        expect(lengthOf(lines[0].coordinates.map(flat)) / 1000).toBeGreaterThan(69);
    });

    it('is UDOT\'s own line once the stretch no longer ends where the centreline was cut', () => {
        const { map } = browser();
        map.roadLines = FILE.lines;
        const own = road(INDIAN_CANYON).coordinates;
        // The far end moved one kilometre north, as if UDOT had lengthened the stretch.
        const longer = [...own.slice(0, -1), [own[own.length - 1][0] + 0.009, own[own.length - 1][1]]];
        expect(map.lineFor({ name: INDIAN_CANYON, coordinates: longer })).toBe(longer);
        const shifted = [[own[0][0] + 0.009, own[0][1]], ...own.slice(1)];
        expect(map.lineFor({ name: INDIAN_CANYON, coordinates: shifted })).toBe(shifted);
    });

    it('is UDOT\'s own line for a stretch the file does not have', () => {
        const { map } = browser();
        map.roadLines = FILE.lines;
        const own = road(INDIAN_CANYON).coordinates;
        expect(map.lineFor({ name: 'US-191 A stretch UDOT added yesterday', coordinates: own })).toBe(own);
    });

    const entry = FILE.lines[INDIAN_CANYON];
    it.each([
        ['the file was never loaded', undefined],
        ['the file could not be read', null],
        ['the file is empty', {}],
        ['its entry is empty', { [INDIAN_CANYON]: {} }],
        ['its entry has no line', { [INDIAN_CANYON]: { ...entry, line: '' } }],
        ['its line is one point', { [INDIAN_CANYON]: { ...entry, line: '_p~iF~ps|U' } }],
        ['its line is not text', { [INDIAN_CANYON]: { ...entry, line: [[39.7, -110.8], [40.1, -110.4]] } }],
        ['its ends are not places', { [INDIAN_CANYON]: { ...entry, from: 'Helper', to: 'Duchesne' } }],
    ])('is UDOT\'s own line when %s', (_, roadLines) => {
        const { map, lines } = browser();
        map.roadLines = roadLines;
        map.renderRoadSegments([segment(INDIAN_CANYON)]);
        expect(lines[0].coordinates).toEqual(road(INDIAN_CANYON).coordinates);
    });

    it('draws a closed road along the same line, every part of it', () => {
        const { map, lines } = browser();
        map.roadLines = FILE.lines;
        map.renderRoadSegments([segment(INDIAN_CANYON, { closed: true })]);
        expect(lines.map((line) => line.style.className)).toEqual(['road-casing', 'road-hit', 'road-line is-closed', 'road-line-inner']);
        for (const line of lines) expect(line.coordinates).toBe(lines[0].coordinates);
        expect(lines[0].coordinates.length).toBeGreaterThan(200);
    });
});

describe('loading the centrelines', () => {
    it('fetches the file once', async () => {
        const fetch = jest.fn(async () => ({ ok: true, json: async () => FILE }));
        const { map } = browser(fetch);
        await map.loadRoadLines();
        await map.loadRoadLines();
        expect(fetch).toHaveBeenCalledTimes(1);
        expect(fetch.mock.calls[0][0]).toBe('/public/reference/road-lines.json');
        expect(Object.keys(map.roadLines)).toHaveLength(Object.keys(FILE.lines).length);
    });

    it.each([
        ['the request fails', async () => { throw new Error('offline'); }],
        ['the server answers 404', async () => ({ ok: false, json: async () => ({}) })],
        ['the answer is not JSON', async () => ({ ok: true, json: async () => { throw new SyntaxError('bad'); } })],
        ['the answer has no lines', async () => ({ ok: true, json: async () => ({}) })],
    ])('leaves UDOT\'s lines when %s', async (_, fetch) => {
        const { map, lines } = browser(fetch);
        await map.loadRoadLines();
        expect(map.roadLines).toBeNull();
        map.renderRoadSegments([segment(INDIAN_CANYON)]);
        expect(lines[0].coordinates).toEqual(road(INDIAN_CANYON).coordinates);
    });
});

describe('public/reference/road-lines.json', () => {
    const { map } = browser();
    const names = Object.keys(FILE.lines);
    // Named in the build script as stretches where UDOT's own line is off the road.
    const udotLineIsOff = names.filter((name) => BUILD_SCRIPT.includes(`'${name}':`));

    it('says where the lines came from, and the map credits it', () => {
        expect(FILE.source).toMatch(/UGRC/);
        expect(FILE.source).toMatch(/CC BY 4\.0/);
        expect(MAP_SOURCE).toMatch(/attribution: '[^']*UGRC[^']*'/);
    });

    it('has a line for 26 of the 30 stretches UDOT sent, each still in use', () => {
        map.roadLines = FILE.lines;
        expect(names).toHaveLength(26);
        for (const name of names) {
            expect(road(name)).toBeDefined();
            expect(map.lineFor(road(name))).not.toBe(road(name).coordinates);
        }
        const kept = ROADS.filter((item) => !FILE.lines[item.name]).map((item) => item.name).sort();
        expect(kept).toEqual([
            'I-80 US 40 Jct at Silver Ck to Wanship',
            'I-80 Wanship to Echo Jct',
            'SR-224 Park City to Empire Pass',
            'US-6/191 Price to Green River',
        ]);
    });

    it('keeps every line on the road UDOT reports: same ends, about the same length', () => {
        for (const name of names) {
            const own = road(name).coordinates;
            const flat = sheet(own);
            const ownXY = own.map(flat);
            const line = map.decodePolyline(FILE.lines[name].line).map(flat);
            expect(metresFromLine(ownXY[0], line.slice(0, 2))).toBeLessThan(300);
            expect(metresFromLine(ownXY[ownXY.length - 1], line.slice(-2))).toBeLessThan(300);
            const ratio = lengthOf(line) / lengthOf(ownXY);
            expect(ratio).toBeGreaterThan(0.95);
            expect(ratio).toBeLessThan(1.5);
        }
    });

    it('passes within 300 m of UDOT\'s points, but for three stretches where UDOT\'s line is off the road', () => {
        expect(udotLineIsOff.sort()).toEqual([
            'US 6 Helper through Price',
            'US-191 Vernal to Greendale Jct',
            'US-40 Through Vernal to Colorado Stateline',
        ]);
        for (const name of names.filter((item) => !udotLineIsOff.includes(item))) {
            const flat = sheet(road(name).coordinates);
            const line = map.decodePolyline(FILE.lines[name].line).map(flat);
            const furthest = Math.max(...road(name).coordinates.map((point) => metresFromLine(flat(point), line)));
            expect(furthest).toBeLessThan(300);
        }
    });
});
