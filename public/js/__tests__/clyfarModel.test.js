import fs from 'fs';
import {
    CATEGORIES, CATEGORY_LABELS, CLYFAR_SETS, CLYFAR_UNAVAILABLE, GRID_ROWS, RUN_NUMBER_CAUTION, SHADE_EDGES, SHADE_OPACITY, SHOWN_THRESHOLDS,
    cellOpacity, clyfarNotice, clyfarSource, coarseFrom, dateMs, dayLabel, dayNotReached, daysOnAxis, earlierNotice, ensembleSentence, finiteRuns,
    forecastKey, forecastPlace, forecastPlaceText, forecastRowLabel, historyRows, historySentence, historySources,
    labelEveryDay, membership, paneToHold, peakDay, peakNotice, ppbAxis, runSentence, runToShow, scenarioTitle, shadeBand, shareSentence, shownDays,
    signedPpb,
} from '../clyfarModel.js';
import { columnAt, dayTicks, gridLayout } from '../clyfarGrid.js';

// Clyfar's ozone forecast as the page words it. The summary has the shape of the answer from
// GET /api/clyfar-forecast for the 06Z run of 5 Dec 2026, cut down to five dates.

const DATES = ['2026-12-04', '2026-12-05', '2026-12-06', '2026-12-15', '2026-12-16'];
const SUMMARY = {
    status: 'ok',
    run: '2026-12-05T06:00:00Z',
    source: 'Clyfar v1.0.7',
    dates: DATES,
    memberCount: 31,
    ensemble: {
        mean: { background: [null, 1, 0.99, 0.86, 0.89], moderate: [null, 0, 0.03, 0.18, 0.18], elevated: [null, 0, 0.002, 0.09, 0.05], extreme: [null, 0, 0, 0, 0] },
        above: { background: [null, 31, 31, 30, 30], moderate: [null, 0, 4, 9, 10], elevated: [null, 0, 1, 8, 4], extreme: [null, 0, 0, 0, 0] },
        counted: [0, 31, 31, 31, 31],
    },
    exceedance: { thresholds: [30, 50, 60, 75], members: 31, shares: { 30: [null, 1, 1, 1, 1], 50: [null, 0, 0, 0.19, 0.13], 60: [null, 0, 0, 0.03, 0.03], 75: [null, 0, 0, 0, 0] } },
    scenarios: [],
};
const NOW = Date.parse('2026-12-05T22:00:00Z'); // 3 PM MST, Sat 5 Dec

test('chart identity follows corrections to the same cycle and producer', () => {
    const initial = { ...SUMMARY, revision: 'a' };
    const members = { status: 'ok', run: SUMMARY.run, source: SUMMARY.source, revision: 'a' };
    expect(forecastKey(members)).toBe(forecastKey(initial));
    expect(forecastKey({ ...members, revision: 'b' })).not.toBe(forecastKey(initial));
    expect(forecastKey({ ...members, status: 'unavailable' })).toBeNull();
    expect(forecastKey(null)).toBeNull();
    expect(forecastKey({ ...SUMMARY, source: 'Clyfar v1.0.10' })).not.toBe(forecastKey(SUMMARY));
    expect(forecastKey(SUMMARY)).not.toBeNull();
});

describe('a step between forecasts holds the grid, not the text above it', () => {
    const text = (top, bottom) => ({ top, bottom, text: true });
    const pane = (top, bottom) => ({ top, bottom, text: false });
    const hidden = pane(0, 0);

    test('the text\'s wrapper is never held, with text in it or with no height', () => {
        // On an earlier forecast Public has no text: its wrapper is still there, 0 px high.
        expect(paneToHold([text(250, 250), hidden, hidden, pane(273, 700)], 60, 900)).toBe(3);
        expect(paneToHold([text(250, 450), hidden, hidden, pane(473, 900)], 60, 900)).toBe(3);
    });

    test('takes the first pane with a part showing below the selector, and none that is off screen', () => {
        expect(paneToHold([pane(-600, 40), pane(50, 500), pane(520, 900)], 60, 900)).toBe(1);
        expect(paneToHold([text(100, 1200), pane(1220, 1700)], 60, 900)).toBe(-1);
        expect(paneToHold([], 60, 900)).toBe(-1);
    });
});

