import { LONG_RUN_MAX_AGE_HOURS, LONG_RUN_PREFIX, joinRuns } from '../pointRuns.js';

// One chart from two HRRR point runs: the newest hourly run, then the later hours of the
// newest 48-hour run (producer ask P13).

const HOUR = 60 * 60 * 1000;
const iso = (ms) => new Date(ms).toISOString().replace('.000Z', 'Z');
const VARIABLES = { temp_2m_c: { units: 'Celsius' }, rainfall_1h_mm: { units: 'mm' } };

// A run that starts at `init` with `steps` hourly times. Every value says which run it is from
// and which hour it is for, so a test can see where each number came from.
function run(init, steps, { tag, ids = ['vernal', 'myton'], variables = VARIABLES } = {}) {
    const start = Date.parse(init);
    const hourOf = (i) => (start + i * HOUR) / HOUR;
    return {
        model: 'hrrr',
        product: 'waypoint_forecast',
        init_time: init,
        valid_times: Array.from({ length: steps }, (_, i) => iso(start + i * HOUR)),
        variables,
        stations: ids.map((id) => ({
            id, name: id, lat: 40, lon: -110, elevation_m: 1600, reference_stid: null,
            forecasts: Object.fromEntries(Object.keys(variables).map((variable) => [
                variable, Array.from({ length: steps }, (_, i) => tag * 1e6 + hourOf(i)),
            ])),
        })),
    };
}

const HOURLY = run('2026-12-05T05:00:00Z', 19, { tag: 1 });   // 05Z to 23Z
const LONG = run('2026-12-05T00:00:00Z', 49, { tag: 2 });     // 00Z to 00Z two days on
const NOW = Date.parse('2026-12-05T07:00:00Z');

