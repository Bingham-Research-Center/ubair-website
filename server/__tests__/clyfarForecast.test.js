import fs from 'fs';
import os from 'os';
import path from 'path';
import request from 'supertest';
import { jest } from '@jest/globals';
import app from '../server.js';
import {
    CLYFAR_CATEGORIES, CLYFAR_MEMBER_COUNT, CLYFAR_RECENT_RUNS, CLYFAR_STALE_AFTER_HOURS, buildRun, bundleMembers, clusteringFile, clyfarState,
    ensembleOf, exceedanceFile, exceedanceOf, historyRow, memberFiles, recentStamps, runStamp, scenariosOf, stampAt, stampIso, stampMs,
} from '../clyfarForecast.js';
import { _resetClyfarForecastForTests } from '../routes/clyfarForecast.js';
import { _resetUploadIndexForTests } from '../uploadIndex.js';

// The Clyfar ozone forecast folded into two answers for /forecast_air_quality. The fixtures
// have the shape of the 06Z run of 5 Dec 2026 (Clyfar v1.0.7), cut down to three members and
// four dates, the first of which has no value, as in the real files.

const HOUR = 3600000;
const INIT = '2026-12-05T06:00:00Z';
const STAMP = '20261205_0600Z';
const DATES = ['2026-12-04', '2026-12-05', '2026-12-06', '2026-12-07'];
const tag = (i) => `clyfar${String(i).padStart(3, '0')}`;

const possibility = (i, heatmap, extra = {}) => ({
    metadata: { init_datetime: INIT, member: tag(i), product_type: 'possibility_heatmap', categories: CLYFAR_CATEGORIES, data_source: 'Clyfar v1.0.7', ...extra },
    forecast_dates: DATES,
    heatmap,
});
const scenarios = (i, p10, p50, p90) => ({
    metadata: { init_datetime: INIT, member: tag(i), product_type: 'percentile_scenarios' },
    forecast_dates: DATES,
    scenarios: { p10, p50, p90 },
});
const POSSIBILITY = [
    possibility(0, { background: [null, 1, 1, 1], moderate: [null, 0, 0, 0], elevated: [null, 0, 0, 0], extreme: [null, 0, 0, 0] }),
    // A day's values need not add to one: fully background and 0.83 moderate.
    possibility(1, { background: [null, 1, 1, 0.5], moderate: [null, 0, 0.83, 0.5], elevated: [null, 0, 0.7, 0], extreme: [null, 0, 0, 0] }),
    possibility(2, { background: [null, 1, 0.17, 1], moderate: [null, 0.03, 1, 0], elevated: [null, 0, 0, 0], extreme: [null, 0, 0, 0] }),
];
const SCENARIOS = [
    scenarios(0, [null, 26, 26, 26], [null, 35, 35, 35], [null, 44, 44, 44]),
    scenarios(1, [null, 26, 40, 27], [null, 35, 63, 45], [null, 44, 80, 63]),
    scenarios(2, [null, 26, 46, 26], [null, 36, 55, 35], [null, 46, 64, 44]),
];
const EXCEEDANCE = {
    metadata: { init_datetime: INIT, product_type: 'exceedance_probabilities', num_members: 3, thresholds_ppb: [30, 50, 60, 75], percentile_used: 'ozone_50pc' },
    forecast_dates: DATES,
    exceedance_probabilities: { '30ppb': [null, 1, 1, 1], '50ppb': [null, 0, 0.67, 0], '60ppb': [null, 0, 0.33, 0], '75ppb': [null, 0, 0, 0] },
};
const CLUSTERING = {
    schema_version: '1.3',
    init: STAMP,
    spread_summary: '2 clusters; 33% low risk, 67% low risk',
    method: { stage_1: { active_window: { active_days: 2, total_days: 4 } }, stage_2: { selected_k: 1, fallback_used: true, distance_weights: { possibility: 0.6, percentile: 0.4 } } },
    member_assignment: { clyfar000: 0, clyfar001: 1, clyfar002: 1 },
    clusters: [
        { id: 0, kind: 'null', members: ['clyfar000'], medoid: 'clyfar000', clyfar_ozone: { dominant_category: 'background', risk_level: 'low' } },
        { id: 1, kind: 'scenario', members: ['clyfar001', 'clyfar002'], medoid: 'clyfar002', clyfar_ozone: { dominant_category: 'background', risk_level: 'low' } },
    ],
};
const run = (overrides = {}) => buildRun({ stamp: STAMP, init: INIT, possibilityDocs: POSSIBILITY, scenarioDocs: SCENARIOS, exceedance: EXCEEDANCE, clustering: CLUSTERING, ...overrides });

