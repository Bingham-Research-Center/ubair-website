import fs from 'fs';
import { chartSeries, comparisonRows, hourSentence, nearestHour, stackHours, stackSentence, thinReadings, verdictSentence } from '../townChart.js';
import { linear, ticksBetween } from '../svgKit.js';

// "Forecast and measured": a town's forecast line with what its paired station measured in
// the hours of the run already past.

const at = (iso) => Date.parse(iso);
const fToC = (f) => ((f - 32) * 5) / 9;
const HOUR = 3600000;
const INIT = at('2026-11-20T04:00:00Z'); // 9 PM MST on 19 Nov
const NOW = INIT + 3.5 * HOUR;

const FORECAST = {
    init_time: '2026-11-20T04:00:00Z',
    valid_times: [0, 1, 2, 3, 4, 5].map((h) => new Date(INIT + h * HOUR).toISOString()),
    variables: { temp_2m_c: { units: 'Celsius' } },
    stations: [
        { id: 'vernal', name: 'Vernal', forecasts: { temp_2m_c: [36, 36, 36, 34, 33, 34].map(fToC) } },
        { id: 'split_mountain', name: 'Split Mountain', forecasts: { temp_2m_c: [38, 38, 37, 36, 36, 35].map(fToC) } },
    ],
};
const reading = (minutesAfterInit, f) => [new Date(INIT + minutesAfterInit * 60000).toISOString(), fToC(f)];
const OBSERVED = {
    status: 'ok',
    towns: {
        vernal: { stid: 'KVEL', name: 'Vernal Airport', air_temp: { units: 'Celsius', points: [reading(-20, 37), reading(5, 36), reading(55, 35), reading(118, 35), reading(185, 32), reading(400, 20)] } },
        split_mountain: { stid: 'SPMU1', name: null, air_temp: null },
    },
};

describe('chartSeries', () => {
    const series = chartSeries(FORECAST, 'vernal', OBSERVED, NOW);

    test('the forecast in °F for every hour of the run', () => {
        expect(series.forecast.map((point) => Math.round(point.f))).toEqual([36, 36, 36, 34, 33, 34]);
        expect(series.forecast[0].t).toBe(INIT);
    });

    test('the readings since the run began and up to now, with the station they came from', () => {
        // The reading 20 minutes before the run, and the one "from the future", are left out.
        expect(series.measured.map((point) => Math.round(point.f))).toEqual([36, 35, 35, 32]);
        expect(series.station).toEqual({ stid: 'KVEL', name: 'Vernal Airport' });
    });

    test('a town with no station in the feed has a line and no dots', () => {
        const alone = chartSeries(FORECAST, 'split_mountain', OBSERVED, NOW);
        expect(alone.forecast).toHaveLength(6);
        expect(alone.measured).toEqual([]);
        expect(alone.station).toBeNull();
    });

    test('no dots, and no error, when the readings could not be had', () => {
        for (const missing of [null, undefined, { status: 'unavailable', towns: {} }, { status: 'ok' }]) {
            expect(chartSeries(FORECAST, 'vernal', missing, NOW)).toMatchObject({ measured: [], station: null });
        }
    });

    test('readings in a unit met.js does not know are not drawn', () => {
        const odd = { status: 'ok', towns: { vernal: { stid: 'KVEL', name: 'Vernal Airport', air_temp: { units: 'Rankine', points: [reading(5, 36)] } } } };
        expect(chartSeries(FORECAST, 'vernal', odd, NOW)).toMatchObject({ measured: [], station: null });
    });

    test('a town the run does not list gives nothing to draw', () => {
        expect(chartSeries(FORECAST, 'atlantis', OBSERVED, NOW).forecast).toEqual([]);
    });
});

describe('thinReadings', () => {
    test('the first reading made in each quarter hour', () => {
        const readings = [0, 5, 10, 14, 15, 20, 31, 59].map((minute) => ({ t: INIT + minute * 60000, f: minute }));
        expect(thinReadings(readings).map((point) => point.f)).toEqual([0, 15, 31, 59]);
        expect(thinReadings([])).toEqual([]);
    });
});

