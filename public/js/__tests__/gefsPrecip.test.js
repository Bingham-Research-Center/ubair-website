import fs from 'fs';
import { precipCounts } from '../../../server/gefsPrecip.js';
import {
    PRECIP_UNAVAILABLE,
    countLabel,
    dayLabels,
    daySentence,
    daySpan,
    precipNotice,
    precipSource,
    precipView,
    rowName,
    rowTitle,
} from '../gefsPrecip.js';

// GEFS rain and snow, day by day, as the weather page draws it: how many of the 31 runs have
// any rain or snow, 1 in of snow or more, and 4 in or more (John, 12 Dec 2026). The answer is
// the server's, worked out from a real file: the 18Z run of 11 Dec 2026.

const HOUR = 3600000;
const DOC = JSON.parse(fs.readFileSync(new URL('../../../server/__tests__/fixtures/forecast_gefs_precip_20261211_1800Z.json', import.meta.url), 'utf8'));
const OK = { status: 'ok', run: '2026-12-11T18:00:00Z', filename: 'forecast_gefs_precip_20261211_1800Z.json', counts: precipCounts(DOC) };
// The file reached the box at 01:19Z on 12 Dec: 6:19 PM MST on Fri 11, five hours before the first day ends.
const ARRIVED = Date.parse('2026-12-12T01:19:00Z');

describe('precipNotice', () => {
    test('nothing to say when there are counts to draw', () => {
        expect(precipNotice(OK)).toBeNull();
    });

    test('says why there is no chart, never leaving an empty one', () => {
        expect(precipNotice({ status: 'unavailable', reason: 'none', run: null })).toBe('No GEFS rain and snow forecast has been received.');
        expect(precipNotice({ status: 'unavailable', reason: 'stale', run: '2026-12-10T06:00:00Z' }))
            .toBe('The newest GEFS rain and snow forecast is from Wed 11 PM (06Z), which is too old to show.');
        expect(precipNotice({ status: 'unavailable', reason: 'unreadable' })).toBe(PRECIP_UNAVAILABLE);
        expect(precipNotice(null)).toBe(PRECIP_UNAVAILABLE);
    });
});

describe('precipView', () => {
    test('every day of the run while the first is still under way', () => {
        const view = precipView(OK, ARRIVED);
        expect(view.days).toHaveLength(16);
        expect(view.days[0]).toMatchObject({ startMs: Date.parse('2026-12-11T18:00:00Z'), endMs: Date.parse('2026-12-12T06:00:00Z'), whole: false });
        expect(view.rows.map((row) => row.key)).toEqual(['any', 'snow1', 'snow4']);
        expect(view.rows[0].counts.slice(0, 3)).toEqual([11, 23, 0]);
    });

    test('a day that has ended is dropped, with its counts', () => {
        const view = precipView(OK, Date.parse('2026-12-12T06:00:00Z'));
        expect(view.days).toHaveLength(15);
        expect(view.days[0].startMs).toBe(Date.parse('2026-12-12T06:00:00Z'));
        expect(view.rows[0].counts[0]).toBe(23);
        expect(view.rows[0].of[0]).toBe(31);
    });

    test('nothing to draw once every day has ended, or with no answer', () => {
        expect(precipView(OK, Date.parse('2026-12-27T06:00:00Z'))).toBeNull();
        expect(precipView({ status: 'unavailable', reason: 'none' }, ARRIVED)).toBeNull();
    });

    test('marks where the Basin\'s grid cells change, ten days in, only while it is among the days shown', () => {
        expect(precipView(OK, ARRIVED).changeMs).toBe(Date.parse('2026-12-21T18:00:00Z'));
        expect(precipView(OK, Date.parse('2026-12-22T07:00:00Z')).changeMs).toBeNull();
    });

    test('a day with no count stays empty: null, never zero', () => {
        const counts = structuredClone(OK.counts);
        counts.rows[0].counts[2] = null;
        counts.rows[0].of[2] = null;
        const view = precipView({ ...OK, counts }, ARRIVED);
        expect(view.rows[0].counts[2]).toBeNull();
        expect(daySentence(view, 2)).toMatch(/: rain or snow: no count; /);
    });
});

