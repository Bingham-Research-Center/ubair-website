import { beforeEach, afterEach, describe, expect, it, jest } from '@jest/globals';

// Who asks UDOT (#479). The six road feeds were cache-first, and the timed jobs called them the
// way a page does: a run inside the cache's lifetime asked UDOT nothing, and the first page
// request after it lapsed was the one that asked. Plows were kept 60 s against a five-minute
// job, so most plow requests to UDOT were set off by a page view.

const fetch = jest.fn();
jest.unstable_mockModule('node-fetch', () => ({ default: fetch }));

const START = Date.parse('2026-12-05T18:00:00Z');
const SECOND = 1000;
const MINUTE = 60 * SECOND;
const FEEDS = {
    fetchUDOTRoadConditions: 'roadconditions', fetchUDOTCameras: 'cameras', fetchUDOTWeatherStations: 'weatherstations',
    fetchSnowPlows: 'servicevehicles', fetchMountainPasses: 'mountainpasses', fetchUDOTRestAreas: 'restareas'
};
const METHODS = Object.keys(FEEDS);

// One record with the fields every feed's reader looks for, heard from a minute before it is sent.
const record = () => ({
    Id: 1, Name: 'Indian Canyon', Location: 'US-191 @ Indian Canyon', StationName: 'US-191 @ Indian Canyon',
    RoadwayName: 'US-40', Roadway: 'US-191', Owner: 'UDOT', Bearing: '90', EncodedPolyline: '_||tF~vkbT_pR~oR',
    Latitude: 40.45, Longitude: -109.53, LastUpdated: (Date.now() - MINUTE) / 1000,
    RoadCondition: 'Dry', WeatherCondition: 'Fair', Restriction: '', SurfaceStatus: 'Dry', AirTemperature: '31.0', Views: []
});
const answering = () => fetch.mockImplementation(async () => ({ ok: true, json: async () => [record()] }));
const down = () => fetch.mockImplementation(async () => { throw new Error('offline'); });
/** How often each feed was asked, by the name in UDOT's address. */
const asked = () => fetch.mock.calls.reduce((counts, [url]) => {
    const feed = /get\/(\w+)/.exec(url)[1];
    return { ...counts, [feed]: (counts[feed] ?? 0) + 1 };
}, {});
const later = (ms) => jest.setSystemTime(Date.now() + ms);

let service;
let HELD_SECONDS;
let RETRY_SECONDS;

beforeEach(async () => {
    jest.resetModules();
    fetch.mockReset();
    // The clock alone is made up: the held copies and the plows' ages both read it.
    jest.useFakeTimers({ now: START, doNotFake: [
        'nextTick', 'queueMicrotask', 'setImmediate', 'clearImmediate', 'setInterval', 'clearInterval',
        'setTimeout', 'clearTimeout', 'hrtime', 'performance'
    ] });
    jest.spyOn(console, 'error').mockImplementation(() => {});
    jest.spyOn(console, 'log').mockImplementation(() => {});
    const module = await import('../roadWeatherService.js');
    ({ HELD_SECONDS, RETRY_SECONDS } = module);
    service = new module.default({ getCachedResults: () => [] });
    jest.spyOn(service, 'loadHRRRForecast').mockReturnValue(null);
});

afterEach(() => {
    jest.useRealTimers();
    jest.restoreAllMocks();
});

