import { beforeEach, afterEach, describe, expect, it, jest } from '@jest/globals';

// #543. On 7 Dec 2026 UDOT sent 207 of its 251 stations frozen at a time nearly five hours
// ahead of the clock. A time that far ahead is left out, but when the clock reached it each
// reading would have counted as current for 55 minutes.

const fetch = jest.fn();
jest.unstable_mockModule('node-fetch', () => ({ default: fetch }));

const MINUTE = 60 * 1000;
const HOUR = 60 * MINUTE;
const START = Date.parse('2026-12-07T19:40:00Z');
const FROZEN = Date.parse('2026-12-08T00:40:00Z');

const station = (Id, StationName, stampedAt, AirTemperature = '28.7') => ({
    Id, StationName, Latitude: 40.17, Longitude: -110.07, AirTemperature, SurfaceTemp: '34.3', LastUpdated: stampedAt / 1000
});
let feed;
const later = (ms) => jest.setSystemTime(Date.now() + ms);

let service;
/** UDOT is asked, as the timed job asks it, and the names of the stations then served. */
const served = async () => (await service.fetchUDOTWeatherStations({ refresh: true })).map((entry) => entry.name);

beforeEach(async () => {
    jest.resetModules();
    fetch.mockReset();
    fetch.mockImplementation(async () => ({ ok: true, json: async () => feed() }));
    jest.useFakeTimers({ now: START, doNotFake: [
        'nextTick', 'queueMicrotask', 'setImmediate', 'clearImmediate', 'setInterval', 'clearInterval',
        'setTimeout', 'clearTimeout', 'hrtime', 'performance'
    ] });
    jest.spyOn(console, 'error').mockImplementation(() => {});
    jest.spyOn(console, 'log').mockImplementation(() => {});
    service = new (await import('../roadWeatherService.js')).default({ getCachedResults: () => [] });
});

afterEach(() => {
    jest.useRealTimers();
    jest.restoreAllMocks();
});

describe('a station whose reading arrives stamped ahead of the clock', () => {
    it('is left out while its time is ahead, and a station with the right time is served', async () => {
        feed = () => [station(1, 'US-40 @ Myton', FROZEN), station(2, 'Monument Peak', Date.now() - 7 * MINUTE)];
        expect(await served()).toEqual(['Monument Peak']);
    });

    it('stays out when the clock reaches that time, while it sends the same reading', async () => {
        feed = () => [station(1, 'US-40 @ Myton', FROZEN), station(2, 'Monument Peak', Date.now() - 7 * MINUTE)];
        await served();
        // Ten minutes before the frozen time, at it, and 45 minutes after: the hour it would have shown.
        for (const at of [FROZEN - 10 * MINUTE, FROZEN, FROZEN + 45 * MINUTE]) {
            jest.setSystemTime(at);
            expect(await served()).toEqual(['Monument Peak']);
        }
    });

    it('stays out for a page reading the held copy, too', async () => {
        feed = () => [station(1, 'US-40 @ Myton', FROZEN)];
        await served();
        jest.setSystemTime(FROZEN);
        await served();
        later(MINUTE);
        expect(await service.fetchUDOTWeatherStations()).toEqual([]);
        expect(fetch).toHaveBeenCalledTimes(2);
    });

    it('comes back with the first reading that carries another time', async () => {
        let stamp = FROZEN;
        feed = () => [station(1, 'US-40 @ Myton', stamp)];
        expect(await served()).toEqual([]);
        later(HOUR);
        stamp = Date.now() - 5 * MINUTE;
        expect(await served()).toEqual(['US-40 @ Myton']);
    });

    it('is left out again if its next time is ahead as well', async () => {
        let stamp = FROZEN;
        feed = () => [station(1, 'SR-150 @ Bald Mountain Pass', stamp)];
        await served();
        later(HOUR);
        stamp = FROZEN + 10 * MINUTE;
        expect(await served()).toEqual([]);
        jest.setSystemTime(stamp);
        expect(await served()).toEqual([]);
    });

    it('does not hold a small clock error against a station', async () => {
        const stamp = START + 8 * MINUTE;
        feed = () => [station(1, 'US-40 @ Myton', stamp)];
        expect(await served()).toEqual(['US-40 @ Myton']);
        jest.setSystemTime(stamp + 20 * MINUTE);
        expect(await served()).toEqual(['US-40 @ Myton']);
    });
});