describe('comparisonRows', () => {
    const rows = comparisonRows(chartSeries(FORECAST, 'vernal', OBSERVED, NOW));

    test('each hour already past, beside the reading made nearest to it', () => {
        expect(rows.map((row) => [(row.t - INIT) / HOUR, Math.round(row.forecastF), Math.round(row.measuredF)]))
            .toEqual([[0, 36, 36], [1, 36, 35], [2, 36, 35], [3, 34, 32]]);
        // Positive: the model ran warm.
        expect(Math.round(rows[3].differenceF)).toBe(2);
    });

    test('an hour with no reading within 20 minutes is left out, not matched to a distant one', () => {
        const sparse = { ...OBSERVED, towns: { vernal: { ...OBSERVED.towns.vernal, air_temp: { units: 'Celsius', points: [reading(5, 36), reading(150, 33)] } } } };
        expect(comparisonRows(chartSeries(FORECAST, 'vernal', sparse, NOW)).map((row) => (row.t - INIT) / HOUR)).toEqual([0]);
    });

    test('hours still ahead are never compared', () => {
        expect(rows.every((row) => row.t <= NOW)).toBe(true);
        expect(comparisonRows(chartSeries(FORECAST, 'vernal', OBSERVED, INIT - HOUR))).toEqual([]);
    });
});

describe('verdictSentence', () => {
    const rows = (...differences) => differences.map((differenceF, i) => ({ t: i, forecastF: 30 + differenceF, measuredF: 30, differenceF }));

    test('says how many hours it rests on, so a few hours are not read as a verdict on the model', () => {
        expect(verdictSentence(rows(0.2, -0.4, 1), 'Vernal Airport'))
            .toBe('Over the 3 hours compared so far, the forecast has matched Vernal Airport to within about a degree.');
        expect(verdictSentence(rows(0.4), 'Myton')).toBe('Over the 1 hour compared so far, the forecast has matched Myton to within about a degree.');
    });

    test('a scatter either side: the largest miss, with no direction claimed', () => {
        expect(verdictSentence(rows(2.2, -1.8, 0.3, 0.6), 'Vernal Airport'))
            .toBe('Over the 4 hours compared so far, the forecast has been within 2°F of what Vernal Airport measured.');
    });

    test('a steady miss: its size and its direction', () => {
        expect(verdictSentence(rows(3.6, 4.2, 4.4), 'Vernal Airport'))
            .toBe('Over the 3 hours compared so far, the forecast has run about 4°F warmer than Vernal Airport measured.');
        expect(verdictSentence(rows(-2, -3, -2.6), 'Roosevelt'))
            .toBe('Over the 3 hours compared so far, the forecast has run about 3°F colder than Roosevelt measured.');
    });

    test('nothing to compare yet', () => {
        expect(verdictSentence([], 'Vernal Airport')).toBe('No hour of this run can be compared with Vernal Airport yet.');
    });
});

describe('the pointer', () => {
    const series = chartSeries(FORECAST, 'vernal', OBSERVED, NOW);

    test('nearestHour finds the forecast hour closest to a time', () => {
        expect(nearestHour(series, INIT + 0.4 * HOUR)).toBe(0);
        expect(nearestHour(series, INIT + 0.6 * HOUR)).toBe(1);
        expect(nearestHour(series, INIT + 99 * HOUR)).toBe(5);
        expect(nearestHour({ forecast: [] }, INIT)).toBe(-1);
    });

    test('hourSentence says the hour in words, with the reading when there is one', () => {
        expect(hourSentence(series, 3)).toBe('12 AM: forecast 34°F, measured 32°F.');
        // An hour still ahead has a forecast and nothing measured.
        expect(hourSentence(series, 5)).toBe('2 AM: forecast 34°F.');
        expect(hourSentence(series, 9)).toBe('');
    });
});