describe('a page request and the held copy', () => {
    it.each(METHODS)('%s reads the copy that is held, and only the job\'s call asks UDOT again', async method => {
        answering();
        await service[method]({ refresh: true });
        await service[method]();
        await service[method]();
        expect(asked()).toEqual({ [FEEDS[method]]: 1 });
        await service[method]({ refresh: true });
        expect(asked()).toEqual({ [FEEDS[method]]: 2 });
    });

    it.each([
        ['fetchUDOTRoadConditions', 'essential'], ['fetchSnowPlows', 'frequent'], ['fetchMountainPasses', 'infrequent']
    ])('%s is held a minute past its job\'s interval, and no longer', async (method, job) => {
        answering();
        await service[method]({ refresh: true });
        later((HELD_SECONDS[job] - 1) * SECOND);
        await service[method]();
        expect(fetch).toHaveBeenCalledTimes(1);
        later(2 * SECOND);
        await service[method]();
        expect(fetch).toHaveBeenCalledTimes(2);
    });

    it('asks once when nothing is held and several requests arrive together', async () => {
        answering();
        const answers = await Promise.all([
            service.fetchUDOTWeatherStations(), service.fetchUDOTWeatherStations(), service.getCompleteRoadData()
        ]);
        expect(answers[0]).toEqual(answers[1]);
        expect(answers[2].stations).toHaveLength(1);
        expect(asked()).toEqual({ roadconditions: 1, cameras: 1, weatherstations: 1 });
    });

    it('does not ask a UDOT that is down once for every page view', async () => {
        down();
        await expect(service.fetchUDOTRoadConditions()).rejects.toThrow('offline');
        later(20 * SECOND);
        await expect(service.fetchUDOTRoadConditions()).rejects.toThrow('asked under a minute ago');
        expect((await service.getCompleteRoadData()).sources.roads.status).toBe('unavailable');
        expect(asked().roadconditions).toBe(1);

        later(RETRY_SECONDS * SECOND);
        await expect(service.fetchUDOTRoadConditions()).rejects.toThrow('offline');
        expect(asked().roadconditions).toBe(2);
        // The job is not held back: its run is the request.
        await expect(service.fetchUDOTRoadConditions({ refresh: true })).rejects.toThrow('offline');
        expect(asked().roadconditions).toBe(3);
    });

    it('keeps the held copy for pages when a run fails, until the copy lapses', async () => {
        answering();
        const first = await service.fetchUDOTRoadConditions({ refresh: true });
        later(5 * MINUTE);
        down();
        await expect(service.fetchUDOTRoadConditions({ refresh: true })).rejects.toThrow('offline');
        expect(await service.fetchUDOTRoadConditions()).toEqual(first);
        expect(fetch).toHaveBeenCalledTimes(2);

        later(2 * MINUTE);
        await expect(service.fetchUDOTRoadConditions()).rejects.toThrow('offline');
        expect((await service.getCompleteRoadData()).status).toBe('unavailable');
    });
});

describe('a feed that cannot be reached', () => {
    it.each([
        ['fetchSnowPlows', '/road-weather/snow-plows'], ['fetchMountainPasses', '/road-weather/mountain-passes'],
        ['fetchUDOTRestAreas', '/road-weather/rest-areas']
    ])('%s fails, and its route says so: no answer is not an empty list', async (method, path) => {
        down();
        await expect(service[method]({ refresh: true })).rejects.toThrow('offline');

        const { default: router, setRoadWeatherService } = await import('../routes/roadWeather.js');
        setRoadWeatherService(service);
        const response = { status: jest.fn().mockReturnThis(), json: jest.fn() };
        await router.stack.find(layer => layer.route?.path === path).route.stack[0].handle({}, response);
        expect(response.status).toHaveBeenCalledWith(500);
        expect(response.json.mock.calls[0][0]).toMatchObject({ success: false });
        expect(Object.values(response.json.mock.calls[0][0])).not.toContainEqual([]);
    });

    it('does not hold a failure as if it were an answer', async () => {
        down();
        await expect(service.fetchSnowPlows({ refresh: true })).rejects.toThrow('offline');
        answering();
        expect(await service.fetchSnowPlows({ refresh: true })).toHaveLength(1);
    });
});

describe('a plow in a held list', () => {
    it('says how long ago it was heard from at the time of asking', async () => {
        answering();
        const [fresh] = await service.fetchSnowPlows({ refresh: true });
        expect(fresh).toMatchObject({ lastUpdateMinutesAgo: 1, status: 'active', isActive: true, bearing: 'East (90°)' });

        later(5 * MINUTE);
        const [held] = await service.fetchSnowPlows();
        expect(held).toMatchObject({ lastUpdateMinutesAgo: 6, status: 'recent', isActive: true, lastUpdated: fresh.lastUpdated });
        expect(fetch).toHaveBeenCalledTimes(1);
    });
});