describe('the Experimental tab\'s words', () => {
    test('a comparison that could not be read is not called one that was never sent', () => {
        expect(peakNotice({ status: 'unavailable', reason: 'none' })).toMatch(/has been sent/);
        for (const failed of [{ status: 'unavailable', reason: 'unreadable' }, null, undefined]) {
            expect(peakNotice(failed)).toMatch(/not available right now/);
        }
    });

    test('a comparison is shown until its last day has gone by in the Basin, then named and not drawn', () => {
        const body = { status: 'ok', init: '2026-12-29T12:00:00Z', days: ['2026-12-30', '2026-12-31', '2027-01-01'].map((date) => ({ date })) };
        expect(peakNotice(body, Date.parse('2026-12-29T23:00:00Z'))).toBeNull();
        // 11:59 PM MST on 1 Jan, then midnight.
        expect(peakNotice(body, Date.parse('2027-01-02T06:59:00Z'))).toBeNull();
        expect(peakNotice(body, Date.parse('2027-01-02T07:00:00Z')))
            .toBe('The newest experimental comparison is from 2026-12-29 at 12 UTC, and its three days have passed.');
    });

    test('a day when no run qualifies is "not applied", never a change of 0.0', () => {
        // The 12Z run of 29 Dec 2026, as sent.
        expect(peakDay({ date: '2026-12-30', reporting: 31, eligible: 0, control: 32.81, trial: 32.81, change: 0 }))
            .toEqual({ applied: false, change: '—', note: 'Not applied · peak 32.8 ppb · 0/31 eligible' });
        expect(peakDay({ date: '2026-12-31', reporting: 31, eligible: 30, control: 35, trial: 36, change: 1 }))
            .toEqual({ applied: true, change: '+1.0', note: 'Peak 35.0 → 36.0 ppb · 30/31 eligible' });
        // A few runs qualify and the median does not move: that is a change of 0.0.
        expect(peakDay({ date: '2026-12-31', reporting: 31, eligible: 9, control: 33, trial: 33, change: 0 })).toMatchObject({ applied: true, change: '0.0' });
    });

    test('a change in ppb has one decimal and a sign, and a change that rounds to nothing has none', () => {
        expect([2.12, 1.5, -0.36, 0, 0.04, -0.04].map(signedPpb)).toEqual(['+2.1', '+1.5', '-0.4', '0.0', '0.0', '0.0']);
    });
});

describe('the four levels', () => {
    test('are Clyfar\'s, drawn highest at the top', () => {
        expect(CATEGORIES).toEqual(['background', 'moderate', 'elevated', 'extreme']);
        expect(GRID_ROWS).toEqual(['extreme', 'elevated', 'moderate', 'background']);
        expect(CATEGORIES.map((category) => CATEGORY_LABELS[category])).toEqual(['Background', 'Moderate', 'Elevated', 'Extreme']);
    });

    test('are the overlapping ranges of Clyfar v1 (fis/v0p9.py), not bins', () => {
        expect(CLYFAR_SETS).toEqual({ background: [20, 30, 40, 50], moderate: [40, 50, 60, 70], elevated: [50, 60, 75, 90], extreme: [60, 75, 90, 125] });
        // Neighbours overlap: the next range starts before this one ends.
        for (let i = 1; i < CATEGORIES.length; i += 1) expect(CLYFAR_SETS[CATEGORIES[i]][0]).toBeLessThan(CLYFAR_SETS[CATEGORIES[i - 1]][3]);
    });

    test('membership follows the trapezoid: 55 ppb is fully moderate and half elevated', () => {
        expect(membership('moderate', 55)).toBe(1);
        expect(membership('elevated', 55)).toBe(0.5);
        expect(membership('background', 55)).toBe(0);
        expect(membership('background', 45)).toBe(0.5);
        expect(membership('extreme', 125)).toBe(0);
        expect(membership('extreme', NaN)).toBeNull();
        expect(membership('severe', 80)).toBeNull();
    });

    test('the shares drawn are over 50, 60 and 75 ppb: every run is over 30', () => {
        expect(SHOWN_THRESHOLDS).toEqual([50, 60, 75]);
    });
});