describe('which run, and whether it may be shown', () => {
    test('the stamp is read from the one file a run sends once', () => {
        expect(runStamp(`forecast_exceedance_probabilities_${STAMP}.json`)).toBe(STAMP);
        expect(runStamp('forecast_possibility_heatmap_clyfar000_20261205_0600Z.json')).toBeNull();
        expect(runStamp(null)).toBeNull();
    });

    test('a run is shown for three days, the page\'s rule from before, and never from the future', () => {
        const init = Date.parse(INIT);
        expect(CLYFAR_STALE_AFTER_HOURS).toBe(72);
        expect(clyfarState(init, init + 16 * HOUR)).toEqual({ status: 'ok' });
        expect(clyfarState(init, init + 72 * HOUR)).toEqual({ status: 'ok' });
        expect(clyfarState(init, init + 73 * HOUR)).toEqual({ status: 'unavailable', reason: 'stale' });
        expect(clyfarState(init, init - 2 * HOUR)).toEqual({ status: 'unavailable', reason: 'future' });
        expect(clyfarState(NaN, init)).toEqual({ status: 'unavailable', reason: 'none' });
    });

    test('a run is 31 members with two files each, and one clustering file', () => {
        const files = memberFiles(STAMP);
        expect(files).toHaveLength(CLYFAR_MEMBER_COUNT);
        expect(files[0]).toEqual({
            member: 'clyfar000',
            possibility: 'forecast_possibility_heatmap_clyfar000_20261205_0600Z.json',
            scenarios: 'forecast_percentile_scenarios_clyfar000_20261205_0600Z.json',
        });
        expect(files.at(-1).member).toBe('clyfar030');
        expect(clusteringFile(STAMP)).toBe('forecast_clustering_summary_20261205_0600Z.json');
    });
});

describe('the last eight runs', () => {
    test('a stamp is a time, and back again; anything else is null', () => {
        expect(stampMs(STAMP)).toBe(Date.parse(INIT));
        expect(stampAt(Date.parse(INIT))).toBe(STAMP);
        expect(stampIso(STAMP)).toBe(INIT);
        for (const not of ['20261305_0600Z', '20261205_2500Z', '20261205-0600', '../20261205_0600Z', '', null, undefined, 20261205]) {
            expect(stampMs(not)).toBeNull();
            expect(stampIso(not)).toBeNull();
        }
    });

    test('eight stamps, six hours apart, newest first, across the turn of a year', () => {
        expect(CLYFAR_RECENT_RUNS).toBe(8);
        expect(recentStamps('20270101_1200Z')).toEqual([
            '20270101_1200Z', '20270101_0600Z', '20270101_0000Z', '20261231_1800Z',
            '20261231_1200Z', '20261231_0600Z', '20261231_0000Z', '20261230_1800Z',
        ]);
        expect(recentStamps('not a stamp')).toEqual([]);
        expect(exceedanceFile(STAMP)).toBe('forecast_exceedance_probabilities_20261205_0600Z.json');
        expect(runStamp(exceedanceFile(STAMP))).toBe(STAMP);
    });

    test('a run\'s line of the history is Clyfar\'s own shares on the file\'s own dates', () => {
        expect(historyRow({ ...EXCEEDANCE, metadata: { ...EXCEEDANCE.metadata, data_source: 'Clyfar v1.2.2' } }, STAMP)).toEqual({
            run: INIT, stamp: STAMP, source: 'Clyfar v1.2.2', members: 3, dates: DATES, thresholds: [30, 50, 60, 75],
            shares: { 30: [null, 1, 1, 1], 50: [null, 0, 0.67, 0], 60: [null, 0, 0.33, 0], 75: [null, 0, 0, 0] },
        });
    });

    test('a file from another run, without dates or without shares is no line at all', () => {
        expect(historyRow(EXCEEDANCE, '20261205_0000Z')).toBeNull();
        expect(historyRow({ ...EXCEEDANCE, forecast_dates: [] }, STAMP)).toBeNull();
        expect(historyRow({ ...EXCEEDANCE, exceedance_probabilities: {} }, STAMP)).toBeNull();
        expect(historyRow(null, STAMP)).toBeNull();
        // A share outside 0 to 1 is not a share.
        const odd = { ...EXCEEDANCE, exceedance_probabilities: { ...EXCEEDANCE.exceedance_probabilities, '50ppb': [null, 0, 67, -1] } };
        expect(historyRow(odd, STAMP).shares[50]).toEqual([null, 0, null, null]);
    });
});