describe('the timed jobs', () => {
    /** The minutes of the hour a cron line names: "*\/5" or a list. */
    const minutesOf = (cron) => {
        const field = cron.split(' ')[0];
        const every = /^\*\/(\d+)$/.exec(field);
        return every ? Array.from({ length: 60 / every[1] }, (_, index) => index * every[1]) : field.split(',').map(Number);
    };
    const longestWaitSeconds = (cron) => {
        const minutes = minutesOf(cron);
        return 60 * Math.max(...minutes.map((minute, index) => (minutes[(index + 1) % minutes.length] - minute + 60) % 60 || 60));
    };
    const jobs = (roadWeatherService) => ({
        roadWeatherService,
        trafficEventsService: { fetchUDOTAlerts: jest.fn(async () => []), fetchUDOTTrafficEvents: jest.fn(async () => []) },
        cameraAnalysisScheduler: { updateCameraList: jest.fn() },
        stats: {
            lastRefresh: {}, refreshCount: { essential: 0, frequent: 0, infrequent: 0 },
            errors: { essential: 0, frequent: 0, infrequent: 0 }
        }
    });

    it('ask UDOT outright on every run', async () => {
        const { default: BackgroundRefreshService } = await import('../backgroundRefresh.js');
        METHODS.forEach(method => jest.spyOn(service, method).mockResolvedValue([]));
        const background = jobs(service);
        for (const run of ['refreshEssentialData', 'refreshFrequentData', 'refreshInfrequentData']) {
            await BackgroundRefreshService.prototype[run].call(background);
        }
        METHODS.forEach(method => expect(service[method]).toHaveBeenCalledWith({ refresh: true }));
        expect(background.trafficEventsService.fetchUDOTAlerts).toHaveBeenCalledWith({ refresh: true });
        expect(background.trafficEventsService.fetchUDOTTrafficEvents).toHaveBeenCalledWith({ refresh: true });
        expect(background.stats.errors).toEqual({ essential: 0, frequent: 0, infrequent: 0 });
    });

    it('run often enough that every copy outlasts the wait for the next run by a minute', async () => {
        const { REFRESH_CRON, INFREQUENT_JITTER_SECONDS } = await import('../backgroundRefresh.js');
        const { FEED_FRESH_SECONDS } = await import('../trafficEventsService.js');
        expect(longestWaitSeconds(REFRESH_CRON.essential)).toBe(300);
        expect(HELD_SECONDS.essential - longestWaitSeconds(REFRESH_CRON.essential)).toBeGreaterThanOrEqual(60);
        expect(HELD_SECONDS.frequent - longestWaitSeconds(REFRESH_CRON.frequent)).toBeGreaterThanOrEqual(60);
        expect(FEED_FRESH_SECONDS - longestWaitSeconds(REFRESH_CRON.frequent)).toBeGreaterThanOrEqual(60);
        expect(HELD_SECONDS.infrequent - longestWaitSeconds(REFRESH_CRON.infrequent) - INFREQUENT_JITTER_SECONDS)
            .toBeGreaterThanOrEqual(60);
    });

    it('are the only callers of UDOT through an hour of page views every 20 seconds', async () => {
        const { default: BackgroundRefreshService, REFRESH_CRON } = await import('../backgroundRefresh.js');
        answering();
        const background = jobs(service);
        const run = name => BackgroundRefreshService.prototype[name].call(background);
        const runs = {
            refreshEssentialData: minutesOf(REFRESH_CRON.essential),
            refreshFrequentData: minutesOf(REFRESH_CRON.frequent),
            refreshInfrequentData: minutesOf(REFRESH_CRON.infrequent)
        };
        // What one view of /roads and of the homepage asks the server for.
        const pageView = () => Promise.all([
            service.getCompleteRoadData(), service.fetchUDOTWeatherStations(), service.fetchSnowPlows(),
            service.fetchMountainPasses(), service.fetchUDOTRestAreas(), service.fetchUDOTRoadConditions()
        ]);

        // As the server starts: every job once, then the page views and the schedule.
        for (const name of Object.keys(runs)) await run(name);
        const atStart = fetch.mock.calls.length;
        let fromPages = 0;
        for (let second = 20; second <= 3600; second += 20) {
            jest.setSystemTime(START + second * SECOND);
            if (second % 60 === 0) {
                for (const [name, minutes] of Object.entries(runs)) {
                    if (minutes.includes((second / 60) % 60)) await run(name);
                }
            }
            const before = fetch.mock.calls.length;
            const view = await pageView();
            fromPages += fetch.mock.calls.length - before;
            expect(view[0].status).toBe('available');
        }

        expect(fromPages).toBe(0);
        expect(atStart).toBe(6);
        // 12 essential runs of 3 feeds, 12 plow runs, 4 infrequent runs of 2.
        expect(fetch.mock.calls.length - atStart).toBe(12 * 3 + 12 + 4 * 2);
        // With the two traffic feeds the frequent run also asks for: the rate the status email states.
        expect(BackgroundRefreshService.prototype.calculateApiCallRate()).toBeCloseTo((56 + 24) / 60, 10);
    });
});
