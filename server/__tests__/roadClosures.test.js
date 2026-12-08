import fs from 'node:fs';
import { beforeEach, afterEach, describe, expect, it, jest } from '@jest/globals';
import { classifyUdotRoad } from '../roadConditionRules.js';
import { roadsLight } from '../statusLights.js';

// US-191 was closed through Indian Canyon on the evening of 4 Dec 2026 (#481). The fixtures
// are what UDOT sent then: the 30 road reports, and the two traffic events (the closure, and
// roadwork near Altamont). Road lines are thinned to 8 points; the roadwork description is cut
// to its first line.

const fixture = (name) => JSON.parse(fs.readFileSync(new URL(`./fixtures/${name}`, import.meta.url), 'utf8'));
const ROADS = fixture('udot_roads_20261204.json');
const EVENTS = fixture('udot_events_20261204.json');
const INDIAN_CANYON = 'US-191 Duchesne to Helper through Indian Canyon';
const DANIELS_CANYON = 'US-40 Through Daniels Canyon';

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

// A report as UDOT's road-conditions feed sends it.
const asUdotSends = (road) => ({
    Id: road.name, RoadwayName: road.name, EncodedPolyline: encodePolyline(road.coordinates),
    LastUpdated: Date.parse(road.lastUpdated) / 1000,
    RoadCondition: road.roadCondition, WeatherCondition: road.weatherCondition, Restriction: road.restriction,
});

describe('the shared rule', () => {
    it.each([true, false])('calls a closed road "Closed" (major route: %s)', (major) => {
        expect(classifyUdotRoad('snow covered', 'snow', 'road closed', { major }))
            .toEqual({ condition: 'red', status: 'Closed', reason: 'snow covered - road closed', kind: 'closed' });
    });

    it('keeps "Dangerous" for ice, which a driver may still meet on an open road', () => {
        expect(classifyUdotRoad('icy', 'snow', 'none')).toMatchObject({ condition: 'red', status: 'Dangerous', kind: 'ice' });
    });
});

describe('the roads page data on 4 Dec', () => {
    const fetch = jest.fn();
    jest.unstable_mockModule('node-fetch', () => ({ default: fetch }));
    let service;
    let segments;

    beforeEach(async () => {
        jest.resetModules();
        fetch.mockReset().mockResolvedValue({ ok: true, json: async () => ROADS.map(asUdotSends) });
        jest.spyOn(console, 'error').mockImplementation(() => {});
        const { default: RoadWeatherService } = await import('../roadWeatherService.js');
        service = new RoadWeatherService({ getCachedResults: () => [] });
        jest.spyOn(service, 'loadHRRRForecast').mockReturnValue(null);
        jest.spyOn(service, 'fetchUDOTCameras').mockResolvedValue([]);
        jest.spyOn(service, 'fetchUDOTWeatherStations').mockResolvedValue([]);
        const data = await service.getCompleteRoadData();
        segments = Object.fromEntries(data.segments.map((segment) => [segment.name, segment]));
    });

    afterEach(() => jest.restoreAllMocks());

    it('says Indian Canyon is closed, with the restriction as UDOT wrote it', () => {
        expect(segments[INDIAN_CANYON]).toMatchObject({
            closed: true, restriction: 'road closed', roadCondition: 'snow covered',
            overallCondition: { condition: 'red', status: 'Closed' },
        });
    });

    it('marks no other road closed, and sends each traction restriction', () => {
        expect(Object.values(segments).filter((segment) => segment.closed).map((segment) => segment.name)).toEqual([INDIAN_CANYON]);
        // Snow covers a major route here: red, but open.
        expect(segments[DANIELS_CANYON]).toMatchObject({
            closed: false, restriction: 'Traction devices required for all vehicles',
            overallCondition: { condition: 'red', status: 'Dangerous' },
        });
        expect(segments['SR-224 Park City to Empire Pass']).toMatchObject({
            closed: false, restriction: 'Traction devices required for all vehicles',
            overallCondition: { condition: 'yellow' },
        });
    });

    it('still says "Closed" once a forecast, a camera and a station are blended in', () => {
        // The four sources the page had for Indian Canyon that evening.
        const result = service.computeEnsembleCondition([
            { name: 'udot', condition: 'red', status: 'Closed', reason: '', weight: 0.50 },
            { name: 'hrrr', condition: 'yellow', status: 'Mountain Road Caution', reason: '', weight: 0.25 },
            { name: 'camera', condition: 'yellow', status: 'Light Snow', reason: '', weight: 0.15 },
            { name: 'station', condition: 'red', status: 'Freezing Wet', reason: '', weight: 0.10 },
        ]);
        expect(result).toMatchObject({ condition: 'red', status: 'Closed' });
        expect(result.reason).toBe('Ensemble: udot closed, hrrr mountain road caution, camera light snow, station freezing wet');
    });
});

