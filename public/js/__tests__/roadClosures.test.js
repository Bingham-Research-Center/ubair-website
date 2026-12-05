import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import { describe, expect, it, jest } from '@jest/globals';

// What the roads map draws and says for a closed road (#481), from what UDOT sent on the
// evening of 4 Dec 2026, when US-191 was closed through Indian Canyon.

const fixture = (name) => JSON.parse(readFileSync(new URL(`../../../server/__tests__/fixtures/${name}`, import.meta.url), 'utf8'));
const ROADS = fixture('udot_roads_20261204.json');
const EVENTS = fixture('udot_events_20261204.json');
const source = readFileSync(new URL('../roads/RoadWeatherMap.js', import.meta.url), 'utf8');

function browser() {
    const lines = [];
    const markers = [];
    const layer = (list, extra) => {
        const item = { ...extra, bindPopup(html) { this.popup = html; }, on() {}, addTo(map) { map.layers.add(this); } };
        list.push(item);
        return item;
    };
    const context = vm.createContext({
        console: { error: jest.fn() },
        document: { getElementById: () => ({ dataset: {} }) },
        window: { dispatchEvent: jest.fn() },
        L: {
            polyline: (coordinates, style) => layer(lines, { coordinates, style }),
            marker: (position) => layer(markers, { position }),
            divIcon: (options) => options,
        },
    });
    for (const name of ['utils', 'DataCache', 'RoadWeatherMap']) {
        vm.runInContext(readFileSync(new URL(`../roads/${name}.js`, import.meta.url), 'utf8'), context);
    }
    const map = vm.runInContext('new RoadWeatherMap("road-map")', context);
    map.map = { layers: new Set(), removeLayer(item) { this.layers.delete(item); } };
    return { map, lines, markers };
}

// A road report as /api/road-weather sends it.
const segment = (name, condition, status, extra = {}) => ({
    ...ROADS.find((road) => road.name === name), id: name, source: 'UDOT', type: 'monitored', closed: false,
    overallCondition: { condition, status, sources: [{ name: 'udot', condition, weight: 1 }] }, ...extra,
});
const indianCanyon = segment('US-191 Duchesne to Helper through Indian Canyon', 'red', 'Closed', { closed: true });
const danielsCanyon = segment('US-40 Through Daniels Canyon', 'red', 'Dangerous');
const roosevelt = segment('US-40 Through Roosevelt', 'yellow', 'Use Caution');

describe('a road report on the map', () => {
    it('says a closed road is closed, with UDOT\'s restriction, along UDOT\'s line for it', () => {
        const { map, lines } = browser();
        map.renderRoadSegments([indianCanyon]);
        expect(lines).toHaveLength(1);
        expect(lines[0].popup).toContain('Status: Closed');
        expect(lines[0].popup).toContain('<strong>UDOT restriction:</strong> road closed');
        expect(lines[0].coordinates).toEqual(indianCanyon.coordinates);
        expect(lines[0].style).toMatchObject({ weight: 12, opacity: 1 });
    });

    it('shows a traction restriction on a road that is open, drawn as any other road', () => {
        const { map, lines } = browser();
        map.renderRoadSegments([danielsCanyon]);
        expect(lines[0].popup).toContain('Status: Dangerous');
        expect(lines[0].popup).toContain('<strong>UDOT restriction:</strong> Traction devices required for all vehicles');
        expect(lines[0].style).toMatchObject({ weight: 6, opacity: 0.8 });
    });

    it.each(['none', 'None', '', '  ', null, undefined])('shows no restriction line for %j', (restriction) => {
        const { map, lines } = browser();
        map.renderRoadSegments([{ ...roosevelt, restriction }]);
        expect(lines[0].popup).toContain('Status: Use Caution');
        expect(lines[0].popup).not.toContain('restriction');
    });

    it('prints the restriction as text, never as markup', () => {
        const { map, lines } = browser();
        map.renderRoadSegments([{ ...roosevelt, restriction: '<img src=x onerror=alert(1)>' }]);
        expect(lines[0].popup).toContain('&lt;img src=x onerror=alert(1)&gt;');
        expect(lines[0].popup).not.toContain('<img');
    });
});

describe('traffic events on the map', () => {
    // [40.163, -110.402] to [39.9, -110.7] in Google's polyline encoding.
    const line = 'wictFn{y`Tvjr@ney@';

    it('on 4 Dec: a marker for each event, and no line, because UDOT sent none', () => {
        const { map, lines, markers } = browser();
        map.addTrafficEventsToMap(EVENTS);
        expect(markers).toHaveLength(2);
        expect(markers[0].popup).toContain('FULL CLOSURE');
        expect(markers[0].popup).toContain('Road Closure, WB US-191 at US-40, Duchesne. Closed.');
        expect(markers[1].popup).not.toContain('FULL CLOSURE');
        expect(lines).toHaveLength(0);
    });

    it('prints no priority score', () => {
        const { map, markers } = browser();
        map.addTrafficEventsToMap(EVENTS);
        for (const marker of markers) expect(marker.popup).not.toMatch(/priority/i);
        expect(markers[0].popup).toContain('<strong>Severity:</strong> Major');
    });

    it('draws a full closure along the line UDOT sends for it', () => {
        const { map, lines } = browser();
        map.addTrafficEventsToMap([{ ...EVENTS[0], encodedPolyline: line }]);
        expect(lines).toHaveLength(1);
        expect(lines[0].coordinates).toEqual([[40.163, -110.402], [39.9, -110.7]]);
        expect(lines[0].popup).toContain('Road Closure');
        expect(lines[0].popup).not.toContain('Location unavailable');
    });

    it('draws no closure for roadwork, whatever its score or its wording', () => {
        const { map, lines } = browser();
        map.addTrafficEventsToMap([{ ...EVENTS[1], encodedPolyline: line, priority: 40, eventType: 'closures',
            description: 'Right lane closed for slope stabilization.' }]);
        expect(lines).toHaveLength(0);
    });
});

describe('no closure is drawn from coordinates typed into the script', () => {
    it('has no milepost geometry, and does not read the alerts feed for lines', () => {
        expect(source).not.toMatch(/approximateHighwayCoordinates|interpolateLatLng|addAlertBasedClosures|loadTrafficAlerts/);
        expect(source).not.toContain('/api/alerts');
        expect(source).not.toMatch(/knownPoints|mpRange/);
    });
});