describe('days', () => {
    test('a date is a day in the Basin, labelled without a time zone', () => {
        expect(dayLabel('2026-12-15')).toBe('Tue 15 Dec');
        expect(dayLabel('2027-01-01')).toBe('Fri 1 Jan');
        expect(dateMs('2026-12-15')).toBe(Date.UTC(2026, 11, 15, 12));
        expect(dateMs('2026-02-30')).toBeNull();
        expect(dateMs('15 Dec')).toBeNull();
        expect(dayLabel(null)).toBe('');
    });

    test('the days drawn are today on, and only those the run has a value for', () => {
        expect(shownDays(DATES, SUMMARY.ensemble.counted, NOW)).toEqual([1, 2, 3, 4]);
        // Two days on, the days gone by are not shown as a forecast.
        expect(shownDays(DATES, SUMMARY.ensemble.counted, NOW + 2 * 86400000)).toEqual([3, 4]);
        // 11 PM MST is still the same day in the Basin, though the date has changed in UTC.
        expect(shownDays(DATES, SUMMARY.ensemble.counted, Date.parse('2026-12-06T06:30:00Z'))).toEqual([1, 2, 3, 4]);
        expect(shownDays(DATES, [0, 0, 31, 31, 31], NOW)).toEqual([2, 3, 4]);
        expect(shownDays(null, null, NOW)).toEqual([]);
    });

    test('the coarser grid starts with the first day wholly after the run\'s 240th hour', () => {
        const dates = Array.from({ length: 17 }, (_, i) => new Date(Date.UTC(2026, 11, 4 + i, 12)).toISOString().slice(0, 10));
        // 06Z on 5 Dec + 240 h is 11 PM MST on 14 Dec: 15 Dec is the first coarse day.
        expect(dates[coarseFrom(dates, Date.parse('2026-12-05T06:00:00Z'))]).toBe('2026-12-15');
        // 12Z + 240 h is 5 AM MST on 15 Dec, a day that is part fine and part coarse.
        expect(dates[coarseFrom(dates, Date.parse('2026-12-05T12:00:00Z'))]).toBe('2026-12-16');
        expect(coarseFrom(dates.slice(0, 5), Date.parse('2026-12-05T06:00:00Z'))).toBe(-1);
        expect(coarseFrom(dates, NaN)).toBe(-1);
    });
});

describe('shade', () => {
    test('zero is empty, and anything above zero can be seen', () => {
        expect(cellOpacity(0)).toBe(0);
        expect(cellOpacity(null)).toBe(0);
        expect(cellOpacity(-0.2)).toBe(0);
        expect(cellOpacity(0.001)).toBe(0.2);
        expect(cellOpacity(1)).toBe(1);
        expect(cellOpacity(1.7)).toBe(1);
    });

    test('five shades, with the edges JRL set on 18 Dec 2026', () => {
        // Changed only with JRL, here and in SHADE_EDGES together, and in the page's two ledes.
        expect(SHADE_EDGES).toEqual([0.05, 0.1, 0.2, 0.5]);
        expect(SHADE_OPACITY).toEqual([0.2, 0.4, 0.6, 0.8, 1]);
        expect(shadeBand(0)).toBe(0);
        expect(shadeBand(null)).toBe(0);
        expect([0.001, 0.049, 0.05, 0.099, 0.1, 0.199, 0.2, 0.499, 0.5, 0.99, 1].map(shadeBand))
            .toEqual([1, 1, 2, 2, 3, 3, 4, 4, 5, 5, 5]);
    });

    test('a share of 31 runs: one run, two, three to six, seven to fifteen, sixteen and more', () => {
        // Clyfar sends shares rounded to hundredths, so three runs (0.097) arrive as 0.1.
        const share = (runs) => Math.round((runs / 31) * 100) / 100;
        expect([1, 2, 3, 6, 7, 15, 16, 31].map((runs) => shadeBand(share(runs)))).toEqual([1, 2, 3, 3, 4, 4, 5, 5]);
    });

    test('each shade is darker than the last', () => {
        const shades = [0, 0.01, 0.07, 0.15, 0.3, 0.7].map(cellOpacity);
        shades.slice(1).forEach((shade, i) => expect(shade).toBeGreaterThan(shades[i]));
    });
});

