import { describe, it, expect } from '@jest/globals';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { heightLabel, visibilityLabel } from '../met.js';
import {
    categoryText, ceilingCategory, feedSky, flightCategory, hourlyReports, isNight, meetsThreshold, reportHistory, reportNow,
    sunAltitude, thresholdById, thresholdLabel, thresholdWords, visibilityCategory, THRESHOLDS,
} from '../flightCategory.js';

const here = path.dirname(fileURLToPath(import.meta.url));
const feed = JSON.parse(fs.readFileSync(path.join(here, 'fixtures/map_obs_20261121_0336Z.json'), 'utf8'));
const at = (iso) => Date.parse(iso);

// AIM 7-1-7: MVFR includes both its ends (1,000 and 3,000 ft, 3 and 5 SM); IFR and LIFR do not.
describe('flight categories (AIM 7-1-7)', () => {
    it('reads a ceiling at the edges of each category', () => {
        expect([3001, 3000, 1000, 999, 500, 499].map(ceilingCategory)).toEqual(['VFR', 'MVFR', 'MVFR', 'IFR', 'IFR', 'LIFR']);
        expect(ceilingCategory('none')).toBe('VFR');
        expect(ceilingCategory(null)).toBeNull();
    });

    it('reads a visibility at the edges of each category', () => {
        expect([5.5, 5, 3, 2.75, 1, 0.75].map(visibilityCategory)).toEqual(['VFR', 'MVFR', 'MVFR', 'IFR', 'IFR', 'LIFR']);
        expect(visibilityCategory(undefined)).toBeNull();
    });

    it('takes the worse of the two', () => {
        expect(flightCategory(2900, 10)).toEqual({ category: 'MVFR', atLeast: false });
        expect(flightCategory('none', 0.5)).toEqual({ category: 'LIFR', atLeast: false });
        expect(flightCategory(800, 4)).toEqual({ category: 'IFR', atLeast: false });
    });

    // John, 8 Dec 2026: what is not known is grey, never guessed.
    it('bounds the category when one half is not known, and gives none when the known half is VFR', () => {
        expect(flightCategory(null, 2)).toEqual({ category: 'IFR', atLeast: true });
        expect(categoryText(flightCategory(null, 2))).toBe('IFR or worse');
        expect(flightCategory(null, 10)).toEqual({ category: null, atLeast: false });
        expect(flightCategory(400, null)).toEqual({ category: 'LIFR', atLeast: true });
        expect(categoryText(flightCategory(400, null))).toBe('LIFR');
        expect(categoryText({ category: null })).toBeNull();
    });

    it('meets each threshold on the right side of its edge, and "none" meets no ceiling threshold', () => {
        expect(meetsThreshold(thresholdById('cig_mvfr'), 3000)).toBe(true);
        expect(meetsThreshold(thresholdById('cig_ifr'), 1000)).toBe(false);
        expect(meetsThreshold(thresholdById('vis_mvfr'), 5)).toBe(true);
        expect(meetsThreshold(thresholdById('vis_lifr'), 1)).toBe(false);
        expect(meetsThreshold(thresholdById('cig_lifr'), 'none')).toBe(false);
        expect(meetsThreshold(thresholdById('vis_ifr'), null)).toBeNull();
        expect(THRESHOLDS).toHaveLength(6);
    });

    it('names the thresholds in the chosen units', () => {
        expect(THRESHOLDS.map((threshold) => thresholdLabel(threshold))).toEqual(['≤ 3,000 ft', '< 1,000 ft', '< 500 ft', '≤ 5 SM', '< 3 SM', '< 1 SM']);
        expect(THRESHOLDS.map((threshold) => thresholdLabel(threshold, 'metric'))).toEqual(['≤ 910 m', '< 300 m', '< 150 m', '≤ 8 km', '< 4,800 m', '< 1,600 m']);
        expect(thresholdWords(thresholdById('cig_mvfr'))).toBe('ceiling at or below 3,000 ft');
        expect(thresholdWords(thresholdById('vis_ifr'))).toBe('visibility below 3 SM');
    });
});

