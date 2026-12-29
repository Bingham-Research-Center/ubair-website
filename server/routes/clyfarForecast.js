import express from 'express';
import { createHash } from 'node:crypto';
import { EXPERIMENT_PREFIX, PEAK_PREFIX, experimentalHost, pairedRun, peakComparison } from '../clyfarExperiment.js';
import { promises as fs } from 'fs';
import path from 'path';
import {
    CLYFAR_MESSAGES, EXCEEDANCE_PREFIX, buildRun, clusteringFile, clyfarState, exceedanceFile, historyRow, memberFiles, recentStamps, runStamp, stampIso,
    stampMs,
} from '../clyfarForecast.js';
import { getUploadIndex } from '../uploadIndex.js';

// The Clyfar ozone forecast, for /forecast_air_quality.
//
//   GET /api/clyfar-forecast            one run for every view: all 31 members at once, Clyfar's
//                                       exceedance shares and its scenarios (about 4 kB)
//   GET /api/clyfar-forecast/members    that run member by member, for the Forecasters view
//                                       (about 16 kB)
//   GET /api/clyfar-forecast/history    Clyfar's shares from each of the last eight runs, for the
//                                       Forecasters view's "change over the last eight forecasts"
//
// The first two answer the newest run, or with `?run=20261223_1800Z` one of the seven before it
// (JRL, 24 Dec 2026). A run is named only by one of those eight stamps: anything else gets the
// newest, so no address reaches another file. Each answer lists the eight (`runs`).
//
// One run is 64 small files (31 + 31 + 2, 95 kB in all). The page used to find its pictures by
// asking for the whole list of images; these routes find the run in the upload index and read
// its files once. A run's answers are kept until an upload changes one of their inputs, at most
// eight runs at a time. Retry an incomplete run after a minute even without an upload.
//
// An unavailable answer is a 200 that says so, like /api/weather-forecast/gefs: Clyfar stops
// outside the winter ozone season, and that must not put an error in every visitor's console.
// The newest run decides: when it is too old to show, none of the eight is offered.

const router = express.Router();

const staticRoot = () => path.resolve(process.cwd(), 'public', 'api', 'static');
const INCOMPLETE_RUN_MS = 60 * 1000;

const runs = new Map();   // stamp → { inputs, expiresAt, pending }: at most the eight recent runs
let recent = null;        // { newest, pending }: which of the eight cycles have a run on disk
let history = null;       // { key, pending }: the eight runs' shares

/** Called after the upload route installs a forecast file, including a same-name correction. */
export function invalidateClyfarForecast(filename) {
    for (const [stamp, entry] of runs) {
        if (entry.inputs.has(filename)) runs.delete(stamp);
    }
    // An exceedance file names a run: a new, back-filled or corrected one changes the list of
    // runs and their shares.
    if (runStamp(filename)) {
        recent = null;
        history = null;
    }
}

const unavailable = (reason, run = null) => ({ status: 'unavailable', reason, run, message: CLYFAR_MESSAGES[reason] });
const readJson = (dir, name) => fs.readFile(path.join(dir, name), 'utf8').then(JSON.parse).catch(() => null);
const forecastsDir = () => path.join(staticRoot(), 'forecasts');

async function build(stamp, filename, files) {
    const dir = forecastsDir();
    const exceedance = await readJson(dir, filename);
    const init = exceedance?.metadata?.init_datetime ?? null;
    if (!init) return { init };
    // A member whose file is missing or unreadable is left out of the run, not guessed.
    const [possibilityDocs, scenarioDocs, clustering] = await Promise.all([
        Promise.all(files.map((file) => readJson(dir, file.possibility))),
        Promise.all(files.map((file) => readJson(dir, file.scenarios))),
        readJson(dir, clusteringFile(stamp)),
    ]);
    // During a reissue the producer replaces each file separately. Do not present
    // a mixture of two producer versions as one complete forecast.
    const sources = [exceedance, ...possibilityDocs, ...scenarioDocs]
        .map((doc) => doc?.metadata?.data_source).filter(Boolean);
    if (new Set(sources).size > 1) return { init };
    const run = buildRun({ stamp, init, possibilityDocs, scenarioDocs, exceedance, clustering });
    if (!run) return { init };
    // A correction to one member can leave the entire summary unchanged.
    // Hash both answers once per build so an open tab can detect that change.
    const revision = createHash('sha256').update(JSON.stringify([run.summary, run.members])).digest('hex');
    return { init, revision, ...run };
}

/**
 * The stamps of the runs that can be shown, newest first: the newest in the upload index, then
 * each of the seven cycles before it that has an exceedance file. Empty when nothing was ever
 * received. Eight file checks, made once per new run, not per request.
 */
export async function recentClyfarStamps() {
    const index = getUploadIndex(staticRoot());
    await index.ready();
    const newest = runStamp(index.latest('forecasts', EXCEEDANCE_PREFIX)?.filename);
    if (!newest) return [];
    if (recent?.newest !== newest) {
        const [, ...earlier] = recentStamps(newest);
        const dir = forecastsDir();
        const found = Promise.all(earlier.map((stamp) => fs.access(path.join(dir, exceedanceFile(stamp))).then(() => stamp, () => null)));
        recent = { newest, pending: found.then((stamps) => [newest, ...stamps.filter(Boolean)]) };
        // A run that has left the eight is not kept.
        for (const stamp of runs.keys()) {
            if (stamp !== newest && !earlier.includes(stamp)) runs.delete(stamp);
        }
    }
    return recent.pending;
}

