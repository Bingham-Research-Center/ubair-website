import { inspect } from 'node:util';
import { beforeEach, afterEach, describe, expect, it, jest } from '@jest/globals';

const fetch = jest.fn();
jest.unstable_mockModule('node-fetch', () => ({ default: fetch }));
let service;
let RoadWeatherService;

beforeEach(async () => {
    jest.resetModules();
    fetch.mockReset();
    jest.spyOn(console, 'error').mockImplementation(() => {});
    ({ default: RoadWeatherService } = await import('../roadWeatherService.js'));
    service = new RoadWeatherService({ getCachedResults: () => [] });
    jest.spyOn(service, 'loadHRRRForecast').mockReturnValue(null);
});

afterEach(() => jest.restoreAllMocks());

const updated = '2026-09-29T12:00:00.000Z';
const road = { id: 'real-road', name: 'US-40', coordinates: [[40.3, -110], [40.4, -110]],
    source: 'UDOT', cached: false, lastUpdated: updated, condition: { condition: 'gray', status: 'No Data' } };

function otherFeeds() {
    jest.spyOn(service, 'fetchUDOTCameras').mockResolvedValue([{ id: 'camera', lastUpdated: updated }]);
    jest.spyOn(service, 'fetchUDOTWeatherStations').mockResolvedValue([{ id: 'station', lastUpdated: updated }]);
}

