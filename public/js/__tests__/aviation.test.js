import { describe, it, expect } from '@jest/globals';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import {
    toKnots,
    windComponents,
    runwayNumber,
    seriesKey,
    runwayPairs,
    summariseRunway,
    forecastComponents,
    upcomingIndices,
    stationWind,
    directionLabel,
    windLabel,
    zuluLabel,
    localLabel,
    crosswindSteps,
    stepSentence,
    stepTicks,
    gustRuns,
    knotsTop,
} from '../aviation.js';

// A real payload as brc-tools uploads it (KVEL, HRRR sub-hourly, init 2026-11-12 03Z).
const fixture = JSON.parse(fs.readFileSync(
    path.join(path.dirname(fileURLToPath(import.meta.url)), 'fixtures/forecast_hrrr_kvel_crosswind_20261112_0300Z.json'),
    'utf8',
));

describe('units', () => {
    it('converts the observation feed (m/s) to knots', () => {
        expect(toKnots(10, 'm/s')).toBeCloseTo(19.44, 2);
        expect(toKnots(10, 'knots')).toBe(10);
        expect(toKnots(10, 'mph')).toBeCloseTo(8.69, 2);
    });

    it('refuses a unit it does not know instead of mislabelling it', () => {
        expect(toKnots(10, 'furlongs/fortnight')).toBeNull();
        expect(toKnots(10, undefined)).toBeNull();
        expect(toKnots(null, 'm/s')).toBeNull();
    });
});

describe('wind components', () => {
    it('puts a wind straight down the runway entirely into headwind', () => {
        const c = windComponents(10, 359, 359);
        expect(c.head).toBeCloseTo(10, 6);
        expect(c.cross).toBeCloseTo(0, 6);
    });

    it('gives a positive crosswind for a wind from the right', () => {
        // Rolling south on 17 (179° true), the west is on the right.
        expect(windComponents(10, 269, 179).cross).toBeCloseTo(10, 6);
        expect(windComponents(10, 89, 179).cross).toBeCloseTo(-10, 6);
    });

    it("reproduces the producer's series for every step of a real run", () => {
        const s = fixture.series;
        for (const heading of fixture.runway_headings_deg) {
            fixture.valid_times.forEach((_, i) => {
                const c = windComponents(s.wind_speed_kt[i], s.wind_dir_deg[i], heading);
                // The payload rounds to 0.1 kt, after computing from unrounded speed and direction.
                expect(Math.abs(c.head - s[seriesKey('headwind', heading)][i])).toBeLessThan(0.2);
                expect(Math.abs(c.cross - s[seriesKey('crosswind', heading)][i])).toBeLessThan(0.2);
            });
        }
    });
});

describe('runways', () => {
    it('numbers runways the way the producer does (floor of heading / 10)', () => {
        expect(runwayNumber(179)).toBe('17');
        expect(runwayNumber(359)).toBe('35');
        expect(runwayNumber(89)).toBe('08');
        expect(runwayNumber(360)).toBe('36');
    });

    it('pairs the two ends of one strip', () => {
        expect(runwayPairs([359, 179])).toEqual([{ ends: [179, 359], label: '17/35' }]);
        expect(runwayPairs([179])).toEqual([{ ends: [179], label: '17' }]);
        expect(runwayPairs([179, 359, 89, 269]).map((p) => p.label)).toEqual(['08/26', '17/35']);
    });

    it('names the end with the headwind and the side the crosswind comes from', () => {
        // Step 0 of the fixture: 287° at 2.7 kt. Mostly across, a little down 35.
        const ends = [179, 359];
        const r = summariseRunway(ends, forecastComponents(fixture, ends, 0), 2.7, 2.8);
        expect(r.favoured).toBe(359);
        expect(r.head).toBeCloseTo(0.8, 1);
        expect(r.cross).toBeCloseTo(2.6, 1);
        expect(r.crossFrom).toBe('W');
        expect(r.gustCross).toBeCloseTo(2.7, 1);
    });

    it('floors a gust that comes out below the sustained wind', () => {
        // HRRR sub-hourly gusts sometimes come out below the wind (3.3 vs 3.4 kt in this run).
        expect(summariseRunway([179, 359], { head: 0, cross: 3.4 }, 3.4, 3.3).gustCross).toBeCloseTo(3.4, 6);
        expect(summariseRunway([179, 359], { head: 0, cross: 3.4 }, 3.4, null).gustCross).toBeNull();
    });

    it('scales the crosswind by the gust', () => {
        // 20 kt straight across, gusting 30: 30 kt across in the gust.
        expect(summariseRunway([179, 359], { head: 0, cross: 20 }, 20, 30).gustCross).toBeCloseTo(30, 6);
    });

    it('favours neither end when calm or straight across', () => {
        expect(summariseRunway([179, 359], { head: 0, cross: 0 }, 0.2).favoured).toBeNull();
        expect(summariseRunway([179, 359], { head: 0.1, cross: 12 }, 12).favoured).toBeNull();
    });

    it('computes the components when the producer omits a series', () => {
        const payload = { series: { wind_speed_kt: [10], wind_dir_deg: [269] } };
        const c = forecastComponents(payload, [179, 359], 0);
        expect(c.cross).toBeCloseTo(10, 6);
    });
});