describe('svgKit scales', () => {
    test('linear maps a data range onto pixels, either way up', () => {
        const y = linear(30, 40, 200, 0);
        expect([y(30), y(35), y(40)]).toEqual([200, 100, 0]);
        expect(linear(5, 5, 0, 100)(5)).toBe(50);
    });

    test('ticksBetween gives round numbers that cover the range', () => {
        expect(ticksBetween(31.2, 41.7, 5)).toEqual([30, 35, 40, 45]);
        expect(ticksBetween(4300, 8700, 1000)).toEqual([4000, 5000, 6000, 7000, 8000, 9000]);
        expect(ticksBetween(30, 40, 5)).toEqual([30, 35, 40]);
    });
});

describe('stackHours: the three panels\' hours', () => {
    const mph = (value) => value / 2.23694;
    const RUN = {
        ...FORECAST,
        variables: {
            temp_2m_c: { units: 'Celsius' }, wind_speed_10m_ms: { units: 'm/s' }, wind_dir_10m_deg: { units: 'deg_true' }, rainfall_1h_mm: { units: 'mm' },
        },
        stations: [{
            id: 'vernal', name: 'Vernal',
            forecasts: {
                temp_2m_c: [36, 36, 36, 34, null, 34].map((f) => (f === null ? null : fToC(f))),
                wind_speed_10m_ms: [5, 10, 0.2, 20, 8, 6].map(mph),
                wind_dir_10m_deg: [270, 270, 180, 315, null, 90],
                rainfall_1h_mm: [null, 0, 0, 2.54, 0.1, 0],
            },
        }],
    };
    const hours = stackHours(RUN, 'vernal');
    const series = chartSeries(RUN, 'vernal', OBSERVED, NOW);

    test('every hour of the run, in °F, mph and inches', () => {
        expect(hours).toHaveLength(6);
        expect(hours[0].t).toBe(INIT);
        expect(hours.map((hour) => (hour.tempF === null ? null : Math.round(hour.tempF)))).toEqual([36, 36, 36, 34, null, 34]);
        expect(hours.map((hour) => Math.round(hour.windMph))).toEqual([5, 10, 0, 20, 8, 6]);
        expect(hours[3].precipIn).toBeCloseTo(0.1, 5);
    });

    test('a value the run lacks is null and its hour is kept: a gap, never a guess', () => {
        expect(hours[0].precipIn).toBeNull();   // the file's first hour has no precipitation
        expect(hours[4].tempF).toBeNull();
        expect(hours[4].windDeg).toBeNull();
        expect(hours[4].windMph).not.toBeNull();
    });

    test('a wind direction is used only when the file says it is from true north', () => {
        expect(hours[0].windDeg).toBe(270);
        const unsaid = { ...RUN, variables: { ...RUN.variables, wind_dir_10m_deg: { units: 'degrees' } } };
        expect(stackHours(unsaid, 'vernal').every((hour) => hour.windDeg === null)).toBe(true);
        // The speed does not depend on it.
        expect(Math.round(stackHours(unsaid, 'vernal')[1].windMph)).toBe(10);
    });

    test('null, never a wrong number, for a unit met.js does not know', () => {
        const odd = { ...RUN, variables: { temp_2m_c: { units: 'degC' }, wind_speed_10m_ms: { units: 'furlongs' }, rainfall_1h_mm: { units: 'kg' } } };
        for (const hour of stackHours(odd, 'vernal')) {
            expect(hour).toMatchObject({ tempF: null, windMph: null, precipIn: null });
        }
    });

    test('nothing for a place the run does not have', () => {
        expect(stackHours(RUN, 'nowhere')).toEqual([]);
        expect(stackHours(null, 'vernal')).toEqual([]);
    });

    test('takes a run of any length: 48 hours as readily as 18', () => {
        const long = {
            ...RUN,
            valid_times: Array.from({ length: 49 }, (_, h) => new Date(INIT + h * HOUR).toISOString()),
            stations: [{ id: 'vernal', name: 'Vernal', forecasts: { temp_2m_c: Array.from({ length: 49 }, (_, h) => h / 10) } }],
        };
        const all = stackHours(long, 'vernal');
        expect(all).toHaveLength(49);
        expect(all.at(-1).t).toBe(INIT + 48 * HOUR);
        expect(all.at(-1).windMph).toBeNull();
    });

    test('the pointer says the hour in words: temperature with its reading, wind, precipitation', () => {
        // Now is 12:30 AM on Friday, so the hours before midnight carry their day.
        // 10 PM is an hour into the run and past; the nearest reading was 35°F at 9:55.
        expect(stackSentence(series, hours, 1)).toBe('Thu 10 PM: forecast 36°F, measured 35°F; wind W 10 mph; no precipitation.');
        expect(stackSentence(series, hours, 2)).toBe('Thu 11 PM: forecast 36°F, measured 35°F; calm; no precipitation.');
        expect(stackSentence(series, hours, 3)).toBe('12 AM: forecast 34°F, measured 32°F; wind NW 20 mph; 0.10 in (2.5 mm) of precipitation.');
    });

    test('an hour that comes from the older, longer run says so; an hour from the newest run does not', () => {
        const seam = { fromMs: hours[3].t, initMs: hours[0].t - 5 * HOUR, lineMs: hours[3].t - HOUR / 2 };
        expect(stackSentence(series, hours, 2, seam)).toBe('Thu 11 PM: forecast 36°F, measured 35°F; calm; no precipitation.');
        expect(stackSentence(series, hours, 3, seam))
            .toBe('12 AM: forecast 34°F, measured 32°F; wind NW 20 mph; 0.10 in (2.5 mm) of precipitation. From the Thu 4 PM run.');
    });

    test('and leaves out whatever the run does not carry for that hour', () => {
        expect(stackSentence(series, hours, 0)).toBe('Thu 9 PM: forecast 36°F, measured 36°F; wind W 5 mph.');
        expect(stackSentence(series, hours, 4)).toBe('1 AM: wind 8 mph; no precipitation.');
        expect(stackSentence(series, [{ t: INIT, tempF: null, windMph: null, windDeg: null, precipIn: null }], 0)).toBe('Thu 9 PM: no forecast for this hour.');
        expect(stackSentence(series, hours, 99)).toBe('');
    });
});

