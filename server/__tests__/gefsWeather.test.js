import fs from 'fs';
import os from 'os';
import path from 'path';
import request from 'supertest';
import { jest } from '@jest/globals';
import app from '../server.js';
import { GEFS_MEMBER_COUNT, GEFS_MESSAGES, GEFS_STALE_AFTER_HOURS, bundleMembers, gefsState, memberNames, runStamp } from '../gefsWeather.js';
import { _resetWeatherForecastForTests } from '../routes/weatherForecast.js';
import { _resetUploadIndexForTests } from '../uploadIndex.js';

// The GEFS ensemble for the weather page: which run is shown, when none is, and the member
// files folded into one answer.

const HOUR = 3600000;
const VARIABLES = { temp: { units: '°C', description: 'Temperature' }, snow: { units: 'mm', description: 'Snow depth' } };
const iso = (ms) => new Date(ms).toISOString().replace('.000Z', 'Z');
const stampOf = (ms) => `${iso(ms).slice(0, 10).replace(/-/g, '')}_${iso(ms).slice(11, 13)}${iso(ms).slice(14, 16)}Z`;
const timesFrom = (init) => [0, 3, 6, 9].map((h) => iso(init + h * HOUR));
const member = (init, i, overrides = {}) => ({
    metadata: { init_datetime: iso(init), member: `clyfar${String(i).padStart(3, '0')}`, product_type: 'gefs_weather', variables: VARIABLES },
    forecast_times: timesFrom(init),
    weather: { temp: [null, i, i + 1, i + 2], snow: [null, 10, 10, 12] },
    ...overrides,
});
const percentiles = (init) => ({
    metadata: { init_datetime: iso(init), product_type: 'gefs_weather_percentiles', num_members: 31, percentiles: [10, 50, 90], variables: VARIABLES },
    forecast_times: timesFrom(init),
    weather_percentiles: { temp: { p10: [null, 1, 2, 3], p50: [null, 2, 3, 4], p90: [null, 3, 4, 5] }, snow: { p10: [null, 9, 9, 9], p50: [null, 10, 10, 10], p90: [null, 12, 12, 14] } },
});

describe('gefsState', () => {
    const now = Date.parse('2026-12-04T22:00:00Z');

    test('a run of ordinary age is shown', () => {
        for (const hours of [0, 11, 17, 29.9]) expect(gefsState(now - hours * HOUR, now)).toEqual({ status: 'ok' });
    });

    test('a run more than thirty hours old is stale: the charts say so and draw nothing', () => {
        expect(GEFS_STALE_AFTER_HOURS).toBe(30);
        expect(gefsState(now - 30 * HOUR, now)).toEqual({ status: 'ok' });
        expect(gefsState(now - 30 * HOUR - 1, now)).toEqual({ status: 'unavailable', reason: 'stale' });
        expect(gefsState(now - 90 * 24 * HOUR, now)).toEqual({ status: 'unavailable', reason: 'stale' });
    });

    test('a run dated ahead of the clock is not shown; a clock a few minutes out is forgiven', () => {
        expect(gefsState(now + 20 * 60000, now)).toEqual({ status: 'ok' });
        expect(gefsState(now + 6 * HOUR, now)).toEqual({ status: 'unavailable', reason: 'future' });
    });

    test('no run time is no run', () => {
        for (const none of [NaN, undefined, null, Infinity]) expect(gefsState(none, now)).toEqual({ status: 'unavailable', reason: 'none' });
    });

    test('every reason has words for the page', () => {
        for (const reason of ['none', 'stale', 'future', 'unreadable']) expect(GEFS_MESSAGES[reason]).toMatch(/GEFS/);
    });
});

describe('runStamp and memberNames', () => {
    test('the stamp in a percentiles file\'s name, and nothing from any other name', () => {
        expect(runStamp('forecast_gefs_weather_percentiles_20261204_0600Z.json')).toBe('20261204_0600Z');
        for (const other of ['forecast_gefs_weather_clyfar000_20261204_0600Z.json', 'forecast_gefs_weather_percentiles_latest.json',
            '../forecast_gefs_weather_percentiles_20261204_0600Z.json', 'forecast_gefs_weather_percentiles_20261204_0600Z.json.bak', null, undefined]) {
            expect(runStamp(other)).toBeNull();
        }
    });

    test('thirty-one member files for a run, clyfar000 to clyfar030', () => {
        const names = memberNames('20261204_0600Z');
        expect(names).toHaveLength(GEFS_MEMBER_COUNT);
        expect(names[0]).toBe('forecast_gefs_weather_clyfar000_20261204_0600Z.json');
        expect(names.at(-1)).toBe('forecast_gefs_weather_clyfar030_20261204_0600Z.json');
        expect(new Set(names).size).toBe(31);
    });
});