describe('one day in words', () => {
    test('all the runs at once: how many find a level possible, and the mean', () => {
        expect(ensembleSentence(SUMMARY, 3)).toBe('Tue 15 Dec: background is possible in 30 of 31 runs (mean possibility 0.86), moderate in 9 (0.18), '
            + 'elevated in 8 (0.09); extreme in none.');
        expect(ensembleSentence(SUMMARY, 1)).toBe('Sat 5 Dec: background is possible in 31 of 31 runs (mean possibility 1.00); moderate, elevated and extreme in none.');
    });

    test('a mean above zero is never printed as 0.00', () => {
        expect(ensembleSentence(SUMMARY, 2)).toBe('Sun 6 Dec: background is possible in 31 of 31 runs (mean possibility 0.99), moderate in 4 (0.03), '
            + 'elevated in 1 (under 0.01); extreme in none.');
    });

    test('a day with no value says so, and is never worded as "none possible"', () => {
        expect(ensembleSentence(SUMMARY, 0)).toBe('Fri 4 Dec: the run has no forecast for this day.');
        expect(ensembleSentence(SUMMARY, 99)).toBe('');
        expect(ensembleSentence(null, 0)).toBe('');
    });

    test('one run: its possibilities, which need not add to one, and its peak ozone', () => {
        const possibility = { background: [null, 1, 1, 0.33, 1], moderate: [null, 0, 0, 0.67, 0.83], elevated: [null, 0, 0, 0.13, 0.7], extreme: [null, 0, 0, 0, 0] };
        const ppb = { p10: [null, 26, 26, 29, 40], p50: [null, 35, 35, 52.4, 63], p90: [null, 44, 44, 70, 80] };
        expect(runSentence(DATES, possibility, ppb, 3)).toBe('Tue 15 Dec: background 0.33, moderate 0.67, elevated 0.13; peak ozone about 52 ppb (29 to 70).');
        expect(runSentence(DATES, possibility, ppb, 4)).toBe('Wed 16 Dec: background 1.00, moderate 0.83, elevated 0.70; peak ozone about 63 ppb (40 to 80).');
        expect(runSentence(DATES, possibility, { p10: [], p50: [], p90: [] }, 1)).toBe('Sat 5 Dec: background 1.00.');
        expect(runSentence(DATES, possibility, ppb, 0)).toBe('Fri 4 Dec: the run has no forecast for this day.');
    });

    test('shares are percentages of the runs, said as Clyfar\'s levels', () => {
        expect(shareSentence(SUMMARY, SHOWN_THRESHOLDS, 3)).toBe('Tue 15 Dec: 19% of the 31 runs are over 50 ppb, 3% over 60 ppb, none over 75 ppb.');
        expect(shareSentence(SUMMARY, SHOWN_THRESHOLDS, 1)).toBe('Sat 5 Dec: none of the 31 runs is over 50 ppb.');
        expect(shareSentence(SUMMARY, SHOWN_THRESHOLDS, 0)).toBe('Fri 4 Dec: the run has no forecast for this day.');
        expect(shareSentence({ ...SUMMARY, exceedance: null }, SHOWN_THRESHOLDS, 3)).toBe('');
    });
});

describe('what the page says about the run', () => {
    test('which run, how old, and that it is a model', () => {
        expect(clyfarSource(SUMMARY, NOW)).toBe('Clyfar v1.0.7 run from Fri 11 PM (06Z), 16 hours old: 31 runs of an experimental ozone model, '
            + 'one value a day for the Basin as a whole. Model output, not an official forecast.');
        expect(clyfarSource(SUMMARY, NOW + 50 * 3600000)).toMatch(/, 3 days old: /);
        expect(clyfarSource({ run: 'soon' }, NOW)).toBe('');
    });

    test('a run that cannot be shown is put into words, with its date and year', () => {
        expect(clyfarNotice(SUMMARY)).toBeNull();
        expect(clyfarNotice({ status: 'unavailable', reason: 'stale', run: '2026-03-30T06:00:00Z' }))
            .toBe('No new Clyfar run since Mar 30, 2026. Clyfar runs during the winter ozone season, so there is no forecast to show.');
        expect(clyfarNotice({ status: 'unavailable', reason: 'none', run: null })).toMatch(/^No Clyfar ozone forecast is being sent/);
        expect(clyfarNotice({ status: 'unavailable', reason: 'unreadable' })).toBe(CLYFAR_UNAVAILABLE);
        expect(clyfarNotice(null)).toBe(CLYFAR_UNAVAILABLE);
    });

    test('scenarios are numbered by size and say how many runs they hold', () => {
        expect(scenarioTitle({ size: 13 }, 1, 31)).toBe('Scenario 2: 13 of 31 runs');
    });
});

