import express from 'express';
import { promises as fs } from 'fs';
import path from 'path';
import { LLM_FORECAST_FILE_RE, PERSONAS, PLACEMENTS, parseUtc } from '../../public/js/llmForecast.js';
import { stampIso, stampMs } from '../clyfarForecast.js';
import { getUploadIndex } from '../uploadIndex.js';
import { recentClyfarStamps } from './clyfarForecast.js';

// GET /api/llm-forecasts/latest: the newest LLM forecast file from each persona, in one answer.
// GET /api/llm-forecasts/clyfar/:stamp: the text written about one earlier Clyfar run (below).
//
// The pages that can show LLM text ask this on every load. Until a producer has sent a file,
// which is the state of both sites today, the honest answer is "none yet", and that is an
// ordinary 200 with a null in it. Asking for latest_<persona>.json directly would be a 404 in
// every visitor's console for a file that was never promised to exist.
//
// The files are passed through as stored: the upload route checked them against the
// llm_forecast/1 contract when they arrived, and the page applies the stale and mismatch
// guards (public/js/llmForecast.js) to whatever it is given.

const router = express.Router();

const latestPath = (persona) => path.resolve(process.cwd(), 'public', 'api', 'static', 'llm_forecasts', `latest_${persona}.json`);

async function readLatest(persona) {
    try {
        return JSON.parse(await fs.readFile(latestPath(persona), 'utf8'));
    } catch (error) {
        // No file yet is the normal case. Anything else is worth one line in the log, and the
        // page still gets "none": a block that cannot be read is not drawn.
        if (error.code !== 'ENOENT') console.warn(`llm forecasts: latest_${persona}.json could not be read (${error.message})`);
        return null;
    }
}

router.get('/llm-forecasts/latest', async (req, res) => {
    const personas = Object.keys(PERSONAS);
    const docs = await Promise.all(personas.map(readLatest));
    res.set('Cache-Control', 'no-store').json({
        status: 'ok',
        files: Object.fromEntries(personas.map((persona, i) => [persona, docs[i]])),
    });
});

// ── The text written about an earlier Clyfar run ──────────────────────────────────────────
//
// GET /api/llm-forecasts/clyfar/20261223_1800Z: the newest file whose `describes.clyfar` is that
// run, cut down to its `clyfar.summary` placement, or `file: null` when there is none. The Clyfar
// page asks it only when a reader of the Industry or Forecasters view has stepped back to an
// earlier forecast (JRL, 24 Dec 2026), and shows the text as what was written then.
//
// The run is one of the eight the Clyfar route offers; any other stamp is answered "none", so
// no address reaches another file. A file is named by when it was issued, not by the run it
// describes, so the files issued since the oldest of those runs are read once (about ten, 7 kB
// each) and kept until a new one is uploaded. The folder is listed then, never per request.

const CLYFAR_PLACEMENT = 'clyfar.summary';
const CLYFAR_PERSONAS = new Set(Object.values(PLACEMENTS[CLYFAR_PLACEMENT].tiers).map((tier) => tier.persona));
// A bound on the files read, however many were issued: four a day are, and reissues are rare.
const MAX_ARCHIVE_FILES = 40;

let archive = null;   // { key, pending }: run start in ms → the newest file that describes it

/** Called after the upload route installs an llm_forecasts file, including a same-name correction. */
export function invalidateLlmArchive() {
    archive = null;
}

/** "llm_forecast_ffion_20261223_2255Z.json" → when it was issued, in ms; null for any other name. */
function issuedMs(name) {
    const match = LLM_FORECAST_FILE_RE.exec(name);
    return match && CLYFAR_PERSONAS.has(match[1]) ? stampMs(`${match[2]}_${match[3]}Z`) : null;
}

async function readArchive(dir, sinceMs) {
    const names = (await fs.readdir(dir).catch(() => []))
        .filter((name) => { const at = issuedMs(name); return at !== null && at >= sinceMs; })
        .sort()
        .slice(-MAX_ARCHIVE_FILES);
    const docs = await Promise.all(names.map((name) => fs.readFile(path.join(dir, name), 'utf8').then(JSON.parse).catch(() => null)));
    const byRun = new Map();
    // Oldest first, so a later issue about the same run replaces an earlier one.
    for (const doc of docs) {
        const run = parseUtc(doc?.describes?.clyfar);
        const texts = doc?.placements?.[CLYFAR_PLACEMENT];
        if (run === null || !CLYFAR_PERSONAS.has(doc.persona) || !texts || typeof texts !== 'object') continue;
        const { schema, persona, issued, valid_until, describes, generator, sources } = doc;
        byRun.set(run, { schema, persona, issued, valid_until, describes, generator, sources, placements: { [CLYFAR_PLACEMENT]: texts } });
    }
    return byRun;
}

router.get('/llm-forecasts/clyfar/:stamp', async (req, res) => {
    res.set('Cache-Control', 'no-store');
    const none = { status: 'ok', run: null, file: null };
    try {
        const stamps = await recentClyfarStamps();
        const { stamp } = req.params;
        if (!stamps.includes(stamp)) return res.json(none);
        const dir = path.resolve(process.cwd(), 'public', 'api', 'static', 'llm_forecasts');
        const index = getUploadIndex(path.dirname(dir));
        await index.ready();
        const newest = [...CLYFAR_PERSONAS].map((persona) => index.latest('llm_forecasts', `llm_forecast_${persona}_`)?.filename ?? '').join(',');
        const key = `${newest}|${stamps.at(-1)}`;
        if (archive?.key !== key) archive = { key, pending: readArchive(dir, stampMs(stamps.at(-1))) };
        const file = (await archive.pending).get(stampMs(stamp)) ?? null;
        res.json({ status: 'ok', run: stampIso(stamp), file });
    } catch (error) {
        console.warn(`llm forecasts: the text for Clyfar run ${req.params.stamp} could not be read (${error.message})`);
        res.json(none);
    }
});

/** Test hook. */
export function _resetLlmArchiveForTests() {
    archive = null;
}

export default router;