describe('road weather availability', () => {
    it('updates station evidence during a camera outage without replacing the queue', async () => {
        const { default: BackgroundRefreshService } = await import('../backgroundRefresh.js');
        const cameras = [{ id: 'existing-camera' }];
        const stations = [{ id: 'station', surfaceTemp: 28, surfaceStatus: 'Wet' }];
        jest.spyOn(service, 'fetchUDOTRoadConditions').mockResolvedValue([]);
        jest.spyOn(service, 'fetchUDOTCameras').mockRejectedValue(new Error('offline'));
        jest.spyOn(service, 'fetchUDOTWeatherStations').mockResolvedValue(stations);
        const scheduler = { cameraQueue: cameras, currentBatch: 2, weatherStations: [{ surfaceTemp: 50 }],
            updateCameraList: jest.fn(function(queue, readings) { this.cameraQueue = queue; this.weatherStations = readings; }) };
        await BackgroundRefreshService.prototype.refreshEssentialData.call({ roadWeatherService: service,
            cameraAnalysisScheduler: scheduler,
            stats: { errors: { essential: 0 }, lastRefresh: {}, refreshCount: { essential: 0 } } });
        expect(scheduler.weatherStations).toBe(stations);
        expect(scheduler.cameraQueue).toBe(cameras);
        expect(scheduler.currentBatch).toBe(2);
    });

    it('keeps the previous station readings when only the station fetch fails (#157)', async () => {
        const { default: BackgroundRefreshService } = await import('../backgroundRefresh.js');
        const cameras = [{ id: 'camera', lastUpdated: updated }];
        const previous = [{ id: 'station', surfaceTemp: 28, surfaceStatus: 'Wet' }];
        jest.spyOn(service, 'fetchUDOTRoadConditions').mockResolvedValue([]);
        jest.spyOn(service, 'fetchUDOTCameras').mockResolvedValue(cameras);
        jest.spyOn(service, 'fetchUDOTWeatherStations').mockRejectedValue(new Error('offline'));
        const scheduler = { cameraQueue: [], weatherStations: previous,
            updateCameraList: jest.fn(function(queue, readings) { this.cameraQueue = queue; this.weatherStations = readings; }) };
        await BackgroundRefreshService.prototype.refreshEssentialData.call({ roadWeatherService: service,
            cameraAnalysisScheduler: scheduler,
            stats: { errors: { essential: 0 }, lastRefresh: {}, refreshCount: { essential: 0 } } });
        expect(scheduler.updateCameraList).toHaveBeenCalledWith(cameras, previous);
        expect(scheduler.weatherStations).toBe(previous);
    });

    it('keeps successful camera refreshes when the background road fetch fails', async () => {
        const { default: BackgroundRefreshService } = await import('../backgroundRefresh.js');
        otherFeeds();
        jest.spyOn(service, 'fetchUDOTRoadConditions').mockRejectedValue(new Error('offline'));
        const background = { roadWeatherService: service,
            cameraAnalysisScheduler: { updateCameraList: jest.fn() },
            stats: { errors: { essential: 0 }, lastRefresh: {}, refreshCount: { essential: 0 } } };
        await BackgroundRefreshService.prototype.refreshEssentialData.call(background);
        expect(background.cameraAnalysisScheduler.updateCameraList).toHaveBeenCalledWith(
            [{ id: 'camera', lastUpdated: updated }], [{ id: 'station', lastUpdated: updated }]);
        expect(background.stats.errors.essential).toBe(1);
    });
    it.each(['fetchUDOTRoadConditions', 'fetchUDOTCameras', 'fetchUDOTWeatherStations'])(
        '%s reports HTTP and network failures instead of empty success', async method => {
            fetch.mockResolvedValueOnce({ ok: false, status: 503 }).mockRejectedValueOnce(new Error('offline'));
            await expect(service[method]()).rejects.toThrow('503');
            // The next run of the job: a page request this soon does not ask UDOT again (#479).
            await expect(service[method]({ refresh: true })).rejects.toThrow('offline');
        }
    );

    it.each(['failure', 'empty'])('preserves other feeds on road %s and never fabricates roads', async mode => {
        otherFeeds();
        const roads = jest.spyOn(service, 'fetchUDOTRoadConditions');
        if (mode === 'failure') roads.mockRejectedValue(new Error('offline'));
        else roads.mockResolvedValue([]);
        // Even a real forecast must not fill an unavailable observed road layer.
        service.loadHRRRForecast.mockReturnValue({ init_time: updated });
        const data = await service.getCompleteRoadData();
        expect(data).toMatchObject({ status: 'unavailable', lastUpdated: null, segments: [],
            cameras: [{ id: 'camera' }], stations: [{ id: 'station' }], sources: { roads: { status: 'unavailable' } } });
    });

    it('draws only the roads UDOT reports, even with a forecast loaded', async () => {
        // A hand-drawn "SR-121 (Vernal to Manila)" once ran north-east from Vernal where no road goes.
        otherFeeds();
        jest.spyOn(service, 'fetchUDOTRoadConditions').mockResolvedValue([road]);
        service.loadHRRRForecast.mockReturnValue({ init_time: updated, points: [] });
        const data = await service.getCompleteRoadData();
        expect(data.segments.map(segment => segment.id)).toEqual(['udot-real-road']);
        expect(data.totalRoads).toBe(1);
    });

    it('keeps the original road timestamp after a failed refresh', async () => {
        otherFeeds();
        jest.spyOn(service, 'fetchUDOTRoadConditions').mockResolvedValueOnce([road]).mockRejectedValueOnce(new Error('offline'));
        const first = await service.getCompleteRoadData();
        expect(first).toMatchObject({ status: 'available', lastUpdated: updated });
        expect(first.segments[0]).toMatchObject({ source: 'UDOT', cached: false, lastUpdated: updated });
        expect(await service.getCompleteRoadData()).toMatchObject({ status: 'unavailable', lastUpdated: updated, segments: [] });
    });

    it('does not lose roads when the camera or station feed fails', async () => {
        jest.spyOn(service, 'fetchUDOTRoadConditions').mockResolvedValue([{ ...road, cached: true }]);
        jest.spyOn(service, 'fetchUDOTCameras').mockRejectedValue(new Error('offline'));
        jest.spyOn(service, 'fetchUDOTWeatherStations').mockRejectedValue(new Error('offline'));
        const data = await service.getCompleteRoadData();
        expect(data.status).toBe('cached');
        expect(data.segments).toHaveLength(1);
        expect(data.sources.cameras.status).toBe('unavailable');
        expect(data.sources.stations.status).toBe('unavailable');
    });

    it('does not call a read inside the five-minute cache "cached" (#419)', async () => {
        fetch.mockResolvedValue({ ok: true, json: async () => [{
            Id: 'udot-test', RoadwayName: 'US-40', EncodedPolyline: '_||tF~vkbT_pR~oR',
            LastUpdated: Date.parse(updated) / 1000, RoadCondition: 'Dry', WeatherCondition: 'Fair', Restriction: ''
        }] });
        const fresh = await service.fetchUDOTRoadConditions();
        expect(fresh).toHaveLength(1);
        expect(fresh[0]).toMatchObject({ source: 'UDOT', cached: false, lastUpdated: updated });
        const again = await service.fetchUDOTRoadConditions();
        expect(again[0]).toMatchObject({ source: 'UDOT', cached: false, lastUpdated: updated });
        expect(fetch).toHaveBeenCalledTimes(1);
        // So a healthy feed read twice in five minutes is 'available', not 'cached'.
        jest.spyOn(service, 'fetchUDOTCameras').mockResolvedValue([]);
        jest.spyOn(service, 'fetchUDOTWeatherStations').mockResolvedValue([]);
        expect((await service.getCompleteRoadData()).status).toBe('available');
    });

    it.each(['fetchUDOTCameras', 'fetchUDOTWeatherStations'])('%s does not flag a cache hit either', async method => {
        const seconds = Math.floor(Date.now() / 1000) - 600;
        fetch.mockResolvedValue({ ok: true, json: async () => [{
            Id: 7, Location: 'US-40 @ Vernal', StationName: 'US-40 @ Vernal', Roadway: 'US-40',
            Latitude: '40.45', Longitude: '-109.53', LastUpdated: seconds, Views: []
        }] });
        expect(await service[method]()).toMatchObject([{ cached: false }]);
        expect(await service[method]()).toMatchObject([{ cached: false }]);
        expect(fetch).toHaveBeenCalledTimes(1);
    });

    it('returns a 503 with availability and last-good time when assembly fails', async () => {
        const { default: router, setRoadWeatherService } = await import('../routes/roadWeather.js');
        setRoadWeatherService({ lastRoadConditionsUpdate: updated,
            getCompleteRoadData: jest.fn().mockRejectedValue(new Error('assembly failed')) });
        const response = { status: jest.fn().mockReturnThis(), json: jest.fn() };
        await router.stack.find(layer => layer.route?.path === '/road-weather').route.stack[0].handle({}, response);
        expect(response.status).toHaveBeenCalledWith(503);
        expect(response.json).toHaveBeenCalledWith(expect.objectContaining({ status: 'unavailable', lastUpdated: updated, segments: [] }));
    });

    it('keeps the UDOT key out of the error, the log and the 500 when a request fails', async () => {
        service.udotApiKey = 'SECRET123';
        // node-fetch names the whole URL in a network error.
        fetch.mockImplementation(async url => { throw new Error(`request to ${url} failed, reason: getaddrinfo ENOTFOUND www.udottraffic.utah.gov`); });
        const { default: router, setRoadWeatherService } = await import('../routes/roadWeather.js');
        setRoadWeatherService(service);
        const response = { status: jest.fn().mockReturnThis(), json: jest.fn() };
        await router.stack.find(layer => layer.route?.path === '/road-weather/stations').route.stack[0].handle({}, response);
        expect(fetch.mock.calls[0][0]).toContain('key=SECRET123');
        expect(response.status).toHaveBeenCalledWith(500);
        const body = response.json.mock.calls[0][0];
        expect(body).toEqual({ status: 'unavailable', lastUpdated: null, error: 'Failed to fetch weather stations' });
        expect(inspect(console.error.mock.calls, { depth: 6 })).toContain('ENOTFOUND');
        expect(inspect(console.error.mock.calls, { depth: 6 })).not.toContain('SECRET123');
    });
});