describe('the homepage roads tile on 4 Dec', () => {
    const roads = { status: 'ok', segments: ROADS, lastUpdated: '2026-12-04T17:04:28.000Z' };
    const now = Date.parse('2026-12-05T04:30:00Z');

    it('counts the Indian Canyon closure once, though UDOT sent it as a report and as an event', () => {
        const result = roadsLight({ roads, events: EVENTS, now });
        expect(result).toMatchObject({ level: 'red', line: 'Closed: US-191 Indian Canyon' });
        expect(result.detail).toMatch(/^US-191 Indian Canyon: snow covered, road closed\. US-40 Daniels Canyon: snow covered, traction devices required for all vehicles\./);
        expect(result.detail.match(/closed/g)).toHaveLength(1);
    });

    it('reads the same with the events feed down', () => {
        expect(roadsLight({ roads, events: null, now }).line).toBe('Closed: US-191 Indian Canyon');
    });

    it('still counts a second closure elsewhere on the same route', () => {
        // US-191 north of Vernal, 170 km from Indian Canyon; its road report says snow covered.
        const second = { isFullClosure: true, roadwayName: 'US 191', latitude: 40.75, longitude: -109.47 };
        const result = roadsLight({ roads, events: [...EVENTS, second], now });
        expect(result.line).toBe('Closed: US-191, and 1 more');
        expect(result.detail).toMatch(/^US-191: closed\. US-191 Indian Canyon: snow covered, road closed\./);
    });

    it('still counts a closure event on a stretch whose report does not say closed', () => {
        const open = ROADS.map((road) => (road.name === INDIAN_CANYON ? { ...road, restriction: 'none' } : road));
        expect(roadsLight({ roads: { ...roads, segments: open }, events: EVENTS, now }).line).toBe('Closed: US-191');
    });
});

describe('/api/traffic-events/map', () => {
    const line = encodePolyline([[40.163, -110.402], [40.05, -110.55], [39.9, -110.7]]);

    async function mapEvents(events) {
        const { default: router, setTrafficEventsService } = await import('../routes/trafficEvents.js');
        setTrafficEventsService({ fetchUDOTTrafficEvents: async () => events, feedStatus: { events: { status: 'available' } } });
        const res = { status: jest.fn().mockReturnThis(), json: jest.fn() };
        await router.stack.find((layer) => layer.route?.path === '/traffic-events/map').route.stack[0].handle({ query: {}, params: {} }, res);
        // As the browser receives it: JSON leaves out a field that is not set.
        return JSON.parse(JSON.stringify(res.json.mock.calls[0][0])).events;
    }

    it('on 4 Dec UDOT sent no line for the closure, and none is sent on', async () => {
        const [closure, roadwork] = await mapEvents(EVENTS);
        expect(closure).toMatchObject({ id: 39814, isFullClosure: true, roadwayName: 'US 191' });
        expect(closure).not.toHaveProperty('encodedPolyline');
        expect(roadwork).toMatchObject({ id: 39241, isFullClosure: false, location: 'SR-87 near Altamont' });
    });

    it('sends the line UDOT gives for a full closure, and for nothing else', async () => {
        const [closure, roadwork] = await mapEvents(EVENTS.map((event) => ({ ...event, encodedPolyline: line })));
        expect(closure.encodedPolyline).toBe(line);
        expect(roadwork).not.toHaveProperty('encodedPolyline');
    });

    it('sends UDOT\'s text whole: cut at 100 characters, a closure lost what was open the other way', async () => {
        const description = 'Crash, NB US-40 at MP 142.5 (1000 S, Vernal). Closed. US-40 NB: Closed. US-40 SB: Left Lane (of 2 Lanes) Closed.';
        const [closure] = await mapEvents([{ ...EVENTS[0], description }]);
        expect(closure.description).toBe(description);
        expect(closure).not.toHaveProperty('shortDescription');
    });
});