/** One run, built or from memory. Concurrent requests share the read. */
async function builtRun(stamp) {
    for (;;) {
        let entry = runs.get(stamp);
        if (!entry || Date.now() >= entry.expiresAt) {
            const filename = exceedanceFile(stamp);
            const files = memberFiles(stamp);
            const inputs = new Set([filename, clusteringFile(stamp), ...files.flatMap((f) => [f.possibility, f.scenarios])]);
            entry = { inputs, expiresAt: Infinity, pending: build(stamp, filename, files) };
            runs.set(stamp, entry);
        }
        let built;
        try {
            built = await entry.pending;
        } catch (error) {
            if (runs.get(stamp) === entry) runs.delete(stamp);
            throw error;
        }
        // An upload can retire a read before it finishes: read again.
        if (runs.get(stamp) !== entry) continue;
        if (!built.complete && entry.expiresAt === Infinity) entry.expiresAt = Date.now() + INCOMPLETE_RUN_MS;
        return built;
    }
}

/**
 * What every route needs first: the runs on offer and the newest of them, built.
 * `{ stamps, newest, state }`; `stamps` is empty when nothing was received.
 */
async function offered(now) {
    const stamps = await recentClyfarStamps();
    if (stamps.length === 0) return { stamps, newest: null, state: { status: 'unavailable', reason: 'none' } };
    const newest = await builtRun(stamps[0]);
    return { stamps, newest, state: clyfarState(Date.parse(newest.init), now) };
}

const listed = (stamps) => stamps.map((stamp) => ({ stamp, run: stampIso(stamp) }));

const answer = (part) => async (req, res) => {
    res.set('Cache-Control', 'no-store');
    try {
        const { stamps, newest, state } = await offered(Date.now());
        if (state.status !== 'ok') return res.json(unavailable(state.reason, newest?.init ?? null));
        // The run asked for, when it is one of the eight; any other value gets the newest.
        const stamp = stamps.includes(req.query.run) ? req.query.run : stamps[0];
        const built = stamp === stamps[0] ? newest : await builtRun(stamp);
        const which = { stamp, runs: listed(stamps) };
        // A file that says it is another run's is not shown under this run's name.
        if (!built[part] || Date.parse(built.init) !== stampMs(stamp)) return res.json({ ...unavailable('unreadable', stampIso(stamp)), ...which });
        res.set('X-Clyfar-Revision', built.revision);
        // An earlier run is drawn on the newest run's days, so the page is told which they are.
        const days = stamp !== stamps[0] && newest.summary
            ? { newest: { run: newest.init, dates: newest.summary.dates, counted: newest.summary.ensemble.counted } } : {};
        res.json({ status: 'ok', ...built[part], ...which, ...days });
    } catch (error) {
        if (error.code === 'ENOENT') return res.json(unavailable('none'));
        console.error(`clyfar forecast: ${part} failed:`, error);
        res.status(500).json(unavailable('unreadable'));
    }
};

router.get('/clyfar-forecast', answer('summary'));
router.get('/clyfar-forecast/members', answer('members'));

router.get('/clyfar-forecast/history', async (req, res) => {
    res.set('Cache-Control', 'no-store');
    try {
        const { stamps, newest, state } = await offered(Date.now());
        if (state.status !== 'ok') return res.json(unavailable(state.reason, newest?.init ?? null));
        const key = stamps.join(',');
        if (history?.key !== key) {
            const dir = forecastsDir();
            // Eight files of under 2 kB, read once for each new run or correction.
            history = { key, pending: Promise.all(stamps.map(async (stamp) => historyRow(await readJson(dir, exceedanceFile(stamp)), stamp))) };
        }
        const rows = (await history.pending).filter(Boolean);
        if (rows.length === 0) return res.json(unavailable('unreadable', newest.init));
        res.json({ status: 'ok', run: newest.init, runs: rows });
    } catch (error) {
        console.error('clyfar forecast: history failed:', error);
        res.status(500).json(unavailable('unreadable'));
    }
});

router.get('/clyfar-forecast/experimental', async (req, res) => {
    res.set('Cache-Control', 'no-store');
    if (!experimentalHost(req.hostname, process.env.NODE_ENV)) return res.sendStatus(404);
    try {
        const index = getUploadIndex(staticRoot());
        await index.ready();
        const name = index.latest('forecasts', EXPERIMENT_PREFIX)?.filename;
        const stamp = /^experiment_clyfar_background_(\d{8}_(?:00|06|12|18)00Z)\.json$/.exec(name)?.[1];
        if (!stamp) return res.json(unavailable('none'));
        const file = await readJson(path.join(staticRoot(), 'forecasts'), name);
        return res.json(pairedRun(file, stamp, Date.now()) ?? unavailable('unreadable'));
    } catch {
        return res.json(unavailable('unreadable'));
    }
});

router.get('/clyfar-forecast/experimental/peak', async (req, res) => {
    res.set('Cache-Control', 'no-store');
    if (!experimentalHost(req.hostname, process.env.NODE_ENV)) return res.sendStatus(404);
    try {
        const index = getUploadIndex(staticRoot());
        await index.ready();
        const name = index.latest('forecasts', PEAK_PREFIX)?.filename;
        const stamp = /^experiment_clyfar_peak_(\d{8}_(?:00|06|12|18)00Z)\.json$/.exec(name)?.[1];
        if (!stamp) return res.json(unavailable('none'));
        const file = await readJson(forecastsDir(), name);
        res.json(peakComparison(file, stamp, Date.now()) ?? unavailable('unreadable'));
    } catch {
        res.json(unavailable('unreadable'));
    }
});

/** Test hook. */
export function _resetClyfarForecastForTests() {
    runs.clear();
    recent = null;
    history = null;
}

export default router;