describe('chart helpers', () => {
    test('a line breaks where a value is missing', () => {
        expect(finiteRuns([null, 1, 2, null, 4])).toEqual([[1, 2], [4, 4]]);
        expect(finiteRuns([1, 2, 3], [1, null, 3])).toEqual([[0, 0], [2, 2]]);
    });

    test('the ppb axis is round tens, never narrower than 20 to 80', () => {
        expect(ppbAxis([26, 35, 44])).toEqual([20, 80, 10]);
        expect(ppbAxis([26, null, 97])).toEqual([20, 100, 10]);
        expect(ppbAxis([12, 118])).toEqual([0, 120, 20]);
    });

    test('day labels thin out before they touch', () => {
        expect(labelEveryDay(16, 1100, 44)).toBe(1);
        expect(labelEveryDay(16, 250, 20)).toBe(2);
        expect(labelEveryDay(16, 250, 44)).toBe(3);
        expect(labelEveryDay(0, 250, 44)).toBe(1);
    });

    test('grid ticks say the weekday where there is room, and the month where it changes', () => {
        const dates = ['2026-12-30', '2026-12-31', '2027-01-01', '2027-01-02'];
        expect(dayTicks(dates, 400)).toEqual([
            { column: 0, text: 'Wed 30', month: 'Dec' }, { column: 1, text: 'Thu 31', month: null },
            { column: 2, text: 'Fri 1', month: 'Jan' }, { column: 3, text: 'Sat 2', month: null },
        ]);
        expect(dayTicks(dates, 60).map((tick) => tick.text)).toEqual(['30', '1']);
    });

    test('the pointer finds its column, and nothing outside the grid', () => {
        expect(columnAt(0, 320, 16)).toBe(0);
        expect(columnAt(319.9, 320, 16)).toBe(15);
        expect(columnAt(320, 320, 16)).toBe(15);
        expect(columnAt(-1, 320, 16)).toBe(-1);
        expect(columnAt(10, 320, 0)).toBe(-1);
    });

    test('a compact grid has shorter rows, and room for the row names on a phone', () => {
        expect(gridLayout(360, 4).left).toBe(80);
        expect(gridLayout(900, 4, { compact: true }).rowHeight).toBeLessThan(gridLayout(900, 4).rowHeight);
        expect(gridLayout(900, 4).height).toBe(gridLayout(900, 4).bottom + 36);
    });
});

