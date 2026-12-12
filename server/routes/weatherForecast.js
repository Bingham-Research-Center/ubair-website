import express from 'express';
import { promises as fs } from 'fs';
import path from 'path';
import { PRECIP_MESSAGES, PRECIP_PREFIX, precipCounts, precipStamp } from '../gefsPrecip.js';
import { GEFS_MEMBER_COUNT, GEFS_MESSAGES, PERCENTILES_PREFIX, bundleMembers, gefsState, memberNames, runStamp } from '../gefsWeather.js';
import { observedByTown, pairedStations, wantedRows, wantedStids } from '../observedSeries.js';
import { LONG_RUN_PREFIX, joinRuns } from '../pointRuns.js';
import { precipByHour } from '../statusLights.js';
import { getUploadIndex } from '../uploadIndex.js';

// Data for the weather forecast page that the browser should not have to hunt for.
//
//   GET /api/weather-forecast/towns      the newest HRRR waypoints run (towns and passes), with
//                                        the later hours of the newest 48-hour run after it
//   GET /api/weather-forecast/precip     snow, rain or dry by elevation band, hour by hour
//   GET /api/weather-forecast/observed   what each town's paired station has measured since
//                                        that run began, to draw against its forecast
//   GET /api/weather-forecast/gefs       the newest GEFS percentiles (p10, p50, p90), if fresh
//   GET /api/weather-forecast/gefs/members   that run's 31 member files as one answer
//   GET /api/weather-forecast/gefs/precip    how many GEFS runs have rain or snow each day
//
// The waypoints run is passed through as the producer sent it, in SI units: the page converts
// at display with public/js/met.js, like every other page. The route exists because finding the
// newest of 5,000 forecast files would otherwise mean sending the browser the whole list.

const router = express.Router();

const staticRoot = () => path.resolve(process.cwd(), 'public', 'api', 'static');
const WAYPOINTS_RE = /^forecast_hrrr_waypoints_us40_dense_\d{8}_\d{4}Z\.json$/;

// The forecasts directory is listed at most once a minute; a new run lands hourly.
const CACHE_MS = 60 * 1000;
let newest = null; // { atMs, name }

async function newestWaypointsFile(now) {
    if (!newest || now - newest.atMs > CACHE_MS) {
        const names = (await fs.readdir(path.join(staticRoot(), 'forecasts'))).filter((name) => WAYPOINTS_RE.test(name));
        // Fixed-width stamps: the last name in order is the newest run.
        newest = { atMs: now, name: names.length ? names.sort().at(-1) : null };
    }
    return newest.name;
}

// The newest 48-hour run (server/pointRuns.js), found in the upload index and parsed once per
// file: a new one lands four times a day. Null when none has been received.
let longRun = null; // { filename, doc }

async function newestLongRun() {
    const index = getUploadIndex(staticRoot());
    await index.ready();
    const filename = index.latest('forecasts', LONG_RUN_PREFIX)?.filename ?? null;
    if (!filename) return null;
    if (longRun?.filename !== filename) {
        longRun = { filename, doc: JSON.parse(await fs.readFile(path.join(staticRoot(), 'forecasts', filename), 'utf8')) };
    }
    return longRun;
}

router.get('/weather-forecast/towns', async (req, res) => {
    try {
        const name = await newestWaypointsFile(Date.now());
        if (!name) {
            return res.status(404).json({ status: 'unavailable', message: 'No HRRR town forecast has been received yet' });
        }
        const hourly = JSON.parse(await fs.readFile(path.join(staticRoot(), 'forecasts', name), 'utf8'));
        // The long run only ever adds hours. If it cannot be read, the hourly run is served alone.
        let long = null;
        try {
            long = await newestLongRun();
        } catch (error) {
            console.error('weather forecast: the 48-hour run could not be read:', error.message);
        }
        const { forecast, extended } = joinRuns(hourly, long?.doc, Date.now());
        const body = { status: 'ok', filename: name, forecast };
        if (extended) body.longRun = long.filename;
        res.set('Cache-Control', 'no-store').json(body);
    } catch (error) {
        // A missing directory is "nothing received yet", not a fault.
        const missing = error.code === 'ENOENT';
        if (!missing) console.error('weather forecast: town forecast failed:', error);
        res.status(missing ? 404 : 500).json({
            status: 'unavailable',
            message: missing ? 'No HRRR town forecast has been received yet' : 'The town forecast could not be read',
        });
    }
});

