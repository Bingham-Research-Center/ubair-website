import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import { describe, expect, it, jest } from '@jest/globals';

// How the roads map draws a stretch of road and what it says when one is chosen (#238): a flat
// band in the map's colour for the stretch, white-edged, with a ring at each end and a wider
// piece to press. A closed stretch carries a row of white squares, one with no condition is
// hollow, and the stretch chosen opens in a box on the map in place of a popup. The stretches
// are what UDOT sent on the evening of 4 Dec 2026, US-191 closed through Indian Canyon (#481).

const read = (path) => readFileSync(new URL(path, import.meta.url), 'utf8');
const ROADS = JSON.parse(read('../../../server/__tests__/fixtures/udot_roads_20261204.json'));
const SOURCE = read('../roads/RoadWeatherMap.js');
const STYLES = read('../../css/roads-map.css');
const PAGE = read('../../../views/roads.html');

// A page small enough to hold: elements keep what is set on them, and `text` reads them back.
class Node {
    constructor(tag) {
        Object.assign(this, { tag, children: [], attributes: {}, listeners: {}, dataset: {}, classes: new Set(), className: '', textContent: '', hidden: false, style: {}, height: 0, focused: null });
        this.classList = { toggle: (name, on) => { if (on) this.classes.add(name); else this.classes.delete(name); } };
    }
    getBoundingClientRect() { return { height: this.height }; }
    focus(options) { this.focused = options; }
    append(...nodes) { this.children.push(...nodes); }
    replaceChildren(...nodes) { this.children = nodes; }
    setAttribute(name, value) { this.attributes[name] = String(value); }
    addEventListener(type, handler) { this.listeners[type] = handler; }
    get all() { return this.children.flatMap((child) => [child, ...child.all]); }
    get text() { return [this.textContent, ...this.children.map((child) => child.text)].join(' ').replace(/\s+/g, ' ').trim(); }
}

function browser() {
    const made = [];
    // The box starts closed, as it is on the page.
    const nodes = { 'road-stretch-box': Object.assign(new Node('road-stretch-box'), { hidden: true }) };
    const layer = (kind, extra) => {
        const item = {
            kind, ...extra, handlers: {}, element: new Node('path'),
            on(type, handler) { this.handlers[type] = handler; },
            fire(type, event) { this.handlers[type]?.(event); },
            getElement() { return this.element; },
        };
        made.push(item);
        return item;
    };
    const context = vm.createContext({
        console: { error: jest.fn() },
        document: { createElement: (tag) => new Node(tag), getElementById: (id) => (nodes[id] ??= new Node(id)) },
        window: { dispatchEvent: jest.fn() },
        fetch: jest.fn(async () => ({ ok: true, json: async () => ({ current: { temperature: -4, windSpeed: 20, precipitation: 0, visibility: 9000 } }) })),
        updateConditionCardsWithLocation: jest.fn(),
        L: {
            polyline: (coordinates, style) => layer('line', { coordinates, style }),
            circleMarker: (position, style) => layer('ring', { position, style }),
            layerGroup: (layers) => ({
                layers,
                addTo(map) { map.layers.add(this); layers.forEach((item) => item.fire('add')); return this; },
            }),
        },
    });
    for (const name of ['utils', 'DataCache', 'RoadWeatherMap']) vm.runInContext(read(`../roads/${name}.js`), context);
    const map = vm.runInContext('new RoadWeatherMap("road-map")', context);
    map.map = { layers: new Set(), removeLayer(item) { this.layers.delete(item); } };
    const classes = (kind = 'line') => made.filter((item) => item.kind === kind).map((item) => item.style.className);
    const hit = (id) => map.roadStretches.get(id).hit;
    return { map, made, classes, hit, context, box: () => nodes['road-stretch-box'], controls: () => (nodes['roads-map-controls'] ??= new Node('roads-map-controls')) };
}

// A road report as /api/road-weather sends it.
const segment = (name, condition, status, extra = {}) => ({
    ...ROADS.find((road) => road.name === name), id: name, source: 'UDOT', type: 'monitored', closed: false,
    lastUpdated: '2026-12-04T17:04:27.000Z',
    overallCondition: { condition, status, sources: [{ name: 'udot', condition, weight: 1 }] }, ...extra,
});
const indianCanyon = segment('US-191 Duchesne to Helper through Indian Canyon', 'red', 'Closed', { closed: true });
const danielsCanyon = segment('US-40 Through Daniels Canyon', 'red', 'Dangerous');
const roosevelt = segment('US-40 Through Roosevelt', 'yellow', 'Use Caution');
const vernal = segment('US-40 Through Vernal to Colorado Stateline', 'green', 'Clear');
const duchesne = segment('US-40 Through Duchesne', 'gray', 'No Data');

