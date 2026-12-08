import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import { describe, expect, it, jest } from '@jest/globals';

function browser(fetch) {
    const context = vm.createContext({
        fetch,
        console: { error: jest.fn(), warn: jest.fn() },
        document: { querySelector: () => null, getElementById: () => null },
        window: { dispatchEvent: jest.fn() },
        CustomEvent: class { constructor(type) { this.type = type; } }
    });
    for (const name of ['utils', 'DataCache', 'RoadWeatherMap', 'ConditionCards']) {
        const source = readFileSync(new URL(`../roads/${name}.js`, import.meta.url), 'utf8');
        vm.runInContext(source, context);
    }
    return { context, cache: vm.runInContext('roadWeatherDataCache', context) };
}

const payload = { segments: [], stations: [{ name: 'Station', basinFloor: true, lastUpdated: '2026-09-15T05:00:00Z' }], cameras: [], cameraDetections: [] };
const response = () => ({ ok: true, json: async () => payload });

describe('shared road weather data', () => {
    it('shares one station snapshot across map, card, and route startup paths', async () => {
        const fetch = jest.fn(async url => {
            if (url === '/api/road-weather') return response();
            if (url === '/api/traffic-events') return { ok: true, json: async () => ({ events: [] }) };
            throw new Error(`Unexpected request: ${url}`);
        });
        const { context } = browser(fetch);
        const map = vm.runInContext('new RoadWeatherMap("road-map")', context);
        map.renderWeatherStations = jest.fn();
        map.renderTrafficCameras = jest.fn();
        context.map = map;
        await vm.runInContext('Promise.all([RoadWeatherMap.prototype.loadRoadWeatherData.call(map), updateConditionCards(), routeDataCache.getData()])', context);
        expect(fetch.mock.calls.map(([url]) => url).sort()).toEqual(['/api/road-weather', '/api/traffic-events']);
        expect(map.renderTrafficCameras).toHaveBeenCalledWith(payload.cameras, payload.cameraDetections);
        expect(map.roadLayers.size).toBe(0);
    });

    it('coalesces pending requests and reuses their completed result', async () => {
        let complete;
        const fetch = jest.fn(() => new Promise(resolve => { complete = resolve; }));
        const { cache } = browser(fetch);
        const first = cache.getData();
        const second = cache.getData();
        expect(fetch).toHaveBeenCalledTimes(1);
        complete(response());
        expect(await first).toBe(payload);
        expect(await second).toBe(payload);
        // A reused answer is the same answer: it is not relabelled "cached" (#419).
        expect(await cache.getData()).toBe(payload);
        expect(fetch).toHaveBeenCalledTimes(1);
    });

    it('retries after a failed request instead of caching the failure', async () => {
        const fetch = jest.fn().mockResolvedValueOnce({ ok: false, status: 503 }).mockResolvedValueOnce(response());
        const { cache } = browser(fetch);
        await expect(cache.getData()).rejects.toThrow('503');
        await expect(cache.getData()).resolves.toBe(payload);
        expect(fetch).toHaveBeenCalledTimes(2);
    });

    it('refreshes data after its five-minute lifetime', async () => {
        const fetch = jest.fn().mockResolvedValue(response());
        const { cache } = browser(fetch);
        await cache.getData();
        cache.lastUpdated -= 300001;
        await cache.getData();
        expect(fetch).toHaveBeenCalledTimes(2);
    });

    it('asks again inside the five minutes when the page\'s timer says so, for every reader after', async () => {
        const newer = { ...payload, segments: [{ name: 'US-40 Through Roosevelt' }] };
        const fetch = jest.fn().mockResolvedValueOnce(response()).mockResolvedValueOnce({ ok: true, json: async () => newer });
        const { cache } = browser(fetch);
        await cache.getData();
        cache.lastUpdated -= 60001;
        await expect(cache.getData({ refresh: true })).resolves.toBe(newer);
        await expect(cache.getData()).resolves.toBe(newer);
        expect(fetch).toHaveBeenCalledTimes(2);
    });

    it('gives the page\'s two timers one answer: the map\'s and the corridor table\'s fire together', async () => {
        const fetch = jest.fn().mockResolvedValue(response());
        const { cache } = browser(fetch);
        await cache.getData();
        cache.lastUpdated -= 300000;
        await cache.getData({ refresh: true });
        // The second timer, a second later, with the first's answer already in.
        cache.lastUpdated -= 1000;
        await expect(cache.getData({ refresh: true })).resolves.toBe(payload);
        expect(fetch).toHaveBeenCalledTimes(2);
    });
});
