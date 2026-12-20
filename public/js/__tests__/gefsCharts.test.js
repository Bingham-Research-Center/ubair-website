import fs from 'fs';
import {
    GEFS_METRIC_VARIABLES,
    GEFS_UNAVAILABLE,
    GEFS_VARIABLES,
    INDUSTRY_PAIR,
    chartedRun,
    dayTicks,
    finiteRuns,
    gefsNotice,
    gefsSource,
    gefsView,
    memberLines,
    niceStep,
    stepSentence,
} from '../gefsCharts.js';
import { mountainDay } from '../mountainTime.js';

// The GEFS ensemble as the site draws it: a band from the 10th to the 90th percentile of the
// 31 model runs, the median, and (for forecasters) each run. The fixture has the shape of the
// 06Z run of 4 Dec 2026, cut down to five times.

const HOUR = 3600000;
const INIT = Date.parse('2026-12-04T06:00:00Z'); // 11 PM MST, Thu 3 Dec
const TIMES = [0, 3, 6, 9, 12].map((h) => new Date(INIT + h * HOUR).toISOString().replace('.000Z', 'Z'));
const UNITS = { snow: { units: 'mm' }, mslp: { units: 'hPa' }, wind: { units: 'm/s' }, solar: { units: 'W/m²' }, temp: { units: '°C' } };
const bands = (p10, p50, p90) => ({ p10, p50, p90 });
const DOC = {
    metadata: { init_datetime: '2026-12-04T06:00:00Z', num_members: 31, percentiles: [10, 50, 90], variables: UNITS },
    forecast_times: TIMES,
    weather_percentiles: {
        temp: bands([null, -5, -4, -6, -8], [null, 0, 1, -2, -4], [null, 5, 6, 2, 0]),
        snow: bands([null, 0, 0, 25.4, 25.4], [null, 25.4, 25.4, 50.8, 50.8], [null, 50.8, 50.8, 76.2, 101.6]),
        wind: bands([null, 1, 1, 2, 2], [null, 2, 2, 3, 3], [null, 4, 4, 6, 6]),
        mslp: bands([null, 1009, 1009, 1008, 1008], [null, 1011, 1011, 1010, 1010], [null, 1013, 1013, 1012, 1012]),
        solar: bands([null, 0, 0, 100, 200], [null, 0, 0, 150, 300], [null, 0, 0, 200, 400]),
    },
};
const OK = { status: 'ok', run: '2026-12-04T06:00:00Z', filename: 'forecast_gefs_weather_percentiles_20261204_0600Z.json', forecast: DOC };
const MEMBERS = {
    status: 'ok', run: '2026-12-04T06:00:00Z', times: TIMES, variables: UNITS, members: ['clyfar000', 'clyfar001'],
    series: { temp: [[null, 0, 1, -2, -4], [null, 5, null, 2, 0]], snow: [[null, 25.4, 25.4, 50.8, 50.8], [null, 0, 0, 25.4, 25.4]] },
};

describe('the variables', () => {
    test('five, in °F, inches, mph, hPa and W/m², each with a title that says its unit', () => {
        expect(GEFS_VARIABLES.map((variable) => variable.key)).toEqual(['temp', 'snow', 'wind', 'mslp', 'solar']);
        expect(GEFS_VARIABLES.map((variable) => variable.title)).toEqual([
            'Temperature (°F)', 'Snow on the ground (in)', 'Wind speed (mph)', 'Sea-level pressure (hPa)', 'Sunshine reaching the ground (W/m²)',
        ]);
    });

    test('the Industry view shows temperature and snow on the ground', () => {
        expect(INDUSTRY_PAIR).toEqual(['temp', 'snow']);
    });
});