router.get('/weather-forecast/precip', async (req, res) => {
    let forecast = null;
    try {
        forecast = JSON.parse(await fs.readFile(path.join(staticRoot(), 'road-forecast', 'latest.json'), 'utf8'));
    } catch (error) {
        if (error.code !== 'ENOENT') console.error('weather forecast: road forecast failed:', error.message);
    }
    const body = precipByHour({ forecast, now: Date.now() });
    res.status(body.status === 'ok' ? 200 : 503).set('Cache-Control', 'no-store').json(body);
});

// ── Observed, for the forecast-against-measured chart ──────────────────────────────────────

const OBS_FILE_RE = /^map_obs_(\d{4})(\d{2})(\d{2})_(\d{2})(\d{2})Z\.json$/;
const META_FILE_RE = /^map_obs_meta_\d{8}_\d{4}Z\.json$/;
// The answer is rebuilt at most this often; observation files arrive every ten minutes.
const OBSERVED_CACHE_MS = 5 * 60 * 1000;
// A run older than this is not held against observations: the page would be comparing a
// forecast nobody is reading any more, and the window of files to read would keep growing.
const OBSERVED_MAX_WINDOW_MS = 24 * 60 * 60 * 1000;
// A station can report a few minutes before the hour the run starts.
const OBSERVED_LEAD_MS = 30 * 60 * 1000;

let observed = null;   // { atMs, body }
let observedInFlight = null;
// What was kept from each observation file already read, by file name, so that a refresh
// reads only the files that have arrived since. Pruned to the window on every build.
const observedFiles = new Map(); // name -> { stids: string, rows }

const obsFileTime = (name) => {
    const match = OBS_FILE_RE.exec(name);
    if (!match) return NaN;
    const [, year, month, day, hour, minute] = match.map(Number);
    return Date.UTC(year, month - 1, day, hour, minute);
};

async function buildObserved(now) {
    const unavailable = (message) => ({ status: 'unavailable', message, towns: {} });
    const name = await newestWaypointsFile(now);
    if (!name) return unavailable('No HRRR town forecast has been received yet');
    const forecast = JSON.parse(await fs.readFile(path.join(staticRoot(), 'forecasts', name), 'utf8'));
    const init = Date.parse(forecast?.init_time);
    if (!Number.isFinite(init) || now - init > OBSERVED_MAX_WINDOW_MS) {
        return unavailable('The newest town forecast is too old to compare with observations');
    }

    const pairs = pairedStations(forecast);
    const stids = wantedStids(pairs);
    const stidKey = [...stids].sort().join(',');
    const since = init - OBSERVED_LEAD_MS;

    const obsDir = path.join(staticRoot(), 'observations');
    // A file stamped ten minutes before the window can still hold a reading inside it.
    const names = (await fs.readdir(obsDir)).filter((file) => obsFileTime(file) >= since - 10 * 60 * 1000).sort();
    for (const cachedName of [...observedFiles.keys()]) {
        if (!names.includes(cachedName) || observedFiles.get(cachedName).stids !== stidKey) observedFiles.delete(cachedName);
    }
    for (const file of names) {
        if (observedFiles.has(file)) continue;
        try {
            const rows = JSON.parse(await fs.readFile(path.join(obsDir, file), 'utf8'));
            observedFiles.set(file, { stids: stidKey, rows: wantedRows(rows, stids) });
        } catch (error) {
            // One unreadable file is ten minutes of dots missing, not a reason to show none.
            console.warn(`weather forecast: could not read ${file} (${error.message})`);
        }
    }

    let meta = [];
    try {
        const metaDir = path.join(staticRoot(), 'metadata');
        const metaName = (await fs.readdir(metaDir)).filter((file) => META_FILE_RE.test(file)).sort().at(-1);
        if (metaName) meta = JSON.parse(await fs.readFile(path.join(metaDir, metaName), 'utf8'));
    } catch (error) {
        if (error.code !== 'ENOENT') console.warn(`weather forecast: station names unavailable (${error.message})`);
    }

    const rows = [...observedFiles.values()].flatMap((entry) => entry.rows);
    return {
        status: 'ok',
        run: forecast.init_time,
        since: new Date(since).toISOString(),
        through: names.length ? new Date(obsFileTime(names.at(-1))).toISOString() : null,
        towns: observedByTown(pairs, rows, meta, since, now),
    };
}

