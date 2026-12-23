import { beforeEach, afterEach, describe, expect, it, jest } from '@jest/globals';
import SnowDetectionService, { VERDICT_MAX_AGE_MS } from '../snowDetectionService.js';
import CameraAnalysisScheduler from '../cameraAnalysisScheduler.js';

// John's calls of 23 Dec 2026 on the camera snow check (#480): a verdict lives two hours; a
// picture is passed over as too warm only when air and pavement are both above 36 °F; the frame
// in hand is counted once; cold does not make "no snow" surer.

const MINUTE = 60 * 1000;
let service;

beforeEach(() => {
    jest.spyOn(console, 'debug').mockImplementation(() => {});
    jest.spyOn(console, 'log').mockImplementation(() => {});
    service = new SnowDetectionService();
});
afterEach(() => jest.restoreAllMocks());

describe('the too-warm skip', () => {
    const check = (surfaceTemp, airTemperature) => service.checkTemperatureConditions({ surfaceTemp, airTemperature });

    it('the limit is two hours', () => expect(VERDICT_MAX_AGE_MS).toBe(120 * MINUTE));

    it('skips when air and pavement are both above 36 °F', () => {
        expect(check('37', '36.5')).toMatchObject({ skipAnalysis: true, temperature: 37, temperatureFactor: 0 });
    });

    it('reads the picture, on the air reading, when only the pavement is above 36 °F', () => {
        const result = check('36.7', '34.96');
        expect(result).toMatchObject({ skipAnalysis: false, temperature: 35, temperatureFactor: 1 });
        expect(result.reason).toBe('Pavement 37°F, air 35°F: using air temp. Snow possible (35°F)');
    });

    it('reads the picture, on the pavement reading, when only the air is above 36 °F', () => {
        expect(check('31', '38')).toMatchObject({ skipAnalysis: false, temperature: 31 });
    });

    it('with one reading, that reading decides, as before', () => {
        expect(check(null, '38')).toMatchObject({ skipAnalysis: true });
        expect(check('38', null)).toMatchObject({ skipAnalysis: true });
        expect(check('36', null)).toMatchObject({ skipAnalysis: false });
    });

    it('a dry pavement report still skips, whatever the air reads', () => {
        const result = service.checkTemperatureConditions({ surfaceStatus: 'Dry', surfaceTemp: '37', airTemperature: '30' });
        expect(result.skipAnalysis).toBe(true);
    });
});

describe('smoothing', () => {
    const frame = (whitePixelPercentage, minutesAgo, now) => ({
        whitePixelPercentage, snowLevel: service.determineSnowLevel(whitePixelPercentage), timestamp: now - minutesAgo * MINUTE,
    });
    const smooth = (earlier, current) => {
        service.detectionHistory.set('cam', [...earlier, current]);
        return service.applyTemporalSmoothing('cam', current);
    };

    it('counts the frame in hand once', () => {
        const now = Date.now();
        const result = smooth([frame(0, 75, now)], frame(30, 0, now));
        // Counted twice it was (0 + 30 + 30) / 3 = 20, "moderate".
        expect(result.whitePixelPercentage).toBe(15);
        expect(result.snowLevel).toBe('light');
    });

    it('takes two earlier frames at most', () => {
        const now = Date.now();
        const result = smooth([frame(90, 100, now), frame(0, 60, now), frame(0, 30, now)], frame(30, 0, now));
        expect(result.whitePixelPercentage).toBe(10);
    });

    it('leaves out a frame more than two hours older than the one in hand', () => {
        const now = Date.now();
        const result = smooth([frame(60, 121, now), frame(0, 75, now)], frame(30, 0, now));
        expect(result.whitePixelPercentage).toBe(15);
    });

    it('a frame with nothing recent before it stands as it is', () => {
        const now = Date.now();
        const current = frame(30, 0, now);
        expect(smooth([frame(0, 150, now)], current)).toBe(current);
    });
});

describe('confidence in "no snow"', () => {
    it('is the same at 10 °F as at 30 °F', () => {
        const at = (airTemperature) => service.calculateConfidence(1, 'none', 'cam-cold', service.checkTemperatureConditions({ airTemperature }));
        expect(at('10')).toBe(at('30'));
        expect(at('10')).toBe(service.calculateConfidence(1, 'none', 'cam-cold', null));
    });

    it('cold still backs a snow verdict', () => {
        const at = (airTemperature) => service.calculateConfidence(25, 'moderate', 'cam-cold', service.checkTemperatureConditions({ airTemperature }));
        expect(at('10')).toBeGreaterThan(at('30'));
    });
});

describe('the verdicts the road answer is given', () => {
    let scheduler;
    beforeEach(() => { scheduler = new CameraAnalysisScheduler(); });
    afterEach(() => scheduler.stop());

    it('leave out a verdict more than two hours old', () => {
        const now = Date.now();
        scheduler.cache.set('camera_1', { cameraId: '1', snowLevel: 'none', timestamp: now - 119 * MINUTE });
        scheduler.cache.set('camera_2', { cameraId: '2', snowLevel: 'light', timestamp: now - 121 * MINUTE });
        scheduler.cache.set('all_camera_detections', [{ cameraId: '3', snowLevel: 'heavy', timestamp: now - 300 * MINUTE }]);
        expect(scheduler.getCachedResults().map((result) => result.cameraId)).toEqual(['1']);
    });
});
