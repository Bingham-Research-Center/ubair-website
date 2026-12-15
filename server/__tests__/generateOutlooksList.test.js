import { afterEach, beforeEach, describe, expect, jest, test } from '@jest/globals';
import fs from 'fs/promises';
import os from 'os';
import path from 'path';
import { generateOutlooksList } from '../generateOutlooksList.js';

// Runs against a temp directory only — never the live public/api/static/outlooks.
let dir;

beforeEach(async () => {
    dir = await fs.mkdtemp(path.join(os.tmpdir(), 'outlooks-'));
    for (const name of [
        'outlook_20240205_1115.md',
        'outlook_20241230_1430.md',
        'outlook_20240315_0930.md',
        'template-2025-2026.md',
        'template.md',
        'UB_01_UStateLeft_Gray.png'
    ]) {
        await fs.writeFile(path.join(dir, name), '');
    }
});

afterEach(async () => {
    await fs.rm(dir, { recursive: true, force: true });
});

describe('generateOutlooksList', () => {
    test('lists only issued outlooks, newest first', async () => {
        const outlooks = await generateOutlooksList(dir);

        expect(outlooks.map(o => o.filename)).toEqual([
            'outlook_20241230_1430.md',
            'outlook_20240315_0930.md',
            'outlook_20240205_1115.md'
        ]);
    });

    test('keeps the formattedDate the homepage shows as "Issued:"', async () => {
        const [latest] = await generateOutlooksList(dir);

        expect(latest.formattedDate).toMatch(/^December 30, 2024 at \d{1,2}:\d{2}\s?[AP]M$/);
    });

    // The filename's 1430 is Mountain time (the outlook says "2.30pm Mountain Time").
    test('dates each outlook at its Mountain-time instant, with its season', async () => {
        const [latest] = await generateOutlooksList(dir);

        expect(latest.date).toBe('2024-12-30T21:30:00.000Z');
        expect(latest.formattedDate).toBe('December 30, 2024 at 2:30 PM');
        expect(latest.season).toBe('2024–25');
    });

    test('writes the same list to outlooks_list.json', async () => {
        const outlooks = await generateOutlooksList(dir);
        const written = JSON.parse(await fs.readFile(path.join(dir, 'outlooks_list.json'), 'utf8'));

        expect(written).toEqual(outlooks);
    });
});

// Two callers rebuild the list: the five-minute timer, and the upload route when it accepts an
// outlook. These hold the two together.
describe('generateOutlooksList, called twice at once', () => {
    const NEW = 'outlook_20260306_1300.md';
    const readList = async () => JSON.parse(await fs.readFile(path.join(dir, 'outlooks_list.json'), 'utf8'));
    const tempFiles = async () => (await fs.readdir(dir)).filter((name) => name.startsWith('.'));
    const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

    afterEach(() => {
        jest.restoreAllMocks();
    });

    test('an older scan never overwrites the list made for a new outlook', async () => {
        // The timer's rebuild scans the directory, then is slow to finish. Meanwhile an outlook
        // lands and the route rebuilds for it. Unordered, the timer's stale list was written last.
        const readdir = fs.readdir.bind(fs);
        let scans = 0;
        jest.spyOn(fs, 'readdir').mockImplementation(async (...args) => {
            const names = await readdir(...args);
            scans += 1;
            if (scans === 1) await wait(60);
            return names;
        });

        const timed = generateOutlooksList(dir);
        await wait(20);
        expect(scans).toBe(1);
        await fs.writeFile(path.join(dir, NEW), '');
        const afterUpload = generateOutlooksList(dir);

        expect((await timed).map((o) => o.filename)).not.toContain(NEW);
        expect((await afterUpload)[0].filename).toBe(NEW);
        expect((await readList())[0].filename).toBe(NEW);
        expect(await tempFiles()).toEqual([]);
    });

    test('many rebuilds at once leave one whole list that holds every outlook', async () => {
        const runs = [];
        for (let i = 0; i < 12; i += 1) {
            await fs.writeFile(path.join(dir, `outlook_202603${String(i + 1).padStart(2, '0')}_0900.md`), '');
            runs.push(generateOutlooksList(dir));
        }
        const lists = await Promise.all(runs);

        expect(lists.at(-1)).toHaveLength(15);
        expect(await readList()).toEqual(lists.at(-1));
        expect(await tempFiles()).toEqual([]);
    });

    test('the list is replaced whole, never written in place', async () => {
        const target = path.join(dir, 'outlooks_list.json');
        const writeFile = jest.spyOn(fs, 'writeFile');
        const rename = jest.spyOn(fs, 'rename');

        await generateOutlooksList(dir);

        expect(writeFile.mock.calls.map(([file]) => file)).not.toContain(target);
        expect(rename.mock.calls).toHaveLength(1);
        expect(rename.mock.calls[0][1]).toBe(target);
        expect(path.dirname(rename.mock.calls[0][0])).toBe(dir);
    });

    test('a rebuild that fails keeps the list already there, and the next one still runs', async () => {
        const before = await generateOutlooksList(dir);
        const error = jest.spyOn(console, 'error').mockImplementation(() => {});
        jest.spyOn(fs, 'rename').mockRejectedValueOnce(new Error('disk full'));
        await fs.writeFile(path.join(dir, NEW), '');

        expect(await generateOutlooksList(dir)).toEqual([]);
        expect(error).toHaveBeenCalled();
        expect(await readList()).toEqual(before);
        expect(await tempFiles()).toEqual([]);

        expect((await generateOutlooksList(dir))[0].filename).toBe(NEW);
        expect((await readList())[0].filename).toBe(NEW);
    });
});
