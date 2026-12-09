import { describe, it, expect } from '@jest/globals';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { airportById } from '../airports.js';
import { endName, favouredEnd, runwayPairs, stepSentence } from '../aviation.js';
import { thresholdById } from '../flightCategory.js';
import { nbmAt, refsAt } from '../flightGuidance.js';
import { chartSpan, columnSentence, riskColumns } from '../flightRisk.js';
import { sourceRows, sourcesSentence, sourceTimes } from '../flightSources.js';

// The Industry view (one source, every threshold) and the Forecasters view (one threshold,
// every source), and the runway names they use.

const here = path.dirname(fileURLToPath(import.meta.url));
const nbmDoc = JSON.parse(fs.readFileSync(path.join(here, 'fixtures/forecast_nbm_airports_20261208_1800Z.json'), 'utf8'));
const at = (iso) => Date.parse(iso);
const now = at('2026-12-08T19:20:00Z');

describe('runway names on the charts', () => {
    it('names a file\'s runway by the FAA, never by the heading', () => {
        expect(runwayPairs([83, 263], airportById('K74V'))).toEqual([{ ends: [83, 263], label: '07/25' }]);
        expect(runwayPairs([180, 360, 90, 270], airportById('KU69')).map((pair) => pair.label)).toEqual(['08/26', '17/35']);
        // A heading that is no runway of the airport is not named as one.
        expect(runwayPairs([45, 225], airportById('KVEL'))).toEqual([{ ends: [45, 225], label: null }]);
        expect(endName(263, airportById('K74V'))).toBe('25');
    });

    it('marks the end the wind favours, across all the airport\'s runways', () => {
        expect(favouredEnd(airportById('KVEL'), { dirDeg: 350, speedKt: 12 })).toBe('35');
        expect(favouredEnd(airportById('K74V'), { dirDeg: 250, speedKt: 8 })).toBe('25');
        expect(favouredEnd(airportById('KU69'), { dirDeg: 95, speedKt: 10 })).toBe('08');
        expect(favouredEnd(airportById('KVEL'), { dirDeg: 350, speedKt: 0.2 })).toBeNull();
    });

    it('reads a step in the chosen units, one amount each, and names the end as published', () => {
        const step = { iso: '2026-11-12T03:00:00Z', speed: 2.7, gust: null, dir: 287, cross: 2.6, crossFrom: 'W', gustCross: null, favoured: 263, head: 0.8 };
        expect(stepSentence(step, { full: true, airport: airportById('K74V') }))
            .toBe('8:00 PM MST (0300Z): wind 290° 3 kt; crosswind 3 kt from the west; headwind 1 kt on Rwy 25.');
        expect(stepSentence({ ...step, speed: 20, cross: 12 }, { full: true, units: 'metric', airport: airportById('K74V') }))
            .toBe('8:00 PM MST (0300Z): wind 290° 10 m/s; crosswind 6 m/s from the west; headwind 0 m/s on Rwy 25.');
    });
});

describe('the Industry view: NBM\'s chances over the next hours', () => {
    const nbm = nbmAt(nbmDoc, 'KVEL');
    const reported = [{ t: at('2026-12-08T18:00:00Z'), category: 'MVFR', atLeast: false, ceiling: 2900, visibility: 10 }];

    it('puts what was reported before now, then the next 25 hours', () => {
        const columns = riskColumns({ reported, nbm, span: 'day', nowMs: now });
        expect(columns[0]).toMatchObject({ kind: 'reported', category: 'MVFR' });
        expect(columns.filter((column) => column.kind === 'forecast')).toHaveLength(25);
        expect(columns.every((column) => column.span === 1)).toBe(true);
    });

    it('adds the 3-hourly steps for the 3-day span', () => {
        const columns = riskColumns({ reported: [], nbm, span: 'days', nowMs: now });
        expect(columns.at(-1)).toMatchObject({ span: 3, t: at('2026-12-11T18:00:00Z') });
    });

    it('says a column in words: a chance for a forecast, a category for a report', () => {
        const [past, first] = riskColumns({ reported, nbm, span: 'day', nowMs: now });
        expect(columnSentence(past)).toBe('11:00 AM MST (1800Z), reported: MVFR (ceiling 2,900 ft, visibility 10 SM).');
        expect(columnSentence(first)).toBe('12:00 PM MST (1900Z), NBM\'s chance of a ceiling at or below 3,000 ft: 58%; '
            + 'ceiling below 1,000 ft: 5%; ceiling below 500 ft: 0%; visibility at or below 5 SM: 0%; visibility below 3 SM: 0%; visibility below 1 SM: 0%.');
        expect(columnSentence(first, { units: 'metric' })).toContain('ceiling at or below 910 m: 58%');
    });
});