describe('gefsNotice: what to say when there is nothing to draw', () => {
    test('nothing, when the answer can be drawn', () => {
        expect(gefsNotice(OK)).toBeNull();
    });

    test('out of season, that none is being sent, and why', () => {
        expect(gefsNotice({ status: 'unavailable', reason: 'none', run: null })).toMatch(/^No GEFS ensemble forecast is being sent at the moment\./);
    });

    test('a stale run by its own time, so the reader knows how old', () => {
        expect(gefsNotice({ status: 'unavailable', reason: 'stale', run: '2026-12-01T06:00:00Z' }))
            .toBe('The newest GEFS ensemble forecast is from Mon 11 PM (06Z), which is too old to show.');
    });

    test('anything else, including a failed request, is plainly unavailable', () => {
        for (const odd of [null, undefined, {}, { status: 'unavailable', reason: 'unreadable' }, { status: 'unavailable', reason: 'future', run: 'x' },
            { status: 'ok' }, { status: 'unavailable', reason: 'stale', run: 'not a time' }]) {
            expect(gefsNotice(odd)).toBe(GEFS_UNAVAILABLE);
        }
    });
});

describe('gefsView', () => {
    const view = gefsView(OK);

    test('the run and its times', () => {
        expect(view.run).toBe('2026-12-04T06:00:00Z');
        expect(view.initMs).toBe(INIT);
        expect(view.times).toEqual(TIMES.map((time) => Date.parse(time)));
    });

    test('the bands in display units, from the units the file states', () => {
        expect(view.variables.temp.p50.slice(1).map(Math.round)).toEqual([32, 34, 28, 25]);
        expect(view.variables.temp.p10[1]).toBeCloseTo(23, 6);
        expect(view.variables.snow.p90.slice(1).map((value) => Number(value.toFixed(2)))).toEqual([2, 2, 3, 4]);
        expect(view.variables.wind.p50[1]).toBeCloseTo(4.474, 2);
        expect(view.variables.mslp.p50[1]).toBe(1011);
        expect(view.variables.solar.p90[4]).toBe(400);
    });

    test('a time the file has no value for stays null: the run\'s first step', () => {
        for (const key of Object.keys(view.variables)) {
            expect(view.variables[key].p10[0]).toBeNull();
            expect(view.variables[key].p50[0]).toBeNull();
            expect(view.variables[key].p90[0]).toBeNull();
        }
    });

    test('a variable in a unit met.js does not know is left off, not drawn wrong', () => {
        const odd = { ...OK, forecast: { ...DOC, metadata: { ...DOC.metadata, variables: { ...UNITS, temp: { units: 'degC' }, mslp: { units: 'inHg' } } } } };
        expect(Object.keys(gefsView(odd).variables)).toEqual(['snow', 'wind', 'solar']);
    });

    test('a variable the file does not carry is left off', () => {
        const { snow, ...rest } = DOC.weather_percentiles;
        expect(Object.keys(gefsView({ ...OK, forecast: { ...DOC, weather_percentiles: rest } }).variables)).not.toContain('snow');
        expect(snow).toBeDefined();
    });

    test('null when the answer is unavailable, has no times, or has nothing it can convert', () => {
        expect(gefsView({ status: 'unavailable', reason: 'stale', run: '2026-12-01T06:00:00Z' })).toBeNull();
        expect(gefsView(null)).toBeNull();
        expect(gefsView({ ...OK, forecast: { ...DOC, forecast_times: [] } })).toBeNull();
        expect(gefsView({ ...OK, forecast: { ...DOC, forecast_times: ['yesterday', 'today'] } })).toBeNull();
        expect(gefsView({ ...OK, forecast: { ...DOC, metadata: { ...DOC.metadata, variables: {} } } })).toBeNull();
    });
});

describe('memberLines', () => {
    const view = gefsView(OK);

    test('one line per model run, in display units, gaps kept', () => {
        const lines = memberLines(MEMBERS, view, 'temp');
        expect(lines).toHaveLength(2);
        expect(lines[0].slice(1).map(Math.round)).toEqual([32, 34, 28, 25]);
        expect(lines[1][2]).toBeNull();
    });

    test('never lines from one run behind a band from another', () => {
        expect(memberLines({ ...MEMBERS, run: '2026-12-04T00:00:00Z' }, view, 'temp')).toEqual([]);
        expect(memberLines({ ...MEMBERS, times: TIMES.slice(1) }, view, 'temp')).toEqual([]);
        const shifted = TIMES.map((time) => new Date(Date.parse(time) + HOUR).toISOString());
        expect(memberLines({ ...MEMBERS, times: shifted }, view, 'temp')).toEqual([]);
    });

    test('nothing when the members are unavailable, or the variable is not among them', () => {
        expect(memberLines(null, view, 'temp')).toEqual([]);
        expect(memberLines({ status: 'unavailable', reason: 'none' }, view, 'temp')).toEqual([]);
        expect(memberLines(MEMBERS, view, 'wind')).toEqual([]);
        expect(memberLines(MEMBERS, view, 'ozone')).toEqual([]);
        expect(memberLines(MEMBERS, null, 'temp')).toEqual([]);
    });
});