router.get('/weather-forecast/observed', async (req, res) => {
    const now = Date.now();
    if (!observed || now - observed.atMs > OBSERVED_CACHE_MS) {
        // Visitors who arrive while one answer is being built share it.
        observedInFlight ??= buildObserved(now)
            .then((body) => { observed = { atMs: Date.now(), body }; })
            .finally(() => { observedInFlight = null; });
        try {
            await observedInFlight;
        } catch (error) {
            const missing = error.code === 'ENOENT';
            if (!missing) console.error('weather forecast: observed series failed:', error);
            return res.status(missing ? 404 : 500).set('Cache-Control', 'no-store')
                .json({ status: 'unavailable', message: 'Station observations could not be read', towns: {} });
        }
    }
    res.status(observed.body.status === 'ok' ? 200 : 503).set('Cache-Control', 'no-store').json(observed.body);
});

// ── GEFS: the ensemble's percentiles, and its members ─────────────────────────────────────

// The newest run is found in the upload index (server/uploadIndex.js), never by listing a
// directory of 11,000 files. Each answer is kept in memory for as long as its run is the
// newest: a run arrives every six hours, and the two answers together are under 400 kB.
// A member bundle built while the run's files were still landing is kept for a minute only.
const INCOMPLETE_BUNDLE_MS = 60 * 1000;
let gefsPercentiles = null;   // { filename, doc }
let gefsMembers = null;       // { stamp, atMs, complete, body }
let gefsMembersInFlight = null;

const gefsUnavailable = (reason, run = null) => ({ status: 'unavailable', reason, run, message: GEFS_MESSAGES[reason] });

/** The newest percentiles file, parsed, with whether its run may be shown: `{ state, filename, doc }`. */
async function newestGefs(now) {
    const index = getUploadIndex(staticRoot());
    await index.ready();
    const filename = index.latest('forecasts', PERCENTILES_PREFIX)?.filename ?? null;
    if (!filename || !runStamp(filename)) return { state: { status: 'unavailable', reason: 'none' }, filename: null, doc: null };
    if (gefsPercentiles?.filename !== filename) {
        const doc = JSON.parse(await fs.readFile(path.join(staticRoot(), 'forecasts', filename), 'utf8'));
        gefsPercentiles = { filename, doc };
    }
    const { doc } = gefsPercentiles;
    return { state: gefsState(Date.parse(doc?.metadata?.init_datetime), now), filename, doc };
}

// An unavailable answer is a 200 that says so, like /api/llm-forecasts/latest: out of season
// there is no GEFS file for months, and that must not put an error in every visitor's console.
router.get('/weather-forecast/gefs', async (req, res) => {
    res.set('Cache-Control', 'no-store');
    try {
        const { state, filename, doc } = await newestGefs(Date.now());
        if (state.status !== 'ok') return res.json(gefsUnavailable(state.reason, doc?.metadata?.init_datetime ?? null));
        res.json({ status: 'ok', run: doc.metadata.init_datetime, filename, forecast: doc });
    } catch (error) {
        if (error.code === 'ENOENT') return res.json(gefsUnavailable('none'));
        console.error('weather forecast: GEFS percentiles failed:', error);
        res.status(500).json(gefsUnavailable('unreadable'));
    }
});

