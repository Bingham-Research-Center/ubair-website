import { readdirSync, readFileSync } from 'node:fs';
import { beforeEach, afterEach, describe, expect, it, jest } from '@jest/globals';

// #540, fix 5. /api/road-weather/openmeteo/:lat/:lon sent whatever the address held on to
// Open-Meteo, kept each answer 5 minutes under those exact numbers, and a road click asked
// about the spot pressed, so no two readers shared an answer and anyone could spend the
// site's allowance. It now answers for the roads page's own places and no others.

const fetch = jest.fn();
jest.unstable_mockModule('node-fetch', () => ({ default: fetch }));

const START = Date.parse('2026-12-08T18:00:00Z');
const MINUTE = 60 * 1000;
const updated = '2026-12-08T17:55:00.000Z';
// A stretch of three points: its own point is the second.
const road = { id: 'road', name: 'US-40 Through Roosevelt', coordinates: [[40.28, -110.05], [40.2994, -109.9887], [40.31, -109.93]],
    source: 'UDOT', cached: false, lastUpdated: updated, condition: { condition: 'gray', status: 'No Data' } };
const camera = { id: 'camera', name: 'US-40 @ Vernal', lat: 40.45561, lng: -109.52871, lastUpdated: updated };
const stretchPoint = ['40.2994', '-109.9887'];
const cameraPoint = ['40.45561', '-109.52871'];
const later = (ms) => jest.setSystemTime(Date.now() + ms);

// Open-Meteo's answer, cut down to what the page reads.
const answered = { ok: true, status: 200, json: async () => ({
    current: { temperature_2m: -4, relative_humidity_2m: 80, precipitation: 0, snowfall: 0, visibility: 9000, wind_speed_10m: 12, wind_direction_10m: 270 } }) };
const asked = () => fetch.mock.calls.map(([url]) => url);

let service;
let handler;
let OPEN_METEO_HELD_SECONDS;
let OPEN_METEO_CURRENT;
let BASIN_SUMMARY_POINT;
let middleOf;

/** One request for readings: the status sent and the body. */
const get = async (lat, lon) => {
    const response = { status: jest.fn().mockReturnThis(), json: jest.fn() };
    await handler({ params: { lat, lon } }, response);
    return { status: response.status.mock.calls[0]?.[0] ?? 200, body: response.json.mock.calls[0][0] };
};

beforeEach(async () => {
    jest.resetModules();
    fetch.mockReset();
    fetch.mockResolvedValue(answered);
    // The clock alone is made up.
    jest.useFakeTimers({ now: START, doNotFake: [
        'nextTick', 'queueMicrotask', 'setImmediate', 'clearImmediate', 'setInterval', 'clearInterval',
        'setTimeout', 'clearTimeout', 'hrtime', 'performance'
    ] });
    jest.spyOn(console, 'error').mockImplementation(() => {});
    jest.spyOn(console, 'log').mockImplementation(() => {});
    const module = await import('../roadWeatherService.js');
    ({ OPEN_METEO_HELD_SECONDS, OPEN_METEO_CURRENT, BASIN_SUMMARY_POINT, middleOf } = module);
    service = new module.default({ getCachedResults: () => [] });
    jest.spyOn(service, 'loadHRRRForecast').mockReturnValue(null);
    jest.spyOn(service, 'fetchUDOTRoadConditions').mockResolvedValue([road]);
    jest.spyOn(service, 'fetchUDOTCameras').mockResolvedValue([camera]);
    jest.spyOn(service, 'fetchUDOTWeatherStations').mockResolvedValue([]);
    const { default: router, setRoadWeatherService } = await import('../routes/roadWeather.js');
    setRoadWeatherService(service);
    handler = router.stack.find(layer => layer.route?.path === '/road-weather/openmeteo/:lat/:lon').route.stack[0].handle;
});

afterEach(() => {
    jest.useRealTimers();
    jest.restoreAllMocks();
});