describe('bundleMembers', () => {
    const init = Date.parse('2026-12-04T06:00:00Z');
    const docs = [0, 1, 2].map((i) => member(init, i));

    test('one list per member for each variable, in the order of the members', () => {
        const bundle = bundleMembers(docs, iso(init));
        expect(bundle.members).toEqual(['clyfar000', 'clyfar001', 'clyfar002']);
        expect(bundle.times).toEqual(timesFrom(init));
        expect(bundle.variables).toEqual(VARIABLES);
        expect(bundle.series.temp).toEqual([[null, 0, 1, 2], [null, 1, 2, 3], [null, 2, 3, 4]]);
        expect(bundle.series.snow).toHaveLength(3);
    });

    test('a missing or unreadable member is left out, never filled in', () => {
        const bundle = bundleMembers([docs[0], null, docs[2], undefined, {}], iso(init));
        expect(bundle.members).toEqual(['clyfar000', 'clyfar002']);
        expect(bundle.series.temp).toHaveLength(2);
    });

    test('a member from another run, or on other times, is left out', () => {
        const other = member(init - 6 * HOUR, 5);
        const shifted = member(init, 6, { forecast_times: timesFrom(init + HOUR) });
        expect(bundleMembers([docs[0], other, shifted], iso(init)).members).toEqual(['clyfar000']);
    });

    test('a value a member lacks stays null', () => {
        const short = member(init, 7, { weather: { temp: [null, 5], snow: 'none' } });
        const bundle = bundleMembers([docs[0], short], iso(init));
        expect(bundle.series.temp[1]).toEqual([null, 5, null, null]);
        expect(bundle.series.snow[1]).toEqual([null, null, null, null]);
    });

    test('null when no file can be used', () => {
        for (const none of [[], [null, null], null, undefined, [member(init - HOUR, 0)]]) expect(bundleMembers(none, iso(init))).toBeNull();
    });
});