describe('bundleMembers', () => {
    test('one list per member, in order, with nulls kept as nulls', () => {
        const bundle = bundleMembers(POSSIBILITY, SCENARIOS, INIT);
        expect(bundle.dates).toEqual(DATES);
        expect(bundle.members).toEqual(['clyfar000', 'clyfar001', 'clyfar002']);
        expect(bundle.possibility.moderate).toEqual([[null, 0, 0, 0], [null, 0, 0.83, 0.5], [null, 0.03, 1, 0]]);
        expect(bundle.scenarios.p50[1]).toEqual([null, 35, 63, 45]);
    });

    test('a member is left out, never patched, when its file is missing, from another run or on other dates', () => {
        const other = { ...POSSIBILITY[1], metadata: { ...POSSIBILITY[1].metadata, init_datetime: '2026-12-05T00:00:00Z' } };
        const shifted = { ...POSSIBILITY[2], forecast_dates: ['2026-12-05', '2026-12-06', '2026-12-07', '2026-12-08'] };
        expect(bundleMembers([POSSIBILITY[0], null, POSSIBILITY[2]], SCENARIOS, INIT).members).toEqual(['clyfar000', 'clyfar002']);
        expect(bundleMembers([POSSIBILITY[0], other, shifted], SCENARIOS, INIT).members).toEqual(['clyfar000']);
        expect(bundleMembers([null, null], [], INIT)).toBeNull();
        expect(bundleMembers(undefined, undefined, INIT)).toBeNull();
    });

    test('a member with no usable percentile file keeps its possibilities and has no ppb', () => {
        const bundle = bundleMembers(POSSIBILITY, [SCENARIOS[0], null, { ...SCENARIOS[2], forecast_dates: ['2026-12-05'] }], INIT);
        expect(bundle.members).toHaveLength(3);
        expect(bundle.scenarios.p50).toEqual([[null, 35, 35, 35], [null, null, null, null], [null, null, null, null]]);
    });

    test('a value that is not a possibility is null, not clamped', () => {
        const odd = possibility(0, { background: [null, 1.4, -0.1, 'high'], moderate: [null, 0, 0, 0], elevated: [null, 0, 0, 0], extreme: [null, 0, 0, 0] });
        expect(bundleMembers([odd], [], INIT).possibility.background).toEqual([[null, null, null, null]]);
    });
});

describe('ensembleOf', () => {
    const ensemble = ensembleOf(bundleMembers(POSSIBILITY, SCENARIOS, INIT));

    test('the mean of the members\' possibilities, and how many are above zero', () => {
        expect(ensemble.mean.moderate).toEqual([null, 0.01, 0.61, 0.167]);
        expect(ensemble.above.moderate).toEqual([null, 1, 2, 1]);
        expect(ensemble.mean.background).toEqual([null, 1, 0.723, 0.833]);
        expect(ensemble.above.extreme).toEqual([null, 0, 0, 0]);
    });

    test('a date no member has a value for is null, and counted as none', () => {
        expect(ensemble.counted).toEqual([0, 3, 3, 3]);
        for (const category of CLYFAR_CATEGORIES) expect(ensemble.mean[category][0]).toBeNull();
    });

    test('a day\'s means are not made to add to one', () => {
        const total = CLYFAR_CATEGORIES.reduce((sum, category) => sum + ensemble.mean[category][2], 0);
        expect(total).toBeGreaterThan(1.3);
    });
});

describe('scenariosOf and exceedanceOf', () => {
    const bundle = bundleMembers(POSSIBILITY, SCENARIOS, INIT);

    test('each scenario is drawn from its medoid, largest first', () => {
        const scenarios = scenariosOf(CLUSTERING, bundle, STAMP);
        expect(scenarios.map((scenario) => [scenario.id, scenario.size, scenario.medoid])).toEqual([[1, 2, 'clyfar002'], [0, 1, 'clyfar000']]);
        expect(scenarios[0].possibility.moderate).toEqual([null, 0.03, 1, 0]);
        expect(scenarios[0].scenarios.p50).toEqual([null, 36, 55, 35]);
        expect(scenarios[0].ozone).toEqual({ dominant: 'background', risk: 'low' });
    });

    test('no scenarios from another run\'s clustering, or when the medoid is not among the members', () => {
        expect(scenariosOf({ ...CLUSTERING, init: '20261205_0000Z' }, bundle, STAMP)).toEqual([]);
        expect(scenariosOf(null, bundle, STAMP)).toEqual([]);
        const missing = bundleMembers([POSSIBILITY[0], POSSIBILITY[1]], SCENARIOS, INIT);
        expect(scenariosOf(CLUSTERING, missing, STAMP).map((scenario) => scenario.id)).toEqual([0]);
    });

    test('the shares are Clyfar\'s own, keyed by level', () => {
        const shares = exceedanceOf(EXCEEDANCE, DATES, INIT);
        expect(shares.thresholds).toEqual([30, 50, 60, 75]);
        expect(shares.shares[50]).toEqual([null, 0, 0.67, 0]);
        expect(shares.members).toBe(3);
        expect(exceedanceOf(EXCEEDANCE, DATES, '2026-12-05T00:00:00Z')).toBeNull();
        expect(exceedanceOf(EXCEEDANCE, DATES.slice(1), INIT)).toBeNull();
    });
});