describe('time window', () => {
    it('drops steps more than half a step in the past', () => {
        const now = Date.parse('2026-11-12T06:41:00Z');
        const steps = upcomingIndices(fixture.valid_times, now);
        expect(fixture.valid_times[steps[0]]).toBe('2026-11-12T06:45:00Z');
        expect(fixture.valid_times[steps.at(-1)]).toBe('2026-11-12T09:00:00Z');
    });

    it('keeps the current step until it is half over', () => {
        const now = Date.parse('2026-11-12T06:37:00Z');
        expect(fixture.valid_times[upcomingIndices(fixture.valid_times, now)[0]]).toBe('2026-11-12T06:30:00Z');
    });

    it('returns nothing once the whole run is past', () => {
        expect(upcomingIndices(fixture.valid_times, Date.parse('2026-11-12T12:00:00Z'))).toEqual([]);
    });
});

describe('observations', () => {
    const rows = [
        { stid: 'UBHSP', variable: 'wind_speed', value: 9, units: 'm/s', date_time: '2026-11-12T06:30:00.000Z' },
        { stid: 'KVEL', variable: 'wind_speed', value: 1.543, units: 'm/s', date_time: '2026-11-12T06:30:00.000Z' },
        { stid: 'KVEL', variable: 'wind_direction', value: 260, units: 'Degrees', date_time: '2026-11-12T06:30:00.000Z' },
    ];

    it('reads KVEL wind from the raw feed and converts it to knots', () => {
        const w = stationWind(rows);
        expect(w.speedKt).toBeCloseTo(3.0, 1);
        expect(w.dirDeg).toBe(260);
        expect(w.time).toBe('2026-11-12T06:30:00.000Z');
    });

    it('returns null when KVEL has no usable wind', () => {
        expect(stationWind(rows.filter((r) => r.stid !== 'KVEL'))).toBeNull();
        expect(stationWind([{ ...rows[1], units: 'mystery' }])).toBeNull();
    });
});

describe('labels', () => {
    it('rounds directions to 10 degrees and writes north as 360', () => {
        expect(directionLabel(287)).toBe('290°');
        expect(directionLabel(3)).toBe('360°');
        expect(directionLabel(87)).toBe('090°');
    });

    it('writes calm instead of a direction for no wind', () => {
        expect(windLabel(287, 0.3)).toBe('Calm');
        expect(windLabel(287, 12.4)).toBe('290° 12 kt');
    });

    it('labels times in Zulu and in Mountain time', () => {
        expect(zuluLabel('2026-11-12T03:15:00Z')).toBe('0315Z');
        expect(localLabel('2026-11-12T03:15:00Z')).toBe('8:15 PM MST');
        expect(localLabel('2026-07-01T18:00:00Z')).toBe('12:00 PM MDT');
    });
});

