import fs from 'fs';
import os from 'os';
import path from 'path';
import request from 'supertest';
import { jest } from '@jest/globals';
import app from '../server.js';
import { _resetClyfarForecastForTests } from '../routes/clyfarForecast.js';
import { _resetLlmArchiveForTests, invalidateLlmArchive } from '../routes/llmForecasts.js';
import { _resetUploadIndexForTests } from '../uploadIndex.js';

// GET /api/llm-forecasts/latest: what the pages that can show LLM text ask on every load.
// "No file yet" is the state of both sites until a producer sends one, and it must be an
// ordinary answer, not a 404 in every visitor's console.

const FFION = JSON.parse(fs.readFileSync(
    new URL('../../public/js/__tests__/fixtures/llm_forecasts/llm_forecast_ffion_20261203_1210Z.json', import.meta.url), 'utf8'));

describe('GET /api/llm-forecasts/latest', () => {
    const originalCwd = process.cwd();
    let dir;

    beforeEach(() => {
        const root = fs.mkdtempSync(path.join(os.tmpdir(), 'llm-latest-'));
        dir = path.join(root, 'public', 'api', 'static', 'llm_forecasts');
        process.chdir(root);
    });

    afterEach(() => {
        process.chdir(originalCwd);
        jest.restoreAllMocks();
    });

    test('200 with a null for each persona when nothing has ever been uploaded', async () => {
        // The folder does not exist at all: the upload route makes it on the first upload.
        const res = await request(app).get('/api/llm-forecasts/latest').expect(200);
        expect(res.body).toEqual({ status: 'ok', files: { ffion: null, rhiannon: null } });
        expect(res.headers['cache-control']).toBe('no-store');
    });

    test('hands over each persona\'s newest file as stored', async () => {
        fs.mkdirSync(dir, { recursive: true });
        fs.writeFileSync(path.join(dir, 'latest_ffion.json'), JSON.stringify(FFION));
        const res = await request(app).get('/api/llm-forecasts/latest').expect(200);
        expect(res.body.files.ffion).toEqual(FFION);
        expect(res.body.files.rhiannon).toBeNull();
    });

    test('a file that cannot be read is "none" for that persona, with one line in the log', async () => {
        const warn = jest.spyOn(console, 'warn').mockImplementation(() => {});
        fs.mkdirSync(dir, { recursive: true });
        fs.writeFileSync(path.join(dir, 'latest_ffion.json'), '{half');
        fs.writeFileSync(path.join(dir, 'latest_rhiannon.json'), JSON.stringify({ persona: 'rhiannon' }));
        const res = await request(app).get('/api/llm-forecasts/latest').expect(200);
        expect(res.body.files).toEqual({ ffion: null, rhiannon: { persona: 'rhiannon' } });
        expect(warn).toHaveBeenCalledTimes(1);
        expect(warn.mock.calls[0][0]).toMatch(/latest_ffion\.json could not be read/);
    });

    test('only the personas the site knows are answered for', async () => {
        fs.mkdirSync(dir, { recursive: true });
        fs.writeFileSync(path.join(dir, 'latest_gwen.json'), JSON.stringify({ persona: 'gwen' }));
        const res = await request(app).get('/api/llm-forecasts/latest').expect(200);
        expect(Object.keys(res.body.files)).toEqual(['ffion', 'rhiannon']);
    });
});

// GET /api/llm-forecasts/clyfar/:stamp: the text written about one earlier Clyfar run, asked for
// when a reader of the Industry or Forecasters view steps back to that run (JRL, 24 Dec 2026).