async function buildGefsMembers(stamp, init) {
    const dir = path.join(staticRoot(), 'forecasts');
    // A member whose file is missing or unreadable is left out of the bundle, not guessed.
    const docs = await Promise.all(memberNames(stamp).map((name) => fs.readFile(path.join(dir, name), 'utf8').then(JSON.parse).catch(() => null)));
    const bundle = bundleMembers(docs, init);
    return {
        complete: bundle?.members.length === GEFS_MEMBER_COUNT,
        body: bundle ? { status: 'ok', run: init, ...bundle } : gefsUnavailable('none', init),
    };
}

router.get('/weather-forecast/gefs/members', async (req, res) => {
    res.set('Cache-Control', 'no-store');
    try {
        const now = Date.now();
        const { state, filename, doc } = await newestGefs(now);
        if (state.status !== 'ok') return res.json(gefsUnavailable(state.reason, doc?.metadata?.init_datetime ?? null));
        const stamp = runStamp(filename);
        const usable = gefsMembers?.stamp === stamp && (gefsMembers.complete || now - gefsMembers.atMs < INCOMPLETE_BUNDLE_MS);
        if (!usable) {
            // Visitors who arrive while one bundle is being built share it.
            gefsMembersInFlight ??= buildGefsMembers(stamp, doc.metadata.init_datetime)
                .then((built) => { gefsMembers = { stamp, atMs: Date.now(), ...built }; })
                .finally(() => { gefsMembersInFlight = null; });
            await gefsMembersInFlight;
        }
        res.json(gefsMembers.body);
    } catch (error) {
        if (error.code === 'ENOENT') return res.json(gefsUnavailable('none'));
        console.error('weather forecast: GEFS members failed:', error);
        res.status(500).json(gefsUnavailable('unreadable'));
    }
});

// GEFS rain and snow, day by day (server/gefsPrecip.js): the newest file's three counts per
// day, about 2 kB of a 36 kB file. Worked out once per file: a run arrives every six hours.
let gefsPrecip = null; // { filename, run, counts }

const precipUnavailable = (reason, run = null) => ({ status: 'unavailable', reason, run, message: PRECIP_MESSAGES[reason] });

router.get('/weather-forecast/gefs/precip', async (req, res) => {
    res.set('Cache-Control', 'no-store');
    try {
        const index = getUploadIndex(staticRoot());
        await index.ready();
        const filename = index.latest('forecasts', PRECIP_PREFIX)?.filename ?? null;
        if (!filename || !precipStamp(filename)) return res.json(precipUnavailable('none'));
        if (gefsPrecip?.filename !== filename) {
            const doc = JSON.parse(await fs.readFile(path.join(staticRoot(), 'forecasts', filename), 'utf8'));
            gefsPrecip = { filename, run: typeof doc?.init_time === 'string' ? doc.init_time : null, counts: precipCounts(doc) };
        }
        const { run, counts } = gefsPrecip;
        // The same thirty hours as the other GEFS charts: two missed runs and more.
        const state = gefsState(Date.parse(run), Date.now());
        if (state.status !== 'ok') return res.json(precipUnavailable(state.reason, run));
        // A file that parses but carries none of the three amounts says so; it is not guessed at.
        if (!counts) return res.json(precipUnavailable('unreadable', run));
        res.json({ status: 'ok', run, filename, counts });
    } catch (error) {
        if (error.code === 'ENOENT') return res.json(precipUnavailable('none'));
        console.error('weather forecast: GEFS precipitation failed:', error);
        res.status(500).json(precipUnavailable('unreadable'));
    }
});

/** Test hook. */
export function _resetWeatherForecastForTests() {
    newest = null;
    longRun = null;
    observed = null;
    observedInFlight = null;
    observedFiles.clear();
    gefsPercentiles = null;
    gefsMembers = null;
    gefsMembersInFlight = null;
    gefsPrecip = null;
}

export default router;
