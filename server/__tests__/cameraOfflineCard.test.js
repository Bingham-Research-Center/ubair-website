import { beforeEach, afterEach, describe, expect, it, jest } from '@jest/globals';
import pngjs from 'pngjs';

// In place of a camera that is down UDOT serves a "This camera is offline" card, and the snow
// check graded it (#480). On the evening of 4 Dec 2026, 15 of 149 cameras were the card: 14
// read "Clear" and one, at 19 °F, "Light Snow".
//
// The cards here are drawn to the real one's proportions at a quarter of its size: dark blue,
// 5.85% white, a source label in the bottom right corner. UDOT's own picture is not kept in
// the repository; the service holds its signature, and these tests add the drawn card's.

const { PNG } = pngjs;
const fetch = jest.fn();
jest.unstable_mockModule('node-fetch', () => ({ default: fetch }));

function picture(paint, width = 320, height = 180) {
    const png = new PNG({ width, height });
    for (let y = 0, i = 0; y < height; y++) {
        for (let x = 0; x < width; x++, i += 4) {
            const [r, g, b] = paint(x, y);
            png.data[i] = r;
            png.data[i + 1] = g;
            png.data[i + 2] = b;
            png.data[i + 3] = 255;
        }
    }
    return PNG.sync.write(png, { deflateLevel: 1 });
}

const inBox = (x, y, [left, top, width, height]) => x >= left && x < left + width && y >= top && y < top + height;
const WHITE = [255, 255, 255];
const BLUE = [16, 40, 84];
const WORDS = [76, 75, 167, 20];
const label = (width) => [313 - width, 170, width, 3];
const card = (labelWidth, words = WORDS) => picture((x, y) => (inBox(x, y, words) || inBox(x, y, label(labelWidth)) ? WHITE : BLUE));

const CARD_BDX = card(10);
const CARD_ARCH = card(13);
const CARD_REDRAWN = card(10, [77, 75, 167, 20]);
// A stand-in for a view of a road: bands of colour, none of them the card's.
const FRAME = picture((x, y) => [(y * 7) % 180, (y * 3) % 150, ((x >> 4) * 9) % 120]);

const reply = (bytes, type) => ({
    ok: true, status: 200, buffer: async () => bytes,
    headers: { get: (name) => (name.toLowerCase() === 'content-type' ? type : null) },
});
const GRADED = ['none', 'light', 'moderate', 'heavy'];

let service;
let stock;
let pictureSignature;
let UDOT_OFFLINE_CARDS;

beforeEach(async () => {
    jest.resetModules();
    fetch.mockReset();
    jest.spyOn(console, 'error').mockImplementation(() => {});
    jest.spyOn(console, 'debug').mockImplementation(() => {});
    const module = await import('../snowDetectionService.js');
    ({ pictureSignature, UDOT_OFFLINE_CARDS } = module);
    stock = new module.default();
    service = new module.default();
    service.offlineCards.add(pictureSignature(PNG.sync.read(CARD_BDX)));
});

afterEach(() => jest.restoreAllMocks());

describe('the signature of a picture', () => {
    const signature = (bytes) => pictureSignature(PNG.sync.read(bytes));

    it('is the same for two cards that differ only in the corner label', () => {
        expect(CARD_ARCH.equals(CARD_BDX)).toBe(false);
        expect(signature(CARD_ARCH)).toBe(signature(CARD_BDX));
    });

    it('differs when the card is redrawn, and for a view of a road', () => {
        expect(signature(CARD_REDRAWN)).not.toBe(signature(CARD_BDX));
        expect(signature(FRAME)).not.toBe(signature(CARD_BDX));
    });

    it('is held for the card UDOT served on 4 Dec 2026', () => {
        expect(UDOT_OFFLINE_CARDS).toEqual(['1280x720:ef0a673272deba34c6ed39dbf143bfdaef4d733ad0ac9ed606099ac1dd1afa0c']);
        expect([...stock.offlineCards]).toEqual(UDOT_OFFLINE_CARDS);
    });
});

describe('the offline card', () => {
    const weathers = [null, { airTemperature: 19 }, { airTemperature: 30 }];

    it.each(weathers)('is given no snow level, whatever the weather (%j)', async (weather) => {
        for (const bytes of [CARD_BDX, CARD_ARCH]) {
            const result = await service.processImageForSnow(bytes, 'card', service.checkTemperatureConditions(weather));
            expect(result).toMatchObject({
                snowLevel: 'unknown', snowDetected: false, confidence: 0, whitePixelPercentage: 0,
                error: 'camera_offline', contentType: 'image/png',
            });
        }
    });

    it('was graded before: "none" at 5.85% white, and "light" once 19 °F raised it past 8%', async () => {
        const asAPicture = (weather) => stock.processImageForSnow(CARD_BDX, 'card', stock.checkTemperatureConditions(weather));
        const mild = await asAPicture(null);
        expect(mild).toMatchObject({ snowLevel: 'none' });
        expect(mild.whitePixelPercentage).toBeCloseTo(5.85, 2);
        const cold = await asAPicture({ airTemperature: 19 });
        expect(cold).toMatchObject({ snowLevel: 'light', snowDetected: true });
        expect(cold.whitePixelPercentage).toBeCloseTo(8.78, 2);
    });

    it('a redrawn card is graded as a picture until its signature is added', async () => {
        expect((await service.processImageForSnow(CARD_REDRAWN, 'card')).error).toBeUndefined();
        service.offlineCards.add(pictureSignature(PNG.sync.read(CARD_REDRAWN)));
        expect((await service.processImageForSnow(CARD_REDRAWN, 'card')).error).toBe('camera_offline');
    });

    it('leaves a view of a road to be graded, at the same size and as a PNG', async () => {
        const result = await service.processImageForSnow(FRAME, 'frame');
        expect(GRADED).toContain(result.snowLevel);
        expect(result.error).toBeUndefined();
    });
});