describe('GET /api/llm-forecasts/clyfar/:stamp', () => {
    const originalCwd = process.cwd();
    const HOUR = 3600000;
    let root;
    let newestMs;
    const stampOf = (ms) => new Date(ms).toISOString().replace(/[-:]/g, '').replace(/T(\d{4}).*/, '_$1Z');
    const iso = (ms) => new Date(ms).toISOString().replace('.000Z', 'Z');
    const put = (dataType, name, content) => {
        const dir = path.join(root, 'public', 'api', 'static', dataType);
        fs.mkdirSync(dir, { recursive: true });
        fs.writeFileSync(path.join(dir, name), typeof content === 'string' ? content : JSON.stringify(content));
    };
    /** A Clyfar run that started `hoursAgo` before the newest: its exceedance file is what lists it. */
    const clyfarRun = (hoursAgo) => {
        const ms = newestMs - hoursAgo * HOUR;
        put('forecasts', `forecast_exceedance_probabilities_${stampOf(ms)}.json`, { metadata: { init_datetime: iso(ms) } });
        return stampOf(ms);
    };
    /** A file issued `issuedAfter` hours after the run `hoursAgo` back, about that run. */
    const text = (hoursAgo, { issuedAfter = 11, words = 'Text about the run.', persona = 'ffion', describes } = {}) => {
        const run = newestMs - hoursAgo * HOUR;
        const issued = run + issuedAfter * HOUR;
        const doc = {
            ...FFION,
            persona,
            issued: iso(issued),
            valid_until: iso(issued + 12 * HOUR),
            describes: describes ?? { gefs: iso(run).replace(':00Z', 'Z'), clyfar: iso(run).replace(':00Z', 'Z') },
            placements: { ...FFION.placements, 'clyfar.summary': { public: `${words} Public.`, industry: `${words} Industry.`, expert: `${words} Expert.` } },
            day_notes: { 'clyfar.summary': [{ date: '2026-12-25', level: 'moderate', note: 'A note.' }] },
        };
        put('llm_forecasts', `llm_forecast_${persona}_${stampOf(issued)}.json`, doc);
        return doc;
    };
    const ask = async (stamp) => (await request(app).get(`/api/llm-forecasts/clyfar/${stamp}`).expect(200)).body;

    beforeEach(() => {
        root = fs.mkdtempSync(path.join(os.tmpdir(), 'llm-archive-'));
        process.chdir(root);
        newestMs = Math.floor(Date.now() / (6 * HOUR)) * 6 * HOUR - 12 * HOUR;
        _resetClyfarForecastForTests();
        _resetUploadIndexForTests();
        _resetLlmArchiveForTests();
    });

    afterEach(() => {
        process.chdir(originalCwd);
        jest.restoreAllMocks();
    });

    test('the file that describes the run, cut down to the Clyfar page\'s text', async () => {
        const newest = clyfarRun(0);
        const earlier = clyfarRun(6);
        text(0, { words: 'About the newest run.' });
        const doc = text(6, { words: 'About the run before.' });
        const res = await request(app).get(`/api/llm-forecasts/clyfar/${earlier}`).expect(200);
        expect(res.headers['cache-control']).toBe('no-store');
        expect(res.body.status).toBe('ok');
        expect(res.body.run).toBe(iso(newestMs - 6 * HOUR));
        expect(res.body.file).toEqual({
            schema: 'llm_forecast/1', persona: 'ffion', issued: doc.issued, valid_until: doc.valid_until, describes: doc.describes,
            generator: doc.generator, sources: doc.sources,
            // The homepage and weather texts in the same file are about weather long gone: not handed on. Nor are the day notes.
            placements: { 'clyfar.summary': { public: 'About the run before. Public.', industry: 'About the run before. Industry.', expert: 'About the run before. Expert.' } },
        });
        expect((await ask(newest)).file.placements['clyfar.summary'].expert).toBe('About the newest run. Expert.');
    });

    test('two files about one run: the one issued later is the text', async () => {
        const stamp = clyfarRun(0);
        text(0, { issuedAfter: 11, words: 'First issue.' });
        text(0, { issuedAfter: 13, words: 'Reissued.' });
        expect((await ask(stamp)).file.placements['clyfar.summary'].public).toBe('Reissued. Public.');
    });

    test('"none" is an ordinary answer: a run nobody wrote about, a run outside the eight, a name that is no stamp', async () => {
        const newest = clyfarRun(0);
        const silent = clyfarRun(6);
        const old = clyfarRun(48);
        text(0);
        text(48);
        expect(await ask(silent)).toEqual({ status: 'ok', run: iso(newestMs - 6 * HOUR), file: null });
        for (const stamp of [old, '20200101_0000Z', 'latest_ffion.json', '..%2F..%2Fpackage.json']) {
            expect(await ask(stamp)).toEqual({ status: 'ok', run: null, file: null });
        }
        expect((await ask(newest)).file).not.toBeNull();
    });

    test('with no Clyfar run, or no folder of text, the answer is still a 200', async () => {
        expect(await ask('20261224_0600Z')).toEqual({ status: 'ok', run: null, file: null });
        _resetUploadIndexForTests();
        const stamp = clyfarRun(0);
        expect(await ask(stamp)).toEqual({ status: 'ok', run: iso(newestMs), file: null });
    });

    test('a file about no Clyfar run, from the other writer, or that cannot be read is passed over', async () => {
        const stamp = clyfarRun(0);
        text(0, { issuedAfter: 10, words: 'The one to show.' });
        text(0, { issuedAfter: 11, describes: { gefs: iso(newestMs).replace(':00Z', 'Z') } });
        text(0, { issuedAfter: 12, persona: 'rhiannon', words: 'Not hers to write.' });
        put('llm_forecasts', `llm_forecast_ffion_${stampOf(newestMs + 13 * HOUR)}.json`, '{half');
        put('llm_forecasts', 'latest_ffion.json', { ...FFION, describes: { clyfar: iso(newestMs) } });
        expect((await ask(stamp)).file.placements['clyfar.summary'].public).toBe('The one to show. Public.');
    });

    test('the folder is read once, and again after an upload is accepted', async () => {
        const stamp = clyfarRun(0);
        text(0, { issuedAfter: 10, words: 'First.' });
        const readdir = jest.spyOn(fs.promises, 'readdir');
        const listings = () => readdir.mock.calls.filter(([dir]) => String(dir).endsWith('llm_forecasts')).length;
        expect((await ask(stamp)).file.placements['clyfar.summary'].public).toBe('First. Public.');
        // The upload index lists the folder once too, when the server starts.
        const first = listings();
        expect((await ask(stamp)).file.placements['clyfar.summary'].public).toBe('First. Public.');
        expect(listings()).toBe(first);
        // Written behind the server's back, a newer file is not seen...
        text(0, { issuedAfter: 12, words: 'Second.' });
        expect((await ask(stamp)).file.placements['clyfar.summary'].public).toBe('First. Public.');
        // ...until the upload route says one arrived.
        invalidateLlmArchive();
        expect((await ask(stamp)).file.placements['clyfar.summary'].public).toBe('Second. Public.');
        expect(listings()).toBe(first + 1);
    });
});
