import { afterEach, beforeEach, expect, it, jest } from '@jest/globals';

// #485: only the experimental toggle read a camera's per-view breakdown. The scheduler keeps it;
// the road answer every visitor is sent does not carry it.

const fetch = jest.fn();
jest.unstable_mockModule('node-fetch', () => ({ default: fetch }));

const read = {
    cameraId: '175364', cameraName: '200 N / SR-121 @ 300 W, RSV', cameraLocation: { lat: 40.30221, lng: -109.99724 },
    snowDetected: false, snowLevel: 'none', confidence: 0.95, temperatureOverride: true, temperature: 37,
    reason: 'Dry pavement reported', rwisData: { stationName: 'US-40 @ MP 105 Myton', distance: 8, tooDistant: false },
};
const perView = {
    perViewDetections: [{ viewIndex: 0, description: 'View 1', snowLevel: 'none', confidence: 0.95 }],
    aggregation: { policy: 'worst_case_max', mixed: false, confidenceSpread: 0, viewsAvailable: 1, viewsAnalyzed: 1 },
    displayState: 'clear',
};
let service;
let held;

beforeEach(async () => {
    jest.resetModules();
    jest.spyOn(console, 'error').mockImplementation(() => {});
    jest.spyOn(console, 'log').mockImplementation(() => {});
    held = [{ ...read, ...perView }];
    const module = await import('../roadWeatherService.js');
    service = new module.default({ getCachedResults: () => held });
    jest.spyOn(service, 'loadHRRRForecast').mockReturnValue(null);
    for (const feed of ['fetchUDOTRoadConditions', 'fetchUDOTCameras', 'fetchUDOTWeatherStations']) {
        jest.spyOn(service, feed).mockResolvedValue([]);
    }
});

afterEach(() => jest.restoreAllMocks());

it('sends a camera its result without the per-view breakdown', async () => {
    const data = await service.getCompleteRoadData();
    expect(data.cameraDetections).toEqual([{ ...read, basinFloor: true }]);
    expect(data.cameraAnalyzedLocations).toBe(1);
});

it('leaves the copy the scheduler holds as it was', async () => {
    await service.getCompleteRoadData();
    expect(held).toEqual([{ ...read, ...perView }]);
});

it('gives the blend the whole record, as before', async () => {
    const gather = jest.spyOn(service, 'gatherSourcesForSegment');
    service.fetchUDOTRoadConditions.mockResolvedValue([{ id: 1, name: 'US-40 Roosevelt to Vernal',
        coordinates: [[40.30, -109.99], [40.45, -109.53]], condition: { condition: 'green', status: 'Clear' } }]);
    await service.getCompleteRoadData();
    expect(gather.mock.calls[0][2]).toBe(held);
});