describe('GEFS routes', () => {
    const originalCwd = process.cwd();
    let staticRoot;
    const write = (name, content) => {
        const file = path.join(staticRoot, 'forecasts', name);
        fs.mkdirSync(path.dirname(file), { recursive: true });
        fs.writeFileSync(file, JSON.stringify(content));
    };
    const writeRun = (init, members = GEFS_MEMBER_COUNT) => {
        write(`forecast_gefs_weather_percentiles_${stampOf(init)}.json`, percentiles(init));
        for (let i = 0; i < members; i += 1) write(`forecast_gefs_weather_clyfar${String(i).padStart(3, '0')}_${stampOf(init)}.json`, member(init, i));
    };
    // The newest six-hourly run that would have arrived by now: about twelve hours old.
    const recent = () => Math.floor(Date.now() / (6 * HOUR)) * 6 * HOUR - 12 * HOUR;

    beforeEach(() => {
        const root = fs.mkdtempSync(path.join(os.tmpdir(), 'gefs-weather-'));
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

    test('percentiles: the newest run, passed through as sent', async () => {
        const init = recent();
        writeRun(init - 6 * HOUR);
        writeRun(init);
        const res = await request(app).get('/api/weather-forecast/gefs').expect(200);
        expect(res.body).toEqual({
            status: 'ok', run: iso(init), filename: `forecast_gefs_weather_percentiles_${stampOf(init)}.json`, forecast: percentiles(init),
        });
        expect(res.headers['cache-control']).toBe('no-store');
    });

    test('out of season there is no file: a 200 that says unavailable, not an error in every visitor\'s console', async () => {
        const none = await request(app).get('/api/weather-forecast/gefs').expect(200);
        expect(none.body).toEqual({ status: 'unavailable', reason: 'none', run: null, message: GEFS_MESSAGES.none });
        const members = await request(app).get('/api/weather-forecast/gefs/members').expect(200);
        expect(members.body).toMatchObject({ status: 'unavailable', reason: 'none' });
    });

    test('a run more than thirty hours old is unavailable on both routes, with its run time and no data', async () => {
        const init = recent() - 30 * HOUR;
        writeRun(init);
        for (const route of ['/api/weather-forecast/gefs', '/api/weather-forecast/gefs/members']) {
            const res = await request(app).get(route).expect(200);
            expect(res.body).toEqual({ status: 'unavailable', reason: 'stale', run: iso(init), message: GEFS_MESSAGES.stale });
        }
    });

    test('a percentiles file that cannot be parsed is a 500 that still says unavailable', async () => {
        const name = `forecast_gefs_weather_percentiles_${stampOf(recent())}.json`;
        fs.mkdirSync(path.join(staticRoot, 'forecasts'), { recursive: true });
        fs.writeFileSync(path.join(staticRoot, 'forecasts', name), '{"metadata": ');
        const res = await request(app).get('/api/weather-forecast/gefs').expect(500);
        expect(res.body).toMatchObject({ status: 'unavailable', reason: 'unreadable' });
    });

    test('members: all thirty-one of the newest run, as one answer', async () => {
        const init = recent();
        writeRun(init - 6 * HOUR);
        writeRun(init);
        const res = await request(app).get('/api/weather-forecast/gefs/members').expect(200);
        expect(res.body.status).toBe('ok');
        expect(res.body.run).toBe(iso(init));
        expect(res.body.members).toHaveLength(31);
        expect(res.body.times).toEqual(timesFrom(init));
        expect(Object.keys(res.body.series)).toEqual(['temp', 'snow']);
        expect(res.body.series.temp[30]).toEqual([null, 30, 31, 32]);
    });

    test('members: a complete bundle is built once for its run; the files are not read again', async () => {
        const init = recent();
        writeRun(init);
        await request(app).get('/api/weather-forecast/gefs/members').expect(200);
        // Take a member away: a second answer that still has it came from memory.
        fs.unlinkSync(path.join(staticRoot, 'forecasts', `forecast_gefs_weather_clyfar030_${stampOf(init)}.json`));
        const again = await request(app).get('/api/weather-forecast/gefs/members').expect(200);
        expect(again.body.members).toHaveLength(31);
    });

    test('members: a run still landing gives the members that are there, and is looked at again', async () => {
        const init = recent();
        writeRun(init, 12);
        const partial = await request(app).get('/api/weather-forecast/gefs/members').expect(200);
        expect(partial.body.status).toBe('ok');
        expect(partial.body.members).toHaveLength(12);
        // The rest arrive. An incomplete bundle is kept for a minute, then built again.
        for (let i = 12; i < 31; i += 1) write(`forecast_gefs_weather_clyfar${String(i).padStart(3, '0')}_${stampOf(init)}.json`, member(init, i));
        const soon = await request(app).get('/api/weather-forecast/gefs/members').expect(200);
        expect(soon.body.members).toHaveLength(12);
        const realNow = Date.now;
        jest.spyOn(Date, 'now').mockImplementation(() => realNow() + 61 * 1000);
        const later = await request(app).get('/api/weather-forecast/gefs/members').expect(200);
        expect(later.body.members).toHaveLength(31);
    });

    test('members: percentiles with no member files beside them is unavailable, not an empty chart', async () => {
        const init = recent();
        write(`forecast_gefs_weather_percentiles_${stampOf(init)}.json`, percentiles(init));
        const res = await request(app).get('/api/weather-forecast/gefs/members').expect(200);
        expect(res.body).toEqual({ status: 'unavailable', reason: 'none', run: iso(init), message: GEFS_MESSAGES.none });
    });

    test('the run is found in the upload index, never by listing the forecasts directory', () => {
        const source = fs.readFileSync(new URL('../routes/weatherForecast.js', import.meta.url), 'utf8');
        const gefs = source.slice(source.indexOf('// ── GEFS'), source.indexOf('/** Test hook. */'));
        expect(gefs).toMatch(/index\.latest\('forecasts', PERCENTILES_PREFIX\)/);
        expect(gefs).not.toMatch(/readdir/);
    });
});


test('use estimated solar lines only for a complete match of times and method', () => {
    const init = Date.parse('2026-12-01T00:00:00Z');
    const sun = { method: 'paired_3h_v1', forecast_times: timesFrom(init), units: 'W/m²', values: [null, 0, 4, 10] };
    const first = member(init, 0, { solar_3h: sun });
    expect(bundleMembers([first], iso(init)).solar3h.values).toEqual([sun.values]);
    expect(bundleMembers([first, member(init, 1)], iso(init)).solar3h).toBeUndefined();
    const bad = member(init, 1, { solar_3h: { ...sun, forecast_times: [...sun.forecast_times].reverse() } });
    expect(bundleMembers([first, bad], iso(init)).solar3h).toBeUndefined();
});
