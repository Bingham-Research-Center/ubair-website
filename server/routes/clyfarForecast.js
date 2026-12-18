import express from 'express';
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
// its files once. Both answers are kept in memory for as long as the run is the newest (a run
// arrives every six hours); one built while the run's files were still landing is kept for a
// minute only.
//
// An unavailable answer is a 200 that says so, like /api/weather-forecast/gefs: Clyfar stops
// outside the winter ozone season, and that must not put an error in every visitor's console.

const router = express.Router();

const staticRoot = () => path.resolve(process.cwd(), 'public', 'api', 'static');
const INCOMPLETE_RUN_MS = 60 * 1000;

let built = null;      // { stamp, atMs, complete, summary, members }
let inFlight = null;

const unavailable = (reason, run = null) => ({ status: 'unavailable', reason, run, message: CLYFAR_MESSAGES[reason] });
const readJson = (dir, name) => fs.readFile(path.join(dir, name), 'utf8').then(JSON.parse).catch(() => null);

async function build(stamp, exceedance) {
    const dir = path.join(staticRoot(), 'forecasts');
    const files = memberFiles(stamp);
    // A member whose file is missing or unreadable is left out of the run, not guessed.
    const [possibilityDocs, scenarioDocs, clustering] = await Promise.all([
        Promise.all(files.map((file) => readJson(dir, file.possibility))),
        Promise.all(files.map((file) => readJson(dir, file.scenarios))),
        readJson(dir, clusteringFile(stamp)),
    ]);
    return buildRun({ stamp, init: exceedance.metadata.init_datetime, possibilityDocs, scenarioDocs, exceedance, clustering });
}

/** The newest run, built or from memory: `{ state, run, built }`. */
async function newestRun(now) {
    const index = getUploadIndex(staticRoot());
    await index.ready();
    const filename = index.latest('forecasts', EXCEEDANCE_PREFIX)?.filename ?? null;
    const stamp = runStamp(filename);
    if (!stamp) return { state: { status: 'unavailable', reason: 'none' }, run: null, built: null };
    const usable = built?.stamp === stamp && (built.complete || now - built.atMs < INCOMPLETE_RUN_MS);
    if (!usable) {
        // Visitors who arrive while a run is being read share the one reading.
        inFlight ??= (async () => {
            const exceedance = await readJson(path.join(staticRoot(), 'forecasts'), filename);
            const run = exceedance?.metadata?.init_datetime ? await build(stamp, exceedance) : null;
            built = { stamp, atMs: Date.now(), init: exceedance?.metadata?.init_datetime ?? null, complete: run?.complete === true, summary: run?.summary ?? null, members: run?.members ?? null };
        })().finally(() => { inFlight = null; });
        await inFlight;
    }
    return { state: clyfarState(Date.parse(built.init), now), run: built.init, built };
}

const answer = (part) => async (req, res) => {
    res.set('Cache-Control', 'no-store');
    try {
        const { state, run, built: newest } = await newestRun(Date.now());
        if (state.status !== 'ok') return res.json(unavailable(state.reason, run));
        if (!newest[part]) return res.json(unavailable('unreadable', run));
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
    built = null;
    inFlight = null;
}

export default router;
