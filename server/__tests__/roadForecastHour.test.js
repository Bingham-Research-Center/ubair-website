import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it, jest } from '@jest/globals';

const fetch = jest.fn();
jest.unstable_mockModule('node-fetch', () => ({ default: fetch }));

// A real run: it began at 05:00Z on 20 Nov 2026, was made at 06:22Z, and holds 06:00Z to 17:00Z.
const run = JSON.parse(fs.readFileSync(new URL('./fixtures/road_forecast_hazards_20261120.json', import.meta.url), 'utf8'));
const at = clock => Date.parse(`2026-11-20T${clock}:00Z`);
const MIN = 60 * 1000;

let service;
let forecastHourNow;

beforeEach(async () => {
    jest.resetModules();
    jest.spyOn(console, 'log').mockImplementation(() => {});
    jest.spyOn(console, 'warn').mockImplementation(() => {});
    const module = await import('../roadWeatherService.js');
    ({ forecastHourNow } = module);
    service = new module.default({ getCachedResults: () => [] });
});

afterEach(() => jest.restoreAllMocks());

describe('the forecast hour in progress (#484)', () => {
    const hours = run.points[0].forecasts;

    it.each([
        ['when the run arrives, 82 minutes after it began', '06:22', '07:00'],
        ['an hour after that, as the next run is due', '07:22', '08:00'],
        ['on an hour exactly', '08:00', '08:00'],
        ['a minute past an hour', '08:01', '09:00'],
        ['before the first hour', '05:30', '06:00'],
        ['on the last hour', '17:00', '17:00']
    ])('%s it is the first hour not yet past', (_, clock, valid) => {
        expect(forecastHourNow(hours, at(clock)).valid_time).toBe(`2026-11-20T${valid}:00Z`);
    });

    it('is never the first hour of a run that has arrived: that hour is already past', () => {
        expect(forecastHourNow(hours, Date.parse(run.generated_at))).not.toBe(hours[0]);
        expect(Date.parse(hours[0].valid_time)).toBeLessThan(Date.parse(run.generated_at));
    });

    it.each([
        ['past the last hour', hours, at('17:01')],
        ['more than an hour before the first', hours, at('04:59')],
        ['with hours whose times cannot be read', [{ valid_time: 'soon', temp_2m: 1 }, { temp_2m: 2 }, null], at('06:22')],
        ['with a gap of more than an hour to the next', [hours[0], hours[5]], at('06:22')],
        ['with no list of hours', undefined, at('06:22')]
    ])('there is none %s', (_, list, now) => {
        expect(forecastHourNow(list, now)).toBeNull();
    });

    it('does not depend on the order the file lists its hours in', () => {
        const backwards = [...hours].reverse();
        expect(forecastHourNow(backwards, at('06:22')).valid_time).toBe('2026-11-20T07:00:00Z');
        // On the hour two are within reach, this one and the next: the nearer is taken.
        expect(forecastHourNow(backwards, at('08:00')).valid_time).toBe('2026-11-20T08:00:00Z');
    });
});

describe('the map blend reads that hour', () => {
    const road = { name: 'US-40', route: 'US-40', coordinates: [[40.3, -110], [40.4, -110]] };
    const dry = { temp_2m: 6, wind_speed_10m: 2, visibility: 16, precip_1hr: 0, precip_type: 'none' };
    const snowing = { temp_2m: -4, wind_speed_10m: 2, visibility: 16, precip_1hr: 1.2, precip_type: 'snow' };
    const forecastOf = (...hourly) => ({ points: [{ lat: 40.35, lon: -110, forecasts: hourly.map((hour, index) => (
        { valid_time: new Date(at('06:00') + index * 60 * MIN).toISOString(), ...hour })) }] });
    const forecastSource = forecast => service.gatherSourcesForSegment(road, forecast, [], [])
        .find(source => source.name === 'hrrr');

    beforeEach(() => jest.spyOn(Date, 'now').mockReturnValue(at('06:22')));

    it('snow that ended in the first hour does not colour the road now', () => {
        expect(forecastSource(forecastOf(snowing, dry))).toMatchObject({ condition: 'green' });
    });

    it('snow that begins this hour does, though the first hour was dry', () => {
        expect(forecastSource(forecastOf(dry, snowing))).toMatchObject({ condition: 'red', status: 'Likely Icy' });
    });

    it('reads the values of the hour in progress from a real run', () => {
        const point = run.points[0];
        expect(service.getHRRRConditionAtPoint(point.lat, point.lon, run))
            .toMatchObject({ temperature: point.forecasts[1].temp_2m, windSpeed: point.forecasts[1].wind_speed_10m });
        expect(point.forecasts[1].wind_speed_10m).not.toBe(point.forecasts[0].wind_speed_10m);
    });

    it('a run with no hour for now gives the road no forecast, not its first hour', () => {
        Date.now.mockReturnValue(at('17:30'));
        expect(service.getHRRRConditionAtPoint(40.35, -110, forecastOf(snowing, snowing))).toBeNull();
        expect(forecastSource(forecastOf(snowing, snowing))).toBeUndefined();
    });
});

