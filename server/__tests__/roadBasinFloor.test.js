import { afterEach, beforeEach, describe, expect, it, jest } from '@jest/globals';

const fetch = jest.fn();
jest.unstable_mockModule('node-fetch', () => ({ default: fetch }));
let service;
let onBasinFloor;
let FLOOR_BOX;

const vernal = { id: 'vernal', name: 'US-40 @ Vernal', lat: 40.45, lng: -109.53 };
const daniels = { id: 'daniels', name: 'US-40 @ Daniels Summit', lat: 40.30, lng: -111.26 };
const sr150 = { cameraId: '1', cameraName: 'SR-150 @ Milepost 50, SU', snowDetected: true, snowLevel: 'light',
    confidence: 0.74, cameraLocation: { lat: 40.94457, lng: -110.83905 } };
const roosevelt = { cameraId: '2', cameraName: '200 N / SR-121 @ 300 W, RSV', snowDetected: false,
    cameraLocation: { lat: 40.30, lng: -109.99 } };

beforeEach(async () => {
    jest.resetModules();
    jest.spyOn(console, 'error').mockImplementation(() => {});
    jest.spyOn(console, 'log').mockImplementation(() => {});
    const module = await import('../roadWeatherService.js');
    ({ onBasinFloor } = module);
    ({ FLOOR_BOX } = await import('../statusLights.js'));
    service = new module.default({ getCachedResults: () => [sr150, roosevelt, { cameraId: '3' }] });
    jest.spyOn(service, 'loadHRRRForecast').mockReturnValue(null);
    jest.spyOn(service, 'fetchUDOTRoadConditions').mockResolvedValue([]);
    jest.spyOn(service, 'fetchUDOTCameras').mockResolvedValue([]);
    jest.spyOn(service, 'fetchUDOTWeatherStations').mockResolvedValue([vernal, daniels]);
});

afterEach(() => jest.restoreAllMocks());

describe('what the roads page may call "the Basin"', () => {
    it('is the box the homepage lights use', () => {
        expect(onBasinFloor(40.45, -109.53)).toBe(true);                    // Vernal
        expect(onBasinFloor(40.94457, -110.83905)).toBe(false);             // SR-150 milepost 50, north slope
        expect(onBasinFloor(40.30, -111.26)).toBe(false);                   // Daniels Summit
        expect(onBasinFloor(FLOOR_BOX.south, FLOOR_BOX.west)).toBe(true);
        expect(onBasinFloor(FLOOR_BOX.north + 0.001, -110)).toBe(false);
        for (const bad of [undefined, null, NaN, '40.45']) expect(onBasinFloor(bad, -109.53)).toBe(false);
    });

    it('marks every station and camera detection, and still sends them all for the map', async () => {
        const data = await service.getCompleteRoadData();
        expect(data.stations).toEqual([{ ...vernal, basinFloor: true }, { ...daniels, basinFloor: false }]);
        expect(data.cameraDetections).toEqual([
            { ...sr150, basinFloor: false }, { ...roosevelt, basinFloor: true }, { cameraId: '3', basinFloor: false }
        ]);
        expect(data.totalStations).toBe(2);
        expect(data.cameraAnalyzedLocations).toBe(3);
    });
});