describe('readings from Open-Meteo', () => {
    it('are given for a stretch\'s own point, a camera and the summary cards\' point', async () => {
        for (const [lat, lon] of [stretchPoint, cameraPoint, BASIN_SUMMARY_POINT.map(String)]) {
            expect(await get(lat, lon)).toMatchObject({ status: 200, body: { current: { temperature: -4, visibility: 9000, windSpeed: 12 } } });
        }
        expect(asked()).toEqual([
            expect.stringContaining('latitude=40.299&longitude=-109.989&'),
            expect.stringContaining('latitude=40.456&longitude=-109.529&'),
            expect.stringContaining('latitude=40.303&longitude=-109.700&'),
        ]);
    });

    it('are the page\'s places and no more: one for each stretch and camera, and the summary\'s', async () => {
        expect([...await service.readingPlaces()].sort()).toEqual(['40.299,-109.989', '40.303,-109.700', '40.456,-109.529']);
    });

    it('take a stretch\'s own point to be the middle of UDOT\'s line, where its forecast is read', () => {
        expect(middleOf(road.coordinates)).toBe(road.coordinates[1]);
        expect(middleOf([[40.1, -110.1], [40.2, -110.2]])).toEqual([40.2, -110.2]);
        expect(middleOf([])).toBeNull();
        expect(middleOf(undefined)).toBeNull();
    });

    it.each([
        ['a spot pressed on the stretch', '40.2871', '-110.0123'],
        ['an end of the stretch', '40.28', '-110.05'],
        ['200 m from the camera', '40.4574', '-109.52871'],
        ['a town with no camera', '40.1633', '-110.4026'],
        ['London', '51.5', '-0.12'],
    ])('are refused for any other place, and Open-Meteo is not asked: %s', async (_place, lat, lon) => {
        expect(await get(lat, lon)).toEqual({ status: 404, body: { error: 'Not a place the roads page shows' } });
        expect(fetch).not.toHaveBeenCalled();
    });

    it.each([
        ['40.3033abc', '-109.7'], ['4e1', '-109.7'], ['NaN', '-109.7'], ['Infinity', '-109.7'], ['0x28', '-109.7'],
        ['40.3033&hourly=temperature_2m', '-109.7'], ['40.3033', '-109.7,-110'], ['40.3033', '-109.7\n'],
        [' 40.3033', '-109.7'], ['40.3033', ''], ['40.', '-109.7'], ['40.3033', '--109.7'], [undefined, '-109.7'],
    ])('are refused for an address that is not two plain numbers: %j, %j', async (lat, lon) => {
        expect(await get(lat, lon)).toEqual({ status: 400, body: { error: 'Latitude and longitude must be plain numbers' } });
        expect(fetch).not.toHaveBeenCalled();
    });

    it('never send the address\'s own text to Open-Meteo: the place this box holds goes', async () => {
        // The camera again, written to eleven decimal places.
        expect((await get('40.45561000001', '-109.52871')).status).toBe(200);
        expect(asked()).toEqual([expect.stringContaining('latitude=40.456&longitude=-109.529&')]);
        expect(asked()[0]).not.toContain('40.45561');
    });

    it('ask for ten variables or fewer, so Open-Meteo counts each request as one call', async () => {
        // Open-Meteo counts a request for more than 10 variables as more than one call (15 as
        // 1.5). With 13, as it was, the day's ceiling could be counted a third higher.
        await get(...cameraPoint);
        const query = new URL(asked()[0]).searchParams;
        const variables = ['current', 'hourly', 'daily', 'minutely_15'].flatMap((list) => (query.get(list) ?? '').split(',').filter(Boolean));
        expect(variables).toEqual([...OPEN_METEO_CURRENT]);
        expect(variables.length).toBeLessThanOrEqual(10);
        expect(new Set(variables).size).toBe(variables.length);
    });

    it('are held for 40 minutes, whoever asks (JRL 2026-12-18)', async () => {
        expect(OPEN_METEO_HELD_SECONDS).toBe(2400);
        const first = await get(...cameraPoint);
        later(5 * MINUTE);
        await get(...cameraPoint);
        later(34.9 * MINUTE);
        expect((await get(...cameraPoint)).body).toEqual(first.body);
        expect(fetch).toHaveBeenCalledTimes(1);
        later(0.2 * MINUTE);
        await get(...cameraPoint);
        expect(fetch).toHaveBeenCalledTimes(2);
    });

    it('ask about a place 36 times in a day at most, however often it is asked for', async () => {
        for (let minute = 0; minute < 24 * 60; minute++) {
            await get(...cameraPoint);
            later(MINUTE);
        }
        expect(fetch).toHaveBeenCalledTimes(36);
    });

    it('join a request already on its way to the same place', async () => {
        await get(...stretchPoint);
        fetch.mockClear();
        let answer;
        fetch.mockImplementation(() => new Promise((resolve) => { answer = () => resolve(answered); }));
        const three = [get(...cameraPoint), get(...cameraPoint), get(...cameraPoint)];
        await new Promise((resolve) => setImmediate(resolve));
        expect(fetch).toHaveBeenCalledTimes(1);
        answer();
        const answers = await Promise.all(three);
        expect(answers.map(({ status }) => status)).toEqual([200, 200, 200]);
        expect(answers[1].body).toBe(answers[0].body);
        expect(answers[2].body).toBe(answers[0].body);
        expect(fetch).toHaveBeenCalledTimes(1);
    });

    it('say nothing when Open-Meteo fails, and do not ask about that place again for 40 minutes', async () => {
        fetch.mockRejectedValue(new Error('offline'));
        expect(await get(...cameraPoint)).toEqual({ status: 200, body: null });
        fetch.mockResolvedValue(answered);
        later(39.9 * MINUTE);
        expect(await get(...cameraPoint)).toEqual({ status: 200, body: null });
        expect(fetch).toHaveBeenCalledTimes(1);
        // Another place is its own question.
        expect((await get(...stretchPoint)).body.current.temperature).toBe(-4);
        expect(fetch).toHaveBeenCalledTimes(2);
        later(0.2 * MINUTE);
        expect((await get(...cameraPoint)).body.current.temperature).toBe(-4);
        expect(fetch).toHaveBeenCalledTimes(3);
    });

    it('make no more calls than there are places while Open-Meteo refuses every one', async () => {
        fetch.mockResolvedValue({ ok: false, status: 429, json: async () => ({ error: true, reason: 'Daily API request limit exceeded' }) });
        const places = [stretchPoint, cameraPoint, BASIN_SUMMARY_POINT.map(String)];
        for (let minute = 0; minute < 40; minute++) {
            for (const [lat, lon] of places) expect(await get(lat, lon)).toEqual({ status: 200, body: null });
            later(0.99 * MINUTE);
        }
        expect(fetch).toHaveBeenCalledTimes(3);
    });

    it('make no more calls than there are places, however many addresses are tried', async () => {
        // 500 addresses across the Basin, then the page's three places 20 times over.
        for (let index = 0; index < 500; index++) {
            const { status } = await get((39.6 + index * 0.0027).toFixed(4), (-111.4 + index * 0.0051).toFixed(4));
            expect(status).toBe(404);
        }
        expect(fetch).not.toHaveBeenCalled();
        for (let round = 0; round < 20; round++) {
            for (const [lat, lon] of [stretchPoint, cameraPoint, BASIN_SUMMARY_POINT.map(String)]) await get(lat, lon);
        }
        expect(fetch).toHaveBeenCalledTimes(3);
    });

    it('read the places from the road answer last built, and build none of their own', async () => {
        const builds = jest.spyOn(service, 'getCompleteRoadData');
        await get(...cameraPoint);
        later(10 * MINUTE);
        await get(...stretchPoint);
        expect(builds).toHaveBeenCalledTimes(1);
    });

    it('are still given for the summary cards\' point when no road answer can be built', async () => {
        jest.spyOn(service, 'getCompleteRoadData').mockRejectedValue(new Error('no road answer'));
        expect((await get(...BASIN_SUMMARY_POINT.map(String))).status).toBe(200);
        expect((await get(...cameraPoint)).status).toBe(404);
        expect(fetch).toHaveBeenCalledTimes(1);
    });

    it('are asked for by the summary cards at the place this box holds for them', () => {
        const cards = readFileSync(new URL('../../public/js/roads/ConditionCards.js', import.meta.url), 'utf8');
        expect(cards).toContain(`fetch('/api/road-weather/openmeteo/${BASIN_SUMMARY_POINT[0]}/${BASIN_SUMMARY_POINT[1]}')`);
    });
});

describe('coordinates in an address', () => {
    const routes = new URL('../routes/', import.meta.url);
    const paths = readdirSync(routes).filter((file) => file.endsWith('.js')).flatMap((file) => (
        [...readFileSync(new URL(file, routes), 'utf8').matchAll(/router\.(?:get|post|put|delete)\(\s*'([^']+)'/g)].map((match) => match[1])));

    it('are taken by the readings route alone', () => {
        expect(paths.length).toBeGreaterThan(20);
        expect(paths.filter((path) => /:(lat|lon|lng)/i.test(path))).toEqual(['/road-weather/openmeteo/:lat/:lon']);
    });

    it('are not taken by fire weather: the route no page called is gone', async () => {
        const { default: router } = await import('../routes/fireWeather.js');
        expect(router.stack.map((layer) => layer.route?.path).filter(Boolean))
            .toEqual(['/fire-weather', '/fire-weather/alerts', '/fire-weather/hotspots']);
    });
});