describe('the last eight forecasts', () => {
    // Newest first, as the server lists them. 06Z on 24 Dec is 11 PM on Wed 23 Dec in the Basin.
    const RUNS = [
        { stamp: '20261224_0600Z', run: '2026-12-24T06:00:00Z' },
        { stamp: '20261224_0000Z', run: '2026-12-24T00:00:00Z' },
        { stamp: '20261223_1200Z', run: '2026-12-23T12:00:00Z' },
    ];

    test('the reader\'s place among them, and where a step either way leads', () => {
        expect(forecastPlace(RUNS, null)).toEqual({ index: 0, count: 3, earlier: '20261224_0000Z', later: null });
        expect(forecastPlace(RUNS, '20261224_0000Z')).toEqual({ index: 1, count: 3, earlier: '20261223_1200Z', later: '20261224_0600Z' });
        expect(forecastPlace(RUNS, '20261223_1200Z')).toEqual({ index: 2, count: 3, earlier: null, later: '20261224_0000Z' });
        // A forecast that is no longer on offer, or nothing at all, is the newest.
        expect(forecastPlace(RUNS, '20261201_0000Z').index).toBe(0);
        expect(forecastPlace([], null)).toEqual({ index: 0, count: 0, earlier: null, later: null });
        expect(forecastPlace(undefined, 'x')).toEqual({ index: 0, count: 0, earlier: null, later: null });
        expect(forecastPlace([{ stamp: 'a' }, null, ...RUNS], null).count).toBe(3);
    });

    test('the selector says which forecast, in both clocks, and how far it is behind the newest', () => {
        expect(forecastPlaceText(RUNS, null)).toBe('Wed 11 PM (06Z), the newest of 3');
        expect(forecastPlaceText(RUNS, '20261224_0000Z')).toBe('Wed 5 PM (00Z), 6 hours before the newest');
        expect(forecastPlaceText(RUNS, '20261223_1200Z')).toBe('Wed 5 AM (12Z), 18 hours before the newest');
        expect(forecastPlaceText(RUNS.slice(0, 1), null)).toBe('Wed 11 PM (06Z), the newest');
        expect(forecastPlaceText([], null)).toBe('');
    });

    test('an earlier forecast says so first; one that cannot be read says which, and to step on', () => {
        expect(clyfarSource(SUMMARY, NOW)).toMatch(/^Clyfar v1\.0\.7 run from Fri 11 PM \(06Z\), 16 hours old: 31 runs/);
        expect(clyfarSource(SUMMARY, NOW, { earlier: true })).toMatch(/^An earlier forecast, not the newest\. Clyfar v1\.0\.7 run from Fri 11 PM \(06Z\), 16 hours old: 31 runs/);
        expect(earlierNotice('2026-12-24T00:00:00Z')).toBe('The forecast from Wed 5 PM (00Z) cannot be shown: its files could not be read. Step to another.');
        expect(earlierNotice(null)).toMatch(/^The forecast from that time cannot be shown/);
    });

    test('an earlier forecast is drawn on the newest one\'s days: a day it stops short of has no index', () => {
        const axis = ['2026-12-06', '2026-12-15', '2026-12-16', '2026-12-17'];
        expect(daysOnAxis(DATES, axis)).toEqual([2, 3, 4, -1]);
        expect(daysOnAxis(DATES, [])).toEqual([]);
        expect(daysOnAxis(undefined, axis)).toEqual([-1, -1, -1, -1]);
        expect(dayNotReached('2026-12-17')).toBe('Thu 17 Dec: this forecast does not reach this day.');
    });

    test('a run\'s number is not carried from one forecast to the next', () => {
        const members = { run: '2026-12-24T06:00:00Z', members: ['clyfar000', 'clyfar003', 'clyfar030'] };
        // Chosen in this forecast: kept through a refresh or a correction.
        expect(runToShow(members, 'clyfar003', '2026-12-24T06:00:00Z')).toBe('clyfar003');
        // Chosen in another forecast: there "003" named another run, so this one opens on its first.
        expect(runToShow(members, 'clyfar003', '2026-12-24T00:00:00Z')).toBe('clyfar000');
        expect(runToShow(members, null, null)).toBe('clyfar000');
        expect(runToShow(members, 'clyfar099', '2026-12-24T06:00:00Z')).toBe('clyfar000');
        expect(runToShow({ run: 'x', members: [] }, 'clyfar003', 'x')).toBeNull();
        expect(RUN_NUMBER_CAUTION).toMatch(/run 003 of one forecast is not run 003 of the next/);
        expect(RUN_NUMBER_CAUTION).toMatch(/never one run from forecast to forecast/);
    });

    const HISTORY = {
        status: 'ok',
        run: RUNS[0].run,
        runs: [
            { ...RUNS[0], source: 'Clyfar v1.2.2', members: 31, dates: ['2027-01-05', '2027-01-06', '2027-01-07', '2027-01-08'], thresholds: [30, 50, 60], shares: { 30: [1, 1, 1, 1], 50: [0.1, 0.19, 0.26, 0.26], 60: [0, 0, 0.03, 0] } },
            { ...RUNS[1], source: 'Clyfar v1.2.2', members: 31, dates: ['2027-01-05', '2027-01-06', '2027-01-07', '2027-01-08'], thresholds: [30, 50, 60], shares: { 30: [1, 1, 1, 1], 50: [0.13, 0.26, 0.39, null], 60: [0, 0, 0, 0] } },
            // An older forecast starts and ends a day sooner, and was made by an older Clyfar.
            { ...RUNS[2], source: 'Clyfar v1.2.1', members: 31, dates: ['2027-01-04', '2027-01-05', '2027-01-06', '2027-01-07'], thresholds: [30, 50], shares: { 30: [1, 1, 1, 1], 50: [0.03, 0.06, 0.16, 0.26] } },
        ],
    };
    const AXIS = ['2027-01-06', '2027-01-07', '2027-01-08'];

    test('the forecasts\' shares are lined up by calendar day, never by how far ahead a day was', () => {
        expect(forecastRowLabel('2026-12-24T06:00:00Z')).toBe('24 Dec 06Z');
        expect(forecastRowLabel('nonsense')).toBe('');
        expect(historyRows(HISTORY, AXIS, 50)).toEqual([
            { stamp: '20261224_0600Z', run: RUNS[0].run, label: '24 Dec 06Z', values: [0.19, 0.26, 0.26] },
            { stamp: '20261224_0000Z', run: RUNS[1].run, label: '24 Dec 00Z', values: [0.26, 0.39, null] },
            // 6 Jan is this forecast's third day, not its second; it has no 8 Jan at all.
            { stamp: '20261223_1200Z', run: RUNS[2].run, label: '23 Dec 12Z', values: [0.16, 0.26, null] },
        ]);
        // A forecast with no shares for a level is no row of that level's grid.
        expect(historyRows(HISTORY, AXIS, 60).map((row) => row.stamp)).toEqual(['20261224_0600Z', '20261224_0000Z']);
        expect(historyRows(HISTORY, AXIS, 75)).toEqual([]);
        for (const none of [null, undefined, { status: 'unavailable', reason: 'none' }, { status: 'ok' }]) expect(historyRows(none, AXIS, 50)).toEqual([]);
    });

    test('one day down the forecasts, in words, the newest first', () => {
        const rows = historyRows(HISTORY, AXIS, 50);
        expect(historySentence(rows, AXIS, 0, 50)).toBe('Wed 6 Jan: 19% of the runs are over 50 ppb in the newest forecast; in the 2 before it, newest first: 26% and 16%.');
        expect(historySentence(rows, AXIS, 2, 50)).toBe('Fri 8 Jan: 26% of the runs are over 50 ppb in the newest forecast; in the 2 before it, newest first: no value and no value.');
        expect(historySentence(rows.slice(0, 2), AXIS, 1, 50)).toBe('Thu 7 Jan: 26% of the runs are over 50 ppb in the newest forecast; in the one before it, 39%.');
        expect(historySentence(rows.slice(0, 1), AXIS, 1, 50)).toBe('Thu 7 Jan: 26% of the runs are over 50 ppb in the newest forecast.');
        expect(historySentence([{ values: [null] }, { values: [0] }], ['2027-01-06'], 0, 60)).toBe('Wed 6 Jan: the newest forecast has no value over 60 ppb; in the one before it, 0%.');
        expect(historySentence(rows, AXIS, 9, 50)).toBe('');
        expect(historySentence([], AXIS, 0, 50)).toBe('');
    });

    test('the page can say when the forecasts were made by more than one Clyfar', () => {
        expect(historySources(HISTORY)).toEqual(['Clyfar v1.2.1', 'Clyfar v1.2.2']);
        expect(historySources({ status: 'ok', runs: [{ source: 'Clyfar v1.2.2' }, { source: null }] })).toEqual(['Clyfar v1.2.2']);
        expect(historySources(null)).toEqual([]);
    });
});