describe('finiteRuns: a gap in the data is a gap on the chart', () => {
    test('the stretches where every list has a number', () => {
        expect(finiteRuns([null, 1, 2, 3])).toEqual([[1, 3]]);
        expect(finiteRuns([1, 2, null, 4, 5, null])).toEqual([[0, 1], [3, 4]]);
        expect(finiteRuns([1, 2, 3], [1, null, 3])).toEqual([[0, 0], [2, 2]]);
        expect(finiteRuns([null, null])).toEqual([]);
        expect(finiteRuns([])).toEqual([]);
    });

    test('stops at the shorter list', () => {
        expect(finiteRuns([1, 2, 3, 4], [1, 2])).toEqual([[0, 1]]);
    });
});

describe('axes', () => {
    test('niceStep gives about four gridlines on a round step', () => {
        expect(niceStep(38)).toBe(10);
        expect(niceStep(4)).toBe(1);
        expect(niceStep(0.7)).toBe(0.2);
        expect(niceStep(900)).toBe(500);
        for (const range of [0.3, 3, 17, 60, 240, 1500]) expect(range / niceStep(range)).toBeLessThanOrEqual(4);
    });

    test('dayTicks marks each Mountain midnight with its day', () => {
        const times = [0, 24, 48, 72].map((h) => INIT + h * HOUR); // 06Z is 11 PM MST: midnight is an hour on
        const ticks = dayTicks(times, 900);
        expect(ticks.map((tick) => tick.text)).toEqual(['Fri 4', 'Sat 5', 'Sun 6']);
        expect(ticks[0].t).toBe(INIT + HOUR);
        expect(mountainDay(INIT)).toBe('Thu 3');
    });

    test('and labels fewer of them where the days are narrow', () => {
        const times = Array.from({ length: 65 }, (_, i) => INIT + i * 6 * HOUR); // 16 days
        expect(dayTicks(times, 900).length).toBe(16);
        const phone = dayTicks(times, 320);
        expect(phone.length).toBeLessThan(8);
        expect(phone.every((tick, i) => i === 0 || tick.t - phone[i - 1].t >= 48 * HOUR)).toBe(true);
    });
});

describe('stepSentence: one time in words', () => {
    const view = gefsView(OK);

    test('the range most runs fall in, and the middle run, for each variable shown', () => {
        expect(stepSentence(view, ['temp', 'snow'], 3))
            .toBe('Fri 4, 8 AM: temperature 21 to 36°F in most runs, middle 28°F; snow on the ground 1.0 to 3.0 in, middle 2.0 in (2.5 to 7.6 cm, middle 5.1 cm).');
    });

    test('one number, not a range, when the runs agree', () => {
        expect(stepSentence(view, ['solar'], 1)).toBe('Fri 4, 2 AM: sunshine 0 W/m² in most runs, middle 0 W/m².');
    });

    test('says so when the run has nothing for the time, and nothing for a time that is not there', () => {
        expect(stepSentence(view, ['temp', 'snow'], 0)).toBe('Thu 3, 11 PM: the run has no values for this time.');
        expect(stepSentence(view, ['temp'], 99)).toBe('');
    });

    test('the source line says which run, how old, and that it is one point for the Basin', () => {
        expect(gefsSource(view, INIT + 16.2 * HOUR)).toBe('GEFS ensemble run from Thu 11 PM (06Z), 16 hours old: 31 model runs for one point that '
            + 'represents the Basin, every 3 hours for 10 days and every 6 after. Model output, not a forecast for any one town.');
    });
});

