import fs from 'fs';
import os from 'os';
import path from 'path';
import request from 'supertest';
import { jest } from '@jest/globals';
import app from '../server.js';
import { PRECIP_MESSAGES, PRECIP_ROWS, precipCounts, precipStamp } from '../gefsPrecip.js';
import { _resetWeatherForecastForTests } from '../routes/weatherForecast.js';
import { _resetUploadIndexForTests } from '../uploadIndex.js';

// GEFS rain and snow for the weather page: of the file's five daily amounts, the three John
// chose on 12 Dec 2026, as whole counts of model runs. The fixture is a real file: the 18Z run
// of 11 Dec 2026 as it reached basinwx.com.

const HOUR = 3600000;
const FILE = 'forecast_gefs_precip_20261211_1800Z.json';
const DOC = JSON.parse(fs.readFileSync(new URL(`./fixtures/${FILE}`, import.meta.url), 'utf8'));
const clone = () => JSON.parse(JSON.stringify(DOC));
const iso = (ms) => new Date(ms).toISOString().replace('.000Z', 'Z');
const stampOf = (ms) => `${iso(ms).slice(0, 10).replace(/-/g, '')}_${iso(ms).slice(11, 13)}${iso(ms).slice(14, 16)}Z`;

describe('precipCounts', () => {
    test('John\'s three amounts, in order: any rain or snow, 1 in of snow, 4 in of snow', () => {
        expect(PRECIP_ROWS.map(({ key, variable, thresholdIn }) => [key, variable, thresholdIn])).toEqual([
            ['any', 'precip_mm', 0.01], ['snow1', 'snowfall_cm', 1], ['snow4', 'snowfall_cm', 4],
        ]);
        const counts = precipCounts(DOC);
        expect(counts.rows.map((row) => [row.key, row.kind, row.thresholdIn])).toEqual([
            ['any', 'liquid', 0.01], ['snow1', 'snow', 1], ['snow4', 'snow', 4],
        ]);
    });

    test('each count is the whole number of runs, and recounts from the members\' daily totals', () => {
        const counts = precipCounts(DOC);
        expect(counts.rows[0].counts).toEqual([11, 23, 0, 1, 1, 4, 1, 2, 3, 2, 8, 5, 7, 3, 0, 1]);
        expect(counts.rows[1].counts).toEqual([0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 2, 2, 0, 2, 0, 0]);
        expect(counts.rows[2].counts).toEqual(Array(16).fill(0));
        for (const row of counts.rows) expect(row.of).toEqual(Array(16).fill(31));
        // The same numbers counted straight from each member's day, at the file's own thresholds.
        for (const [r, row] of counts.rows.entries()) {
            const entry = DOC.daily.exceedance.find((e) => e.variable === PRECIP_ROWS[r].variable && e.threshold_in === row.thresholdIn);
            const table = DOC.daily[entry.variable];
            const recount = DOC.daily.dates.map((_, i) => DOC.members.filter((m) => table[m][i] >= entry.threshold).length);
            expect(row.counts).toEqual(recount);
        }
    });

    test('the days as the file gives them, the first only part of a day', () => {
        const { days } = precipCounts(DOC);
        expect(days).toHaveLength(16);
        expect(days[0]).toEqual({ date: '2026-12-11', start: '2026-12-11T18:00:00Z', end: '2026-12-12T06:00:00Z', windows: 2, whole: false });
        expect(days[1]).toEqual({ date: '2026-12-12', start: '2026-12-12T06:00:00Z', end: '2026-12-13T06:00:00Z', windows: 4, whole: true });
        expect(days.slice(1).every((day) => day.whole)).toBe(true);
    });

    test('what the line under the chart needs: the height limit, the snow ratio, and where the cells change', () => {
        expect(precipCounts(DOC)).toMatchObject({
            members: 31, missing: 0, maxElevationM: 1850, snowRatio: 10,
            areaChange: { hour: 240, before: { cells: 9, elevationM: 1681.7 }, after: { cells: 3, elevationM: 1726 } },
        });
    });

    test('a day without a share is null, never zero', () => {
        const doc = clone();
        doc.daily.exceedance[0].share[3] = null;
        const row = precipCounts(doc).rows[0];
        expect(row.counts[3]).toBeNull();
        expect(row.of[3]).toBeNull();
    });

    test('a missing member lowers the number counted from, not the count', () => {
        const doc = clone();
        doc.daily.exceedance[0].members[1] = 30;
        doc.daily.exceedance[0].share[1] = 0.733; // 22 of 30
        const row = precipCounts(doc).rows[0];
        expect([row.counts[1], row.of[1]]).toEqual([22, 30]);
    });

    test('an amount the file does not carry is left out; with none of the three there is nothing to draw', () => {
        const doc = clone();
        doc.daily.exceedance = doc.daily.exceedance.filter((e) => !(e.variable === 'snowfall_cm' && e.threshold_in === 4));
        expect(precipCounts(doc).rows.map((row) => row.key)).toEqual(['any', 'snow1']);
        doc.daily.exceedance = doc.daily.exceedance.filter((e) => e.variable !== 'snowfall_cm' && e.threshold_in !== 0.01);
        expect(precipCounts(doc)).toBeNull();
        expect(precipCounts({})).toBeNull();
        expect(precipCounts(null)).toBeNull();
    });

    test('a share counted another way ("more than", not "at least") is not taken for John\'s', () => {
        const doc = clone();
        doc.daily.exceedance[0].comparison = '>';
        expect(precipCounts(doc).rows.map((row) => row.key)).toEqual(['snow1', 'snow4']);
    });

    test('precipStamp reads only this product\'s names', () => {
        expect(precipStamp(FILE)).toBe('20261211_1800Z');
        expect(precipStamp('forecast_gefs_weather_percentiles_20261211_1800Z.json')).toBeNull();
        expect(precipStamp(undefined)).toBeNull();
    });
});

