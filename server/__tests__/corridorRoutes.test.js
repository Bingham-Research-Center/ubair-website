import fs from 'node:fs';
import { beforeEach, afterEach, describe, expect, it, jest } from '@jest/globals';

// What the corridor table on /roads is sent (#482): for each stretch of road, UDOT's own report
// as the shared rule reads it, apart from the blend, and the major Basin route it is on; for
// each traffic event, the major Basin route it is on. The fixtures are what UDOT sent on the
// evening of 4 Dec 2026, with US-191 closed through Indian Canyon.

const fixture = (name) => JSON.parse(fs.readFileSync(new URL(`./fixtures/${name}`, import.meta.url), 'utf8'));
const ROADS = fixture('udot_roads_20261204.json');
const EVENTS = fixture('udot_events_20261204.json');

const fetch = jest.fn();
jest.unstable_mockModule('node-fetch', () => ({ default: fetch }));

// Google's polyline encoding, the form UDOT sends, for a short list of [lat, lng] points.
function encodePolyline(points) {
    const chunk = (value) => {
        let v = value < 0 ? ~(value << 1) : value << 1;
        let out = '';
        while (v >= 0x20) { out += String.fromCharCode((0x20 | (v & 0x1f)) + 63); v >>= 5; }
        return out + String.fromCharCode(v + 63);
    };
    let lastLat = 0;
    let lastLng = 0;
    return points.map(([lat, lng]) => {
        const la = Math.round(lat * 1e5);
        const ln = Math.round(lng * 1e5);
        const out = chunk(la - lastLat) + chunk(ln - lastLng);
        lastLat = la;
        lastLng = ln;
        return out;
    }).join('');
}

const seconds = (iso) => Date.parse(iso) / 1000;
const roadAsUdotSends = (road) => ({
    Id: road.name, RoadwayName: road.name, EncodedPolyline: encodePolyline(road.coordinates),
    LastUpdated: seconds(road.lastUpdated),
    RoadCondition: road.roadCondition, WeatherCondition: road.weatherCondition, Restriction: road.restriction,
});
const eventAsUdotSends = (event) => ({
    ID: event.id, RoadwayName: event.roadwayName, Latitude: event.latitude, Longitude: event.longitude,
    Description: event.description, EventType: event.eventType, IsFullClosure: event.isFullClosure,
    Reported: seconds(event.startDate), LastUpdated: seconds(event.lastUpdated), StartDate: seconds(event.startDate),
    PlannedEndDate: event.plannedEndDate ? seconds(event.plannedEndDate) : null,
});

beforeEach(() => {
    jest.resetModules();
    fetch.mockReset();
    jest.spyOn(console, 'error').mockImplementation(() => {});
    jest.spyOn(console, 'log').mockImplementation(() => {});
});

afterEach(() => jest.restoreAllMocks());

describe('road stretches on 4 Dec', () => {
    let segments;

    beforeEach(async () => {
        fetch.mockResolvedValue({ ok: true, json: async () => ROADS.map(roadAsUdotSends) });
        const { default: RoadWeatherService } = await import('../roadWeatherService.js');
        const service = new RoadWeatherService({ getCachedResults: () => [] });
        jest.spyOn(service, 'loadHRRRForecast').mockReturnValue(null);
        jest.spyOn(service, 'fetchUDOTCameras').mockResolvedValue([]);
        jest.spyOn(service, 'fetchUDOTWeatherStations').mockResolvedValue([]);
        segments = (await service.getCompleteRoadData()).segments;
    });

    it('marks the seven stretches of US-40 and US-191 inside the Basin, and no other', () => {
        const marked = segments.filter((segment) => segment.majorRoute).map((segment) => [segment.majorRoute, segment.name]);
        expect(marked.sort()).toEqual([
            ['US-191', 'US-191 Duchesne to Helper through Indian Canyon'],
            ['US-191', 'US-191 Greendale Jct to Wyoming Stateline'],
            ['US-191', 'US-191 Vernal to Greendale Jct'],
            ['US-40', 'US-40 Through Daniels Canyon'],
            ['US-40', 'US-40 Through Duchesne'],
            ['US-40', 'US-40 Through Roosevelt'],
            ['US-40', 'US-40 Through Vernal to Colorado Stateline'],
        ]);
        expect(segments).toHaveLength(30);
        expect(segments.filter((segment) => segment.majorRoute === null)).toHaveLength(23);
    });

    it('does not take a route named later in a stretch for the route it is on', () => {
        const named = Object.fromEntries(segments.map((segment) => [segment.name, segment]));
        // I-80, ending at US-40: the west side of the Wasatch, and no part of the Basin.
        expect(named['I-80 Jeremy Ranch to US 40 at Silver Ck Jct'].majorRoute).toBeNull();
        // US-40 itself, but at Park City.
        expect(named['US-40 Silver Ck Jct to Mayflower Summit'].majorRoute).toBeNull();
    });

    it('sends UDOT\'s own report as the shared rule reads it, whatever the blend says', () => {
        const named = Object.fromEntries(segments.map((segment) => [segment.name, segment]));
        expect(named['US-191 Duchesne to Helper through Indian Canyon'].udot).toMatchObject({ condition: 'red', kind: 'closed' });
        expect(named['US-40 Through Daniels Canyon'].udot).toMatchObject({ condition: 'red', kind: 'snow-covered' });
        expect(named['US-40 Through Roosevelt'].udot).toMatchObject({ condition: 'yellow', kind: 'snow' });
        expect(named['US-40 Through Vernal to Colorado Stateline'].udot).toMatchObject({ condition: 'yellow', kind: 'wet' });
        // Snow covered off the major routes is "use caution", as on the map.
        expect(named['SR-31 Fairview Canyon'].udot).toMatchObject({ condition: 'yellow', kind: 'snow-covered' });
        for (const segment of segments) expect(segment.udot.kind).toEqual(expect.any(String));
    });
});

describe('traffic events on 4 Dec', () => {
    it('names the major Basin route an event is on, or none', async () => {
        fetch.mockResolvedValue({ ok: true, json: async () => [
            ...EVENTS.map(eventAsUdotSends),
            // The same highway outside the Basin: US-40 at Park City.
            eventAsUdotSends({ ...EVENTS[0], id: 'park-city', roadwayName: 'US 40', latitude: 40.68, longitude: -111.46 }),
        ] });
        const { default: TrafficEventsService } = await import('../trafficEventsService.js');
        const service = new TrafficEventsService();
        jest.spyOn(service, 'saveToDiskCache').mockResolvedValue();
        const events = await service.fetchUDOTTrafficEvents();
        expect(Object.fromEntries(events.map((event) => [`${event.roadwayName} at ${event.latitude.toFixed(2)}`, event.majorRoute]))).toEqual({
            'US 191 at 40.16': 'US-191',
            '3750 North at 40.36': null,
            'US 40 at 40.68': null,
        });
    });
});