describe('a look at one view', () => {
    it('reads the card as unknown, remembers nothing of it, and asks once', async () => {
        fetch.mockResolvedValue(reply(CARD_ARCH, 'image/png'));
        const first = await service.analyzeImageForSnow('https://cameras.test/1', '1', { airTemperature: 19 }, '1:view:0');
        expect(first).toMatchObject({
            cameraId: '1', analysisKey: '1:view:0', snowLevel: 'unknown', snowDetected: false, error: 'camera_offline',
        });
        expect(service.detectionHistory.has('1:view:0')).toBe(false);
        expect(await service.analyzeImageForSnow('https://cameras.test/1', '1', { airTemperature: 19 }, '1:view:0')).toEqual(first);
        expect(fetch).toHaveBeenCalledTimes(1);
    });

    it.each([
        ['an error page', Buffer.from('<!DOCTYPE html><html><body><h1>503 Service Unavailable</h1></body></html>'), 'text/html', 'not_an_image'],
        ['JSON', Buffer.from('{"error":"camera not found"}'), 'application/json', 'not_an_image'],
        ['words with no content type', Buffer.from('camera unavailable'), null, 'not_an_image'],
        ['nothing at all', Buffer.alloc(0), null, 'not_an_image'],
        ['an error page called a JPEG', Buffer.from('<html><body>Bad Gateway</body></html>'), 'image/jpeg', 'error'],
    ])('reads %s as unknown, and asks again at the next look', async (name, bytes, type, error) => {
        fetch.mockResolvedValue(reply(bytes, type));
        const result = await service.analyzeImageForSnow('https://cameras.test/2', '2', null, '2:view:0');
        expect(result).toMatchObject({ cameraId: '2', analysisKey: '2:view:0', snowLevel: 'unknown', snowDetected: false, error });
        expect(service.detectionHistory.has('2:view:0')).toBe(false);
        await service.analyzeImageForSnow('https://cameras.test/2', '2', null, '2:view:0');
        expect(fetch).toHaveBeenCalledTimes(2);
    });

    it('still grades a view of a road and remembers it', async () => {
        fetch.mockResolvedValue(reply(FRAME, 'image/png'));
        const result = await service.analyzeImageForSnow('https://cameras.test/3', '3', null, '3:view:0');
        expect(GRADED).toContain(result.snowLevel);
        expect(result.error).toBeUndefined();
        expect(service.detectionHistory.get('3:view:0')).toHaveLength(1);
    });
});

describe('a camera', () => {
    const camera = (...urls) => ({
        id: 171642, name: 'SR-31 at milepost 13', lat: 39.62, lng: -111.3,
        views: urls.map((url, index) => ({ url, status: 'Enabled', description: `View ${index + 1}` })),
    });
    const serve = (pictures) => fetch.mockImplementation(async (url) => reply(pictures[url], 'image/png'));

    it('whose only view is the card has no snow level', async () => {
        serve({ 'https://cameras.test/a': CARD_BDX });
        const [detection] = await service.analyzeCamerasBatch([camera('https://cameras.test/a')]);
        expect(detection).toMatchObject({
            cameraId: '171642', snowLevel: 'unknown', snowDetected: false, confidence: 0, error: 'no_valid_views',
            aggregation: { viewsAvailable: 1, viewsAnalyzed: 0 },
        });
        expect(detection.perViewDetections).toEqual([expect.objectContaining({ snowLevel: 'unknown', error: 'camera_offline' })]);
    });

    it('with one view down is graded from the view that works', async () => {
        serve({ 'https://cameras.test/a': CARD_BDX, 'https://cameras.test/b': FRAME });
        const [detection] = await service.analyzeCamerasBatch([camera('https://cameras.test/a', 'https://cameras.test/b')]);
        expect(GRADED).toContain(detection.snowLevel);
        expect(detection.aggregation).toMatchObject({ viewsAvailable: 2, viewsAnalyzed: 1 });
        expect(detection.perViewDetections.map((view) => view.error)).toEqual(['camera_offline', null]);
    });
});