describe('GET /api/weather-forecast/gefs/precip', () => {
    const originalCwd = process.cwd();
    let staticRoot;
    const write = (name, content) => {
        const file = path.join(staticRoot, 'forecasts', name);
        fs.mkdirSync(path.dirname(file), { recursive: true });
        fs.writeFileSync(file, typeof content === 'string' ? content : JSON.stringify(content));
    };
    // The newest six-hourly run that would have arrived by now: about twelve hours old.
    const recent = () => Math.floor(Date.now() / (6 * HOUR)) * 6 * HOUR - 12 * HOUR;
    const runAt = (init) => ({ ...clone(), init_time: iso(init) });

    beforeEach(() => {
        const root = fs.mkdtempSync(path.join(os.tmpdir(), 'gefs-precip-'));
        staticRoot = path.join(root, 'public', 'api', 'static');
        fs.mkdirSync(staticRoot, { recursive: true });
        process.chdir(root);
        _resetWeatherForecastForTests();
        _resetUploadIndexForTests();
        jest.spyOn(console, 'error').mockImplementation(() => {});
    });

    afterEach(() => {
        process.chdir(originalCwd);
        jest.restoreAllMocks();
    });

    test('the newest run\'s counts, about 2 kB, never cached by the browser', async () => {
        const init = recent();
        write(`forecast_gefs_precip_${stampOf(init - 6 * HOUR)}.json`, runAt(init - 6 * HOUR));
        write(`forecast_gefs_precip_${stampOf(init)}.json`, runAt(init));
        const res = await request(app).get('/api/weather-forecast/gefs/precip').expect(200);
        expect(res.body).toEqual({ status: 'ok', run: iso(init), filename: `forecast_gefs_precip_${stampOf(init)}.json`, counts: precipCounts(DOC) });
        expect(res.headers['cache-control']).toBe('no-store');
        expect(JSON.stringify(res.body).length).toBeLessThan(4000);
    });

    test('no file is a 200 that says so, not an error in every visitor\'s console', async () => {
        const res = await request(app).get('/api/weather-forecast/gefs/precip').expect(200);
        expect(res.body).toEqual({ status: 'unavailable', reason: 'none', run: null, message: PRECIP_MESSAGES.none });
    });

    test('a run more than thirty hours old is unavailable, with its run time and no counts', async () => {
        const init = recent() - 30 * HOUR;
        write(`forecast_gefs_precip_${stampOf(init)}.json`, runAt(init));
        const res = await request(app).get('/api/weather-forecast/gefs/precip').expect(200);
        expect(res.body).toEqual({ status: 'unavailable', reason: 'stale', run: iso(init), message: PRECIP_MESSAGES.stale });
    });

    test('a file with none of the three amounts says it cannot be read; one that does not parse is a 500', async () => {
        const init = recent();
        write(`forecast_gefs_precip_${stampOf(init)}.json`, { ...runAt(init), daily: { ...DOC.daily, exceedance: [] } });
        const empty = await request(app).get('/api/weather-forecast/gefs/precip').expect(200);
        expect(empty.body).toEqual({ status: 'unavailable', reason: 'unreadable', run: iso(init), message: PRECIP_MESSAGES.unreadable });

        _resetWeatherForecastForTests();
        _resetUploadIndexForTests();
        write(`forecast_gefs_precip_${stampOf(init + 6 * HOUR)}.json`, '{"daily": ');
        const broken = await request(app).get('/api/weather-forecast/gefs/precip').expect(500);
        expect(broken.body).toMatchObject({ status: 'unavailable', reason: 'unreadable' });
    });
});