describe('a stretch of road on the map', () => {
    it('is a white-edged band, a ring at each end, and a wider piece to press', () => {
        const { map, made, classes } = browser();
        map.renderRoadSegments([roosevelt]);
        expect(classes()).toEqual(['road-casing', 'road-hit', 'road-line is-warning']);
        const [casing, hit, band, ...rings] = made;
        expect([casing, band, hit].map((line) => line.style.weight)).toEqual([12, 8, 24]);
        for (const line of [casing, hit, band]) expect(line.coordinates).toEqual(roosevelt.coordinates);
        expect(rings.map((ring) => ring.position)).toEqual([roosevelt.coordinates[0], roosevelt.coordinates.at(-1)]);
        expect(rings.map((ring) => ring.style)).toEqual(Array(2).fill(expect.objectContaining({ className: 'road-ring', pane: 'roadRingPane', interactive: false })));
        // Only the piece to press takes the pointer, and it is the last thing drawn.
        expect(made.filter((item) => item.style.interactive !== false)).toEqual([hit]);
        expect([...map.map.layers][0].layers.at(-1)).toBe(hit);
        expect(map.roadLayers.size).toBe(1);
    });

    it.each([
        [danielsCanyon, 'is-danger'], [roosevelt, 'is-warning'], [vernal, 'is-good'],
    ])('takes the map\'s colour for it, and nothing along it', (road, level) => {
        const { map, classes } = browser();
        map.renderRoadSegments([road]);
        expect(classes()).toEqual(['road-casing', 'road-hit', `road-line ${level}`]);
    });

    it('carries a row of squares when it is closed, whatever colour the map gives it', () => {
        for (const condition of ['red', 'yellow', 'gray']) {
            const { map, made, classes } = browser();
            map.renderRoadSegments([{ ...indianCanyon, overallCondition: { condition, status: 'Closed' } }]);
            expect(classes()).toEqual(['road-casing', 'road-hit', 'road-line is-closed', 'road-line-inner']);
            expect(made[3].style).toMatchObject({ weight: 4, dashArray: '5 5', interactive: false });
            expect(made[3].coordinates).toEqual(indianCanyon.coordinates);
        }
    });

    it.each([
        ['no condition', duchesne],
        ['a colour the map does not know', segment('US-40 Through Duchesne', 'blue', 'Clear')],
        ['no blend at all', { ...duchesne, overallCondition: undefined }],
    ])('is hollow, never a colour, with %s', (_, road) => {
        const { map, made, classes } = browser();
        map.renderRoadSegments([road]);
        expect(classes()).toEqual(['road-casing', 'road-hit', 'road-line is-nodata', 'road-line-inner']);
        expect(made[3].style.dashArray).toBeUndefined();
    });

    it.each([[undefined], [[]], [[[40.3, -110]]]])('is not drawn when its line is %j', (coordinates) => {
        const { map, made } = browser();
        map.renderRoadSegments([{ ...roosevelt, coordinates }]);
        expect(made).toEqual([]);
        expect(map.roadLayers.size).toBe(0);
    });

    it('can be reached and named without a pointer', () => {
        const { map, hit } = browser();
        map.renderRoadSegments([indianCanyon, roosevelt]);
        expect(hit(indianCanyon.id).element.attributes).toEqual({
            tabindex: '0', role: 'button', 'aria-pressed': 'false', 'aria-label': `${indianCanyon.name}: Closed`,
        });
        expect(hit(roosevelt.id).element.attributes['aria-label']).toBe(`${roosevelt.name}: Use Caution`);
    });
});

