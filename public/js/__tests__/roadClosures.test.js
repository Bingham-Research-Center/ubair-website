import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import { describe, expect, it, jest } from '@jest/globals';

// What the roads map draws and says for UDOT's traffic events (#481), from what UDOT sent on
// the evening of 4 Dec 2026, when US-191 was closed through Indian Canyon. How a closed
// stretch of road is drawn is in roadLineLook.test.js.

const fixture = (name) => JSON.parse(readFileSync(new URL(`../../../server/__tests__/fixtures/${name}`, import.meta.url), 'utf8'));
const EVENTS = fixture('udot_events_20261204.json');
const source = readFileSync(new URL('../roads/RoadWeatherMap.js', import.meta.url), 'utf8');

function browser() {
    const lines = [];
    const markers = [];
    const layer = (list, extra) => {
        const item = { ...extra, bindPopup(html) { this.popup = html; }, on() {}, addTo(map) { map.layers.add(this); return this; } };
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
            layerGroup: (layers) => layer([], { layers }),
        },
    });
    for (const name of ['utils', 'DataCache', 'RoadWeatherMap']) {
        vm.runInContext(readFileSync(new URL(`../roads/${name}.js`, import.meta.url), 'utf8'), context);
    }
    const map = vm.runInContext('new RoadWeatherMap("road-map")', context);
    map.map = { layers: new Set(), removeLayer(item) { this.layers.delete(item); } };
    return { map, lines, markers };
}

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
        expect(lines).toHaveLength(2);
        for (const drawn of lines) expect(drawn.coordinates).toEqual([[40.163, -110.402], [39.9, -110.7]]);
        expect(lines[0].popup).toContain('Road Closure');
        expect(lines[0].popup).not.toContain('Location unavailable');
    });

    it('draws that closure as a closed stretch is drawn: a band with a row of squares along it', () => {
        const { map, lines } = browser();
        map.addTrafficEventsToMap([{ ...EVENTS[0], encodedPolyline: line }]);
        expect(lines.map((drawn) => drawn.style.className)).toEqual(['road-closure-overlay road-line is-closed', 'road-line-inner']);
        expect(lines[1].style).toMatchObject({ dashArray: '7 7', interactive: false, pane: 'closurePane' });
        expect(lines[0].style.color).toBeUndefined();
        const group = [...map.map.layers].find((item) => item.layers);
        expect(group.layers).toEqual(lines);
        map.addTrafficEventsToMap([]);
        expect(map.map.layers.has(group)).toBe(false);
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