describe('the Industry view: one axis for the columns and the wind', () => {
    const HOUR = 3600000;
    // HRRR's 15-minute steps from `from`, as crosswindSteps gives them (only `t` matters here).
    const wind = (from, count) => Array.from({ length: count }, (_, i) => ({ t: at(from) + i * 15 * 60000 }));
    const hourly = (from, count) => Array.from({ length: count }, (_, i) => ({
        t: at(from) + i * HOUR, category: 'VFR', atLeast: false, ceiling: 'none', visibility: 10,
    }));
    const inside = (t, [low, high]) => t >= low && t <= high;

    it('keeps the columns\' axis when the wind falls within NBM\'s hours', () => {
        const columns = riskColumns({ reported: hourly('2026-12-08T17:00:00Z', 2), nbm: nbmAt(nbmDoc, 'KVEL'), span: 'day', nowMs: now });
        const { times, xDomain } = chartSpan(columns, wind('2026-12-08T19:30:00Z', 24));
        expect(times).toEqual(columns.map((column) => column.t));
        expect(xDomain).toEqual([columns[0].t - HOUR / 2, columns.at(-1).t + HOUR / 2]);
    });

    it('runs the axis on to the wind\'s last step when there are no chances ahead (9 Dec 2026, .dev)', () => {
        // The airport's reports for the last 12 hours, no NBM file: before this, the axis ended
        // half an hour after the last report and the wind was drawn off the chart's right edge.
        const columns = riskColumns({ reported: hourly('2026-12-08T07:00:00Z', 12), nbm: null, span: 'day', nowMs: now });
        const steps = wind('2026-12-08T19:30:00Z', 25);   // to 01:30Z
        const { times, xDomain } = chartSpan(columns, steps);
        expect(steps.every((step) => inside(step.t, xDomain))).toBe(true);
        expect(xDomain).toEqual([at('2026-12-08T06:30:00Z'), at('2026-12-09T01:30:00Z')]);
        // The pointer reads the twelve reported hours, then the wind's whole hours, 20Z to 01Z.
        expect(times).toHaveLength(12 + 6);
        expect(times.slice(12).map((t) => new Date(t).toISOString().slice(11, 13))).toEqual(['20', '21', '22', '23', '00', '01']);
    });

    it('draws the wind alone, every step, when there are no columns', () => {
        const steps = wind('2026-12-08T19:30:00Z', 8);
        expect(chartSpan([], steps)).toEqual({ times: steps.map((step) => step.t), xDomain: [steps[0].t, steps.at(-1).t] });
    });

    it('leaves half a column at each end when there is no wind', () => {
        const columns = riskColumns({ reported: hourly('2026-12-08T17:00:00Z', 2), nbm: null, span: 'day', nowMs: now });
        expect(chartSpan(columns)).toEqual({
            times: [at('2026-12-08T17:00:00Z'), at('2026-12-08T18:00:00Z')],
            xDomain: [at('2026-12-08T16:30:00Z'), at('2026-12-08T18:30:00Z')],
        });
    });
});

describe('the Forecasters view: one threshold, every source', () => {
    const nbm = nbmAt(nbmDoc, 'KVEL');
    const refs = refsAt({
        init_time: '2026-12-08T12:00:00Z',
        airports: [{ id: 'KVEL', valid_times: ['2026-12-08T20:00:00Z', '2026-12-08T21:00:00Z'], members: [14, 14], count: { cig_mvfr: [9, 4] } }],
    }, 'KVEL');
    const hrrr = { init: '2026-12-08T17:00:00Z', steps: [{ t: at('2026-12-08T20:00:00Z'), span: 1, ceiling: 2400, visibility: 10, meets: { cig_mvfr: true } }] };
    const threshold = thresholdById('cig_mvfr');

    it('has a row for each source with something to say, worded as what it is', () => {
        const rows = sourceRows({ threshold, nbm, refs, hrrr, nowMs: now });
        expect(rows.map((row) => row.source)).toEqual(['nbm', 'refs', 'hrrr']);
        const t = at('2026-12-08T20:00:00Z');
        expect(sourcesSentence(t, rows, threshold)).toBe('1:00 PM MST (2000Z), ceiling at or below 3,000 ft: NBM 37% chance; REFS 9 of 14 members; HRRR yes (2,400 ft).');
        expect(sourceTimes(rows)[0]).toBe(at('2026-12-08T19:00:00Z'));
    });

    // REFS is a count, never a chance (manifest refs_airports; John, 8 Dec 2026).
    it('never calls a count of REFS members a chance or a probability', () => {
        const rows = sourceRows({ threshold, refs, nowMs: now });
        const words = [...rows[0].cells.values()].map((cell) => cell.text).join(' ');
        expect(words).toMatch(/of 14 members/);
        expect(words).not.toMatch(/chance|probab|%/i);
    });

    it('reads HRRR\'s visibility past 10 SM as "10+", as a report would', () => {
        const far = { init: hrrr.init, steps: [{ t: at('2026-12-08T20:00:00Z'), span: 1, ceiling: 'none', visibility: 55.9, meets: { vis_mvfr: false } }] };
        const rows = sourceRows({ threshold: thresholdById('vis_mvfr'), hrrr: far, nowMs: now });
        expect(sourcesSentence(at('2026-12-08T20:00:00Z'), rows, thresholdById('vis_mvfr'))).toContain('HRRR no (10+ SM)');
    });

    it('keeps a delayed source\'s row, empty and named so', () => {
        const rows = sourceRows({ threshold, nbm, nowMs: now, delays: { nbm: true } });
        expect(rows[0]).toMatchObject({ label: 'NBM (delayed)', delayed: true });
        expect(rows[0].cells.size).toBe(0);
        expect(sourcesSentence(at('2026-12-08T20:00:00Z'), rows, threshold)).toContain('NBM (delayed) not shown');
    });

    it('gives the IFR thresholds past 25 hours, and nothing more', () => {
        const rows = sourceRows({ threshold: thresholdById('cig_lifr'), nbm, nowMs: now });
        expect(Math.max(...sourceTimes(rows))).toBe(at('2026-12-09T19:00:00Z'));
        const ifr = sourceRows({ threshold: thresholdById('cig_ifr'), nbm, nowMs: now });
        expect(Math.max(...sourceTimes(ifr))).toBe(at('2026-12-11T18:00:00Z'));
    });
});
