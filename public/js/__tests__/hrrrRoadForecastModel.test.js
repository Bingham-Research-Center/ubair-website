import { describe, expect, it } from '@jest/globals';
import {
    FORECAST_CORRIDOR_ROADS,
    buildForecastMapData,
    buildRouteForecastSummary,
    classifyRoadHazard,
    getForecastFreshness,
    joinRoadLines,
    normalizeHRRRForecastResponse,
    selectForecastDisplayIndices
} from '../roads/HRRRForecastModel.js';

function makeRoute(overrides = {}) {
    return {
        name: 'Test Route',
        waypoints: [
            {
                name: 'Summit',
                lat: 40.1,
                lon: -110.1,
                forecasts: {
                    temp_2m: [4, 1, -1, -2],
                    wind_speed_10m: [2, 3, 4, 5],
                    wind_gust: [4, 5, 6, 7],
                    visibility: [20, 20, 20, 20],
                    precip_1hr: [0, 0.4, 0.8, 0],
                    precip_type: ['none', 'rain', 'snow', 'none'],
                    snow_depth: [0, 0, 1, 1],
                    cloud_cover: [20, 60, 100, 40],
                    rh_2m: [30, 60, 90, 45]
                }
            }
        ],
        ...overrides
    };
}

describe('HRRR road forecast model', () => {
    it('normalizes the API response wrapper', () => {
        const forecast = {
            forecast_hours: [1],
            valid_times: ['2026-08-27T04:00:00Z'],
            routes: { us40: makeRoute() }
        };

        expect(normalizeHRRRForecastResponse({ success: true, forecast })).toBe(forecast);
        expect(() => normalizeHRRRForecastResponse({ success: true })).toThrow('payload is missing');
    });

    it('classifies freezing precipitation as high concern', () => {
        expect(classifyRoadHazard({
            temp_2m: -1,
            precip_1hr: 0.5,
            precip_type: 'snow',
            visibility: 8,
            wind_gust: 5
        })).toMatchObject({ level: 'danger', reason: 'Below freezing with precipitation' });
    });

    it('classifies near-freezing precipitation and low visibility as caution', () => {
        expect(classifyRoadHazard({
            temp_2m: 1.5,
            precip_1hr: 0.2,
            precip_type: 'rain',
            visibility: 1.2,
            wind_gust: 4
        })).toMatchObject({ level: 'caution' });
    });

    it('keeps benign forecast weather at low concern', () => {
        expect(classifyRoadHazard({
            temp_2m: 10,
            precip_1hr: 0,
            precip_type: 'none',
            visibility: 20,
            wind_gust: 5
        })).toMatchObject({ level: 'clear', label: 'Low concern' });
    });

    it('selects actual available hours closest to the display targets', () => {
        expect(selectForecastDisplayIndices([1, 2, 4, 8, 12])).toEqual([
            { index: 0, hour: 1 },
            { index: 1, hour: 2 },
            { index: 2, hour: 4 },
            { index: 4, hour: 12 }
        ]);
    });

    it('summarizes route periods and reports the first modeled hazard', () => {
        const forecast = {
            forecast_hours: [1, 3, 6, 12],
            valid_times: [
                '2026-08-27T04:00:00Z',
                '2026-08-27T06:00:00Z',
                '2026-08-27T09:00:00Z',
                '2026-08-27T15:00:00Z'
            ],
            routes: { us40: makeRoute() }
        };

        const summary = buildRouteForecastSummary(forecast, 'us40');
        expect(summary.periods).toHaveLength(4);
        expect(summary.periods[0].hazard.level).toBe('clear');
        expect(summary.periods[0].metrics).toEqual({
            minTemperature: 4,
            maxWindGust: 4,
            minVisibility: 20,
            maxPrecipitation: 0,
            precipitationTypes: []
        });
        expect(summary.periods[2].metrics.precipitationTypes).toEqual(['snow']);
        expect(summary.onset).toMatchObject({ hour: 3 });
        expect(summary.onset.worstPoint.name).toBe('Summit');
    });

    it('reports model-run freshness without treating future clock skew as stale', () => {
        const now = Date.parse('2026-08-27T05:00:00Z');
        expect(getForecastFreshness('2026-08-27T03:00:00Z', now)).toMatchObject({ level: 'fresh', ageHours: 2 });
        expect(getForecastFreshness('2026-08-27T06:00:00Z', now)).toMatchObject({ level: 'fresh', ageHours: 0 });
        expect(getForecastFreshness('not-a-date', now)).toMatchObject({ level: 'unavailable' });
    });

    // A road that runs east, turns north at [40.1, -110.0] and turns east again: a straight
    // line from its first point to its last would cut both corners.
    const ROAD = [[40.1, -110.3], [40.1, -110.2], [40.1, -110.1], [40.1, -110.0], [40.2, -110.0], [40.3, -110.0], [40.3, -109.9]];
    const calm = { temp_2m: [5, 5, 5, 5], wind_gust: [3, 3, 3, 3], visibility: [20, 20, 20, 20], precip_1hr: [0, 0, 0, 0], precip_type: ['none', 'none', 'none', 'none'] };
    const corridor = (waypoints) => ({
        forecast_hours: [1, 3, 6, 12],
        valid_times: ['2026-08-27T04:00:00Z', '2026-08-27T06:00:00Z', '2026-08-27T09:00:00Z', '2026-08-27T15:00:00Z'],
        routes: { us40: { name: 'US-40 Corridor', waypoints } }
    });

    it('draws a corridor along its real road, each piece taking the worse of the points at its ends', () => {
        const [summit] = makeRoute().waypoints;
        const forecast = corridor([
            { name: 'West', lat: 40.1, lon: -110.25, forecasts: calm },
            { ...summit, name: 'Summit', lat: 40.2, lon: -110.0 },
            { name: 'East', lat: 40.3, lon: -109.95, forecasts: calm }
        ]);

        const mapData = buildForecastMapData(forecast, 2, { us40: [ROAD] });
        expect(mapData).toMatchObject({ hour: 6, validTime: '2026-08-27T09:00:00Z' });
        const [first, second] = mapData.routes[0].segments;
        expect(mapData.routes[0].segments).toHaveLength(2);
        // West to Summit goes round the corner at [40.1, -110.0], as the road does.
        expect(first.line).toEqual([[40.1, -110.25], [40.1, -110.2], [40.1, -110.1], [40.1, -110.0], [40.2, -110.0]]);
        expect(second.line).toEqual([[40.2, -110.0], [40.3, -110.0], [40.3, -109.95]]);
        // Snow at the summit colours the road on both sides of it.
        expect(first).toMatchObject({ worstPointName: 'Summit', hazard: { level: 'danger' } });
        expect(second).toMatchObject({ worstPointName: 'Summit', hazard: { level: 'danger' } });
    });

    it('joins no two points with a straight line: without the road there is no line', () => {
        const forecast = corridor([
            { name: 'West', lat: 40.1, lon: -110.25, forecasts: calm },
            { name: 'East', lat: 40.3, lon: -109.95, forecasts: calm }
        ]);
        expect(buildForecastMapData(forecast, 0).routes[0].segments).toEqual([]);
        expect(buildForecastMapData(forecast, 0, { us40: [] }).routes[0].segments).toEqual([]);
        expect(buildForecastMapData(forecast, 0).routes[0].points).toHaveLength(2);
    });

    it('takes the points in the order the road meets them, from a place on the road nearest each', () => {
        // Listed east first. "Lake" is 4 km south of the road, and "Past the end" is beyond it.
        const forecast = corridor([
            { name: 'Past the end', lat: 40.3, lon: -109.8, forecasts: calm },
            { name: 'Lake', lat: 40.064, lon: -110.15, forecasts: calm },
            { name: 'West', lat: 40.1, lon: -110.25, forecasts: calm }
        ]);
        const { segments } = buildForecastMapData(forecast, 0, { us40: [ROAD] }).routes[0];
        expect(segments.map((segment) => `${segment.start.name} to ${segment.end.name}`)).toEqual(['West to Lake', 'Lake to Past the end']);
        expect(segments[0].line).toEqual([[40.1, -110.25], [40.1, -110.2], [40.1, -110.15]]);
        // The road before "West" and nothing past the road's own end is drawn.
        expect(segments[0].line[0]).toEqual([40.1, -110.25]);
        expect(segments[1].line.at(-1)).toEqual([40.3, -109.9]);
    });

    it('makes no piece of two points that land on the same spot of the road', () => {
        const forecast = corridor([
            { name: 'Past the end', lat: 40.3, lon: -109.8, forecasts: calm },
            { name: 'Further past', lat: 40.3, lon: -109.7, forecasts: calm },
            { name: 'West', lat: 40.1, lon: -110.25, forecasts: calm }
        ]);
        expect(buildForecastMapData(forecast, 0, { us40: [ROAD] }).routes[0].segments).toHaveLength(1);
    });

    it('follows US-40 alone: the file\'s "us191" points are not along US-191', () => {
        expect(FORECAST_CORRIDOR_ROADS).toEqual({ us40: 'US-40' });
        const forecast = corridor([{ name: 'West', lat: 40.1, lon: -110.25, forecasts: calm }, { name: 'East', lat: 40.3, lon: -109.95, forecasts: calm }]);
        forecast.routes = { us191: forecast.routes.us40 };
        expect(buildForecastMapData(forecast, 0, { us40: [ROAD] }).routes[0].segments).toEqual([]);
    });

    it('puts a road\'s stretches end to end, whichever way each was drawn', () => {
        const west = [[40.1, -110.3], [40.1, -110.2]];
        const middle = [[40.1, -110.0], [40.1, -110.1], [40.1, -110.2]];   // drawn east to west
        const east = [[40.1, -110.0], [40.2, -110.0]];
        const elsewhere = [[41.5, -111.0], [41.6, -111.0]];
        // The line runs the way its first stretch was drawn, here east to west.
        expect(joinRoadLines([middle, elsewhere, east, west])).toEqual([
            [40.2, -110.0], [40.1, -110.0], [40.1, -110.0], [40.1, -110.1], [40.1, -110.2], [40.1, -110.2], [40.1, -110.3]
        ]);
        // Ends 260 m apart still meet, as UDOT's do between Duchesne and Roosevelt. 2 km do not.
        expect(joinRoadLines([west, [[40.1023, -110.2], [40.1023, -110.1]]])).toHaveLength(4);
        expect(joinRoadLines([west, [[40.118, -110.2], [40.118, -110.1]]])).toEqual(west);
        expect(joinRoadLines([])).toEqual([]);
    });

    it('is not led up a fork far from the forecast: the line begins with the stretch nearest its points', () => {
        // Silver Creek Junction. I-80 leaves it both ways, and the road report files those two
        // stretches under US-40 too: UDOT's names for them mention it.
        const junction = [40.7, -111.5];
        const i80East = [junction, [40.8, -111.4]];
        const i80West = [[40.75, -111.57], junction];
        const us40North = [junction, [40.5, -111.4]];
        const us40Basin = [[40.5, -111.4], [40.4, -111.0], [40.2, -110.0]];
        const asSent = [i80East, i80West, us40North, us40Basin];
        // Taken as they come, the two I-80 stretches join each other and US-40 meets neither end.
        expect(joinRoadLines(asSent)).toEqual([[40.75, -111.57], junction, junction, [40.8, -111.4]]);

        const line = joinRoadLines(asSent, [[40.4, -111.0], [40.2, -110.0]]);
        expect(line).toHaveLength(7);
        expect(line.slice(-5)).toEqual([junction, [40.5, -111.4], ...us40Basin]);

        // So the forecast is drawn on its own road in whatever order the stretches arrive.
        const forecast = corridor([
            { name: 'West', lat: 40.4, lon: -111.0, forecasts: calm },
            { name: 'East', lat: 40.2, lon: -110.0, forecasts: calm }
        ]);
        for (const stretches of [asSent, [...asSent].reverse()]) {
            const { segments } = buildForecastMapData(forecast, 0, { us40: stretches }).routes[0];
            expect(segments.map((segment) => segment.line)).toEqual([[[40.4, -111.0], [40.2, -110.0]]]);
        }
    });

    it('keeps independent Basin road forecast locations as points without connecting lines', () => {
        const route = makeRoute();
        route.waypoints.push({
            name: 'Second local road',
            lat: 40.2,
            lon: -110.2,
            forecasts: route.waypoints[0].forecasts
        });
        const forecast = {
            forecast_hours: [1],
            valid_times: ['2026-08-27T04:00:00Z'],
            routes: { basin_roads: route }
        };

        const mapData = buildForecastMapData(forecast, 0);
        expect(mapData.routes[0].points).toHaveLength(2);
        expect(mapData.routes[0].segments).toHaveLength(0);
    });
});