// The chart took the table's place on 7 Dec 2026: what a row said, the line under the chart says.
describe('the chart', () => {
    const at = (iso) => Date.parse(iso);
    const steps = crosswindSteps(fixture, [179, 359], at('2026-11-12T03:00:00Z'));

    it('has one step for each time not yet past, with the runway worked out', () => {
        expect(steps).toHaveLength(25);
        expect(crosswindSteps(fixture, [179, 359], at('2026-11-12T08:00:00Z'))).toHaveLength(5);
        expect(crosswindSteps(fixture, [179, 359], at('2026-11-12T12:00:00Z'))).toEqual([]);
        expect(crosswindSteps(null, [179, 359], 0)).toEqual([]);
        // 287 degrees at 2.7 kt: across from the west, and the headwind is on 35.
        expect(steps[0]).toMatchObject({ t: at('2026-11-12T03:00:00Z'), speed: 2.7, dir: 287, crossFrom: 'W', favoured: 359 });
        expect(steps[0].cross).toBeCloseTo(2.6, 6);
        expect(steps[0].head).toBeCloseTo(0.8, 6);
    });

    it('has a gust only where the gust is stronger than the wind, to the knot', () => {
        // In this run one step's gust rounds above its wind (2.5 kt over 2.4), and none of the
        // crosswinds in a gust rounds above the sustained one.
        expect(steps.filter((step) => step.gust !== null).map((step) => step.iso)).toEqual(['2026-11-12T04:00:00Z']);
        expect(steps.every((step) => step.gustCross === null)).toBe(true);
        const gusty = structuredClone(fixture);
        gusty.series.gust_kt[0] = 9;
        const [first, second] = crosswindSteps(gusty, [179, 359], at('2026-11-12T03:00:00Z'));
        expect(first.gust).toBe(9);
        expect(first.gustCross).toBeCloseTo((9 * 2.6) / 2.7, 6);
        expect(second.gust).toBeNull();
    });

    it('reads one step in words: the crosswind alone, or all a row of the table held', () => {
        expect(stepSentence(steps[0])).toBe('8:00 PM MST (0300Z): crosswind 3 kt from the west.');
        expect(stepSentence(steps[0], { full: true }))
            .toBe('8:00 PM MST (0300Z): wind 290° 3 kt; crosswind 3 kt from the west; headwind 1 kt on Rwy 35.');
        const gusty = { ...steps[0], gust: 9, gustCross: 8.7 };
        expect(stepSentence(gusty)).toBe('8:00 PM MST (0300Z): crosswind 3 kt from the west, 9 kt in gusts.');
        expect(stepSentence(gusty, { full: true })).toContain('wind 290° 3 kt, gusting 9;');
        expect(stepSentence({ ...steps[0], favoured: null, head: 0 }, { full: true })).toContain('no headwind to speak of on either end');
        expect(stepSentence({ ...steps[0], cross: null })).toBe('8:00 PM MST (0300Z): the run has no wind for this step.');
        // No row of the table ever graded the wind, and neither does the sentence.
        expect(stepSentence(steps[0], { full: true })).not.toMatch(/safe|limit|caution|exceed/i);
    });

    it('labels whole hours only: Mountain time for the public, Zulu for pilots and forecasters', () => {
        const times = steps.map((step) => step.t);
        expect(stepTicks(times, 900).map((tick) => tick.text)).toEqual(['8 PM', '9 PM', '10 PM', '11 PM', '12 AM', '1 AM', '2 AM']);
        expect(stepTicks(times, 900, { zulu: true }).map((tick) => tick.text)).toEqual(['03Z', '04Z', '05Z', '06Z', '07Z', '08Z', '09Z']);
        // A phone has room for every second or third.
        expect(stepTicks(times, 300).map((tick) => tick.text)).toEqual(['8 PM', '10 PM', '12 AM', '2 AM']);
        expect(stepTicks(times, 300, { zulu: true }).map((tick) => tick.text)).toEqual(['03Z', '04Z', '05Z', '06Z', '07Z', '08Z', '09Z']);
        expect(stepTicks(times, 900)[0].anchor).toBe('start');
        expect(stepTicks(times, 900).at(-1).anchor).toBe('end');
        expect(stepTicks(times.slice(1, 3), 900)).toEqual([]);
        expect(stepTicks(times, 0)).toEqual([]);
    });

    it('draws a gust up from the sustained line and back, and nothing where there is none', () => {
        const row = (t, cross, gustCross) => ({ t, cross, gustCross });
        const calm = [row(1, 2, null), row(2, 3, null), row(3, 2, null)];
        expect(gustRuns(calm, 'cross', 'gustCross')).toEqual([]);
        const one = [row(1, 2, null), row(2, 3, 7), row(3, 2, null), row(4, 2, null)];
        expect(gustRuns(one, 'cross', 'gustCross')).toEqual([[{ t: 1, value: 2 }, { t: 2, value: 7 }, { t: 3, value: 2 }]]);
        // A step with no wind breaks the line: a gap is never drawn across.
        const gap = [row(1, 2, 5), row(2, 3, 6), row(3, null, null), row(4, 2, 4), row(5, 2, null)];
        expect(gustRuns(gap, 'cross', 'gustCross')).toEqual([
            [{ t: 1, value: 5 }, { t: 2, value: 6 }],
            [{ t: 4, value: 4 }, { t: 5, value: 2 }],
        ]);
    });

    it('gives the axis a round top, never under 10 kt', () => {
        expect(knotsTop([2.6, 3.1, null])).toBe(10);
        expect(knotsTop([12, 23.4])).toBe(30);
        expect(knotsTop([])).toBe(10);
    });
});