describe('the module', () => {
    const source = fs.readFileSync(new URL('../gefsCharts.js', import.meta.url), 'utf8');

    test('draws in the town chart\'s style: the shared stack, no chart library, no zoom', () => {
        expect(source.match(/\bdrawStack\(/g)).toHaveLength(1);
        expect(source).not.toMatch(/Plotly|wheel|dblclick/);
    });

    test('converts only through met.js, and holds no colour', () => {
        expect(source).toMatch(/from '\.\/met\.js'/);
        expect(source).not.toMatch(/\*\s*9\s*\/\s*5|\*\s*1\.8\b|2\.2369|25\.4/);
        expect(source).not.toMatch(/#[0-9a-fA-F]{6}\b|rgba?\(\s*\d|style=["'`]/);
    });

    test('an answer that cannot be drawn leaves words, never an empty chart or a stand-in line', () => {
        expect(source).toMatch(/chart\.notice\.hidden = drawable;/);
        expect(source).toMatch(/if \(!drawable\) \{\s*chart\.box\.replaceChildren\(\);/);
    });
});

describe('the run the LLM text is compared with', () => {
    const view = { initMs: Date.parse('2026-12-05T06:00:00Z') };

    test('is the charted run, in the form the text file states its own', () => {
        expect(chartedRun(view, true)).toBe('2026-12-05T06:00:00Z');
    });

    test('is nothing when no chart is on show: Public keeps its text whatever was opened before', () => {
        expect(chartedRun(view, false)).toBeNull();
    });

    test('is nothing when the chart cannot be drawn or its run time cannot be read', () => {
        expect(chartedRun(null, true)).toBeNull();
        expect(chartedRun({ initMs: NaN }, true)).toBeNull();
    });
});

describe('in metric units, for the Industry view (issue 552)', () => {
    test('°C, centimetres of snow and m/s; pressure and sunshine as they are', () => {
        expect(GEFS_METRIC_VARIABLES.map((variable) => variable.title)).toEqual([
            'Temperature (°C)', 'Snow on the ground (cm)', 'Wind speed (m/s)', 'Sea-level pressure (hPa)', 'Sunshine reaching the ground (W/m²)',
        ]);
        const view = gefsView(OK, 'metric');
        expect(view.units).toBe('metric');
        expect(view.variables.temp.p50).toEqual([null, 0, 1, -2, -4]);
        expect(view.variables.snow.p50).toEqual([null, 2.54, 2.54, 5.08, 5.08]);
        expect(gefsView(OK).units).toBe('us');
    });

    test('the pointer gives centimetres first and inches in brackets', () => {
        expect(stepSentence(gefsView(OK, 'metric'), ['temp', 'snow'], 1)).toBe(`${mountainDay(INIT + 3 * HOUR)}, 2 AM: `
            + 'temperature -5 to 5°C in most runs, middle 0°C; snow on the ground 0.0 to 5.1 cm, middle 2.5 cm (0 to 2 in, middle 1 in).');
    });
});


test('use three-hour solar estimates on their own axis and never mix in native lines', () => {
    const sun = { method: 'paired_3h_v1', units: 'W/m²', forecast_times: TIMES, ...DOC.weather_percentiles.solar };
    const native = [TIMES[0], TIMES[2], TIMES[4]];
    const view = gefsView({ ...OK, forecast: { ...DOC, forecast_times: native, solar_3h: sun } });
    expect(view.solarTimes).toHaveLength(5);
    expect(stepSentence(view, ['solar', 'temp'], 3)).toContain('sunshine');
    expect(stepSentence(view, ['solar', 'temp'], 3)).not.toContain('temperature');
    expect(memberLines({ ...MEMBERS, times: native }, view, 'solar')).toEqual([]);
    expect(memberLines({ ...MEMBERS, times: native, solar3h: { times: TIMES, values: [sun.p50] } }, view, 'solar')).toEqual([sun.p50]);
    const damaged = { ...sun, forecast_times: [...TIMES].reverse() };
    expect(gefsView({ ...OK, forecast: { ...DOC, solar_3h: damaged } }).solarTimes).toBeUndefined();
});
