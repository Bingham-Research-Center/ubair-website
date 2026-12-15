import fs from 'node:fs/promises';
import { inspect } from 'node:util';
import { beforeEach, afterEach, describe, expect, it, jest } from '@jest/globals';

const fetch = jest.fn();
const memory = new Map();
jest.unstable_mockModule('node-fetch', () => ({ default: fetch }));
// node-cache's own rule: an entry lives `ttl` seconds, the store's default unless given, and
// a ttl of 0 never expires.
jest.unstable_mockModule('node-cache', () => ({ default: class {
    constructor({ stdTTL } = {}) { this.stdTTL = stdTTL; }
    get(key) {
        const hit = memory.get(key);
        return hit && (hit.until === 0 || Date.now() < hit.until) ? hit.value : undefined;
    }
    set(key, value, ttl = this.stdTTL) { memory.set(key, { value, until: ttl ? Date.now() + ttl * 1000 : 0 }); }
    del(key) { memory.delete(key); }
} }));
let service;
let FEED_FRESH_SECONDS;
const now = '2026-11-03T18:00:00.000Z';
const updated = '2026-11-03T15:00:00.000Z';

beforeEach(async () => {
    jest.resetModules();
    memory.clear();
    fetch.mockReset().mockResolvedValue({ ok: false, status: 503 });
    jest.useFakeTimers().setSystemTime(new Date(now));
    jest.spyOn(console, 'log').mockImplementation(() => {});
    jest.spyOn(console, 'error').mockImplementation(() => {});
    const { default: Service, FEED_FRESH_SECONDS: fresh } = await import('../trafficEventsService.js');
    FEED_FRESH_SECONDS = fresh;
    service = new Service();
    jest.spyOn(service, 'loadFromDiskCache').mockResolvedValue(null);
    jest.spyOn(service, 'saveToDiskCache').mockResolvedValue(undefined);
});
afterEach(() => { jest.restoreAllMocks(); jest.useRealTimers(); });