describe('words', () => {
    const view = precipView(OK, ARRIVED);

    test('a panel\'s title gives its amount in the reader\'s unit first, the other in brackets', () => {
        expect(view.rows.map((row) => rowTitle(row))).toEqual([
            'Rain or snow, 0.01 in (0.3 mm) of water or more',
            'Snow, 1 in (2.5 cm) or more',
            'Snow, 4 in (10.2 cm) or more',
        ]);
        expect(view.rows.map((row) => rowTitle(row, 'metric'))).toEqual([
            'Rain or snow, 0.3 mm (0.01 in) of water or more',
            'Snow, 2.5 cm (1 in) or more',
            'Snow, 10.2 cm (4 in) or more',
        ]);
    });

    test('a sentence that names several amounts gives each in the reader\'s unit alone', () => {
        expect(view.rows.map((row) => rowName(row))).toEqual(['rain or snow', '1 in of snow or more', '4 in of snow or more']);
        expect(view.rows.map((row) => rowName(row, 'metric'))).toEqual(['rain or snow', '2.5 cm of snow or more', '10.2 cm of snow or more']);
    });

    test('a count is "n of m runs", and never a chance or a percentage', () => {
        expect(countLabel(9, 31)).toBe('9 of 31 runs');
        expect(countLabel(null, 31)).toBeNull();
        const all = view.days.map((_, i) => daySentence(view, i)).join(' ');
        expect(all).not.toMatch(/chance|probab|likel|%/i);
    });

    test('one day in words, with the hours it covers in Mountain time', () => {
        expect(daySpan(view.days[1])).toBe('Fri 11 PM to Sat 11 PM');
        expect(daySentence(view, 1)).toBe('Sat 12 (Fri 11 PM to Sat 11 PM): rain or snow in 23 of 31 runs; '
            + '1 in of snow or more in 0 of 31 runs; 4 in of snow or more in 0 of 31 runs.');
        expect(daySentence(view, 0)).toMatch(/^Fri 11 \(Fri 11 AM to Fri 11 PM\): rain or snow in 11 of 31 runs;/);
        expect(daySentence(view, 10, 'metric')).toBe('Mon 21 (Sun 11 PM to Mon 11 PM): rain or snow in 8 of 31 runs; '
            + '2.5 cm of snow or more in 2 of 31 runs; 10.2 cm of snow or more in 0 of 31 runs.');
    });

    test('the line under the chart: the run, the Basin floor, when a day starts, and how snow is made', () => {
        expect(precipSource(view, ARRIVED + 0.4 * HOUR)).toBe('GEFS ensemble run from Fri 11 AM (18Z), 8 hours old. '
            + 'Each count is for the Basin floor, the mean of the model\'s grid cells below 6,070 ft (1,850 m): 9 of them to day 10, 3 larger ones after. '
            + 'A day runs from 11 PM to 11 PM Mountain time. Snow is the model\'s water at a fixed 10 to 1. '
            + 'A count of model runs, not an amount for any one town.');
        expect(precipSource(view, ARRIVED, 'metric')).toMatch(/below 1,850 m \(6,070 ft\)/);
    });
});

describe('dayLabels', () => {
    const view = precipView(OK, ARRIVED);

    test('every day where there is room, at its middle', () => {
        const labels = dayLabels(view, 1200);
        expect(labels).toHaveLength(16);
        expect(labels[1]).toEqual({ t: view.days[1].midMs, text: 'Sat 12', anchor: 'middle' });
    });

    test('fewer on a phone, so the labels do not touch', () => {
        const labels = dayLabels(view, 340);
        expect(labels.length).toBeLessThan(16);
        const perDay = 340 / ((view.days.at(-1).endMs - view.days[0].startMs) / (24 * HOUR));
        const step = (labels[1].t - labels[0].t) / (24 * HOUR);
        expect(perDay * step).toBeGreaterThanOrEqual(44);
    });
});
