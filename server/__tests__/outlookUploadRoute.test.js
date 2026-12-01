import fs from 'fs';
import os from 'os';
import path from 'path';
import request from 'supertest';
import app from '../server.js';
import { _resetUploadIndexForTests } from '../uploadIndex.js';
import { _resetUploadAttemptsForTests, getRecentUploadAttempts } from '../monitoring/uploadAttempts.js';
import { buildOutlookDraft, mountainNowParts, outlookFilename } from '../../public/js/outlookTemplate.js';

// An ozone outlook sent to /api/upload/outlooks, end to end on a scratch box. From 2.0.0 the
// route checks it against the template (public/js/outlookTemplate.js), refuses a malformed one
// with every reason listed, and lists an accepted one at once. Before that an outlook was
// checked for nothing and took up to five minutes to appear.

describe('uploading an ozone outlook', () => {
    const originalCwd = process.cwd();
    const saved = { key: process.env.DATA_UPLOAD_API_KEY, hosts: process.env.UPLOAD_ALLOWED_HOSTS };
    let root;
    let outlooksDir;

    // Issued now, so the name is never "in the future" whenever the suite runs.
    const parts = mountainNowParts();
    const name = outlookFilename(parts);
    const good = () => buildOutlookDraft(parts)
        .replace('[SUMMARY]', 'quiet for now')
        .replace(/\[NO\/LOW\/SOME\/MODERATE\/HIGH\]/g, 'NO')
        .replace(/\[LOW\/MEDIUM\/HIGH\]/g, 'HIGH')
        .replace(/\[DISCUSSION\]/g, 'Snow is thin and the air is mixing well.')
        .replace('[EXTENDED DISCUSSION]', 'Nothing more to add.')
        .replace('[NAMES]', 'Lawson (meteo) and Lyman (chem)');

    beforeEach(() => {
        root = fs.mkdtempSync(path.join(os.tmpdir(), 'outlook-upload-route-'));
        outlooksDir = path.join(root, 'public', 'api', 'static', 'outlooks');
        fs.mkdirSync(outlooksDir, { recursive: true });
        process.chdir(root);
        process.env.DATA_UPLOAD_API_KEY = 'k';
        delete process.env.UPLOAD_ALLOWED_HOSTS;
        _resetUploadIndexForTests();
        _resetUploadAttemptsForTests();
    });

    afterEach(() => {
        process.chdir(originalCwd);
        for (const [key, envName] of [['key', 'DATA_UPLOAD_API_KEY'], ['hosts', 'UPLOAD_ALLOWED_HOSTS']]) {
            if (saved[key] === undefined) delete process.env[envName];
            else process.env[envName] = saved[key];
        }
        fs.rmSync(root, { recursive: true, force: true });
    });

    const post = (filename, body) => request(app)
        .post('/api/upload/outlooks')
        .set('x-api-key', 'k')
        .set('x-client-hostname', 'notchpeak1.int.chpc.utah.edu')
        .attach('file', Buffer.from(body), filename);

    const stored = () => fs.readdirSync(outlooksDir).sort();
    const listed = () => JSON.parse(fs.readFileSync(path.join(outlooksDir, 'outlooks_list.json'), 'utf8'));

    test('a valid outlook is stored and listed at once, with no five-minute wait', async () => {
        const res = await post(name, good()).expect(200);
        expect(res.body).toMatchObject({ success: true, filename: name, path: `/api/static/outlooks/${name}` });
        expect(res.body.warnings).toBeUndefined();
        expect(stored()).toEqual([name, 'outlooks_list.json']);
        expect(listed().map((o) => o.filename)).toEqual([name]);
        expect(getRecentUploadAttempts(1)[0]).toMatchObject({ status: 200, detail: 'accepted', filename: name });
    });

    test('a newer outlook goes to the top of the list as it lands', async () => {
        fs.writeFileSync(path.join(outlooksDir, 'outlook_20260306_1300.md'), 'last season');
        await post(name, good()).expect(200);
        expect(listed().map((o) => o.filename)).toEqual([name, 'outlook_20260306_1300.md']);
    });

    test('an unfilled draft is refused with every reason, and nothing is stored or listed', async () => {
        const res = await post(name, buildOutlookDraft(parts)).expect(400);
        expect(res.body.success).toBe(false);
        expect(res.body.message).toBe('The file does not match the outlook template');
        expect(res.body.errors).toContain('Unfilled placeholder: [SUMMARY]');
        expect(res.body.errorCount).toBe(res.body.errors.length);
        expect(res.body.errorCount).toBe(6);
        expect(stored()).toEqual([]);
        expect(getRecentUploadAttempts(1)[0]).toMatchObject({
            status: 400, detail: 'outlook refused: Unfilled placeholder: [SUMMARY]', filename: name,
        });
    });

    test('a refused re-send leaves the outlook already there untouched', async () => {
        await post(name, good()).expect(200);
        await post(name, good().replace('NO RISK OF ELEVATED OZONE', 'not much risk of elevated ozone')).expect(400);
        expect(fs.readFileSync(path.join(outlooksDir, name), 'utf8')).toBe(good());
        expect(stored()).toEqual([name, 'outlooks_list.json']);
    });

    test('a corrected re-send under the same name replaces it whole', async () => {
        await post(name, good()).expect(200);
        const fixed = good().replace('quiet for now', 'quiet for now (corrected)');
        await post(name, fixed).expect(200);
        expect(fs.readFileSync(path.join(outlooksDir, name), 'utf8')).toBe(fixed);
        expect(listed()).toHaveLength(1);
    });

    test('markdown under any other name is refused: a draft never goes live', async () => {
        for (const filename of [name.replace('outlook_', 'draft_'), 'template-2026-2027.md', 'notes.md']) {
            const res = await post(filename, good()).expect(400);
            expect(res.body.errors[0]).toMatch(/^The filename must be outlook_YYYYMMDD_HHMM\.md/);
        }
        expect(stored()).toEqual([]);
    });

    test('an outlook whose name and Issued line disagree is refused', async () => {
        const res = await post('outlook_20260306_1300.md', good()).expect(400);
        expect(res.body.errors).toHaveLength(1);
        expect(res.body.errors[0]).toMatch(/^The "Issued:" line says .* but the filename says 1\.00pm Mountain Time, 6 March 2026$/);
    });

    test('raw HTML is refused', async () => {
        const res = await post(name, good().replace('Nothing more to add.', '<img src=x onerror=alert(1)>')).expect(400);
        expect(res.body.errors[0]).toMatch(/^Raw HTML is not allowed/);
    });

    test('a warning rides along with an accepted outlook', async () => {
        const res = await post(name, good().replace(/^#### Forecasters:.*\n/m, '')).expect(200);
        expect(res.body.warnings).toEqual(['No "Forecasters:" line']);
    });

    test('the logo beside the outlooks still uploads, and is not checked as an outlook', async () => {
        await post('UB_01_UStateLeft_Gray.png', 'not really a png').expect(200);
        expect(stored()).toEqual(['UB_01_UStateLeft_Gray.png']);
    });

    test('a list that cannot be rebuilt does not turn an accepted outlook into an error', async () => {
        // outlooks_list.json is a directory, so writing the list fails.
        fs.mkdirSync(path.join(outlooksDir, 'outlooks_list.json'));
        const res = await post(name, good()).expect(200);
        expect(res.body.success).toBe(true);
        expect(fs.existsSync(path.join(outlooksDir, name))).toBe(true);
    });

    test('other dataTypes are not held to the outlook template', async () => {
        fs.mkdirSync(path.join(root, 'public', 'api', 'static', 'llm_outlooks'), { recursive: true });
        await request(app)
            .post('/api/upload/llm_outlooks')
            .set('x-api-key', 'k')
            .set('x-client-hostname', 'notchpeak1.int.chpc.utah.edu')
            .attach('file', Buffer.from('# Clyfar Ozone Outlook\n'), 'LLM-OUTLOOK-20261130_1200Z.md')
            .expect(200);
    });
});