describe('the module', () => {
    const source = fs.readFileSync(new URL('../townChart.js', import.meta.url), 'utf8');

    test('draws three panels through the shared stack, with one readout', () => {
        expect(source).toMatch(/panels: \[temperature, wind, precipitation\]/);
        expect(source.match(/\bdrawStack\(/g)).toHaveLength(1);
    });

    test('calls the third panel precipitation, never rain: the run does not say which falls', () => {
        expect(source).toMatch(/Precipitation per hour/);
        expect(source).not.toMatch(/title: [^\n]*Rain/);
    });

    test('adds no thresholds: nothing on the chart is coloured as a warning', () => {
        expect(source).not.toMatch(/status-|amber|danger|warning/i);
    });
});

describe('the chart\'s words in metric units (issue 552)', () => {
    const NOW_MS = Date.parse('2026-11-20T05:00:00Z');
    const series = { forecast: [{ t: NOW_MS, f: 29 }], measured: [{ t: NOW_MS, f: 26.6 }], nowMs: NOW_MS };

    test('the pointer reads °C, m/s and millimetres first', () => {
        expect(stackSentence(series, [{ t: NOW_MS, tempF: 29, windMph: 6, windDeg: 270, precipIn: 0.05 }], 0, null, 'metric'))
            .toBe('10 PM: forecast -2°C, measured -3°C; wind W 3 m/s; 1.3 mm (0.05 in) of precipitation.');
        expect(hourSentence(series, 0, 'metric')).toBe('10 PM: forecast -2°C, measured -3°C.');
    });

    test('a miss is a difference of temperature: 4 °F is 2 °C, not -16', () => {
        const rows = [{ differenceF: 4 }, { differenceF: 3.5 }, { differenceF: 5 }];
        expect(verdictSentence(rows, 'Vernal Regional', 'metric'))
            .toBe('Over the 3 hours compared so far, the forecast has run about 2°C warmer than Vernal Regional measured.');
        expect(verdictSentence(rows, 'Vernal Regional')).toContain('about 4°F warmer');
    });
});