describe('choosing a stretch', () => {
    it('opens its box: the name, the map\'s word for it, UDOT\'s report, and the source and age', () => {
        const { map, hit, box } = browser();
        map.renderRoadSegments([indianCanyon, danielsCanyon]);
        hit(indianCanyon.id).fire('click', { latlng: { lat: 39.9, lng: -110.6 } });
        expect(box().hidden).toBe(false);
        expect(box().text).toBe(
            `${indianCanyon.name} Close Closed Road snow covered Weather snow UDOT restriction road closed ` +
            'Condition: UDOT road report; UDOT road record; last updated Dec 4, 2026, 10:04 AM MST');
        expect(box().all.find((node) => node.className === 'road-stretch-swatch').innerHTML)
            .toMatch(/class="road-line is-closed".*class="road-line-inner".*stroke-dasharray="5 5"/);
    });

    it('marks the stretch chosen, and only that one', () => {
        const { map, hit } = browser();
        map.renderRoadSegments([indianCanyon, danielsCanyon]);
        const pressed = () => [indianCanyon, danielsCanyon].map((road) => [
            hit(road.id).element.attributes['aria-pressed'], map.roadStretches.get(road.id).casing.element.classes.has('is-selected'),
        ]);
        hit(danielsCanyon.id).fire('click', { latlng: { lat: 40.3, lng: -111.2 } });
        expect(pressed()).toEqual([['false', false], ['true', true]]);
        hit(indianCanyon.id).fire('click', { latlng: { lat: 39.9, lng: -110.6 } });
        expect(pressed()).toEqual([['true', true], ['false', false]]);
    });

    it('shows a traction restriction on a road that is open', () => {
        const { map, hit, box } = browser();
        map.renderRoadSegments([danielsCanyon]);
        hit(danielsCanyon.id).fire('click', { latlng: { lat: 40.3, lng: -111.2 } });
        expect(box().text).toContain('Dangerous Road snow covered Weather snow UDOT restriction Traction devices required for all vehicles');
    });

    it.each(['none', 'None', '', '  ', null, undefined])('shows no restriction line for %j', (restriction) => {
        const { map, hit, box } = browser();
        map.renderRoadSegments([{ ...roosevelt, restriction }]);
        hit(roosevelt.id).fire('click', { latlng: { lat: 40.3, lng: -110 } });
        expect(box().text).toContain('Use Caution');
        expect(box().text).not.toMatch(/restriction/i);
    });

    it('prints UDOT\'s words as text, never as markup', () => {
        const markup = '<img src=x onerror=alert(1)>';
        const { map, hit, box } = browser();
        map.renderRoadSegments([{ ...roosevelt, name: markup, roadCondition: markup, weatherCondition: markup, restriction: markup,
            overallCondition: { condition: 'yellow', status: markup } }]);
        hit(roosevelt.id).fire('click', { latlng: { lat: 40.3, lng: -110 } });
        expect(box().all.filter((node) => node.textContent === markup)).toHaveLength(5);
        expect(box().all.filter((node) => 'innerHTML' in node).map((node) => node.innerHTML)).toEqual([
            expect.not.stringContaining('img'),
        ]);
        expect(hit(roosevelt.id).element.attributes['aria-label']).toBe(`${markup}: ${markup}`);
    });

    it.each(['Enter', ' '])('opens on the %j key, from the middle of the stretch', async (key) => {
        const { map, hit, box, context } = browser();
        map.renderRoadSegments([roosevelt]);
        const originalEvent = { key, preventDefault: jest.fn() };
        hit(roosevelt.id).fire('keydown', { originalEvent });
        expect(originalEvent.preventDefault).toHaveBeenCalled();
        expect(box().text).toContain(roosevelt.name);
        const [lat, lng] = roosevelt.coordinates[Math.floor(roosevelt.coordinates.length / 2)];
        expect(context.fetch).toHaveBeenCalledWith(`/api/road-weather/openmeteo/${lat}/${lng}`);
    });

    it('leaves every other key to the map', () => {
        const { map, hit, box } = browser();
        map.renderRoadSegments([roosevelt]);
        const originalEvent = { key: 'ArrowLeft', preventDefault: jest.fn() };
        hit(roosevelt.id).fire('keydown', { originalEvent });
        expect(originalEvent.preventDefault).not.toHaveBeenCalled();
        expect(box().hidden).toBe(true);
        expect(box().children).toEqual([]);
    });

    it('still fills the summary cards for the stretch, then again with the weather at its own point', async () => {
        const { map, hit, context } = browser();
        map.renderRoadSegments([roosevelt]);
        hit(roosevelt.id).fire('click', { latlng: { lat: 40.3, lng: -110 } });
        await new Promise((resolve) => setTimeout(resolve));
        const calls = context.updateConditionCardsWithLocation.mock.calls;
        expect(calls).toHaveLength(2);
        expect(calls[0][0]).toMatchObject({ name: roosevelt.name, sourceType: 'Road', roadCondition: 'slushy' });
        expect(calls[1]).toEqual([expect.objectContaining({ temperature: -4, visibility: 9000, visibilityUnit: 'm' }), { refresh: true }]);
        // The middle of UDOT's line, wherever the stretch was pressed (#540): the server gives
        // readings for the page's own places, so no two readers ask about different spots on it.
        const [lat, lng] = roosevelt.coordinates[Math.floor(roosevelt.coordinates.length / 2)];
        expect([lat, lng]).not.toEqual([40.3, -110]);
        expect(context.fetch.mock.calls.filter(([url]) => url.includes('openmeteo'))).toEqual([[`/api/road-weather/openmeteo/${lat}/${lng}`]]);
    });

    it('closes from its button', () => {
        const { map, hit, box } = browser();
        map.renderRoadSegments([roosevelt]);
        hit(roosevelt.id).fire('click', { latlng: { lat: 40.3, lng: -110 } });
        box().all.find((node) => node.className === 'road-stretch-close').listeners.click();
        expect(box().hidden).toBe(true);
        expect(box().children).toEqual([]);
        expect(map.selectedRoadId).toBeNull();
        expect(hit(roosevelt.id).element.attributes['aria-pressed']).toBe('false');
    });

    it('puts the keyboard back on the stretch when it closes from its button', () => {
        const { map, hit, box } = browser();
        map.renderRoadSegments([roosevelt, danielsCanyon]);
        hit(roosevelt.id).fire('click', { latlng: { lat: 40.3, lng: -110 } });
        box().all.find((node) => node.className === 'road-stretch-close').listeners.click();
        expect(hit(roosevelt.id).element.focused).toEqual({ preventScroll: true });
        expect(hit(danielsCanyon.id).element.focused).toBeNull();
    });

    it('takes the controls\' place while open, at the height they had, so the map does not move', () => {
        const { map, hit, box, controls } = browser();
        map.renderRoadSegments([roosevelt, danielsCanyon]);
        controls().height = 200;
        hit(roosevelt.id).fire('click', { latlng: { lat: 40.3, lng: -110 } });
        expect(controls().classes.has('is-showing-stretch')).toBe(true);
        expect(controls().style.minHeight).toBe('200px');

        // Another stretch, chosen while a box is open, keeps the height the controls had.
        controls().height = 150;
        hit(danielsCanyon.id).fire('click', { latlng: { lat: 40.3, lng: -111.2 } });
        expect(controls().style.minHeight).toBe('200px');
        map.clearRoadLayers();
        map.renderRoadSegments([roosevelt, danielsCanyon]);
        expect(controls().style.minHeight).toBe('200px');

        box().all.find((node) => node.className === 'road-stretch-close').listeners.click();
        expect(controls().classes.has('is-showing-stretch')).toBe(false);
        expect(controls().style.minHeight).toBe('');
    });

    it('gives the controls back when the box closes for any reason', () => {
        const { map, hit, controls } = browser();
        map.renderRoadSegments([roosevelt]);
        hit(roosevelt.id).fire('click', { latlng: { lat: 40.3, lng: -110 } });
        map.showRoadFeedUnavailable();
        expect(controls().classes.has('is-showing-stretch')).toBe(false);
        expect(controls().style.minHeight).toBe('');
    });

    it('stays open through a refresh, with the new report', () => {
        const { map, hit, box } = browser();
        map.renderRoadSegments([roosevelt, danielsCanyon]);
        hit(roosevelt.id).fire('click', { latlng: { lat: 40.3, lng: -110 } });
        map.clearRoadLayers();
        expect(map.map.layers.size).toBe(0);
        map.renderRoadSegments([{ ...roosevelt, roadCondition: 'wet', overallCondition: { condition: 'yellow', status: 'Wet Roads' } }, danielsCanyon]);
        expect(box().text).toContain(`${roosevelt.name} Close Wet Roads Road wet`);
        expect(hit(roosevelt.id).element.attributes['aria-pressed']).toBe('true');
        expect(map.roadStretches.get(roosevelt.id).casing.element.classes.has('is-selected')).toBe(true);
    });

    it('closes when the stretch is no longer reported, or no road report is left to draw', () => {
        const { map, hit, box } = browser();
        map.renderRoadSegments([roosevelt, danielsCanyon]);
        hit(roosevelt.id).fire('click', { latlng: { lat: 40.3, lng: -110 } });
        map.clearRoadLayers();
        map.renderRoadSegments([danielsCanyon]);
        expect(box().hidden).toBe(true);
        expect(map.selectedRoadId).toBeNull();

        hit(danielsCanyon.id).fire('click', { latlng: { lat: 40.3, lng: -111.2 } });
        expect(box().hidden).toBe(false);
        map.showRoadFeedUnavailable();
        expect(box().hidden).toBe(true);
        expect(map.roadLayers.size).toBe(0);
    });
});

