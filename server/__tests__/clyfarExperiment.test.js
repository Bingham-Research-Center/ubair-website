import { experimentalHost, pairedRun } from '../clyfarExperiment.js';
import { memberFiles } from '../clyfarForecast.js';
import { hasExperiment } from '../../public/js/weatherViews.js';

const init = '2026-12-17T18:00:00Z';
const stamp = '20261217_1800Z';
const now = Date.parse(init) + 3600000;
const members = memberFiles(stamp).map((file) => file.member);

function fixture() {
    const common = (member) => ({ metadata: { member, init_datetime: init }, forecast_dates: ['2026-12-18'] });
    const side = (center) => ({
        possibilityDocs: members.map((m) => ({ ...common(m), heatmap: { background: [1], moderate: [0], elevated: [0], extreme: [0] } })),
        scenarioDocs: members.map((m) => ({ ...common(m), scenarios: { p10: [center - 9], p50: [center], p90: [center + 9] } })),
        clustering: { init: stamp, clusters: [{ id: 0, medoid: members[0], members }] },
        exceedance: { ...common(), metadata: { init_datetime: init, num_members: 31, thresholds_ppb: [50, 60, 75] },
            exceedance_probabilities: { '50ppb': [0], '60ppb': [0], '75ppb': [0] } },
    });
    return { init, stamp, commit: 'd'.repeat(40), schema: 'clyfar.background.v1', operational: '1.0.8', candidate: '1.1.0-rc.1',
        trainingCutoff: '2026-03-31', centers: [43], windows: [61], inputSha256: 'a'.repeat(64),
        lookupSha256: 'b'.repeat(64), projectionSha256: 'c'.repeat(64), control: side(35), experiment: side(43) };
}

test('only the dev ozone page can offer the comparison', () => {
    expect(experimentalHost('www.basinwx.dev', 'development')).toBe(true);
    expect(experimentalHost('www.basinwx.dev', 'production')).toBe(false);
    expect(experimentalHost('www.basinwx.com', 'development')).toBe(false);
    expect(hasExperiment('www.basinwx.dev', '/forecast_air_quality')).toBe(true);
    expect(hasExperiment('www.basinwx.dev', '/forecast_weather')).toBe(false);
    expect(hasExperiment('www.basinwx.com', '/forecast_air_quality')).toBe(false);
});

test('the two sides remain paired even when the live run advances', () => {
    const pair = pairedRun(fixture(), stamp, now + 7 * 86400000);
    expect(pair.control.scenarios.p50[0]).toEqual([35]);
    expect(pair.members.scenarios.p50[0]).toEqual([43]);
    expect(pair.summary.run).toBe(init);
});

test.each([
    (pair) => pair.control.scenarioDocs.pop(),
    (pair) => { pair.control.possibilityDocs[0].metadata.member = members[2]; },
    (pair) => { pair.experiment.scenarioDocs[2].metadata.init_datetime = '2026-12-17T12:00:00Z'; },
    (pair) => { pair.experiment.possibilityDocs[2].heatmap.background = [0]; },
    (pair) => { pair.control.scenarioDocs[1].forecast_dates[0] = '2026-12-20'; },
    (pair) => { pair.experiment.clustering.init = '20261217_1200Z'; },
    (pair) => { pair.experiment.exceedance.exceedance_probabilities['50ppb'] = []; },
    (pair) => { pair.experiment.scenarioDocs[0].scenarios.p50 = [null]; },
    (pair) => { pair.commit = 'unknown'; },
    (pair) => { pair.windows = []; },
    (pair) => { pair.trainingCutoff = '2027-01-01'; },
])('incomplete or mismatched comparison is unavailable (%#)', (change) => {
    const pair = fixture();
    change(pair);
    expect(pairedRun(pair, stamp, now)).toBeNull();
});
