import { describe, expect, it } from '@jest/globals';
import {
    AVERAGE_HOURS, HOUR_MS, WEEK_HOURS, averageWords, chartTop, dailyPeaks, linePath, readOzoneWeek,
    rollingAverage, sparkline, stationOrder, stationWeek,
} from '../ozoneWeek.js';

// The ozone_week file (P40): 175 UTC hours, each station's hourly reading or null.
const START = Date.UTC(2026, 11, 7, 6); // 7 Dec 06Z, 11 pm MST on the 6th
const hours = (n) => Array.from({ length: n }, (_, i) => new Date(START + i * HOUR_MS).toISOString().replace('.000Z', 'Z'));
const file = (stations, n = 175) => ({
    product: 'ozone_week', generated_at: '2026-12-14T12:41:07Z', units: { ozone: 'ppb' }, hours: hours(n), stations,
});
const flat = (value, n = 175) => Array(n).fill(value);

describe('readOzoneWeek', () => {
    it('reads the hours as times and keeps each station keyed by its ID', () => {
        const week = readOzoneWeek(file([{ stid: 'QRS', name: 'Roosevelt', ozone: flat(30) }]));
        expect(week.times).toHaveLength(175);
        expect(week.times[1] - week.times[0]).toBe(HOUR_MS);
        expect(week.stations).toEqual([{ stid: 'QRS', name: 'Roosevelt', ozone: flat(30) }]);
        expect(week.made).toBe(Date.UTC(2026, 11, 14, 12, 41, 7));
    });

    it('is null for anything that is not an ozone_week file in ppb', () => {
        expect(readOzoneWeek(null)).toBeNull();
        expect(readOzoneWeek({ ...file([]), product: 'map_obs' })).toBeNull();
        expect(readOzoneWeek({ ...file([]), units: { ozone: 'ppm' } })).toBeNull();
    });

    it('is null when the hours skip one or are not on the hour', () => {
        const skipped = file([]);
        skipped.hours.splice(10, 1);
        expect(readOzoneWeek(skipped)).toBeNull();
        const offHour = file([]);
        offHour.hours[3] = '2026-12-07T09:30:00Z';
        expect(readOzoneWeek(offHour)).toBeNull();
    });

    it('leaves out a station whose list does not match the hours, or that has no reading', () => {
        const week = readOzoneWeek(file([
            { stid: 'QRS', ozone: flat(30, 170) },
            { stid: 'QV4', ozone: flat(null) },
            { stid: 'A1386', ozone: flat(25) },
        ]));
        expect(week.stations.map((s) => s.stid)).toEqual(['A1386']);
    });

    it('turns anything that is not a reading into a gap, never a value', () => {
        const ozone = flat(30);
        ozone[5] = -1;
        ozone[6] = 'n/a';
        ozone[7] = Number.NaN;
        const [station] = readOzoneWeek(file([{ stid: 'QRS', ozone }])).stations;
        expect(station.ozone.slice(4, 9)).toEqual([30, null, null, null, 30]);
    });
});

describe('rollingAverage: the mean of the hours with a reading among the 8 ending at each hour', () => {
    it('is null until 8 hours have passed, then the plain mean', () => {
        const avg = rollingAverage([10, 20, 30, 40, 50, 60, 70, 80, 90]);
        expect(avg.slice(0, 7)).toEqual(Array(7).fill(null));
        expect(avg[7]).toEqual({ mean: 45, count: 8 });
        expect(avg[8]).toEqual({ mean: 55, count: 8 });
    });

    it('uses whatever hours have a reading, and says how many (John, 14 Dec)', () => {
        const avg = rollingAverage([10, null, 30, null, null, null, null, 50]);
        expect(avg[7]).toEqual({ mean: 30, count: 3 });
    });

    it('is a gap only when none of the 8 has a reading', () => {
        expect(rollingAverage(Array(8).fill(null))[7]).toBeNull();
    });
});