describe('road weather stations must be current (#419)', () => {
    const MINUTE = 60 * 1000;
    const DAY = 24 * 60 * MINUTE;
    const station = (name, ageMs, extra = {}) => ({
        Id: name, StationName: name, Latitude: '40.45', Longitude: '-109.53', AirTemperature: '31.0',
        SurfaceStatus: 'Dry', LastUpdated: ageMs === null ? null : Math.floor((Date.now() - ageMs) / 1000), ...extra
    });
    const feed = rows => fetch.mockResolvedValue({ ok: true, json: async () => rows });

    it('keeps a 20-minute-old station and drops one 35 days old, one from June and one with no time', async () => {
        feed([
            station('US-40 @ Vernal', 20 * MINUTE),
            station('US-6 @ Bear BS Tripod', 35 * DAY),
            station('US-189 @ Charleston', 159 * DAY, { AirTemperature: '82.80' }),
            station('No time', null)
        ]);
        const stations = await service.fetchUDOTWeatherStations();
        expect(stations.map(row => row.name)).toEqual(['US-40 @ Vernal']);
        expect(stations[0]).toMatchObject({ airTemperature: '31.0', cached: false });
    });

    it('uses the limit the homepage light uses, with nothing invented for the gap', async () => {
        const { RWIS_MAX_AGE_MS, roadStationIsCurrent } = await import('../statusLights.js');
        const now = Date.now();
        const at = age => ({ lastUpdated: new Date(now - age).toISOString() });
        expect(roadStationIsCurrent(at(RWIS_MAX_AGE_MS - MINUTE), now)).toBe(true);
        expect(roadStationIsCurrent(at(RWIS_MAX_AGE_MS + MINUTE), now)).toBe(false);
        expect(roadStationIsCurrent({ lastUpdated: null }, now)).toBe(false);
        expect(roadStationIsCurrent({}, now)).toBe(false);
        expect(roadStationIsCurrent(undefined, now)).toBe(false);
        feed([station('Tollgate Canyon', RWIS_MAX_AGE_MS + MINUTE)]);
        expect(await service.fetchUDOTWeatherStations()).toEqual([]);
    });

    it('drops a station that falls silent while the list is still cached', async () => {
        const start = Date.now();
        feed([station('US-40 @ Vernal', 43 * MINUTE)]);
        expect(await service.fetchUDOTWeatherStations()).toHaveLength(1);
        jest.spyOn(Date, 'now').mockReturnValue(start + 4 * MINUTE); // still inside the five-minute cache
        expect(await service.fetchUDOTWeatherStations()).toEqual([]);
        expect(fetch).toHaveBeenCalledTimes(1);
    });

    it('gives a road no station evidence, and no default, when none is current', async () => {
        feed([station('US-189 @ Charleston', 159 * DAY, { SurfaceStatus: 'Ice' })]);
        jest.spyOn(service, 'fetchUDOTRoadConditions').mockResolvedValue([road]);
        jest.spyOn(service, 'fetchUDOTCameras').mockResolvedValue([]);
        const data = await service.getCompleteRoadData();
        expect(data.stations).toEqual([]);
        expect(data.sources.stations.status).toBe('unavailable');
        expect(data.segments[0].overallCondition.sources || []).toEqual([]);
        expect(data.segments[0].overallCondition.condition).toBe('gray');
    });
});

