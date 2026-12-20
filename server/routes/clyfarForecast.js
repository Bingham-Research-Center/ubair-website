import express from 'express';
import { createHash } from 'node:crypto';
import { EXPERIMENT_PREFIX, experimentalHost, pairedRun } from '../clyfarExperiment.js';
import { promises as fs } from 'fs';
import path from 'path';
import { CLYFAR_MESSAGES, EXCEEDANCE_PREFIX, buildRun, clusteringFile, clyfarState, memberFiles, runStamp } from '../clyfarForecast.js';
import { getUploadIndex } from '../uploadIndex.js';

// The Clyfar ozone forecast, for /forecast_air_quality.
//
//   GET /api/clyfar-forecast            the newest run for every view: all 31 members at once,
//                                       Clyfar's exceedance shares and its scenarios (about 4 kB)
//   GET /api/clyfar-forecast/members    that run member by member, for the Forecasters view
//                                       (about 16 kB)
//
// One run is 64 small files (31 + 31 + 2, 95 kB in all). The page used to find its pictures by
// asking for the whole list of images; these routes find the run in the upload index and read
// its files once. Both answers expire together when a newer run arrives or an upload changes
// one of their inputs. Retry an incomplete run after a minute even without an upload.
//
// An unavailable answer is a 200 that says so, like /api/weather-forecast/gefs: Clyfar stops
// outside the winter ozone season, and that must not put an error in every visitor's console.

const router = express.Router();

const staticRoot = () => path.resolve(process.cwd(), 'public', 'api', 'static');
const INCOMPLETE_RUN_MS = 60 * 1000;

let cached = null;

/** Called after the upload route installs a forecast file, including a same-name correction. */
export function invalidateClyfarForecast(filename) {
    if (cached?.inputs.has(filename)) cached = null;
}

const unavailable = (reason, run = null) => ({ status: 'unavailable', reason, run, message: CLYFAR_MESSAGES[reason] });
const readJson = (dir, name) => fs.readFile(path.join(dir, name), 'utf8').then(JSON.parse).catch(() => null);

async function build(stamp, filename, files) {
    const dir = path.join(staticRoot(), 'forecasts');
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

/** The newest run, built or from memory: `{ state, run, built }`. */
async function newestRun(now) {
    const index = getUploadIndex(staticRoot());
    await index.ready();
    for (;;) {
        const filename = index.latest('forecasts', EXCEEDANCE_PREFIX)?.filename;
        const stamp = runStamp(filename);
        if (!stamp) return { state: { status: 'unavailable', reason: 'none' }, run: null, built: null };
        if (cached?.stamp !== stamp || now >= cached.expiresAt) {
            const files = memberFiles(stamp);
            const inputs = new Set([filename, clusteringFile(stamp), ...files.flatMap((f) => [f.possibility, f.scenarios])]);
            // Concurrent requests share this read. An upload can retire it before it finishes.
            cached = { stamp, inputs, expiresAt: Infinity, pending: build(stamp, filename, files) };
        }
        const entry = cached;
        let built;
        try {
            built = await entry.pending;
        } catch (error) {
            if (entry === cached) cached = null;
            throw error;
        }
        if (entry !== cached) continue;
        if (!built.complete && entry.expiresAt === Infinity) entry.expiresAt = Date.now() + INCOMPLETE_RUN_MS;
        return { state: clyfarState(Date.parse(built.init), now), run: built.init, built };
    }
}

const answer = (part) => async (req, res) => {
    res.set('Cache-Control', 'no-store');
    try {
        const { state, run, built: newest } = await newestRun(Date.now());
        if (state.status !== 'ok') return res.json(unavailable(state.reason, run));
        if (!newest[part]) return res.json(unavailable('unreadable', run));
        res.set('X-Clyfar-Revision', newest.revision);
        res.json({ status: 'ok', ...newest[part] });
    } catch (error) {
        if (error.code === 'ENOENT') return res.json(unavailable('none'));
        console.error(`clyfar forecast: ${part} failed:`, error);
        res.status(500).json(unavailable('unreadable'));
    }
};

router.get('/clyfar-forecast', answer('summary'));
router.get('/clyfar-forecast/members', answer('members'));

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

/** Test hook. */
export function _resetClyfarForecastForTests() {
    cached = null;
}

export default router;
