import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import { describe, expect, it, jest } from '@jest/globals';

function browser() {
    const notice = { textContent: '', dataset: {} };
    const legend = { textContent: '' };
    const lines = [];
    const fetch = jest.fn();
    const context = vm.createContext({
        fetch,
        console: { error: jest.fn() },
        document: { getElementById: id => id === 'road-feed-status' ? notice : id === 'road-legend-source' ? legend : {} },
        window: { dispatchEvent: jest.fn() },
        CustomEvent: class { constructor(type) { this.type = type; } },
        L: {
            polyline: jest.fn((coordinates, style) => {
                const line = { coordinates, style, on() {} };
                lines.push(line);
                return line;
            }),
            circleMarker: (position) => ({ position }),
            layerGroup: (layers) => ({ layers, addTo(map) { map.layers.add(this); return this; } }),
        }
    });
    for (const name of ['utils', 'DataCache', 'RoadWeatherMap']) {
        vm.runInContext(readFileSync(new URL(`../roads/${name}.js`, import.meta.url), 'utf8'), context);
    }
    const map = vm.runInContext('new RoadWeatherMap("road-map")', context);
    map.map = { layers: new Set(), removeLayer(layer) { this.layers.delete(layer); }, hasLayer(layer) { return this.layers.has(layer); } };
    map.renderWeatherStations = jest.fn();
    map.renderTrafficCameras = jest.fn();
    const cache = vm.runInContext('roadWeatherDataCache', context);
    // What the box for a road says of its source and age (roadLineLook.test.js has the box).
    const sourceOf = (id) => map.getRoadSourceLabel(map.roadStretches.get(id).segment);
    return { map, notice, legend, lines, fetch, cache, sourceOf };
}

const updated = '2026-11-03T18:00:00.000Z';
const road = { id: 'real-udot-road', name: 'Reported US-40 segment', source: 'UDOT', cached: false,
    lastUpdated: updated, coordinates: [[40.3, -110], [40.4, -110]],
    overallCondition: { condition: 'yellow', status: 'Wet Roads' } };
const good = { status: 'available', lastUpdated: updated, segments: [road], stations: [], cameras: [] };
const reply = data => ({ ok: true, json: async () => data });