describe('traffic feed availability', () => {
    it.each(['fetchUDOTTrafficEvents', 'fetchUDOTAlerts'])('%s shares a successful refresh among concurrent callers', async method => {
        fetch.mockResolvedValue({ ok: true, json: async () => [] });
        expect(await Promise.all([service[method](), service[method](), service[method]()])).toEqual([[], [], []]);
        expect(fetch).toHaveBeenCalledTimes(1);
    });

    it.each(['fetchUDOTTrafficEvents', 'fetchUDOTAlerts'])('%s rejects an outage and a rate-limited retry without cache', async method => {
        await expect(service[method]()).rejects.toMatchObject({ statusCode: 503 });
        await expect(service[method]()).rejects.toMatchObject({ statusCode: 503 });
    });

    it.each([
        '/traffic-events', '/traffic-events/active', '/traffic-events/upcoming',
        '/traffic-events/type/:eventType', '/traffic-events/map', '/traffic-events/summary', '/alerts'
    ])('%s exposes unavailable instead of a successful empty feed', async path => {
        const { default: router, setTrafficEventsService } = await import('../routes/trafficEvents.js');
        setTrafficEventsService(service);
        const res = { status: jest.fn().mockReturnThis(), json: jest.fn() };
        await router.stack.find(layer => layer.route?.path === path).route.stack[0].handle(
            { query: {}, params: { eventType: 'closures' } }, res);
        expect(res.status).toHaveBeenCalledWith(503);
        expect(res.json).toHaveBeenCalledWith(expect.objectContaining({ success: false, status: 'unavailable' }));
        // The reason stays in the log: an error's text is not for the browser.
        expect(res.json.mock.calls[0][0]).not.toHaveProperty('message');
    });

    it.each(['fetchUDOTTrafficEvents', 'fetchUDOTAlerts'])('%s keeps the UDOT key out of a failed request\'s error and log', async method => {
        service.udotApiKey = 'SECRET123';
        fetch.mockImplementation(async url => { throw new Error(`request to ${url} failed, reason: connect ECONNREFUSED`); });
        const error = await service[method]().catch(thrown => thrown);
        expect(fetch.mock.calls[0][0]).toContain('key=SECRET123');
        expect(inspect([error, console.error.mock.calls], { depth: 6 })).toContain('ECONNREFUSED');
        expect(inspect([error, console.error.mock.calls], { depth: 6 })).not.toContain('SECRET123');
    });

    it.each([['fetchUDOTTrafficEvents', 'events'], ['fetchUDOTAlerts', 'alerts']])(
        '%s calls a read of a healthy feed available, not cached', async (method, feed) => {
            fetch.mockResolvedValue({ ok: true, json: async () => [] });
            expect(await service[method]()).toEqual([]);
            expect(service.feedStatus[feed]).toMatchObject({ status: 'available', feedUnavailable: false, lastUpdated: now });
            jest.setSystemTime(Date.parse(now) + 3 * 60000);
            expect(await service[method]()).toEqual([]);
            expect(service.feedStatus[feed]).toMatchObject({ status: 'available', feedUnavailable: false, lastUpdated: now });
            expect(fetch).toHaveBeenCalledTimes(1);
        });

    // What UDOT sends for one closure, in the fields each of the two feeds reads.
    const closure = {
        ID: 7, Id: 7, RoadwayName: 'US-40', Latitude: 40.3, Longitude: -109.99, County: 'Duchesne',
        Message: 'US-40 near Roosevelt closed.', Regions: ['Uintah County'], IsFullClosure: true,
        Reported: 1, LastUpdated: 1, StartDate: 1, StartTime: 1
    };
    const at = (minutes) => jest.setSystemTime(Date.parse(now) + minutes * 60000);
    const feeds = [['fetchUDOTTrafficEvents', 'events'], ['fetchUDOTAlerts', 'alerts']];

    it.each(feeds)('%s: every run of the job asks UDOT, and a page request neither asks nor postpones it', async (method, feed) => {
        fetch.mockResolvedValueOnce({ ok: true, json: async () => [] })
            .mockResolvedValueOnce({ ok: true, json: async () => [closure] });
        expect(await service[method]({ refresh: true })).toEqual([]);
        at(4.5);
        expect(await service[method]()).toEqual([]);
        expect(fetch).toHaveBeenCalledTimes(1);
        at(5);
        expect(await service[method]({ refresh: true })).toEqual([expect.objectContaining({ id: 7, cached: false })]);
        expect(fetch).toHaveBeenCalledTimes(2);
        at(5.2);
        expect(await service[method]()).toEqual([expect.objectContaining({ id: 7, cached: false })]);
        expect(service.feedStatus[feed]).toMatchObject({ status: 'available', feedUnavailable: false });
        expect(fetch).toHaveBeenCalledTimes(2);
    });

    it.each(feeds)('%s: a page request asks UDOT only once a run of the job has been missed', async method => {
        fetch.mockResolvedValue({ ok: true, json: async () => [] });
        expect(FEED_FRESH_SECONDS).toBeGreaterThan(5 * 60);
        await service[method]({ refresh: true });
        at(5.5);
        await service[method]();
        expect(fetch).toHaveBeenCalledTimes(1);
        at(FEED_FRESH_SECONDS / 60 + 0.5);
        await service[method]();
        expect(fetch).toHaveBeenCalledTimes(2);
    });

    it.each(feeds)('%s: a run that fails is not hidden by the list still in memory', async (method, feed) => {
        const row = { id: 1, message: 'US-40 near Roosevelt closed.', regions: ['Uintah County'], lastUpdated: updated };
        fetch.mockResolvedValueOnce({ ok: true, json: async () => [] });
        await service[method]({ refresh: true });
        service.loadFromDiskCache.mockImplementation(async () => [{ ...row, cached: true }]);
        at(5);
        expect(await service[method]({ refresh: true })).toEqual([{ ...row, cached: true }]);
        expect(service.feedStatus[feed]).toMatchObject({ status: 'cached', feedUnavailable: true, lastUpdated: updated });
        at(5.2);
        expect(await service[method]()).toEqual([{ ...row, cached: true }]);
        expect(service.feedStatus[feed]).toMatchObject({ status: 'cached', feedUnavailable: true });
    });

    it.each(feeds)('%s: asked twice inside a minute, the first answer stands', async (method, feed) => {
        fetch.mockResolvedValue({ ok: true, json: async () => [] });
        await service[method]({ refresh: true });
        at(0.5);
        expect(await service[method]({ refresh: true })).toEqual([]);
        expect(service.feedStatus[feed]).toMatchObject({ status: 'available', feedUnavailable: false });
        expect(fetch).toHaveBeenCalledTimes(1);
    });

    it('the five-minute job asks for both lists with refresh', async () => {
        const { default: BackgroundRefreshService } = await import('../backgroundRefresh.js');
        const alerts = jest.fn().mockResolvedValue([]);
        const events = jest.fn().mockResolvedValue([]);
        const background = {
            roadWeatherService: { fetchSnowPlows: jest.fn().mockResolvedValue([]) },
            trafficEventsService: { fetchUDOTAlerts: alerts, fetchUDOTTrafficEvents: events },
            stats: { lastRefresh: {}, refreshCount: { frequent: 0 }, errors: { frequent: 0 } }
        };
        await BackgroundRefreshService.prototype.refreshFrequentData.call(background);
        expect(alerts).toHaveBeenCalledWith({ refresh: true });
        expect(events).toHaveBeenCalledWith({ refresh: true });
        expect(background.stats).toMatchObject({ refreshCount: { frequent: 1 }, errors: { frequent: 0 } });
    });

    it.each([['fetchUDOTTrafficEvents', 'events'], ['fetchUDOTAlerts', 'alerts']])(
        '%s retains a marked last-good report on an outage', async (method, feed) => {
            const row = { id: 1, message: 'US-40 near Roosevelt closed.', regions: ['Uintah County'], lastUpdated: updated };
            service.loadFromDiskCache.mockImplementation(async (_key, age) => age === 86400000 ? [row] : null);
            expect(await service[method]()).toEqual([{ ...row, cached: true }]);
            expect(service.feedStatus[feed]).toMatchObject({ status: 'cached', feedUnavailable: true, lastUpdated: updated });
        });

    it('retains a three-hour-old empty disk snapshot for the outage fallback', async () => {
        service.loadFromDiskCache.mockRestore();
        jest.spyOn(fs, 'readFile').mockResolvedValue(JSON.stringify({ timestamp: Date.parse(updated), data: [] }));
        const unlink = jest.spyOn(fs, 'unlink').mockResolvedValue(undefined);
        expect(await service.fetchUDOTTrafficEvents()).toEqual([]);
        expect(service.feedStatus.events).toMatchObject({ status: 'cached', feedUnavailable: true, lastUpdated: updated });
        expect(unlink).not.toHaveBeenCalled();
    });
});
