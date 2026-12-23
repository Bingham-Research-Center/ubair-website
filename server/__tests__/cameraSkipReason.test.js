import { beforeEach, afterEach, describe, expect, it, jest } from '@jest/globals';
import pngjs from 'pngjs';

// A picture skipped as too warm or dry is never read, and the reason was dropped on the way to
// the popup (#480). On the evening of 4 Dec 2026 ten cameras around Roosevelt took the Myton
// station's reading (pavement "Damp" at 37 °F, air 35 °F) and showed "Clear" at 95% during the
// storm, with nothing to say no picture had been looked at. The station and the camera here
// are those, as UDOT sent them.

const { PNG } = pngjs;
const fetch = jest.fn();
jest.unstable_mockModule('node-fetch', () => ({ default: fetch }));

const MYTON = {
    id: 1650246, name: 'US-40 @ MP 105 Myton', lat: 40.19943, lng: -110.06792,
    surfaceStatus: 'Damp', surfaceTemp: '36.7', airTemperature: '34.96', precipitation: null,
};
const ROOSEVELT = {
    id: 175364, name: '200 N / SR-121 @ 300 W, RSV', lat: 40.30221, lng: -109.99724,
    views: [{ url: 'https://cameras.test/175364', status: 'Enabled', description: 'View 1' }],
};
const station = (changes = {}) => ({ ...MYTON, lastUpdated: new Date().toISOString(), ...changes });

const greyPicture = () => {
    const grey = new PNG({ width: 8, height: 8 });
    grey.data.fill(120);
    return { ok: true, status: 200, buffer: async () => PNG.sync.write(grey), headers: { get: () => 'image/png' } };
};

let service;

beforeEach(async () => {
    jest.resetModules();
    fetch.mockReset();
    jest.spyOn(console, 'debug').mockImplementation(() => {});
    const { default: SnowDetectionService } = await import('../snowDetectionService.js');
    service = new SnowDetectionService();
});

afterEach(() => jest.restoreAllMocks());

describe('a picture that is skipped', () => {
    it('is not 4 Dec at Roosevelt any more: warm pavement under colder air has its picture read (John, 23 Dec)', async () => {
        fetch.mockResolvedValue(greyPicture());
        const [detection] = await service.analyzeCamerasBatch([ROOSEVELT], [station()]);
        expect(fetch).toHaveBeenCalledTimes(1);
        expect(detection).toMatchObject({ temperatureOverride: false, reason: null });
    });

    it('says it was too warm, by the pavement reading, when the air is above 36 °F too', async () => {
        const [detection] = await service.analyzeCamerasBatch([ROOSEVELT], [station({ airTemperature: '36.4' })]);
        const reason = 'Using road surface temp. Too warm for snow (37°F)';
        expect(fetch).not.toHaveBeenCalled();
        expect(detection).toMatchObject({
            cameraId: '175364', temperatureOverride: true, snowLevel: 'none', confidence: 0.95, temperature: 37, reason,
        });
        expect(detection.perViewDetections).toEqual([expect.objectContaining({ temperatureOverride: true, reason })]);
    });

    it('says a dry pavement report was the reason, with no stray space', async () => {
        const [detection] = await service.analyzeCamerasBatch([ROOSEVELT], [station({ surfaceStatus: 'Dry', surfaceTemp: '20.1' })]);
        expect(fetch).not.toHaveBeenCalled();
        expect(detection).toMatchObject({ temperatureOverride: true, reason: 'Using road surface temp. RWIS reports dry surface.' });
    });

    it('says so from the air temperature when the station has no pavement sensor', async () => {
        const [detection] = await service.analyzeCamerasBatch(
            [ROOSEVELT], [station({ surfaceStatus: null, surfaceTemp: null, airTemperature: '38.4' })]);
        expect(detection).toMatchObject({ temperatureOverride: true, reason: 'Too warm for snow (38°F)' });
    });
});

describe('a picture that is read', () => {
    it('carries no skip reason', async () => {
        const grey = new PNG({ width: 8, height: 8 });
        grey.data.fill(120);
        fetch.mockResolvedValue({
            ok: true, status: 200, buffer: async () => PNG.sync.write(grey), headers: { get: () => 'image/png' },
        });
        const [detection] = await service.analyzeCamerasBatch([ROOSEVELT], [station({ surfaceStatus: 'Wet', surfaceTemp: '30.2' })]);
        expect(fetch).toHaveBeenCalledTimes(1);
        expect(detection).toMatchObject({ temperatureOverride: false, reason: null });
        expect(detection.perViewDetections).toEqual([expect.objectContaining({ temperatureOverride: false, reason: null })]);
    });
});
