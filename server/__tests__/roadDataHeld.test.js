import { beforeEach, afterEach, describe, expect, it, jest } from '@jest/globals';

// What a view of the roads page costs the box (#540). /api/road-weather built its answer for
// every request: 78 ms of the 83 ms one took on prod. One built answer is now served for 15 s.

const fetch = jest.fn();
jest.unstable_mockModule('node-fetch', () => ({ default: fetch }));

const START = Date.parse('2026-12-07T18:00:00Z');
const SECOND = 1000;
const updated = '2026-12-07T17:55:00.000Z';
const road = { id: 'road', name: 'US-40', coordinates: [[40.3, -110], [40.4, -110]], source: 'UDOT', cached: false,
    lastUpdated: updated, condition: { condition: 'gray', status: 'No Data' } };
const station = { id: 'station', name: 'US-40 @ Vernal', lat: 40.45, lng: -109.53, lastUpdated: updated };
const later = (ms) => jest.setSystemTime(Date.now() + ms);

let service;
let builds;
let handler;
let ROAD_DATA_HELD_SECONDS;

/** One request to /api/road-weather: the status sent and the body. */
const get = async () => {
    const response = { status: jest.fn().mockReturnThis(), json: jest.fn() };
    await handler({}, response);
    return { status: response.status.mock.calls[0]?.[0] ?? 200, body: response.json.mock.calls[0][0] };
};

beforeEach(async () => {
    jest.resetModules();
    fetch.mockReset();
    // The clock alone is made up.
    jest.useFakeTimers({ now: START, doNotFake: [
        'nextTick', 'queueMicrotask', 'setImmediate', 'clearImmediate', 'setInterval', 'clearInterval',
        'setTimeout', 'clearTimeout', 'hrtime', 'performance'
    ] });
    jest.spyOn(console, 'error').mockImplementation(() => {});
    jest.spyOn(console, 'log').mockImplementation(() => {});
    const module = await import('../roadWeatherService.js');
    ({ ROAD_DATA_HELD_SECONDS } = module);
    service = new module.default({ getCachedResults: () => [] });
    jest.spyOn(service, 'loadHRRRForecast').mockReturnValue(null);
    jest.spyOn(service, 'fetchUDOTRoadConditions').mockResolvedValue([road]);
    jest.spyOn(service, 'fetchUDOTCameras').mockResolvedValue([]);
    jest.spyOn(service, 'fetchUDOTWeatherStations').mockResolvedValue([station]);
    builds = jest.spyOn(service, 'getCompleteRoadData');
    const { default: router, setRoadWeatherService } = await import('../routes/roadWeather.js');
    setRoadWeatherService(service);
    handler = router.stack.find(layer => layer.route?.path === '/road-weather').route.stack[0].handle;
});

afterEach(() => {
    jest.useRealTimers();
    jest.restoreAllMocks();
});

describe('/api/road-weather and the answer it holds', () => {
    it('is held for 15 seconds', () => expect(ROAD_DATA_HELD_SECONDS).toBe(15));

    it('builds once for requests inside 15 seconds, and sends each the same answer', async () => {
        const first = await get();
        expect(first).toMatchObject({ status: 200, body: { status: 'available', totalRoads: 1, totalStations: 1 } });
        later(5 * SECOND);
        const second = await get();
        later(9.9 * SECOND);
        const third = await get();
        expect(builds).toHaveBeenCalledTimes(1);
        expect(second.body).toBe(first.body);
        expect(third.body).toBe(first.body);
    });

    it('builds again at 15 seconds, so a station that left the feed leaves the page then', async () => {
        await get();
        service.fetchUDOTWeatherStations.mockResolvedValue([]);
        later(14.9 * SECOND);
        expect((await get()).body.totalStations).toBe(1);
        later(0.1 * SECOND);
        expect((await get()).body.totalStations).toBe(0);
        expect(builds).toHaveBeenCalledTimes(2);
    });

    it('builds once for requests that arrive together', async () => {
        const answers = await Promise.all([get(), get(), get(), get(), get()]);
        expect(builds).toHaveBeenCalledTimes(1);
        expect(answers.every(answer => answer.status === 200 && answer.body === answers[0].body)).toBe(true);
    });

    it('counts the 15 seconds from the start of a build, not its end', async () => {
        let finish;
        service.fetchUDOTCameras.mockReturnValueOnce(new Promise(resolve => { finish = resolve; }));
        const slow = get();
        later(10 * SECOND);
        finish([]);
        await slow;
        later(4.9 * SECOND);
        await get();
        expect(builds).toHaveBeenCalledTimes(1);
        later(0.1 * SECOND);
        await get();
        expect(builds).toHaveBeenCalledTimes(2);
    });

    it('does not hold a failed build: all who waited get the 503, and the next request builds', async () => {
        builds.mockRejectedValueOnce(new Error('assembly failed'));
        const waited = await Promise.all([get(), get(), get()]);
        expect(waited.map(answer => answer.status)).toEqual([503, 503, 503]);
        expect(waited[0].body).toMatchObject({ status: 'unavailable', segments: [], stations: [], cameras: [] });
        expect(builds).toHaveBeenCalledTimes(1);
        expect(await get()).toMatchObject({ status: 200, body: { status: 'available' } });
        expect(builds).toHaveBeenCalledTimes(2);
    });

    it('holds an answer built while UDOT is down like any other', async () => {
        const feeds = ['fetchUDOTRoadConditions', 'fetchUDOTCameras', 'fetchUDOTWeatherStations'];
        feeds.forEach(feed => service[feed].mockRejectedValue(new Error('offline')));
        const down = await get();
        expect(down).toMatchObject({ status: 200, body: { status: 'unavailable', segments: [] } });

        service.fetchUDOTRoadConditions.mockResolvedValue([road]);
        later(14.9 * SECOND);
        expect((await get()).body).toBe(down.body);
        later(0.1 * SECOND);
        expect((await get()).body.status).toBe('available');
        expect(builds).toHaveBeenCalledTimes(2);
    });
});