describe('the look, the key and the page', () => {
    it('colours the lines from the status tokens, and the script holds no colour for them', () => {
        for (const [selector, token] of [
            ['.road-line.is-good', '--status-good'], ['.road-line.is-warning', '--status-warning'],
            ['.road-line:is(.is-danger, .is-closed)', '--status-danger'], ['.road-line.is-nodata', '--status-nodata'],
            ['.road-line-inner', '--color-surface'], ['.road-casing', '--color-surface'], ['.road-casing.is-selected', '--color-text'],
        ]) expect(STYLES).toContain(`${selector} { stroke: var(${token}); }`);
        expect(STYLES).toMatch(/\.road-hit \{[^}]*stroke-opacity: 0;/);
        const { map, made } = browser();
        map.renderRoadSegments([indianCanyon, danielsCanyon, roosevelt, vernal, duchesne]);
        expect(made.filter((item) => 'color' in item.style || 'fillColor' in item.style)).toEqual([]);
        expect(SOURCE).not.toContain('getSegmentColor');
    });

    it('draws the key with the lines\' own classes, closed and no data apart from the colours', () => {
        const { context } = browser();
        const swatch = (level) => vm.runInContext(`roadSwatch(${JSON.stringify(level)})`, context);
        expect(swatch('danger')).toBe('<svg class="road-swatch" viewBox="0 0 30 8" aria-hidden="true">' +
            '<line class="road-line is-danger" x1="0" y1="4" x2="30" y2="4" stroke-width="8"/></svg>');
        expect(swatch('closed')).toContain('<line class="road-line-inner" x1="0" y1="4" x2="30" y2="4" stroke-width="4" stroke-dasharray="5 5"/>');
        expect(swatch('nodata')).toContain('<line class="road-line-inner" x1="0" y1="4" x2="30" y2="4" stroke-width="4"/>');
        expect(vm.runInContext('Object.entries(ROAD_LEVEL_WORDS).join("; ")', context))
            .toBe('closed,Closed; danger,Dangerous; warning,Caution; good,Clear; nodata,No data');
        expect(SOURCE).toMatch(/Object\.entries\(ROAD_LEVEL_WORDS\)\.map\(\(\[level, words\]\) => `\s*<div class="legend-item">\s*\$\{roadSwatch\(level\)\}/);
    });

    it('on a phone, puts the box in the controls\' place above the map, not over it', () => {
        const phone = STYLES.slice(STYLES.indexOf('@media (max-width: 768px)'));
        expect(phone).toContain('.roads-map-control-cluster.is-showing-stretch > :is(.hrrr-map-controls, .roads-map-actions) { display: none; }');
        expect(phone).toMatch(/\.roads-map-control-cluster \.road-stretch-box \{ position: static; width: 100%;/);
        expect(phone).toMatch(/\.roads-map-control-cluster \{ position: relative; inset: auto; order: -1;/);
    });

    it('has the box on the page, closed, among the map\'s controls', () => {
        const controls = PAGE.slice(PAGE.indexOf('id="roads-map-controls"'), PAGE.indexOf('class="conditions-overlay"'));
        expect(controls).toMatch(/<div class="road-stretch-box" id="road-stretch-box" role="region" aria-label="[^"]+" aria-live="polite" hidden><\/div>/);
        expect(SOURCE).not.toMatch(/road-popup|roadLayer\.bindPopup/);
    });

    it('closes the box when the map turns to the forecast, which hides the lines it is about', () => {
        const forecast = read('../roads/HRRRRoadForecast.js');
        expect(forecast).toMatch(/hideCurrentRoadLayers\(\) \{[\s\S]*?roadWeatherMap\.selectRoad\?\.\(null\);\s*\}/);
    });
});