describe('buildRun', () => {
    test('two answers: a small one for every view, and the members for forecasters', () => {
        const built = run();
        expect(built.summary).toMatchObject({ run: INIT, source: 'Clyfar v1.0.7', dates: DATES, memberCount: 3 });
        expect(Object.keys(built.summary)).toEqual(['run', 'source', 'dates', 'memberCount', 'ensemble', 'exceedance', 'scenarios']);
        expect(built.members.members).toEqual(['clyfar000', 'clyfar001', 'clyfar002']);
        expect(built.members.assignment).toEqual({ clyfar000: 0, clyfar001: 1, clyfar002: 1 });
        expect(built.members.clustering).toMatchObject({ schema: '1.3', selectedK: 1, fallbackUsed: true, activeDays: 2, totalDays: 4 });
        // Three members are not a whole run of 31: the caller keeps this answer only briefly.
        expect(built.complete).toBe(false);
    });

    test('a run with no clustering or exceedance file is still drawn, without them', () => {
        const built = run({ exceedance: null, clustering: null });
        expect(built.summary.scenarios).toEqual([]);
        expect(built.summary.exceedance).toBeNull();
        expect(built.members.clustering).toBeNull();
        expect(built.summary.ensemble.above.background).toEqual([null, 3, 3, 3]);
    });

    test('null when no member file can be used', () => {
        expect(run({ possibilityDocs: [null, null, null] })).toBeNull();
    });
});