describe('road map feed fallback', () => {
    it('names actual condition contributors separately from the UDOT road record', async () => {
        const { map, fetch, sourceOf } = browser();
        fetch.mockResolvedValue(reply({ ...good, segments: [{ ...road, overallCondition: {
            condition: 'red', status: 'Freezing Wet', sources: [{ name: 'station', condition: 'red', weight: 1 }]
        } }] }));
        await map.loadRoadWeatherData();
        const html = sourceOf(road.id);
        expect(html).toContain('Condition: weather stations');
        expect(html).toContain('UDOT road record');
        expect(html).not.toContain('Real-time UDOT data');
        expect(html).not.toContain('blended with');
    });

    it('does not invent a condition source for an unknown UDOT record', () => {
        const { map } = browser();
        expect(map.getRoadSourceLabel({ ...road, overallCondition: { condition: 'gray', sources: [] } }))
            .toContain('Condition source unavailable');
    });

    it.each(['HTTP failure', 'network failure', 'empty segments', 'backend unavailable'])(
        'draws no placeholder roads or stations on %s and shows the notice', async mode => {
            const { map, fetch, lines, notice, legend } = browser();
            if (mode === 'HTTP failure') fetch.mockResolvedValue({ ok: false, status: 503 });
            else if (mode === 'network failure') fetch.mockRejectedValue(new Error('offline'));
            else fetch.mockResolvedValue(reply(mode === 'backend unavailable'
                ? { ...good, status: 'unavailable' } : { ...good, segments: [] }));
            await map.loadRoadWeatherData();
            expect(lines).toHaveLength(0);
            expect(map.roadLayers.size).toBe(0);
            expect(map.stationMarkers.size).toBe(0);
            expect(notice.dataset.state).toBe('unavailable');
            expect(notice.textContent).toContain('Road conditions feed unavailable');
            expect(legend.textContent).toContain('feed unavailable');
        }
    );

    it.each(['HTTP failure', 'empty segments'])('retains real roads with age and cached source on %s', async mode => {
        const { map, fetch, cache, notice, sourceOf } = browser();
        fetch.mockResolvedValueOnce(reply(good));
        await map.loadRoadWeatherData();
        expect(sourceOf(road.id)).toContain('UDOT road record');
        cache.lastUpdated -= 300001;
        fetch.mockResolvedValueOnce(mode === 'HTTP failure' ? { ok: false, status: 503 } : reply({ ...good, segments: [] }));
        await map.loadRoadWeatherData();
        expect(map.roadLayers.size).toBe(1);
        expect(map.roadStretches.get(road.id).hit.coordinates).toEqual(road.coordinates);
        expect(sourceOf(road.id)).toContain('Cached UDOT road record');
        expect(sourceOf(road.id)).not.toContain('Real-time');
        expect(notice.textContent).toContain('Road conditions last updated Nov 3, 2026, 11:00 AM MST');
        expect(notice.textContent).toContain('feed unavailable');
        cache.lastUpdated -= 300001;
        fetch.mockResolvedValueOnce(reply(good));
        await map.loadRoadWeatherData();
        expect(notice.dataset.state).toBe('available');
        expect(notice.textContent).not.toContain('unavailable');
        expect(map.roadLayers.size).toBe(1);
    });

    it('renders successful stations and cameras while retaining unrelated layers', async () => {
        const { map, fetch } = browser();
        const restArea = {};
        map.restAreaMarkers.set('rest-area', restArea);
        map.map.layers.add(restArea);
        const stations = [{ id: 'real-station' }];
        const cameras = [{ id: 'real-camera' }];
        fetch.mockResolvedValue(reply({ status: 'unavailable', segments: [], stations, cameras, cameraDetections: [] }));
        await map.loadRoadWeatherData();
        expect(map.renderWeatherStations).toHaveBeenCalledWith(stations);
        expect(map.renderTrafficCameras).toHaveBeenCalledWith(cameras, []);
        expect(map.map.hasLayer(restArea)).toBe(true);
    });

    it('says "cached" only after a failed request, never for a read inside the cache (#419)', async () => {
        const { map, fetch, cache, notice, legend, sourceOf } = browser();
        fetch.mockResolvedValue(reply(good));
        await map.loadRoadWeatherData();
        await map.loadRoadWeatherData();
        expect(fetch).toHaveBeenCalledTimes(1);
        expect(map.roadDataCached).toBe(false);
        expect(notice.textContent).toBe('Road conditions last updated Nov 3, 2026, 11:00 AM MST.');
        expect(legend.textContent).not.toMatch(/cached/i);
        expect(sourceOf(road.id)).not.toMatch(/cached/i);
        // The server no longer reports a cache hit as status "cached" either; if a real store
        // fallback ever does, the page still says so.
        cache.lastUpdated -= 300001;
        fetch.mockResolvedValueOnce(reply({ ...good, status: 'cached' }));
        await map.loadRoadWeatherData();
        expect(notice.textContent).toContain('Cached road data.');
        // A failed request falls back to the last good roads and is labelled.
        cache.lastUpdated -= 300001;
        fetch.mockRejectedValueOnce(new Error('offline'));
        await map.loadRoadWeatherData();
        expect(notice.textContent).toContain('Showing cached road conditions.');
        expect(sourceOf(road.id)).toContain('Cached UDOT road record');
    });

    it('labels roads with their age and never guesses UDOT provenance', async () => {
        const { map, fetch, sourceOf } = browser();
        fetch.mockResolvedValue(reply(good));
        await map.loadRoadWeatherData();
        map.roadDataCached = false;
        for (const segment of [
            { ...road, source: undefined, type: undefined },
            { ...road, source: undefined, type: 'monitored' },
            { ...road, source: 'HRRR', type: 'hrrr_estimated' },
            { ...road, source: undefined, type: 'estimated' }
        ]) {
            map.renderRoadSegment(segment);
            expect(sourceOf(road.id)).not.toContain('Real-time UDOT');
            expect(sourceOf(road.id)).toContain('last updated Nov 3, 2026, 11:00 AM MST');
        }
        expect(map.getRoadSourceLabel({ type: 'hrrr_estimated' })).toContain('HRRR model estimate; update time unavailable');
    });
});