describe('the camera snow check ignores stale stations (#419)', () => {
    it('takes the nearest current station, not a nearer one that stopped reporting', async () => {
        const { default: SnowDetectionService } = await import('../snowDetectionService.js');
        const snow = new SnowDetectionService();
        const now = Date.parse('2026-12-01T02:00:00Z');
        const camera = { lat: 40.47, lng: -111.47 };
        const charleston = { name: 'US-189 @ Charleston', lat: 40.47, lng: -111.47, airTemperature: '82.80',
            lastUpdated: '2026-06-24T18:00:00.000Z' };
        const daniels = { name: 'US-40 @ Daniels Summit', lat: 40.30, lng: -111.26, airTemperature: '30.1',
            lastUpdated: '2026-12-01T01:45:00.000Z' };
        expect(snow.findNearestWeatherStation(camera, [charleston, daniels], now)).toBe(daniels);
        expect(snow.findNearestWeatherStation(camera, [charleston], now)).toBeNull();
        expect(snow.findNearestWeatherStation(camera, [{ ...charleston, lastUpdated: null }], now)).toBeNull();
        // With the June reading the check said "too warm for snow" and never looked at the image.
        expect(snow.checkTemperatureConditions(charleston).skipAnalysis).toBe(true);
        expect(snow.checkTemperatureConditions(daniels).skipAnalysis).toBe(false);
    });
});