describe('the page', () => {
    const read = (file) => fs.readFileSync(new URL(`../../../${file}`, import.meta.url), 'utf8');
    const page = read('views/forecast_air_quality.html');
    const scripts = ['public/js/forecast_air_quality.js', 'public/js/clyfarModel.js', 'public/js/clyfarGrid.js'].map(read).join('\n');
    const css = read('public/css/clyfar-forecast.css');

    test('draws the forecast itself: no chart library, nothing from a CDN, no PNG, no zoom', () => {
        expect(page).not.toMatch(/plotly|cdn\.|unpkg|https?:\/\/(?!www\.w3\.org)/i);
        expect(scripts).not.toMatch(/Plotly|\.png|\/api\/filelist\/(images|forecasts)|wheel|dblclick/);
        expect(scripts).toMatch(/\/api\/clyfar-forecast/);
    });

    test('has the three views, and LLM text that follows them', () => {
        for (const view of ['public', 'industry', 'forecasters']) expect(page).toContain(`data-view="${view}"`);
        expect(page).toMatch(/data-llm-placement="clyfar\.summary"[^>]*data-llm-follows-view/);
        expect(page).toMatch(/id="clyfar-members"[^>]*data-views="forecasters"/);
        expect(page).not.toContain('data-view="experimental"');
        expect(page).toMatch(/data-views="forecasters" hidden>\s*<a id="ffion-discussion-btn"/);
        // The outlook link starts hidden: only the script shows it, and only on the dev host.
        expect(page).toMatch(/<a id="ffion-outlook-btn"[^>]*\shidden>/);
        // The first grid is on every view: it carries no data-views.
        expect(page).not.toMatch(/id="clyfar-ensemble"[^>]*data-views/);
    });

    test('gives no hard ppb range for a level: the levels overlap', () => {
        expect(page).not.toMatch(/[<>]\s*\d+\s*ppb|&[lg]t;\s*\d+\s*ppb|\d+\s*[-–]\s*\d+\s*ppb/i);
        expect(page).toMatch(/overlapping ranges/);
    });

    test('never calls a possibility a probability or a chance', () => {
        expect(page).toMatch(/A possibility is not a chance/);
        expect(scripts.replace(/\/\/.*|\/\*[\s\S]*?\*\//g, '')).not.toMatch(/probab|likel|\bchance/i);
    });

    test('holds no colour of its own: the levels are tokens, and the value is the cell\'s opacity', () => {
        expect(scripts).not.toMatch(/#[0-9a-fA-F]{6}\b|#[0-9a-fA-F]{3}\b|rgba?\(\s*\d|style=["'`]|\.style\./);
        expect(css).not.toMatch(/#[0-9a-fA-F]{3,8}\b|rgba?\(/);
        for (const category of CATEGORIES) {
            expect(css).toContain(`.clyfar-cell-${category} { fill: var(--clyfar-level-${category}); }`);
            expect(read('public/css/theme/tokens.css')).toMatch(new RegExp(`--clyfar-level-${category}: var\\(--ozone-[a-z]+\\);`));
        }
    });

    test('says where the shades step, with the same edges as the grids use', () => {
        const edges = SHADE_EDGES.map(String);
        expect(page).toContain(`in five steps that start at ${edges.slice(0, -1).join(', ')} and ${edges.at(-1)}`);
        const percents = SHADE_EDGES.map((edge) => String(Math.round(edge * 100)));
        expect(page).toContain(`in steps that start at ${percents.slice(0, -1).join(', ')} and ${percents.at(-1)}% of the runs`);
    });

    test('puts text from a file on the page as text, never as markup', () => {
        expect(scripts).not.toMatch(/innerHTML|insertAdjacentHTML|document\.write/);
    });

    test('offers the last eight forecasts in every view, and nothing of them in the research comparison', () => {
        // The selector is outside the view panel, so no view hides it; the comparison does.
        const selector = page.indexOf('id="clyfar-forecasts"');
        expect(selector).toBeGreaterThan(0);
        expect(selector).toBeLessThan(page.indexOf('id="weather-view-tabs"'));
        expect(page).toMatch(/id="clyfar-forecasts"[^>]*\shidden>/);
        expect(page).not.toMatch(/id="clyfar-forecasts"[^>]*data-views/);
        expect(css).toMatch(/\.clyfar-forecasts\[hidden\],\n\.clyfar-trial \.clyfar-forecasts \{\n    display: none;/);
        expect(scripts).toMatch(/bar\.hidden = experimental\(\) \|\| place\.count < 2/);
        // The text written about an earlier forecast: Industry and Forecasters. Its grid of forecasts: Forecasters.
        expect(page).toMatch(/<div data-views="industry forecasters" hidden>\s*<section class="llm-block pane" id="clyfar-llm-earlier"[^>]*\shidden>/);
        expect(page).toMatch(/id="clyfar-history"[^>]*data-views="forecasters" hidden>/);
        expect(page).toMatch(/id="clyfar-members-caution" data-views="forecasters" hidden>/);
        for (const id of ['clyfar-history', 'clyfar-llm-earlier', 'clyfar-forecasts']) {
            expect(page).not.toMatch(new RegExp(`id="${id}"[^>]*experimental`));
        }
    });

    test('asks for an earlier forecast, its text and the history only by the routes that bound them', () => {
        expect(scripts).toContain("selected ? `?run=${encodeURIComponent(selected)}` : ''");
        expect(scripts).toContain('/api/llm-forecasts/clyfar/');
        expect(scripts).toContain('/api/clyfar-forecast/history');
        // Neither is asked for until its part of the page is wanted.
        expect(scripts).toMatch(/whenNear\(byId\('clyfar-history'\)/);
        expect(scripts).toMatch(/onEarlier\(\) && \['industry', 'forecasters'\]\.includes\(view\)/);
        // The choice of forecast is not kept anywhere: a bare address always opens on the newest.
        expect(scripts).not.toMatch(/replaceState|pushState|localStorage|sessionStorage/);
    });
});