describe('the forecast file', () => {
    let folder;
    const began = minutesAgo => new Date(Date.now() - minutesAgo * MIN).toISOString();
    // As an upload does it (replaceWithCopy in routes/dataUpload.js): a whole new file, in one step.
    const send = (body, written) => {
        const target = path.join(folder, 'latest.json');
        fs.writeFileSync(`${target}.part`, typeof body === 'string' ? body : JSON.stringify(body));
        fs.renameSync(`${target}.part`, target);
        if (written) fs.utimesSync(target, written, written);
    };

    beforeEach(() => {
        jest.spyOn(Date, 'now').mockReturnValue(at('06:22'));
        const cwd = fs.mkdtempSync(path.join(os.tmpdir(), 'road-forecast-'));
        folder = path.join(cwd, 'public', 'api', 'static', 'road-forecast');
        fs.mkdirSync(folder, { recursive: true });
        jest.spyOn(process, 'cwd').mockReturnValue(cwd);
    });

    afterEach(() => fs.rmSync(path.resolve(folder, '../../../..'), { recursive: true, force: true }));

    it('a new run is used by the next request, not up to an hour later', () => {
        send({ init_time: began(140), points: [] });
        expect(service.loadHRRRForecast().init_time).toBe(began(140));
        send({ init_time: began(80), points: [], model: 'hrrr' });
        expect(service.loadHRRRForecast().init_time).toBe(began(80));
    });

    it('is read from disk once while it does not change', () => {
        send({ init_time: began(80), points: [] });
        const read = jest.spyOn(fs, 'readFileSync');
        const first = service.loadHRRRForecast();
        expect(service.loadHRRRForecast()).toBe(first);
        expect(service.loadHRRRForecast()).toBe(first);
        expect(read).toHaveBeenCalledTimes(1);
    });

    it('a run that passes three hours old while it is held is no longer used', () => {
        send({ init_time: began(179), points: [] });
        expect(service.loadHRRRForecast()).not.toBeNull();
        Date.now.mockReturnValue(at('06:24'));
        expect(service.loadHRRRForecast()).toBeNull();
    });

    it.each([
        ['no init_time', { points: [] }],
        ['an init_time that is not a time', { init_time: 'latest', points: [] }],
        ['nothing but null', 'null']
    ])('a file with %s is not used: its age cannot be known', (_, body) => {
        send(body);
        expect(service.loadHRRRForecast()).toBeNull();
    });

    it('a file that cannot be read is not used, and the good one after it is', () => {
        // The good file has the first one's size and the first one's time, as two files written
        // within one tick of the disk's clock have: the run held from the first is not it.
        const written = new Date(at('06:22'));
        send({ init_time: began(140), points: [] }, written);
        expect(service.loadHRRRForecast()).not.toBeNull();
        send('{ "init_time": ');
        expect(service.loadHRRRForecast()).toBeNull();
        send({ init_time: began(80), points: [] }, written);
        expect(service.loadHRRRForecast().init_time).toBe(began(80));
    });

    it('there is no forecast when there is no file', () => {
        expect(service.loadHRRRForecast()).toBeNull();
    });
});