describe('GET /api/clyfar-forecast', () => {
    const originalCwd = process.cwd();
    let dir;
    const write = (name, content) => fs.writeFileSync(path.join(dir, name), JSON.stringify(content));
    const stampOf = (ms) => new Date(ms).toISOString().replace(/[-:]/g, '').replace(/T(\d{4}).*/, '_$1Z');
    // The fixture run, restamped to have started `hoursAgo` hours before now.
    const writeRun = (hoursAgo, { members = 3 } = {}) => {
        const initMs = Math.floor(Date.now() / (6 * HOUR)) * 6 * HOUR - hoursAgo * HOUR;
        const init = new Date(initMs).toISOString().replace('.000Z', 'Z');
        const stamp = stampOf(initMs);
        const restamp = (doc) => ({ ...doc, metadata: { ...doc.metadata, init_datetime: init } });
        for (let i = 0; i < members; i += 1) {
            write(`forecast_possibility_heatmap_${tag(i)}_${stamp}.json`, restamp(POSSIBILITY[i]));
            write(`forecast_percentile_scenarios_${tag(i)}_${stamp}.json`, restamp(SCENARIOS[i]));
        }
        write(`forecast_exceedance_probabilities_${stamp}.json`, restamp(EXCEEDANCE));
        write(`forecast_clustering_summary_${stamp}.json`, { ...CLUSTERING, init: stamp });
        return init;
    };

    beforeEach(() => {
        const root = fs.mkdtempSync(path.join(os.tmpdir(), 'clyfar-forecast-'));
        dir = path.join(root, 'public', 'api', 'static', 'forecasts');
        fs.mkdirSync(dir, { recursive: true });
        process.chdir(root);
        _resetClyfarForecastForTests();
        _resetUploadIndexForTests();
        jest.spyOn(console, 'error').mockImplementation(() => {});
    });

    afterEach(() => {
        process.chdir(originalCwd);
        jest.restoreAllMocks();
    });

    test('the peak experiment is dev-only and never supplies an operational forecast', async () => {
        const env = process.env.NODE_ENV;
        const url = '/api/clyfar-forecast/experimental/peak';
        const dev = 'www.basinwx.dev';
        const name = 'experiment_clyfar_peak_20251228_1800Z.json';
        const data = {
            schema: 'clyfar.peak.v1', stamp: '20251228_1800Z', init: '2025-12-28T18:00:00Z', operational: '1.2.2',
            snapshotIssued: '2025-12-28T17:42:11Z', commit: '1'.repeat(40), snapshotSha256: 'a'.repeat(64),
            inputSha256: 'b'.repeat(64), projectionSha256: 'c'.repeat(64),
            peaks: [25, 26, 27].map((n) => ({ date: '2025-12-' + n, ppb: 38, hours: 20 })),
            days: [2.12, 1.5, 1.06].map((change, i) => ({
                date: '2025-12-' + (29 + i), reporting: 31, eligible: 30, control: 35, trial: 35 + change, change,
            })),
        };
        try {
            write(name, data);
            process.env.NODE_ENV = 'production';
            await request(app).get(url).set('Host', dev).expect(404);
            process.env.NODE_ENV = 'development';
            await request(app).get(url).set('Host', 'www.basinwx.com').expect(404);
            const read = async () => (await request(app).get(url).set('Host', dev).expect('Cache-Control', 'no-store').expect(200)).body;
            expect(await read()).toMatchObject({ status: 'ok', days: data.days, peaks: data.peaks });
            expect(await read()).not.toHaveProperty('candidate');
            write(name, { ...data, candidate: '1.2.3-dev.peak.1' });
            expect(await read()).toMatchObject({ status: 'ok', candidate: '1.2.3-dev.peak.1', operational: '1.2.2' });
            expect((await request(app).get('/api/clyfar-forecast').expect(200)).body.status).toBe('unavailable');
            for (const patch of [
                { candidate: '1.2.2' }, { candidate: ['1.2.3-dev.peak.1'] }, { candidate: null },
                { stamp: '20251229_1800Z' }, { snapshotIssued: '2025-12-28T18:01:00Z' }, { inputSha256: 'x' },
                { days: [] }, { peaks: data.peaks.slice().reverse() }, { schema: 'clyfar.background.v1' },
                ...[{ reporting: 32 }, { eligible: 0 }, { change: 3 }, { trial: null }, { trial: 35 }, { control: 36 }, { date: '2025-12-26' }]
                    .map((bad) => ({ days: [{ ...data.days[0], ...bad }, ...data.days.slice(1)] })),
            ]) {
                write(name, { ...data, ...patch });
                expect(await read()).toMatchObject({ status: 'unavailable', reason: 'unreadable' });
            }
        } finally {
            process.env.NODE_ENV = env;
        }
    });

    test('accepted replacements refresh both views for a complete, unchanged run stamp', async () => {
        const init = writeRun(12);
        const stamp = stampOf(Date.parse(init));
        // Fill the remaining 28 members so this exercises the long-lived cache.
        for (const { member, possibility, scenarios } of memberFiles(stamp).slice(3)) {
            const copy = (doc) => ({ ...doc, metadata: { ...doc.metadata, member, init_datetime: init } });
            write(possibility, copy(POSSIBILITY[0]));
            write(scenarios, copy(SCENARIOS[0]));
        }
        const summary = async () => (await request(app).get('/api/clyfar-forecast').expect(200)).body;
        const members = async () => (await request(app).get('/api/clyfar-forecast/members').expect(200)).body;
        const revision = async (suffix = '') => (await request(app).get('/api/clyfar-forecast' + suffix).expect(200)).headers['x-clyfar-revision'];
        expect(await summary()).toMatchObject({ memberCount: 31, source: 'Clyfar v1.0.7' });
        expect((await members()).scenarios.p50[1][2]).toBe(63);

        const oldKey = process.env.DATA_UPLOAD_API_KEY;
        const oldHosts = process.env.UPLOAD_ALLOWED_HOSTS;
        process.env.DATA_UPLOAD_API_KEY = 'test-key';
        delete process.env.UPLOAD_ALLOWED_HOSTS;
        const replace = async (name, change) => {
            const doc = JSON.parse(fs.readFileSync(path.join(dir, name), 'utf8'));
            change(doc);
            await request(app).post('/api/upload/forecasts')
                .set('x-api-key', 'test-key')
                .set('x-client-hostname', 'notchpeak1.int.chpc.utah.edu')
                .attach('file', Buffer.from(JSON.stringify(doc)), name).expect(200);
        };
        try {
            // Member 1 is not a medoid. This correction leaves the entire summary body unchanged.
            const original = await summary();
            const previous = await revision();
            expect(previous).toMatch(/^[a-f0-9]{64}$/);
            expect(await revision('/members')).toBe(previous);
            await replace(memberFiles(stamp)[1].scenarios, (doc) => { doc.scenarios.p50[2] = 40; });
            expect((await members()).scenarios.p50[1][2]).toBe(40);
            expect(await summary()).toEqual(original);
            const corrected = await revision();
            expect(corrected).not.toBe(previous);
            expect(await revision('/members')).toBe(corrected);
            await replace(memberFiles(stamp)[1].scenarios, (doc) => { doc.scenarios.p50[2] = 40; });
            expect(await revision()).toBe(corrected);
            await replace(`forecast_exceedance_probabilities_${stamp}.json`, (doc) => {
                doc.exceedance_probabilities['50ppb'][2] = 0.03;
            });
            expect((await summary()).exceedance.shares['50'][2]).toBe(0.03);
            await replace(clusteringFile(stamp), (doc) => { doc.spread_summary = 'reissued'; });
            expect((await members()).clustering.spread).toBe('reissued');
            await replace(memberFiles(stamp)[0].possibility, (doc) => { doc.heatmap.moderate[1] = 0.6; });
            expect((await summary()).ensemble.above.moderate[1]).toBe(2);
            expect((await members()).possibility.moderate[0][1]).toBe(0.6);

            // A partial producer upgrade must not advertise a mixture as a complete run.
            await replace(memberFiles(stamp)[0].possibility, (doc) => { doc.metadata.data_source = 'Clyfar v1.0.10'; });
            expect(await summary()).toMatchObject({ status: 'unavailable', reason: 'unreadable', run: init });
            expect(await revision()).toBeUndefined();
            await replace(memberFiles(stamp)[0].possibility, (doc) => { doc.metadata.data_source = 'Clyfar v1.0.7'; });
            expect((await members()).status).toBe('ok');
        } finally {
            if (oldKey === undefined) delete process.env.DATA_UPLOAD_API_KEY;
            else process.env.DATA_UPLOAD_API_KEY = oldKey;
            if (oldHosts === undefined) delete process.env.UPLOAD_ALLOWED_HOSTS;
            else process.env.UPLOAD_ALLOWED_HOSTS = oldHosts;
        }
    });

    test('the newest run for every view, never cached by the browser', async () => {
        writeRun(30);
        const init = writeRun(12);
        const res = await request(app).get('/api/clyfar-forecast').expect(200);
        expect(res.headers['cache-control']).toBe('no-store');
        expect(res.body).toMatchObject({ status: 'ok', run: init, memberCount: 3, dates: DATES });
        expect(res.body.ensemble.above.moderate).toEqual([null, 1, 2, 1]);
        expect(res.body.scenarios.map((scenario) => scenario.medoid)).toEqual(['clyfar002', 'clyfar000']);
        expect(res.body.possibility).toBeUndefined();
    });

    test('the members, for the Forecasters view, from the same run', async () => {
        const init = writeRun(12);
        const res = await request(app).get('/api/clyfar-forecast/members').expect(200);
        expect(res.body).toMatchObject({ status: 'ok', run: init, members: ['clyfar000', 'clyfar001', 'clyfar002'] });
        expect(res.body.possibility.elevated[1]).toEqual([null, 0, 0.7, 0]);
        expect(res.body.scenarios.p90[1]).toEqual([null, 44, 80, 63]);
    });

    test('out of season, or with nothing received, the answer is a 200 that says so', async () => {
        const none = await request(app).get('/api/clyfar-forecast').expect(200);
        expect(none.body).toMatchObject({ status: 'unavailable', reason: 'none', run: null });

        _resetClyfarForecastForTests();
        _resetUploadIndexForTests();
        const init = writeRun(24 * 30);
        for (const route of ['/api/clyfar-forecast', '/api/clyfar-forecast/members']) {
            const stale = await request(app).get(route).expect(200);
            expect(stale.body).toMatchObject({ status: 'unavailable', reason: 'stale', run: init });
            expect(stale.body.ensemble).toBeUndefined();
        }
    });

    test('a run whose member files cannot be read is unavailable, not an empty forecast', async () => {
        const init = writeRun(12, { members: 0 });
        const res = await request(app).get('/api/clyfar-forecast').expect(200);
        expect(res.body).toMatchObject({ status: 'unavailable', reason: 'unreadable', run: init });
    });

    // ── the last eight runs (JRL, 24 Dec 2026) ──

    test('every answer lists the runs on offer, newest first: only cycles of the last eight that have a file', async () => {
        const inits = [12, 18, 30, 54].map((hoursAgo) => writeRun(hoursAgo));
        writeRun(60);   // a ninth cycle back: not offered
        const res = await request(app).get('/api/clyfar-forecast').expect(200);
        expect(res.body.run).toBe(inits[0]);
        expect(res.body.stamp).toBe(stampOf(Date.parse(inits[0])));
        // The cycle 24 hours ago sent nothing, so it is not in the list: no placeholder for it.
        expect(res.body.runs).toEqual(inits.map((init) => ({ stamp: stampOf(Date.parse(init)), run: init })));
        // The newest run is drawn on its own days.
        expect(res.body.newest).toBeUndefined();
        const members = await request(app).get('/api/clyfar-forecast/members').expect(200);
        expect(members.body.runs).toEqual(res.body.runs);
    });

    test('?run= answers an earlier run, with the newest run\'s days to draw it on', async () => {
        const newest = writeRun(12);
        const earlier = writeRun(30);
        const stamp = stampOf(Date.parse(earlier));
        for (const route of ['/api/clyfar-forecast', '/api/clyfar-forecast/members']) {
            const res = await request(app).get(route).query({ run: stamp }).expect(200);
            expect(res.headers['cache-control']).toBe('no-store');
            expect(res.headers['x-clyfar-revision']).toMatch(/^[a-f0-9]{64}$/);
            expect(res.body).toMatchObject({ status: 'ok', run: earlier, stamp, memberCount: 3 });
            expect(res.body.newest).toEqual({ run: newest, dates: DATES, counted: [0, 3, 3, 3] });
        }
        const summary = await request(app).get('/api/clyfar-forecast').query({ run: stamp }).expect(200);
        expect(summary.body.ensemble.above.moderate).toEqual([null, 1, 2, 1]);
        const members = await request(app).get('/api/clyfar-forecast/members').query({ run: stamp }).expect(200);
        expect(members.body.members).toEqual(['clyfar000', 'clyfar001', 'clyfar002']);
    });

    test('a run that is not one of the eight, or not a stamp at all, gets the newest: no address reaches another file', async () => {
        const newest = writeRun(12);
        const old = writeRun(60);
        for (const run of [stampOf(Date.parse(old)), '20200101_0000Z', '../../../etc/passwd', 'forecast_exceedance_probabilities_', '']) {
            const res = await request(app).get('/api/clyfar-forecast').query({ run }).expect(200);
            expect(res.body).toMatchObject({ status: 'ok', run: newest, stamp: stampOf(Date.parse(newest)) });
        }
        // Said twice in an address, a parameter is a list: that is not a stamp either.
        const twice = await request(app).get(`/api/clyfar-forecast?run=${stampOf(Date.parse(old))}&run=x`).expect(200);
        expect(twice.body.run).toBe(newest);
    });

    test('an earlier run that cannot be read says so and still lists the runs, so the reader can step away', async () => {
        const newest = writeRun(12);
        const broken = writeRun(18, { members: 0 });
        const stamp = stampOf(Date.parse(broken));
        const res = await request(app).get('/api/clyfar-forecast').query({ run: stamp }).expect(200);
        expect(res.body).toMatchObject({ status: 'unavailable', reason: 'unreadable', run: broken, stamp });
        expect(res.body.runs.map((entry) => entry.run)).toEqual([newest, broken]);
        expect(res.headers['x-clyfar-revision']).toBeUndefined();
    });

    test('the newest run decides: when it is too old to show, no earlier run is offered either', async () => {
        const newest = writeRun(24 * 30);
        const earlier = writeRun(24 * 30 + 6);
        const res = await request(app).get('/api/clyfar-forecast').query({ run: stampOf(Date.parse(earlier)) }).expect(200);
        expect(res.body).toMatchObject({ status: 'unavailable', reason: 'stale', run: newest });
        expect(res.body.runs).toBeUndefined();
        const history = await request(app).get('/api/clyfar-forecast/history').expect(200);
        expect(history.body).toMatchObject({ status: 'unavailable', reason: 'stale', run: newest });
    });

    test('a back-filled run joins the list when its upload is accepted, and a correction rebuilds only its own run', async () => {
        const newest = writeRun(12);
        const before = await request(app).get('/api/clyfar-forecast').expect(200);
        expect(before.body.runs).toHaveLength(1);

        const oldKey = process.env.DATA_UPLOAD_API_KEY;
        const oldHosts = process.env.UPLOAD_ALLOWED_HOSTS;
        process.env.DATA_UPLOAD_API_KEY = 'test-key';
        delete process.env.UPLOAD_ALLOWED_HOSTS;
        const upload = (name, doc) => request(app).post('/api/upload/forecasts')
            .set('x-api-key', 'test-key')
            .set('x-client-hostname', 'notchpeak1.int.chpc.utah.edu')
            .attach('file', Buffer.from(JSON.stringify(doc)), name).expect(200);
        try {
            const initMs = Date.parse(newest) - 6 * HOUR;
            const init = new Date(initMs).toISOString().replace('.000Z', 'Z');
            const stamp = stampOf(initMs);
            const restamp = (doc) => ({ ...doc, metadata: { ...doc.metadata, init_datetime: init } });
            for (let i = 0; i < 3; i += 1) {
                await upload(`forecast_possibility_heatmap_${tag(i)}_${stamp}.json`, restamp(POSSIBILITY[i]));
                await upload(`forecast_percentile_scenarios_${tag(i)}_${stamp}.json`, restamp(SCENARIOS[i]));
            }
            await upload(`forecast_clustering_summary_${stamp}.json`, { ...CLUSTERING, init: stamp });
            // Until its exceedance file lands the run is not on offer.
            expect((await request(app).get('/api/clyfar-forecast').expect(200)).body.runs).toHaveLength(1);
            await upload(exceedanceFile(stamp), restamp(EXCEEDANCE));
            const after = await request(app).get('/api/clyfar-forecast').expect(200);
            expect(after.body.run).toBe(newest);
            expect(after.body.runs.map((entry) => entry.run)).toEqual([newest, init]);
            const earlier = await request(app).get('/api/clyfar-forecast').query({ run: stamp }).expect(200);
            expect(earlier.body).toMatchObject({ status: 'ok', run: init });
            expect(earlier.body.exceedance.shares['50'][2]).toBe(0.67);

            // A corrected share in the earlier run reaches its answer and the history; the newest run's does not move.
            const newestRevision = after.headers['x-clyfar-revision'];
            await upload(exceedanceFile(stamp), { ...restamp(EXCEEDANCE), exceedance_probabilities: { ...EXCEEDANCE.exceedance_probabilities, '50ppb': [null, 0, 0.1, 0] } });
            expect((await request(app).get('/api/clyfar-forecast').query({ run: stamp }).expect(200)).body.exceedance.shares['50'][2]).toBe(0.1);
            const history = await request(app).get('/api/clyfar-forecast/history').expect(200);
            expect(history.body.runs.map((row) => row.shares['50'][2])).toEqual([0.67, 0.1]);
            expect((await request(app).get('/api/clyfar-forecast').expect(200)).headers['x-clyfar-revision']).toBe(newestRevision);
        } finally {
            if (oldKey === undefined) delete process.env.DATA_UPLOAD_API_KEY;
            else process.env.DATA_UPLOAD_API_KEY = oldKey;
            if (oldHosts === undefined) delete process.env.UPLOAD_ALLOWED_HOSTS;
            else process.env.UPLOAD_ALLOWED_HOSTS = oldHosts;
        }
    });

    test('the history is each run\'s shares, newest first, from its exceedance file alone', async () => {
        const inits = [12, 18, 30].map((hoursAgo) => writeRun(hoursAgo));
        // A run whose member files never arrived still has its shares: Clyfar worked them out.
        const lone = writeRun(36, { members: 0 });
        // A file that says it is another run's is left out, not relabelled.
        const wrongMs = Date.parse(inits[0]) - 36 * HOUR;
        write(exceedanceFile(stampOf(wrongMs)), EXCEEDANCE);
        const res = await request(app).get('/api/clyfar-forecast/history').expect(200);
        expect(res.headers['cache-control']).toBe('no-store');
        expect(res.body.status).toBe('ok');
        expect(res.body.run).toBe(inits[0]);
        expect(res.body.runs.map((row) => row.run)).toEqual([...inits, lone]);
        expect(res.body.runs[0]).toEqual({
            run: inits[0], stamp: stampOf(Date.parse(inits[0])), source: null, members: 3, dates: DATES, thresholds: [30, 50, 60, 75],
            shares: { 30: [null, 1, 1, 1], 50: [null, 0, 0.67, 0], 60: [null, 0, 0.33, 0], 75: [null, 0, 0, 0] },
        });
        expect((await request(app).get('/api/clyfar-forecast/history').expect(200)).body).toEqual(res.body);
    });

    test('with nothing received the history is a 200 that says so', async () => {
        const res = await request(app).get('/api/clyfar-forecast/history').expect(200);
        expect(res.body).toMatchObject({ status: 'unavailable', reason: 'none', run: null });
    });
});