describe('missing readings', () => {
    it.each([null, '', 'Cloudy', 'Fair'])('retains a Dry surface with weather %j', weather => {
        expect(service.mapUDOTConditionToColor('Dry', weather, '').condition).toBe('green');
    });

    it.each([
        ['Dry', 'Snow', '', 'yellow'], ['Dry', 'Fair', 'Closed', 'red'],
        ['Dry', 'Fair', 'Chains required', 'yellow'], ['Dry with wet patches', 'Cloudy', '', 'yellow'],
        ['Dry with ice', 'Fair', '', 'red']
    ])('keeps hazards ahead of Dry: %s / %s / %s', (surface, weather, restriction, color) => {
        expect(service.mapUDOTConditionToColor(surface, weather, restriction).condition).toBe(color);
    });

    it.each([['Snow Covered', 'Cloudy'], ['Spotty Snow', 'Cloudy'], ['Snow Covered', 'Fair'], ['Packed Snow', 'Overcast']])(
        'reports a snowy surface as caution whatever the sky: %s / %s', (surface, weather) => {
            expect(service.mapUDOTConditionToColor(surface, weather, '').condition).toBe('yellow');
        }
    );

    it.each([
        [['gray', 'green'], 'green'], [['green', 'gray'], 'green'],
        [['gray', 'yellow', 'green'], 'yellow'], [['green', 'red'], 'red'], [['gray'], 'gray']
    ])('picks the worst known condition independently of order: %j', (levels, expected) => {
        const conditions = levels.map(condition => ({ condition, status: condition, reason: 'test' }));
        expect(service.getWorstCondition(conditions).condition).toBe(expected);
    });

    it.each([
        [['unknown', 'none'], 'green'], [['none', 'unknown'], 'green'],
        [['unknown', 'heavy'], 'red'], [['unknown', 'light'], 'yellow'], [['unknown'], undefined]
    ])('uses known camera evidence independently of order: %j', (levels, expected) => {
        const detections = levels.map(snowLevel => ({ snowLevel, cameraLocation: { lat: 40.3, lng: -110 } }));
        const sources = service.gatherSourcesForSegment(road, null, detections, []);
        expect(sources.find(source => source.name === 'camera')?.condition).toBe(expected);
    });

    it.each([
        [{ temperature: -2, precipitation: 1 }, 'red'],
        [{ temperature: 1, precipitation: 1 }, 'yellow'],
        [{ snowfall: 1 }, 'yellow'],
        [{ visibility: 0 }, 'yellow'],
        [{ windSpeed: 20 }, 'yellow']
    ])('retains hazards supported by partial weather: %j', (readings, color) => {
        const weather = { temperature: null, precipitation: null, snowfall: null, windSpeed: null, visibility: null, ...readings };
        expect(service.estimateRoadCondition({ route: 'US-40', name: 'US-40' }, weather).condition).toBe(color);
    });

    it('keeps a freezing HRRR contribution when visibility is missing', () => {
        const forecast = { points: [{ lat: 40.3, lon: -110, temp_2m: -2, precip_1hr: 1, precip_type: 'rain', wind_speed_10m: 0 }] };
        expect(service.gatherSourcesForSegment(road, forecast, [], [])).toContainEqual(
            expect.objectContaining({ name: 'hrrr', condition: 'red' }));
    });

    it('does not interpret missing temperature or visibility as zero', () => {
        const weather = { temperature: null, precipitation: 1, snowfall: 0, windSpeed: 0, visibility: null };
        expect(service.estimateRoadCondition({ route: 'US-40', name: 'US-40' }, weather).condition).toBe('gray');
        expect(service.estimateRoadCondition({ route: 'US-40', name: 'US-40' }, { ...weather, temperature: 10, visibility: 10000 }).condition).toBe('green');
    });

    it('does not turn missing rest-area capacity into zero or an invented total', async () => {
        fetch.mockResolvedValue({ ok: true, json: async () => [
            { Id: 1, Latitude: 40.3, Longitude: -110, CarStalls: null, TruckStalls: '4' },
            { Id: 2, Latitude: 40.3, Longitude: -110, CarStalls: '0', TruckStalls: '4' }
        ] });
        const areas = await service.fetchUDOTRestAreas();
        expect(areas[0]).toMatchObject({ carStalls: null, truckStalls: 4, totalStalls: null });
        expect(areas[1]).toMatchObject({ carStalls: 0, truckStalls: 4, totalStalls: 4 });
    });
    it('never substitutes mild weather after both weather providers fail', async () => {
        jest.spyOn(service, 'fetchOpenMeteoData').mockResolvedValue(null);
        expect(await service.getCurrentWeatherCondition()).toBeNull();
        expect(service.estimateRoadCondition({}, null)).toMatchObject({ condition: 'gray', status: 'No Data' });
    });

    it('leaves missing and unknown road and station reports unknown', () => {
        expect(service.mapUDOTConditionToColor(null, null, null).condition).toBe('gray');
        expect(service.mapUDOTConditionToColor('Unknown', 'Unknown', '').condition).toBe('gray');
        expect(service.determineStationCondition({}).condition).toBe('gray');
        expect(service.determineStationCondition({ SurfaceStatus: 'Unknown' }).condition).toBe('gray');
        expect(service.determineRoadCondition({}).condition).toBe('gray');
        expect(service.determineStationCondition({ SurfaceStatus: 'Dry' }).condition).toBe('green');
        expect(service.cameraSnowLevelToCondition('unknown').condition).toBe('gray');
        expect(service.cameraSnowLevelToCondition('none').condition).toBe('green');
    });

    it('requires a reported pass status or surface before reporting open', () => {
        expect(service.determinePassStatus({})).toBe('unknown');
        expect(service.determinePassStatus({ SurfaceStatus: 'Unknown', AirTemperature: 50 })).toBe('unknown');
        expect(service.determinePassStatus({ SurfaceStatus: 'Dry' })).toBe('open');
        expect(service.determinePassStatus({ SeasonalInfo: [{ SeasonalClosureStatus: 'CLOSED' }] })).toBe('closed');
    });

    it('does not invent HRRR wind, precipitation or visibility and preserves zero visibility', () => {
        const forecast = { points: [{ lat: 40, lon: -110, temp_2m: 10 }] };
        const partial = service.getHRRRConditionAtPoint(40, -110, forecast);
        expect(partial).toMatchObject({ precipitation: null, windSpeed: null, visibility: null });
        expect(service.estimateRoadCondition({}, partial).condition).toBe('gray');
        forecast.points[0].visibility = 0;
        expect(service.getHRRRConditionAtPoint(40, -110, forecast).visibility).toBe(0);
    });
});

describe('snow plows', () => {
    it.each([['332', 'North West (332°)', 332], ['90', 'East (90°)', 90], ['North East', 'North East (45°)', 45], ['', 'Unknown', null]])(
        'reads the bearing %j as %j', async (bearing, label, angle) => {
            // The docs promise compass words; the feed sends degrees as a string.
            fetch.mockResolvedValueOnce({ ok: true, json: async () => [{ Id: 1, Name: 'VIN', Owner: 'UDOT', Bearing: bearing,
                Latitude: 40.46, Longitude: -109.55, LastUpdated: Date.now() / 1000, EncodedPolyline: '' }] });
            const [plow] = await service.fetchSnowPlows();
            expect(plow).toMatchObject({ bearing: label, bearingAngle: angle });
        });
});