describe('what the airports report', () => {
    it('reads the feed\'s ceiling in metres as feet, and leaves a missing ceiling not known', () => {
        const rows = [
            { stid: 'KVEL', variable: 'ceiling', value: 883.92, units: 'Meters', date_time: '2026-12-08T19:10:00.000Z' },
            { stid: 'KVEL', variable: 'visibility', value: 10, units: 'Statute miles', date_time: '2026-12-08T19:10:00.000Z' },
            { stid: 'K4V0', variable: 'visibility', value: 10, units: 'Statute miles', date_time: '2026-12-08T19:15:00.000Z' },
        ];
        expect(feedSky(rows, 'KVEL').ceiling).toBeCloseTo(2900, 0);
        expect(feedSky(rows, 'K4V0')).toEqual({ ceiling: null, visibility: 10, time: '2026-12-08T19:15:00.000Z' });
        // A feed from before visibility was sent (21 Nov 2026) gives neither half for KVEL.
        expect(feedSky(feed, 'KVEL')).toMatchObject({ visibility: null });
    });

    const airportWx = {
        airports: [
            {
                id: 'K4V0',
                latest: { time: '2026-12-08T19:15:00Z', raw: 'METAR K4V0 081915Z AUTO 00000KT 10SM CLR M01/M07 A3041 RMK AO2', visibility_sm: 10, visibility_at_least: false, sky: [{ cover: 'CLR', base_ft_agl: null }], ceiling_ft_agl: 'none' },
                history: [
                    { time: '2026-12-08T17:35:00Z', ceiling_ft_agl: 2300, visibility_sm: 10 },
                    { time: '2026-12-08T17:55:00Z', ceiling_ft_agl: 900, visibility_sm: 6 },
                    { time: '2026-12-08T18:55:00Z', ceiling_ft_agl: 'none', visibility_sm: 10 },
                    { time: '2026-12-08T19:15:00Z', ceiling_ft_agl: null, visibility_sm: 10 },
                ],
            },
        ],
    };

    it('writes visibility as a METAR does, with "10+" and "less than a quarter"', () => {
        expect(visibilityLabel(10, { atLeast: true })).toBe('10+ SM (16.1 km+)');
        expect(visibilityLabel(0.25, { below: true })).toBe('<1/4 SM (<400 m)');
        expect(visibilityLabel(1.5, { units: 'metric' })).toBe('2,400 m (1 1/2 SM)');
        expect(heightLabel(2900)).toBe('2,900 ft (880 m)');
        const fog = { airports: [{ id: 'KU69', latest: { time: '2026-12-08T13:15:00Z', raw: 'METAR KU69 081315Z AUTO 00000KT M1/4SM FG VV002 M12/M13 A3050', visibility_sm: 0.25, visibility_below: true, sky: [{ cover: 'VV', base_ft_agl: 200 }], ceiling_ft_agl: 200 }, history: [] }] };
        const report = reportNow({ feedRows: [], airportWx: fog, id: 'KU69', nowMs: at('2026-12-08T13:30:00Z') });
        expect(report).toMatchObject({ visibility: 0.25, below: true, ceiling: 200 });
        expect(flightCategory(report.ceiling, report.visibility).category).toBe('LIFR');
    });

    it('takes a recent METAR, which alone can say there is no ceiling', () => {
        const report = reportNow({ feedRows: [], airportWx, id: 'K4V0', nowMs: at('2026-12-08T19:30:00Z') });
        expect(report).toMatchObject({ source: 'metar', ceiling: 'none', visibility: 10, delayed: false });
        expect(flightCategory(report.ceiling, report.visibility).category).toBe('VFR');
    });

    it('falls back to the station feed, and calls a report over 90 minutes old delayed', () => {
        const rows = [{ stid: 'K4V0', variable: 'visibility', value: 2, units: 'Statute miles', date_time: '2026-12-08T21:10:00.000Z' }];
        const report = reportNow({ feedRows: rows, airportWx, id: 'K4V0', nowMs: at('2026-12-08T21:15:00Z') });
        expect(report).toMatchObject({ source: 'feed', ceiling: null, visibility: 2, delayed: false });
        expect(reportNow({ feedRows: [], airportWx, id: 'K4V0', nowMs: at('2026-12-08T21:00:00Z') }).delayed).toBe(true);
        expect(reportNow({ feedRows: [], airportWx: null, id: 'KU69', nowMs: at('2026-12-08T21:00:00Z') })).toBeNull();
    });

    it('keeps the worst report of each hour, and leaves an hour with none out', () => {
        const hours = hourlyReports(reportHistory(airportWx, 'K4V0'), at('2026-12-08T19:20:00Z'));
        expect(hours.map((hour) => [new Date(hour.t).toISOString().slice(11, 16), hour.category])).toEqual([
            ['18:00', 'IFR'],
            ['19:00', 'VFR'],
        ]);
    });
});

// 14 CFR 1.1: night is from the end of evening civil twilight to the start of morning civil
// twilight. At Vernal on 8 Dec, civil dawn is near 07:05 MST (14:05Z) and dusk near 17:25 MST
// (00:25Z).
describe('night', () => {
    const vernal = { lat: 40.44, lon: -109.51 };
    it('puts the sun near its winter noon height at midday', () => {
        expect(sunAltitude(vernal.lat, vernal.lon, at('2026-12-08T19:15:00Z'))).toBeGreaterThan(24);
        expect(sunAltitude(vernal.lat, vernal.lon, at('2026-12-08T19:15:00Z'))).toBeLessThan(28);
    });

    it('turns at civil twilight, not at sunrise and sunset', () => {
        expect(isNight(vernal.lat, vernal.lon, at('2026-12-08T13:30:00Z'))).toBe(true);
        expect(isNight(vernal.lat, vernal.lon, at('2026-12-08T14:30:00Z'))).toBe(false);
        expect(isNight(vernal.lat, vernal.lon, at('2026-12-09T00:05:00Z'))).toBe(false);
        expect(isNight(vernal.lat, vernal.lon, at('2026-12-09T00:50:00Z'))).toBe(true);
    });
});