describe('stationWeek', () => {
    it('is the last 168 hours, each with its reading and its average from the full file', () => {
        const ozone = Array.from({ length: 175 }, (_, i) => i);
        const week = stationWeek(readOzoneWeek(file([{ stid: 'QRS', name: 'Roosevelt', ozone }])), 'QRS');
        expect(week.times).toHaveLength(WEEK_HOURS);
        expect(week.hourly[0]).toBe(7);
        // The first hour of the week already has 8 hours behind it: 0 to 7.
        expect(week.average[0]).toEqual({ mean: 3.5, count: AVERAGE_HOURS });
    });

    it('is null for a station the file does not have', () => {
        expect(stationWeek(readOzoneWeek(file([{ stid: 'QRS', ozone: flat(30) }])), 'QV4')).toBeNull();
    });
});

describe('chartTop', () => {
    it('is at least 80, so Good and Moderate always show', () => {
        expect(chartTop({ hourly: [12, 30], average: [{ mean: 20, count: 8 }] })).toBe(80);
    });

    it('rises a round ten above a high week', () => {
        expect(chartTop({ hourly: [96], average: [{ mean: 88, count: 8 }] })).toBe(110);
    });
});

describe('linePath', () => {
    it('breaks the line at a gap', () => {
        expect(linePath([0, 10, null, 10, 0], 40, 10, 10)).toBe('M0 10 L10 0 M30 0 L40 10');
    });

    it('draws a lone point between gaps as a short dash', () => {
        expect(linePath([null, 5, null], 20, 10, 10)).toBe('M10 5 h0.1');
    });

    it('is empty with nothing to draw', () => {
        expect(linePath([null, null], 20, 10, 10)).toBe('');
    });
});

describe('sparkline', () => {
    it('draws the 8-hour average on the station\'s own scale, inside its box', () => {
        const series = { average: [null, { mean: 20, count: 8 }, { mean: 40, count: 8 }] };
        const d = sparkline(series, 48, 16);
        expect(d.startsWith('M24 ')).toBe(true);
        for (const y of [...d.matchAll(/[ML]-?[\d.]+ (-?[\d.]+)/g)].map((m) => Number(m[1]))) {
            expect(y).toBeGreaterThanOrEqual(0);
            expect(y).toBeLessThanOrEqual(16);
        }
    });
});

describe('dailyPeaks', () => {
    it('gives each Mountain-time day its highest reading and highest average', () => {
        // 7 Dec 06Z to 08Z is 11 pm on the 6th to 1 am on the 7th, Mountain time.
        const series = {
            times: [0, 1, 2].map((i) => START + i * HOUR_MS),
            hourly: [40, 30, null],
            average: [{ mean: 35, count: 8 }, { mean: 36, count: 7 }, null],
        };
        expect(dailyPeaks(series)).toEqual([
            { key: '2026-12-06', label: 'Sun 6', hourly: 40, average: 35, count: 8 },
            { key: '2026-12-07', label: 'Mon 7', hourly: 30, average: 36, count: 7 },
        ]);
    });
});

describe('stationOrder', () => {
    it('puts the homepage\'s stations first, as listed, then the rest by name', () => {
        const stations = [{ stid: 'A1386' }, { stid: 'QV4' }, { stid: 'QRS' }, { stid: 'QCV' }];
        const names = { A1386: 'Ouray', QV4: 'Vernal', QRS: 'Roosevelt', QCV: 'Castle Valley' };
        expect(stationOrder(stations, ['QV4', 'QRS'], (stid) => names[stid])).toEqual(['QV4', 'QRS', 'QCV', 'A1386']);
    });
});

describe('averageWords', () => {
    it('says how many hours an average stands on', () => {
        expect(averageWords({ mean: 37.6, count: 8 })).toBe('38 ppb, from all 8 hours');
        expect(averageWords({ mean: 37.6, count: 5 })).toBe('38 ppb, from 5 of 8 hours');
        expect(averageWords(null)).toBeNull();
    });
});