describe('joinRuns', () => {
    test('the file name the producer and the website agreed', () => {
        expect(LONG_RUN_PREFIX).toBe('forecast_hrrr_points48_us40_dense_');
    });

    test('the hourly run first, then every later hour of the long run', () => {
        const { forecast, extended } = joinRuns(HOURLY, LONG, NOW);
        expect(extended).toEqual({ from: '2026-12-06T00:00:00Z', init_time: '2026-12-05T00:00:00Z', hours: 25 });
        expect(forecast.extended).toEqual(extended);
        expect(forecast.valid_times).toHaveLength(19 + 25);
        expect(forecast.valid_times.slice(0, 19)).toEqual(HOURLY.valid_times);
        expect(forecast.valid_times[19]).toBe('2026-12-06T00:00:00Z');
        expect(forecast.valid_times.at(-1)).toBe('2026-12-07T00:00:00Z');
        // Hours an hour apart all the way through: no gap and no repeat at the join.
        const ms = forecast.valid_times.map((time) => Date.parse(time));
        expect(ms.every((t, i) => i === 0 || t - ms[i - 1] === HOUR)).toBe(true);
    });

    test('the newest run always wins: no hour it covers is taken from the long run', () => {
        const { forecast } = joinRuns(HOURLY, LONG, NOW);
        const temps = forecast.stations[0].forecasts.temp_2m_c;
        expect(temps).toHaveLength(44);
        expect(temps.slice(0, 19).every((value) => Math.floor(value / 1e6) === 1)).toBe(true);
        expect(temps.slice(19).every((value) => Math.floor(value / 1e6) === 2)).toBe(true);
        // And each added value is the long run's own value for that very hour.
        forecast.valid_times.forEach((time, i) => expect(temps[i] % 1e6).toBe(Date.parse(time) / HOUR));
    });

    test('the hourly run is handed back untouched when there is nothing to add', () => {
        for (const long of [null, undefined, {}, { ...LONG, model: 'rrfs' }, { ...LONG, valid_times: 'none' }, { ...LONG, stations: null }]) {
            const joined = joinRuns(HOURLY, long, NOW);
            expect(joined.extended).toBeNull();
            expect(joined.forecast).toBe(HOURLY);
        }
        // A long run that ends no later than the hourly one has nothing to add.
        expect(joinRuns(HOURLY, run('2026-12-05T00:00:00Z', 19, { tag: 2 }), NOW).extended).toBeNull();
        expect(HOURLY.valid_times).toHaveLength(19);
        expect(HOURLY.extended).toBeUndefined();
    });

    test('a long run older than the limit, or stamped in the future, is left off', () => {
        const justInside = Date.parse(LONG.init_time) + LONG_RUN_MAX_AGE_HOURS * HOUR;
        expect(joinRuns(HOURLY, LONG, justInside).extended).not.toBeNull();
        expect(joinRuns(HOURLY, LONG, justInside + 1).extended).toBeNull();
        expect(joinRuns(HOURLY, LONG, Date.parse(LONG.init_time) - 1).extended).toBeNull();
        expect(joinRuns(HOURLY, { ...LONG, init_time: 'not a time' }, NOW).extended).toBeNull();
        expect(LONG_RUN_MAX_AGE_HOURS).toBe(15);
    });

    test('a place the long run does not carry gets a gap for the added hours, never a number', () => {
        const { forecast } = joinRuns(HOURLY, run('2026-12-05T00:00:00Z', 49, { tag: 2, ids: ['vernal'] }), NOW);
        const myton = forecast.stations.find((station) => station.id === 'myton').forecasts.temp_2m_c;
        expect(myton.slice(0, 19).every(Number.isFinite)).toBe(true);
        expect(myton.slice(19)).toEqual(Array(25).fill(null));
        // A place only the long run carries is not added: the hourly run names the places.
        const extra = joinRuns(HOURLY, run('2026-12-05T00:00:00Z', 49, { tag: 2, ids: ['vernal', 'myton', 'altamont'] }), NOW);
        expect(extra.forecast.stations.map((station) => station.id)).toEqual(['vernal', 'myton']);
    });

    test('a variable the two runs state in different units gets a gap, never a mixed series', () => {
        const kelvin = run('2026-12-05T00:00:00Z', 49, { tag: 2, variables: { temp_2m_c: { units: 'Kelvin' }, rainfall_1h_mm: { units: 'mm' } } });
        const { forecast } = joinRuns(HOURLY, kelvin, NOW);
        const { temp_2m_c: temps, rainfall_1h_mm: rain } = forecast.stations[0].forecasts;
        expect(temps.slice(19)).toEqual(Array(25).fill(null));
        expect(rain.slice(19).every(Number.isFinite)).toBe(true);
    });

    test('a value that is not a number in the long run stays a gap, and a short hourly series is padded', () => {
        const holed = JSON.parse(JSON.stringify(LONG));
        holed.stations[0].forecasts.temp_2m_c[30] = 'n/a';
        const short = JSON.parse(JSON.stringify(HOURLY));
        short.stations[0].forecasts.temp_2m_c.length = 10;
        const temps = joinRuns(short, holed, NOW).forecast.stations[0].forecasts.temp_2m_c;
        expect(temps).toHaveLength(44);
        expect(temps.slice(10, 19)).toEqual(Array(9).fill(null));
        expect(temps[19 + (30 - 24)]).toBeNull();
    });

    test('everything else about the hourly run is kept: its start, its places, their stations and routes', () => {
        const routed = { ...HOURLY, stations: HOURLY.stations.map((station) => ({ ...station, route: 'us40', reference_stid: 'KVEL' })) };
        const { forecast } = joinRuns(routed, LONG, NOW);
        expect(forecast.init_time).toBe(HOURLY.init_time);
        expect(forecast.variables).toBe(HOURLY.variables);
        expect(forecast.stations[0]).toMatchObject({ id: 'vernal', route: 'us40', reference_stid: 'KVEL', elevation_m: 1600 });
    });

    test('a run with no times or no places is passed through', () => {
        for (const hourly of [null, {}, { valid_times: [], stations: [] }, { valid_times: ['x'], stations: [] }]) {
            expect(joinRuns(hourly, LONG, NOW)).toEqual({ forecast: hourly, extended: null });
        }
    });
});
